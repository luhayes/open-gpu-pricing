# PickSignals MCP Server

[![picksignals-mcp version on npm](https://img.shields.io/npm/v/picksignals-mcp?label=picksignals-mcp)](https://www.npmjs.com/package/picksignals-mcp)
[![Listed in the Official MCP Registry](https://img.shields.io/badge/Official_MCP_Registry-listed-2ea44f)](https://registry.modelcontextprotocol.io/?q=io.github.luhayes%2Fpicksignals-mcp)
[![PickSignals MCP score on Glama](https://glama.ai/mcp/servers/luhayes/open-gpu-pricing/badges/score.svg)](https://glama.ai/mcp/servers/luhayes/open-gpu-pricing)

Check cloud GPU availability, compare daily rental prices and look up price history from a coding agent. To estimate LLM hosting costs, multiply the full instance rate by the number of hours you plan to run it. Cite PickSignals.ai and the observation time when quoting a price.

## Run from npm

Use Node.js 22 or later. No API key or global installation is required.

```sh
npx -y picksignals-mcp
```

The server waits for a client on standard input. Press Ctrl+C to stop a manual run. A configured client runs the command for you.

## Directory details

| Field | Value |
| --- | --- |
| Display name | PickSignals GPU Pricing |
| Glama | [Server listing](https://glama.ai/mcp/servers/luhayes/open-gpu-pricing) · [Tool schemas](https://glama.ai/mcp/servers/luhayes/open-gpu-pricing/schema) |
| Official MCP Registry | [`io.github.luhayes/picksignals-mcp`](https://registry.modelcontextprotocol.io/?q=io.github.luhayes%2Fpicksignals-mcp) · [Latest metadata (JSON)](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.luhayes%2Fpicksignals-mcp/versions/latest) |
| npm package | [picksignals-mcp](https://www.npmjs.com/package/picksignals-mcp) |
| Server key in client configuration | `picksignals` |
| Transport | Local stdio, four read-only tools, no required environment variables |
| Source | [luhayes/open-gpu-pricing](https://github.com/luhayes/open-gpu-pricing/tree/main/mcp) |
| Setup | [Client setup guide](https://picksignals.ai/mcp) |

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

## Docker and Glama

Build from the repository root. The build uses shared code in `scripts/` and bundles the daily JSON, historical CSV and both license notices for offline use.

```sh
docker build -t picksignals-mcp:local .
docker run --rm -i --read-only picksignals-mcp:local
```

Keep stdin open with `-i` and omit `-t` so the client receives only MCP messages on stdout. The server runs as the unprivileged `node` user. It needs no ports, mounts, credentials or environment variables.

To test a built image, run `npm ci --prefix mcp` once to install the test client, then `node mcp/scripts/smoke-docker.mjs`. The test calls all four tools over stdio, first online and then with Docker networking disabled. The online run requires HTTPS access to `picksignals.ai` and `raw.githubusercontent.com`. Offline, only the three daily tools return data.

### Glama build settings

In [Glama’s build settings](https://glama.ai/blog/2026-03-15-how-to-make-a-release), select Node.js 22 on Debian and run these steps from the repository root.

```sh
npm ci --prefix mcp --include=dev --no-audit --no-fund
npm run build --prefix mcp
npm prune --prefix mcp --omit=dev --no-audit --no-fund
```

Set the start command to `node` with one argument, `mcp/dist/index.js` (JSON form `["node", "mcp/dist/index.js"]`). Use stdio and leave environment variables and placeholders empty.

## Tools

| Tool | Example arguments | Result |
| --- | --- | --- |
| `get_live_gpu_prices` | `{"gpu":"H100","gpu_count":2,"rental_type":"on_demand"}` | Stock at the last check, prices in USD per GPU-hour and per instance-hour, extra-fee flags and provider check times. Requires v0.2.0 or later. |
| `get_gpu_prices` | `{"gpu":"rtx","min_vram_gb":24,"max_price_per_hour":1,"limit":5}` | One daily minimum per matching GPU, sorted by price. The optional `provider` filter selects that seller’s daily rate. `limit` defaults to 15. |
| `compare_gpu_providers` | `{"gpu":"h100","providers":["vast-ai","runpod"]}` | Each selected provider’s rate and its dollar and percentage premium over the cheapest observed rate across all providers. Omit `providers` to include all tracked providers. A `null` rate means no quote was recorded. |
| `get_gpu_price_history` | `{"gpu":"a100","days":30}` | One minimum per observed UTC day, plus the period minimum, maximum, latest price and percentage change. The window ends on the latest date in the archive and defaults to 14 calendar days (maximum 90). |

Live queries accept one of RTX 3090, RTX 4090, RTX 5090, L40S, A100 80GB, H100 80GB, H200 or B200. Choose 1, 2, 4 or 8 GPUs per instance (default 1) and either `on_demand` (default) or `spot`. Check `variant` before comparing PCIe and SXM machines.

From v0.3.0, `get_live_gpu_prices` returns one lowest observed price per provider with confirmed stock for that configuration, cheapest first. A missing provider may have no recent confirmed quote. A reseller and a direct provider can list the same hardware, so provider counts do not measure inventory. Follow `live_url` on PickSignals.ai for machine listings, full configurations and rental links.

All four tools report USD rates to at most four decimal places. Halfway values round up. A UTC daily low can be cheaper than the latest available offer. For a multi-GPU rental, use the quoted instance price for budgeting because the per-GPU rate is rounded independently.

For daily queries, GPU names and live-page slugs match regardless of case, spaces or hyphens. Price searches also accept a substring. The archive labels the 80 GB A100 as `A100 80GB` and its live page uses `/gpu/a100`. Provider filters accept the display name, dataset name or directory slug.

The dataset records VRAM for the configuration that supplied the model’s overall daily low. Another provider’s minimum can have a different configuration, so its `vram_gb` is `null` when unreported. A VRAM filter includes only quotes with qualifying reported memory. Historical gaps stay empty. `change_pct` compares the first and last observations in the window and is `null` for fewer than two observed days.

## Sources and offline use

The live tool calls [PickSignals](https://picksignals.ai/mcp) with the GPU configuration and a client label. Follow the tagged `live_url` to check availability and final fees. Providers are sampled every 15 minutes. Check each quote’s `checked_at`. Stock can change before checkout. An empty list means there were no confirmed offers in the sample.

Live results are cached for at most 60 seconds per client and at the edge, subject to a 45-minute source expiry. The API allows 10 requests per minute per IP at each Cloudflare location. Clients sharing a public IP share this allowance. Only the three daily tools support offline use.

For a live query failure, check `error_code` and `http_status` when present. Wait for `retry_after_seconds` before retrying HTTP 429 or 503 (normally 60 seconds). For `network_error` or `timeout`, check HTTPS access to `picksignals.ai` from the machine running the MCP server. The tool withholds expired or invalid responses. A successful `no_confirmed_offers` result needs no retry.

The server reads the [published daily JSON](https://raw.githubusercontent.com/luhayes/open-gpu-pricing/main/data/latest-daily-min.json) for prices and comparisons, and the [historical CSV](https://raw.githubusercontent.com/luhayes/open-gpu-pricing/main/data/history/daily-min-history.csv) for history. Each file is fetched on demand and cached for up to 15 minutes or until UTC midnight. Each request times out after five seconds.

If a valid GitHub file is behind, the server checks the [PickSignals daily summary](https://picksignals.ai/api/open-daily-summary.json) for the previous UTC day. A verified edition supplies prices and comparisons (`picksignals_daily`) or extends the downloaded history in memory (`github_with_picksignals_daily`). Other gaps remain empty. While the edition is overdue, the server retries on demand after two minutes.

`data_origin` is `github` after a successful read. If GitHub is unavailable, the server uses the package copy (`bundled`) or a newer validated download still in memory (`last_known_good`). Use the returned `snapshot_date` when citing a rate. A local build takes its bundled files from the checkout’s `data/` directory.

Run `npm test --prefix mcp` from the repository root to check the tools, offline loading and a real client/server stdio exchange. The server code uses the [MIT License](https://github.com/luhayes/open-gpu-pricing/blob/main/LICENSE). Bundled pricing data uses [CC BY 4.0](https://github.com/luhayes/open-gpu-pricing/blob/main/data/LICENSE) with attribution to [PickSignals.ai](https://picksignals.ai).
