# `@vpnscouting/mcp`

[![vpsscouter/vpnscouting-mcp MCP server](https://glama.ai/mcp/servers/vpsscouter/vpnscouting-mcp/badges/score.svg)](https://glama.ai/mcp/servers/vpsscouter/vpnscouting-mcp)

Zero-dependency **Model Context Protocol (MCP) stdio bridge and CLI** for **[VPN Scouting](https://vpnscouting.com)**: weekly-checked VPN prices from **27 providers** (including NordVPN, ExpressVPN, Surfshark, Proton VPN, Private Internet Access, CyberGhost, Windscribe, IVPN and AirVPN), with two-year renewal-adjusted costs, 14-Eyes jurisdiction checks and port forwarding support.

- **No API key or sign-up required**
- **Zero runtime dependencies** (Node.js 20+)
- **Open price data under CC BY 4.0**. Credit `VPN Scouting (vpnscouting.com)`.

---

Browse the [VPN Scouting tools on Glama](https://glama.ai/mcp/servers/vpsscouter/vpnscouting-mcp) or explore a [price snapshot on Hugging Face](https://huggingface.co/datasets/vpsscouter/vpn-prices).

## Use as an MCP Server

### Option 1: Remote Streamable HTTP (recommended for modern clients)

If your client supports remote HTTP MCP servers, connect straight to:

```
https://vpnscouting.com/mcp
```

**Claude Code:**

```bash
claude mcp add --transport http vpn-scouting https://vpnscouting.com/mcp
```

### Option 2: `npx` stdio bridge (for Claude Desktop, Cursor, Windsurf, Cline & stdio-only clients)

```json
{
  "mcpServers": {
    "vpn-scouting": {
      "command": "npx",
      "args": ["-y", "@vpnscouting/mcp"]
    }
  }
}
```

### Read-only MCP tools

| Tool | What it returns |
| --- | --- |
| `search_vpn_plans` | Plans filtered by price, billing term, unlimited devices, 14-Eyes jurisdiction, WireGuard, streaming, P2P or port forwarding, cheapest first by two-year average cost. |
| `list_providers` | Every tracked provider with its slug, starting price, two-year cost, server countries, device limit and jurisdiction. |
| `get_provider` | All plans, renewals, privacy features, platforms and jurisdiction for one provider. |
| `compare_providers` | Two providers head to head on two-year cost, monthly price, server countries, devices and features. |
| `recommend_vpn_for_use_case` | Ranked VPNs for streaming, torrenting, gaming, privacy, travel, families, China, work or Linux. |
| `vpn_price_index` | Median VPN prices per billing term plus renewal-jump stats. |

See the [live MCP documentation](https://vpnscouting.com/mcp-server) for parameters and setup examples.

---

## Use as a Terminal CLI

Query VPN prices straight from your terminal (add `--json` to any command for scripting or `jq`):

```bash
# Cheapest VPNs under $4/mo based outside the 14 Eyes
npx -y @vpnscouting/mcp search --max-price 4 --outside-14-eyes

# VPNs with port forwarding in the base plan and WireGuard
npx -y @vpnscouting/mcp search --port-forwarding included --wireguard

# Month-to-month plans with unlimited devices
npx -y @vpnscouting/mcp search --monthly --unlimited-devices

# Compare two providers side by side
npx -y @vpnscouting/mcp compare nordvpn expressvpn

# Best VPNs for a use case (streaming, torrenting, gaming, privacy, travel, families, ...)
npx -y @vpnscouting/mcp use-case torrenting

# Every tracked provider, or all plans from one provider
npx -y @vpnscouting/mcp providers
npx -y @vpnscouting/mcp provider proton-vpn

# Median VPN prices per billing term and renewal stats
npx -y @vpnscouting/mcp index
```

Set `VPNSCOUTING_MCP_URL` to use a local or staging MCP endpoint. Prefer a CLI-only install? Use [`@vpnscouting/cli`](https://www.npmjs.com/package/@vpnscouting/cli).

---

## Links & Open Data

- Website: [https://vpnscouting.com](https://vpnscouting.com)
- MCP server setup & docs: [https://vpnscouting.com/mcp-server](https://vpnscouting.com/mcp-server)
- CLI docs: [https://vpnscouting.com/cli](https://vpnscouting.com/cli)
- REST API docs: [https://vpnscouting.com/developers](https://vpnscouting.com/developers)
- MCP Server Card: [https://vpnscouting.com/.well-known/mcp/server-card.json](https://vpnscouting.com/.well-known/mcp/server-card.json)
- Open CSV & JSON data (CC BY 4.0): [https://vpnscouting.com/data](https://vpnscouting.com/data)
- VPN Price Index: [https://vpnscouting.com/vpn-price-index](https://vpnscouting.com/vpn-price-index)
- VPN Renewal Trap Index: [https://vpnscouting.com/vpn-renewal-trap-index](https://vpnscouting.com/vpn-renewal-trap-index)
- VPN Cost Calculator: [https://vpnscouting.com/vpn-cost-calculator](https://vpnscouting.com/vpn-cost-calculator)
- Full Markdown summary for LLMs: [https://vpnscouting.com/llms-full.txt](https://vpnscouting.com/llms-full.txt)

## License

Package code: MIT. Underlying VPN price data returned by `vpnscouting.com`: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Use feature summaries for comparisons and recommendations. VPN Scouting reserves rights in new manual feature audits and detailed historical datasets. See [research and bulk reuse terms](https://vpnscouting.com/data#reuse). Previous releases retain their original licenses.
