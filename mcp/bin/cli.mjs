#!/usr/bin/env node
import { runCli, runStdioBridge } from "../src/bridge.mjs";

process.stdout.on("error", (err) => {
  if (err.code === "EPIPE") process.exit(0);
  throw err;
});

const args = process.argv.slice(2);
const endpoint = process.env.VPNSCOUTING_MCP_URL || "https://vpnscouting.com/mcp";

if (args.length === 0 || args[0] === "stdio") {
  await runStdioBridge({ endpoint });
} else {
  const code = await runCli(args, { endpoint });
  if (code !== 0) process.exitCode = code;
}
