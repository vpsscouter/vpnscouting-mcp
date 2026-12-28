# `@vpnscouting/cli`

**Command-line interface** for **[VPN Scouting](https://vpnscouting.com)**. Search weekly-checked VPN prices from **27 providers**, including NordVPN, ExpressVPN, Surfshark, Proton VPN and Private Internet Access. Compare listed prices and two-year costs including renewals, and filter on 14-Eyes jurisdiction, WireGuard and port forwarding.

- **No API key or sign-up required**
- **Node.js 20 or later**
- **Tables for reading and JSON for scripts**. Add `--json` to pipe results to tools such as `jq`.
- **Open price data under CC BY 4.0**. Credit `VPN Scouting (vpnscouting.com)`.

---

## Install & Quickstart

### Option 1: Run directly with `npx`

```bash
npx -y @vpnscouting/cli search --max-price 4 --outside-14-eyes --limit 5
```

### Option 2: Install globally with npm

```bash
npm install -g @vpnscouting/cli
vpnscouting-cli --help
```

---

## Commands

| Command | Description |
| :--- | :--- |
| `search [options]` | Find plans ranked by two-year average monthly cost. Filter by maximum price, billing term, monthly billing, unlimited devices, 14-Eyes jurisdiction, WireGuard, streaming, P2P, port forwarding or provider. |
| `providers` | List every tracked provider with starting price, two-year cost, server countries, device limit and jurisdiction. |
| `provider <slug>` | List a provider's plans with listed prices, renewal prices and two-year totals, plus its key privacy features. |
| `compare <provider-a> <provider-b>` | Compare two providers head to head on cost, devices, server countries, money-back period and features. |
| `use-case <slug>` | Ranked VPNs for `streaming`, `torrenting`, `gaming`, `privacy`, `travel`, `families`, `china`, `work` or `linux`. |
| `index` | Read the VPN Price Index: median prices per billing term and renewal-jump stats. |

---

## Examples

```bash
# Month-to-month VPNs with unlimited devices
vpnscouting-cli search --monthly --unlimited-devices

# Port forwarding in the base plan, as JSON
vpnscouting-cli search --port-forwarding included --json

# Proton VPN plans and renewal prices
vpnscouting-cli provider proton-vpn

# Compare NordVPN and ExpressVPN
vpnscouting-cli compare nordvpn expressvpn

# Best VPNs for torrenting
vpnscouting-cli use-case torrenting

# The current VPN Price Index
vpnscouting-cli index
```

Run `vpnscouting-cli --help` for all options or `vpnscouting-cli --version` for the installed version. Set `VPNSCOUTING_MCP_URL` to use a local or staging MCP endpoint.

---

## Also Available on the Remote MCP Server

VPN Scouting hosts a read-only Streamable HTTP Model Context Protocol (MCP) server that needs no API key.

```text
https://vpnscouting.com/mcp
```

**Claude Code**

```bash
claude mcp add --transport http vpn-scouting https://vpnscouting.com/mcp
```

See the [MCP documentation](https://vpnscouting.com/mcp-server) for supported tools and setup. For stdio clients, use [`@vpnscouting/mcp`](https://www.npmjs.com/package/@vpnscouting/mcp).

---

## Links & Open Data

- [VPN Scouting](https://vpnscouting.com)
- [CLI documentation](https://vpnscouting.com/cli)
- [REST API documentation](https://vpnscouting.com/developers)
- [OpenAPI specification](https://vpnscouting.com/data/openapi.json)
- [MCP server card](https://vpnscouting.com/.well-known/mcp/server-card.json)
- [Open VPN price data in CSV and JSON](https://vpnscouting.com/data)
- [VPN Price Index](https://vpnscouting.com/vpn-price-index)
- [VPN cost calculator](https://vpnscouting.com/vpn-cost-calculator)

## License

Package code is licensed under [MIT](LICENSE). VPN price data from `vpnscouting.com` is available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Use feature summaries for comparisons and recommendations. VPN Scouting reserves rights in new manual feature audits and detailed historical datasets. See [research and bulk reuse terms](https://vpnscouting.com/data#reuse). Previous releases retain their original licenses.
