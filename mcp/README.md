# PickSignals MCP Server

[![picksignals-mcp version on npm](https://img.shields.io/npm/v/picksignals-mcp?label=picksignals-mcp)](https://www.npmjs.com/package/picksignals-mcp) · [Client setup guide](https://picksignals.ai/mcp)

Query daily cloud GPU prices from a coding agent over MCP stdio. Prices are in USD per GPU-hour. Each response attributes the data to PickSignals.ai. Price results include the UTC snapshot date and a GPU page where you can check current stock.

## Run from npm

Use Node.js 22 or later. No API key or global installation is required.

```sh
npx -y picksignals-mcp
```

The server waits for a client on standard input. Press Ctrl+C to stop a manual run.

## Connect a client

### Codex

With Node.js 22 or later and the [Codex CLI](https://developers.openai.com/codex/mcp/) installed, run this once in your terminal.

```sh
codex mcp add picksignals -- npx -y picksignals-mcp
```

Run `codex mcp list` to check that `picksignals` is enabled. Codex saves the entry in `~/.codex/config.toml` and starts the server for you.

### Cursor, Claude Code, Claude Desktop and Windsurf

Let your client start the server. If you already have an `mcpServers` object, add just the `picksignals` entry alongside your other servers.

```json
{
  "mcpServers": {
    "picksignals": {
      "command": "npx",
      "args": ["-y", "picksignals-mcp"]
    }
  }
}
```

Claude Code reads project configuration from `.mcp.json`, and Cursor reads `.cursor/mcp.json`. In Windsurf or Claude Desktop, use the same entry in the client's MCP server configuration. [Claude Code configuration](https://code.claude.com/docs/en/mcp) · [Cursor configuration](https://cursor.com/docs/context/mcp)

## Run from source

To use a checkout immediately, run these commands from the repository root.

```sh
npm ci --prefix mcp
npm run build --prefix mcp
node mcp/dist/index.js
```

The last command waits for MCP messages on stdin. For a client to launch that build, set `command` to `node` and `args` to the absolute path of the compiled entry point.

```json
{
  "mcpServers": {
    "picksignals": {
      "command": "node",
      "args": ["/absolute/path/to/open-gpu-pricing/mcp/dist/index.js"]
    }
  }
}
```

## Tools

| Tool | Example arguments | Result |
| --- | --- | --- |
| `get_gpu_prices` | `{"gpu":"rtx","min_vram_gb":24,"max_price_per_hour":1,"limit":5}` | One daily minimum per matching GPU, sorted by price. The optional `provider` filter selects that seller’s daily rate. `limit` defaults to 15. |
| `compare_gpu_providers` | `{"gpu":"h100","providers":["vast-ai","runpod"]}` | Each selected provider’s rate and its dollar and percentage premium over the cheapest observed rate across all providers. Omit `providers` to include all tracked providers. A `null` rate means no quote was recorded. |
| `get_gpu_price_history` | `{"gpu":"a100","days":30}` | One minimum per observed UTC day, plus the period minimum, maximum, latest price and percentage change. The window ends on the latest date in the archive and defaults to 14 calendar days (maximum 90). |

GPU names and live-page slugs match regardless of case, spaces or hyphens. Price searches also accept a substring. The archive labels the 80 GB A100 as `A100 80GB` and its live page uses `/gpu/a100`. Provider filters accept the display name, dataset name or directory slug.

The dataset records VRAM for the configuration that supplied the model’s overall daily low. Another provider’s minimum can have a different configuration, so its `vram_gb` is `null` when unreported. A VRAM filter includes only quotes with qualifying reported memory. Historical gaps stay empty. `change_pct` compares the first and last observations in the window and is `null` for fewer than two observed days.

## Sources and offline use

The server reads the [published daily JSON](https://raw.githubusercontent.com/luhayes/open-gpu-pricing/main/data/latest-daily-min.json) for prices and comparisons, and the [historical CSV](https://raw.githubusercontent.com/luhayes/open-gpu-pricing/main/data/history/daily-min-history.csv) for history. Each file is fetched on demand, validated and cached in memory for 15 minutes. The network timeout is five seconds.

`data_origin` is `github` after a successful read. If GitHub is unavailable, the server uses the package copy (`bundled`) or a newer validated download still in memory (`last_known_good`). Use the returned `snapshot_date` when citing a rate. A local build takes its bundled files from the checkout’s `data/` directory.

Run `npm test --prefix mcp` from the repository root to check the tools, offline loading and a real client/server stdio exchange. The server code uses the MIT License. Bundled pricing data uses CC BY 4.0 with attribution to PickSignals.ai. [Source](https://picksignals.ai) · [License terms](https://github.com/luhayes/open-gpu-pricing/blob/main/LICENSE)
