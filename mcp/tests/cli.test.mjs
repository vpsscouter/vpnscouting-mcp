import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import test from "node:test";
import { runCli, runStdioBridge } from "../src/bridge.mjs";

function mockFetch(handler) {
  return async (_url, init) => {
    const body = JSON.parse(init.body);
    const res = handler(body);
    if (res === null) return new Response(null, { status: 202 });
    return new Response(JSON.stringify(res), { status: 200, headers: { "Content-Type": "application/json" } });
  };
}

function capture() {
  const out = [];
  const err = [];
  return { out, err, output: { write: (s) => out.push(s) }, error: { write: (s) => err.push(s) } };
}

const plan = (overrides = {}) => ({
  provider: "PrivadoVPN",
  provider_slug: "privado-vpn",
  plan: "PrivadoVPN 2 Year",
  price_usd_month: 1.21,
  billing_period_months: 24,
  renewal_usd_month: null,
  two_year_avg_usd_month: 1.21,
  two_year_total_usd: 29.04,
  outside_14_eyes: true,
  discount_percent: null,
  coupon_code: null,
  provider_page: "https://vpnscouting.com/vpn/privado-vpn",
  source_url: "https://privadovpn.com",
  ...overrides,
});

test("stdio bridge forwards JSON-RPC requests and skips 202 notifications", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const chunks = [];
  output.on("data", (chunk) => chunks.push(chunk.toString()));

  const fetchImpl = mockFetch((msg) => {
    if (msg.method === "notifications/initialized") return null;
    if (msg.method === "initialize") {
      return { jsonrpc: "2.0", id: msg.id, result: { serverInfo: { name: "vpn-scouting" } } };
    }
    return { jsonrpc: "2.0", id: msg.id, result: { ok: true } };
  });

  const bridgeDone = runStdioBridge({ input, output, fetchImpl });
  input.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" })}\n`);
  input.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
  input.end();
  await bridgeDone;

  const lines = chunks
    .join("")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(lines.length, 1);
  assert.equal(lines[0].id, 1);
  assert.equal(lines[0].result.serverInfo.name, "vpn-scouting");
});

test("stdio bridge returns JSON-RPC error when upstream fails", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const chunks = [];
  output.on("data", (chunk) => chunks.push(chunk.toString()));

  const fetchImpl = async () => new Response("Service unavailable", { status: 503 });

  const bridgeDone = runStdioBridge({ input, output, fetchImpl });
  input.write(`${JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/list" })}\n`);
  input.end();
  await bridgeDone;

  const reply = JSON.parse(chunks.join("").trim());
  assert.equal(reply.id, 9);
  assert.equal(reply.error.code, -32603);
  assert.equal(reply.error.message.includes("503"), true);
});

test("CLI search maps flags to search_vpn_plans and renders a table", async () => {
  let received;
  const fetchImpl = mockFetch((msg) => {
    received = msg.params;
    return {
      jsonrpc: "2.0",
      id: msg.id,
      result: {
        structuredContent: { matching_plans: 1, source: "https://vpnscouting.com/best-cheap-vpn", plans: [plan()] },
      },
    };
  });

  const io = capture();
  const code = await runCli(
    ["search", "--max-price", "4", "--outside-14-eyes", "--monthly", "--port-forwarding", "included", "--limit", "5"],
    { fetchImpl, ...io },
  );
  assert.equal(code, 0);
  assert.equal(received.name, "search_vpn_plans");
  assert.deepEqual(received.arguments, {
    max_price: 4,
    monthly_only: true,
    outside_14_eyes: true,
    port_forwarding: "included",
    limit: 5,
  });
  const text = io.out.join("");
  assert.equal(text.includes("PrivadoVPN 2 Year"), true);
  assert.equal(text.includes("$1.21/mo"), true);
  assert.equal(text.includes("2 years"), true);
  assert.equal(text.includes("outside"), true);
  assert.equal(text.includes("Deal"), false);
});

test("CLI search rejects an invalid --port-forwarding value without calling the server", async () => {
  let called = false;
  const fetchImpl = async () => {
    called = true;
    return new Response("{}");
  };
  const io = capture();
  const code = await runCli(["search", "--port-forwarding", "yes"], { fetchImpl, ...io });
  assert.equal(code, 1);
  assert.equal(called, false);
});

test("CLI shows discount and coupon code and links the VPN Scouting page", async () => {
  const deal = plan({ discount_percent: 20, coupon_code: "SCOUTING" });
  const fetchImpl = mockFetch((msg) => ({
    jsonrpc: "2.0",
    id: msg.id,
    result: {
      structuredContent: {
        use_case: "torrenting",
        qualifying_count: 12,
        recommendations: [deal],
        source: "https://vpnscouting.com/best-vpn-for/torrenting",
      },
    },
  }));

  const io = capture();
  const code = await runCli(["use-case", "torrenting"], { fetchImpl, ...io });
  assert.equal(code, 0);
  const text = io.out.join("");
  assert.equal(text.includes("20% off (SCOUTING)"), true);
  assert.equal(text.includes("https://vpnscouting.com/vpn/privado-vpn"), true);
  assert.equal(text.includes("privadovpn.com"), false);
});

test("CLI prints tool errors (isError results) and exits 1", async () => {
  const fetchImpl = mockFetch((msg) => ({
    jsonrpc: "2.0",
    id: msg.id,
    result: { isError: true, content: [{ type: "text", text: 'Unknown provider "nope".' }] },
  }));
  const io = capture();
  const code = await runCli(["provider", "nope"], { fetchImpl, ...io });
  assert.equal(code, 1);
  assert.equal(io.err.join("").includes('Unknown provider "nope".'), true);
});

test("CLI compare supports --json output", async () => {
  const fetchImpl = mockFetch((msg) => ({
    jsonrpc: "2.0",
    id: msg.id,
    result: {
      structuredContent: {
        cheaper_over_two_years: "nordvpn",
        saving_percent: 30,
        source: "https://vpnscouting.com/compare/nordvpn-vs-expressvpn",
      },
    },
  }));

  const io = capture();
  const code = await runCli(["compare", "nordvpn", "expressvpn", "--json"], { fetchImpl, ...io });
  assert.equal(code, 0);
  const parsed = JSON.parse(io.out.join(""));
  assert.equal(parsed.source, "https://vpnscouting.com/compare/nordvpn-vs-expressvpn");
});

test("CLI rejects invalid numeric flags without calling the server", async () => {
  let called = false;
  const fetchImpl = async () => {
    called = true;
    return new Response("{}");
  };
  for (const argv of [
    ["search", "--max-price", "abc"],
    ["search", "--max-price", ""],
    ["search", "--billing", "nope"],
    ["use-case", "torrenting", "--limit", "many"],
  ]) {
    const io = capture();
    const code = await runCli(argv, { fetchImpl, ...io });
    assert.equal(code, 1);
    assert.equal(io.err.join("").includes("expected a number"), true);
  }
  assert.equal(called, false);
});

test("CLI compare handles tied prices, only_in_b spacing, and unpublished comparison pages", async () => {
  const side = (slug, name) => ({
    slug,
    name,
    lowest_usd_month: 3,
    two_year_total_usd: 72,
    monthly_usd_month: 10,
    server_countries: 50,
    simultaneous_connections: 10,
    money_back_days: 30,
    in_14_eyes: false,
    port_forwarding: "none",
    features: [],
    discount_percent: null,
    coupon_code: null,
    provider_page: `https://vpnscouting.com/vpn/${slug}`,
  });

  const fetchImpl = mockFetch((msg) => ({
    jsonrpc: "2.0",
    id: msg.id,
    result: {
      structuredContent: {
        cheaper_over_two_years: "alpha",
        saving_percent: 0,
        provider_a: side("alpha", "AlphaVPN"),
        provider_b: side("beta", "BetaVPN"),
        only_in_a: [],
        only_in_b: ["doubleVpn"],
        comparison_page: null,
        source: "https://vpnscouting.com/compare",
      },
    },
  }));

  const io = capture();
  const code = await runCli(["compare", "alpha", "beta"], { fetchImpl, ...io });
  assert.equal(code, 0);
  const text = io.out.join("");
  assert.equal(text.includes("AlphaVPN and BetaVPN cost the same over two years."), true);
  assert.equal(text.includes("\n\nOnly BetaVPN: doubleVpn\n"), true);
  assert.equal(text.includes("Full comparison:"), false);
  assert.equal(
    text.includes("Provider pages: https://vpnscouting.com/vpn/alpha · https://vpnscouting.com/vpn/beta"),
    true,
  );
});
