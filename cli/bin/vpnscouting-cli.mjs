#!/usr/bin/env node
import { createRequire } from "node:module";
import { runCli } from "@vpnscouting/mcp";

process.stdout.on("error", (err) => {
  if (err.code === "EPIPE") process.exit(0);
  throw err;
});

const HELP_TITLE = /^.*\n/;
const STDIO_USAGE = /^.*Start MCP stdio bridge.*\n/m;

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const [command] = args;

const isHelp =
  !command ||
  command === "-h" ||
  command === "--help" ||
  command === "help" ||
  args.includes("-h") ||
  args.includes("--help");

if (command === "-v" || command === "--version") {
  const { version } = require("../package.json");
  process.stdout.write(`${version}\n`);
} else if (isHelp) {
  process.exitCode = await runCli(["--help"], {
    output: {
      write: (help) =>
        process.stdout.write(
          help
            .replace(HELP_TITLE, "VPN Scouting CLI\n")
            .replace(STDIO_USAGE, "")
            .replaceAll("npx -y @vpnscouting/mcp", "npx -y @vpnscouting/cli"),
        ),
    },
  });
} else {
  process.exitCode = await runCli(args, { endpoint: process.env.VPNSCOUTING_MCP_URL || undefined });
}
