import { createRequire } from "node:module";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";

const require = createRequire(import.meta.url);
const { version: pkgVersion } = require("../package.json");

export const DEFAULT_ENDPOINT = "https://vpnscouting.com/mcp";
export const PACKAGE_VERSION = pkgVersion;

/**
 * Forward one raw JSON-RPC 2.0 message to the remote Streamable HTTP MCP endpoint.
 * Returns the parsed JSON response object, or null when the server replied 202 (notification).
 */
export async function forwardRpc(payload, { endpoint = DEFAULT_ENDPOINT, fetchImpl = fetch } = {}) {
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "User-Agent": `vpnscouting-mcp/${PACKAGE_VERSION}`,
    },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
  if (response.status === 202 || response.status === 204) return null;
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${text.slice(0, 200)}`);
  }
  return text ? JSON.parse(text) : null;
}

/**
 * Stdio <-> Streamable HTTP MCP bridge.
 * Reads newline-delimited JSON-RPC messages from input and writes JSON-RPC responses to output.
 */
export async function runStdioBridge({
  endpoint = DEFAULT_ENDPOINT,
  input = process.stdin,
  output = process.stdout,
  error = process.stderr,
  fetchImpl = fetch,
} = {}) {
  const rl = createInterface({ input, crlfDelay: Number.POSITIVE_INFINITY });
  const pending = new Set();

  const handleLine = async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let message;
    try {
      message = JSON.parse(trimmed);
    } catch {
      output.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`,
      );
      return;
    }
    try {
      const reply = await forwardRpc(message, { endpoint, fetchImpl });
      if (reply !== null) output.write(`${JSON.stringify(reply)}\n`);
    } catch (err) {
      const id = message && typeof message === "object" && "id" in message ? message.id : undefined;
      if (id !== undefined) {
        output.write(
          `${JSON.stringify({
            jsonrpc: "2.0",
            id,
            error: { code: -32603, message: err instanceof Error ? err.message : "Upstream MCP request failed" },
          })}\n`,
        );
      } else {
        error.write(`[vpnscouting-mcp] ${err instanceof Error ? err.message : String(err)}\n`);
      }
    }
  };

  for await (const line of rl) {
    const task = handleLine(line).finally(() => pending.delete(task));
    pending.add(task);
  }
  await Promise.all(pending);
}

/** Invoke one named tool on the remote VPN Scouting MCP server and return its parsed JSON payload. */
export async function callTool(name, args = {}, { endpoint = DEFAULT_ENDPOINT, fetchImpl = fetch } = {}) {
  const reply = await forwardRpc(
    { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
    { endpoint, fetchImpl },
  );
  if (!reply) throw new Error("Empty response from MCP server");
  if (reply.error) throw new Error(reply.error.message || "MCP error");
  const result = reply.result;
  if (result?.isError) {
    const message = result?.content?.[0]?.text;
    return { error: message || "MCP tool error" };
  }
  if (result?.structuredContent) return result.structuredContent;
  const text = result?.content?.[0]?.text;
  return text ? JSON.parse(text) : result;
}

const usd = (value) => (typeof value === "number" ? `$${value.toFixed(2)}` : "–");

function formatDeal(item) {
  const discount = typeof item?.discount_percent === "number" && item.discount_percent > 0 ? item.discount_percent : 0;
  const code = typeof item?.coupon_code === "string" && item.coupon_code.trim() ? item.coupon_code.trim() : "";
  if (discount && code) return `${discount}% off (${code})`;
  if (discount) return `${discount}% off`;
  if (code) return `code ${code}`;
  return "";
}

function formatTerm(months) {
  if (months === 1) return "monthly";
  if (months === 12) return "1 year";
  if (typeof months === "number" && months % 12 === 0) return `${months / 12} years`;
  return typeof months === "number" ? `${months} mo` : "–";
}

function formatDevices(value) {
  if (value === "unlimited") return "unlimited";
  return typeof value === "number" ? String(value) : "–";
}

function formatEyes(item) {
  if (typeof item?.outside_14_eyes === "boolean") return item.outside_14_eyes ? "outside" : "inside";
  if (typeof item?.in_14_eyes === "boolean") return item.in_14_eyes ? "inside" : "outside";
  return "–";
}

function pad(text, width, right = false) {
  const str = String(text);
  return right ? str.padStart(width) : str.padEnd(width);
}

function renderTable(headers, rows, rightCols = new Set()) {
  const widths = headers.map((header, i) => Math.max(header.length, ...rows.map((row) => String(row[i] ?? "").length)));
  const line = (cells) =>
    cells
      .map((cell, i) => pad(cell ?? "", widths[i], rightCols.has(i)))
      .join("  ")
      .trimEnd();
  return [line(headers), widths.map((w) => "-".repeat(w)).join("  "), ...rows.map(line)].join("\n");
}

/** The plan name, prefixed with the provider when the name alone doesn't say it (e.g. "3-Year Plan") */
function planLabel(p) {
  const brand = String(p.provider ?? "").split(" ")[0];
  const name = String(p.plan ?? "");
  return !brand || name.toLowerCase().includes(brand.toLowerCase()) ? name : `${p.provider} ${name}`;
}

function parseNumArg(flag, value) {
  if (value === undefined) return { value: undefined };
  const trimmed = String(value).trim();
  const parsed = Number(trimmed);
  if (!trimmed || !Number.isFinite(parsed)) {
    return { error: `Invalid ${flag} value "${value}": expected a number` };
  }
  return { value: parsed };
}

/** Plan rows as a table with a Deal column only when a plan has an active deal */
function planTable(plans, { withProvider = true } = {}) {
  const hasDeals = plans.some((p) => formatDeal(p));
  const headers = [withProvider ? "Provider & Plan" : "Plan", "Listed", "Term", "Renewal", "2-Yr Avg", "2-Yr Total"];
  if (withProvider) headers.push("14 Eyes");
  if (hasDeals) headers.push("Deal");
  const rows = plans.map((p) => {
    const row = [
      withProvider ? planLabel(p) : p.plan,
      `${usd(p.price_usd_month)}/mo`,
      formatTerm(p.billing_period_months),
      p.renewal_usd_month ? `${usd(p.renewal_usd_month)}/mo` : "same",
      `${usd(p.two_year_avg_usd_month)}/mo`,
      usd(p.two_year_total_usd),
    ];
    if (withProvider) row.push(formatEyes(p));
    if (hasDeals) row.push(formatDeal(p) || "–");
    return row;
  });
  return renderTable(headers, rows, new Set([1, 3, 4, 5]));
}

const HELP = `VPN Scouting MCP stdio bridge & CLI (v${PACKAGE_VERSION})
Weekly-checked VPN prices, renewals and 14-Eyes checks (https://vpnscouting.com)

Usage:
  npx -y @vpnscouting/mcp                     Start MCP stdio bridge -> https://vpnscouting.com/mcp
  npx -y @vpnscouting/mcp search [options]    Search VPN plans (cheapest first by 2-year average cost)
  npx -y @vpnscouting/mcp providers           List every tracked VPN provider
  npx -y @vpnscouting/mcp provider <slug>     All plans, features and jurisdiction for one provider
  npx -y @vpnscouting/mcp compare <a> <b>     Compare two VPN providers head to head
  npx -y @vpnscouting/mcp use-case <slug>     Best VPNs for streaming, torrenting, gaming, privacy, travel, ...
  npx -y @vpnscouting/mcp index               Median VPN prices per billing term & renewal stats

Options for search:
  --max-price <usd>          Maximum 2-year average monthly price in USD
  --billing <months>         Exact billing period in months (1, 12, 24, ...)
  --monthly                  Only month-to-month plans
  --unlimited-devices        Only VPNs with unlimited simultaneous connections
  --outside-14-eyes          Only VPNs based outside the 14 Eyes alliance
  --wireguard                Require WireGuard
  --streaming                Require streaming support
  --p2p                      Require P2P / torrenting support
  --port-forwarding <mode>   included (in the base plan) or any (included or paid add-on)
  --provider <slug>          Only plans from one provider
  --limit <n>                Number of results (1-25, default 10; use-case default 5)

Global flags:
  --json             Output raw JSON
  -h, --help         Show this help
  -v, --version      Show version

Examples:
  npx -y @vpnscouting/mcp search --max-price 4 --outside-14-eyes
  npx -y @vpnscouting/mcp search --port-forwarding included --wireguard
  npx -y @vpnscouting/mcp compare nordvpn expressvpn
  npx -y @vpnscouting/mcp use-case torrenting
`;

export async function runCli(
  argv,
  { endpoint = DEFAULT_ENDPOINT, output = process.stdout, error = process.stderr, fetchImpl = fetch } = {},
) {
  const [command, ...rest] = argv;
  if (!command || command === "-h" || command === "--help" || command === "help") {
    output.write(HELP);
    return 0;
  }
  if (command === "-v" || command === "--version") {
    output.write(`${PACKAGE_VERSION}\n`);
    return 0;
  }

  let parsed;
  try {
    parsed = parseArgs({
      args: rest,
      allowPositionals: true,
      options: {
        "max-price": { type: "string" },
        billing: { type: "string" },
        monthly: { type: "boolean", default: false },
        "unlimited-devices": { type: "boolean", default: false },
        "outside-14-eyes": { type: "boolean", default: false },
        wireguard: { type: "boolean", default: false },
        streaming: { type: "boolean", default: false },
        p2p: { type: "boolean", default: false },
        "port-forwarding": { type: "string" },
        provider: { type: "string" },
        limit: { type: "string" },
        json: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (err) {
    error.write(`${err instanceof Error ? err.message : String(err)}\nRun with --help for usage.\n`);
    return 1;
  }

  if (parsed.values.help) {
    output.write(HELP);
    return 0;
  }

  const opts = parsed.values;
  const pos = parsed.positionals;
  const callOpts = { endpoint, fetchImpl };

  /** Print JSON or the tool error; returns an exit code when the command is done, otherwise undefined */
  const handled = (data) => {
    if (opts.json) {
      output.write(`${JSON.stringify(data, null, 2)}\n`);
      return data?.error ? 1 : 0;
    }
    if (data?.error) {
      error.write(`${data.error}\n`);
      return 1;
    }
    return undefined;
  };

  try {
    let data;
    let code;
    switch (command) {
      case "search": {
        const portForwarding = opts["port-forwarding"];
        if (portForwarding !== undefined && portForwarding !== "included" && portForwarding !== "any") {
          error.write('--port-forwarding must be "included" or "any"\n');
          return 1;
        }
        const maxPrice = parseNumArg("--max-price", opts["max-price"]);
        const billing = parseNumArg("--billing", opts.billing);
        const limit = parseNumArg("--limit", opts.limit);
        for (const check of [maxPrice, billing, limit]) {
          if (check.error) {
            error.write(`${check.error}\n`);
            return 1;
          }
        }
        const args = {
          ...(maxPrice.value !== undefined && { max_price: maxPrice.value }),
          ...(billing.value !== undefined && { billing_period: billing.value }),
          ...(opts.monthly && { monthly_only: true }),
          ...(opts["unlimited-devices"] && { unlimited_devices: true }),
          ...(opts["outside-14-eyes"] && { outside_14_eyes: true }),
          ...(opts.wireguard && { wireguard: true }),
          ...(opts.streaming && { streaming: true }),
          ...(opts.p2p && { p2p: true }),
          ...(portForwarding && { port_forwarding: portForwarding }),
          ...(opts.provider && { provider: opts.provider }),
          ...(limit.value !== undefined && { limit: limit.value }),
        };
        data = await callTool("search_vpn_plans", args, callOpts);
        code = handled(data);
        if (code !== undefined) return code;
        output.write(`${planTable(data.plans ?? [])}\n\n`);
        output.write(`Matched ${data.matching_plans} plans · Source: ${data.source}\n`);
        return 0;
      }

      case "providers": {
        data = await callTool("list_providers", {}, callOpts);
        code = handled(data);
        if (code !== undefined) return code;
        const providers = data.providers ?? [];
        const hasDeals = providers.some((p) => formatDeal(p));
        const headers = ["Provider", "Slug", "From", "2-Yr Total", "Countries", "Devices", "Based in", "14 Eyes"];
        if (hasDeals) headers.push("Deal");
        const rows = providers.map((p) => {
          const row = [
            p.name,
            p.slug,
            `${usd(p.starting_usd_month)}/mo`,
            usd(p.two_year_total_usd),
            p.server_countries ?? "–",
            formatDevices(p.simultaneous_connections),
            p.based_in ?? "–",
            formatEyes(p),
          ];
          if (hasDeals) row.push(formatDeal(p) || "–");
          return row;
        });
        output.write(`${renderTable(headers, rows, new Set([2, 3, 4]))}\n\n`);
        output.write(`${data.provider_count} providers · Source: ${data.source}\n`);
        return 0;
      }

      case "provider": {
        const slug = pos[0] ?? opts.provider;
        if (!slug) {
          error.write("Usage: vpnscouting provider <slug> (e.g. nordvpn, proton-vpn, windscribe)\n");
          return 1;
        }
        data = await callTool("get_provider", { provider: slug }, callOpts);
        code = handled(data);
        if (code !== undefined) return code;
        const plans = data.plans ?? [];
        const features = data.features ?? {};
        const facts = [
          data.based_in && `based in ${data.based_in} (${formatEyes(data)} 14 Eyes)`,
          data.server_countries && `${data.server_countries} countries`,
          data.simultaneous_connections && `${formatDevices(data.simultaneous_connections)} devices`,
          features.noLogs && "no-logs",
          features.wireguard && "WireGuard",
          features.portForwarding &&
            features.portForwarding !== "none" &&
            `port forwarding: ${features.portForwarding}`,
        ].filter(Boolean);
        output.write(`${data.name} (${plans.length} plans)\n`);
        if (facts.length) output.write(`${facts.join(" · ")}\n`);
        output.write(`\n${planTable(plans, { withProvider: false })}\n`);
        const deal = formatDeal(data) || plans.map(formatDeal).find(Boolean);
        if (deal) output.write(`\nActive deal: ${deal}\n`);
        output.write(`\nDetails: ${data.provider_page}\n`);
        return 0;
      }

      case "compare": {
        const [a, b] = pos;
        if (!a || !b) {
          error.write("Usage: vpnscouting compare <provider-a> <provider-b> (e.g. nordvpn expressvpn)\n");
          return 1;
        }
        data = await callTool("compare_providers", { provider_a: a, provider_b: b }, callOpts);
        code = handled(data);
        if (code !== undefined) return code;
        const left = data.provider_a;
        const right = data.provider_b;
        if (left && right) {
          if (data.saving_percent > 0) {
            const cheaper = data.cheaper_over_two_years === left.slug ? left : right;
            output.write(`${cheaper.name} is ${data.saving_percent}% cheaper over two years.\n\n`);
          } else {
            output.write(`${left.name} and ${right.name} cost the same over two years.\n\n`);
          }
          const row = (label, pick) => [label, pick(left), pick(right)];
          const rows = [
            row("Lowest price", (s) => `${usd(s.lowest_usd_month)}/mo`),
            row("2-year total", (s) => usd(s.two_year_total_usd)),
            row("Month-to-month", (s) => (s.monthly_usd_month ? `${usd(s.monthly_usd_month)}/mo` : "–")),
            row("Server countries", (s) => s.server_countries ?? "–"),
            row("Devices", (s) => formatDevices(s.simultaneous_connections)),
            row("Money-back days", (s) => s.money_back_days ?? "–"),
            row("14 Eyes", (s) => formatEyes(s)),
            row("Port forwarding", (s) => s.port_forwarding ?? "–"),
          ];
          if (formatDeal(left) || formatDeal(right)) rows.push(row("Deal", (s) => formatDeal(s) || "–"));
          output.write(`${renderTable(["", left.name, right.name], rows)}\n`);
          const diffs = [
            data.only_in_a?.length && `Only ${left.name}: ${data.only_in_a.join(", ")}`,
            data.only_in_b?.length && `Only ${right.name}: ${data.only_in_b.join(", ")}`,
          ].filter(Boolean);
          if (diffs.length) output.write(`\n${diffs.join("\n")}\n`);
        }
        const comparisonUrl =
          data.comparison_page ??
          (typeof data.source === "string" && /\/compare\/.+/.test(data.source) ? data.source : null);
        if (comparisonUrl) {
          output.write(`\nFull comparison: ${comparisonUrl}\n`);
        } else if (left?.provider_page || right?.provider_page) {
          const pages = [left?.provider_page, right?.provider_page].filter(Boolean).join(" · ");
          output.write(`\nProvider pages: ${pages}\n`);
        } else if (data.source) {
          output.write(`\nMore comparisons: ${data.source}\n`);
        }
        return 0;
      }

      case "use-case": {
        const slug = pos[0];
        if (!slug) {
          error.write("Usage: vpnscouting use-case <slug> (e.g. streaming, torrenting, gaming, privacy, travel)\n");
          return 1;
        }
        const limit = parseNumArg("--limit", opts.limit);
        if (limit.error) {
          error.write(`${limit.error}\n`);
          return 1;
        }
        const args = {
          use_case: slug,
          ...(limit.value !== undefined && { limit: limit.value }),
        };
        data = await callTool("recommend_vpn_for_use_case", args, callOpts);
        code = handled(data);
        if (code !== undefined) return code;
        const picks = data.recommendations ?? [];
        output.write(`Best VPNs for ${data.use_case} (${data.qualifying_count} qualify)\n\n`);
        output.write(`${planTable(picks)}\n`);
        const top = picks[0];
        if (top?.provider_page) {
          const deal = formatDeal(top);
          output.write(`\nTop pick: ${top.provider}${deal ? ` (${deal})` : ""} · ${top.provider_page}\n`);
        }
        output.write(`Source: ${data.source}\n`);
        return 0;
      }

      case "index": {
        data = await callTool("vpn_price_index", {}, callOpts);
        code = handled(data);
        if (code !== undefined) return code;
        output.write(
          `VPN Scouting Price Index (${data.providers_tracked} providers)\n` +
            `Median lowest price: ${usd(data.median_lowest_usd_month)}/mo · Median month-to-month: ${usd(data.median_monthly_usd_month)}/mo\n` +
            `Median renewal multiple: ${data.median_renewal_multiple}x · Providers that double or more on renewal: ${data.providers_doubling_on_renewal}\n\n`,
        );
        const rows = (data.terms ?? []).map((t) => [
          formatTerm(t.billing_period_months),
          t.provider_count,
          `${usd(t.median_usd_month)}/mo`,
          `${usd(t.min_usd_month)}/mo`,
          `${usd(t.max_usd_month)}/mo`,
        ]);
        output.write(
          `${renderTable(["Term", "Providers", "Median", "Cheapest", "Priciest"], rows, new Set([1, 2, 3, 4]))}\n`,
        );
        output.write(`\nSource: ${data.source}\n`);
        return 0;
      }

      default:
        error.write(`Unknown command "${command}". Run with --help for usage.\n`);
        return 1;
    }
  } catch (err) {
    error.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  }
}
