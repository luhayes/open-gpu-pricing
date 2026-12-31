# Open Cloud GPU Pricing Dataset

[![picksignals-mcp version on npm](https://img.shields.io/npm/v/picksignals-mcp?label=picksignals-mcp)](https://www.npmjs.com/package/picksignals-mcp)
[![Listed in the Official MCP Registry](https://img.shields.io/badge/Official_MCP_Registry-listed-2ea44f)](https://registry.modelcontextprotocol.io/?q=io.github.luhayes%2Fpicksignals-mcp)
[![PickSignals MCP score on Glama](https://glama.ai/mcp/servers/luhayes/open-gpu-pricing/badges/score.svg)](https://glama.ai/mcp/servers/luhayes/open-gpu-pricing)

[Install the MCP server](#picksignals-mcp-server) · [PickSignals setup guide](https://picksignals.ai/mcp)

> This dataset updates daily for benchmarks and research. [PickSignals.ai](https://picksignals.ai) checks live availability every 15 minutes and provides 7-day price trends and price-drop email alerts.

<!-- LAST_UPDATED --> Latest UTC snapshot: 2026-12-30 · 4,253 eligible offers in the latest sample

## GPU price trends

![Daily minimum USD per GPU-hour for H100, A100 80GB and RTX 4090](charts/gpu-trends.svg)

Each point is the lowest price across reporting providers for that GPU and UTC day. The window covers up to 30 calendar days through the latest archived date. Gaps mark days without an observation. [Download the historical CSV](data/history/daily-min-history.csv)

## Daily GPU prices

Prices are in USD per GPU-hour, rounded to four decimal places at most. Halfway values round up. The minimum is the lowest qualifying rate seen during the UTC day. The median includes each eligible offer once per observation, so a price that stays available longer contributes more samples. **Live Offers** opens the current listings, which may have changed since the daily low.

<!-- START:GPU_TABLE -->
| GPU | VRAM | Lowest $/hr | Median $/hr | Cheapest Provider | Live Offers |
| --- | ---: | ---: | ---: | --- | --- |
| RTX 3090 | 24 GB | $0.0833 | $0.1667 | [Clore.ai](https://picksignals.ai/providers/clore) | [Live offers](https://picksignals.ai/gpu/rtx-3090#rental-offers) |
| RTX 4090 | 24 GB | $0.1813 | $0.4063 | [Clore.ai](https://picksignals.ai/providers/clore) | [Live offers](https://picksignals.ai/gpu/rtx-4090#rental-offers) |
| RTX 5090 | 32 GB | $0.1693 | $0.5787 | [Clore.ai](https://picksignals.ai/providers/clore) | [Live offers](https://picksignals.ai/gpu/rtx-5090#rental-offers) |
| L40S | 48 GB | $0.5748 | $1.5323 | [Vast.ai](https://picksignals.ai/providers/vast-ai) | [Live offers](https://picksignals.ai/gpu/l40s#rental-offers) |
| A100 80GB | 80 GB | $0.50 | $1.4667 | [Lium](https://picksignals.ai/providers/lium) | [Live offers](https://picksignals.ai/gpu/a100#rental-offers) |
| H100 | 80 GB | $1.00 | $3.20 | [Clore.ai](https://picksignals.ai/providers/clore) | [Live offers](https://picksignals.ai/gpu/h100#rental-offers) |
| H200 | 141 GB | $1.365 | $4.12 | [Spheron](https://picksignals.ai/providers/spheron) | [Live offers](https://picksignals.ai/gpu/h200#rental-offers) |
| B200 | 192 GB | $4.00 | $8.99 | [Lium](https://picksignals.ai/providers/lium) | [Live offers](https://picksignals.ai/gpu/b200#rental-offers) |
<!-- END:GPU_TABLE -->

*VRAM shows nominal memory per card, and PickSignals filters implausible peer-to-peer hardware reports and price outliers before calculating daily rates.*

## GPU cloud provider reference

The GPU column shows which of [H100](https://picksignals.ai/gpu/h100), [H200](https://picksignals.ai/gpu/h200), [B200](https://picksignals.ai/gpu/b200) and [RTX 5090](https://picksignals.ai/gpu/rtx-5090) had a price in the latest snapshot. A dash means none of those four had a qualifying quote. Spot terms describe each platform. The CSV combines the rental types tracked for each provider into one daily low. [Pricing methodology](https://picksignals.ai/methodology)

<!-- START:PROVIDER_TABLE -->
| Provider | Billing | Spot support and coverage | Example workload | Selected GPUs quoted | Compare with |
| --- | --- | --- | --- | --- | --- |
| [Vast.ai](https://picksignals.ai/providers/vast-ai) | Host-set on-demand rates | [Interruptible bids](https://vast.ai/article/Rental-Types), on-demand sampled | Batch inference on independent hosts | H100, H200, B200, RTX 5090 | [RunPod](https://picksignals.ai/compare/runpod-vs-vast-ai) |
| [RunPod](https://picksignals.ai/providers/runpod) | Community or Secure Cloud Pods | Check the selected Pod tier. [On-demand rates](https://docs.runpod.io/pods/pricing) sampled. | Containerized inference and notebooks | H100, H200, B200, RTX 5090 | [Vast.ai](https://picksignals.ai/compare/runpod-vs-vast-ai) |
| [Novita AI](https://picksignals.ai/providers/novita) | GPU instances, storage billed separately | [Spot instances](https://blogs.novita.ai/novita-ai-spot-instances/), on-demand sampled | Deploy an inference service on a GPU instance | — | [RunPod](https://picksignals.ai/compare/runpod-vs-novita) |
| [Spheron](https://picksignals.ai/providers/spheron) | Dedicated, Spot and Cluster instances | [Spot by configuration](https://www.spheron.network/features/on-demand-instances/) | Compare regions across underlying clouds | H100, H200, B200, RTX 5090 | [RunPod](https://picksignals.ai/compare/runpod-vs-spheron) |
| [Verda](https://picksignals.ai/providers/verda) | On-demand and Spot VMs, storage extra | [Spot VMs](https://docs.verda.com/instances/create-an-instance/) | Training with checkpoints on Spot VMs | — | [RunPod](https://picksignals.ai/compare/runpod-vs-verda) |
| [Lium](https://picksignals.ai/providers/lium) | Secure or Spot GPU pods | [Spot on participating nodes](https://lium.io/pricing) | Resumable jobs on independent nodes | H100, H200, B200, RTX 5090 | [Vast.ai](https://picksignals.ai/compare/vast-ai-vs-lium) |
| [Thunder Compute](https://picksignals.ai/providers/thunder) | GPU instances with base CPU and disk | [Non-preemptible instances](https://www.thundercompute.com/pricing) | Long-running training sessions | H100 | [RunPod](https://picksignals.ai/compare/runpod-vs-thunder) |
| [Clore.ai](https://picksignals.ai/providers/clore) | USD-Blockchain host-day rate divided by 24, fees extra | [Spot orders](https://docs.clore.ai/help/faq), on-demand sampled | Price-sensitive jobs on consumer GPUs | H100, RTX 5090 | [Vast.ai](https://picksignals.ai/compare/vast-ai-vs-clore) |
| [Shadeform](https://picksignals.ai/providers/shadeform) | Whole-instance rates through one reseller | [Varies by cloud and region](https://docs.shadeform.ai/api-reference/instances/instances-types), on-demand sampled | Compare multi-cloud training capacity | H100, H200, B200, RTX 5090 | [RunPod](https://picksignals.ai/compare/runpod-vs-shadeform) |
<!-- END:PROVIDER_TABLE -->

## AI model guides

Each estimate covers a **whole instance** at the indicated precision or memory tier. Multi-GPU rentals require the full configuration. Spot capacity can be interrupted, and providers may charge additional fees. Older editions may lack these labels. If no qualifying rental was recorded, the model is omitted.

<!-- START:MODEL_TABLE -->
| Model | Min VRAM | GPU configuration | Est. $/instance·hr | Guide |
| --- | ---: | --- | ---: | --- |
| DeepSeek-R1-Distill-Llama-70B · Q4 | 55 GB | A40 · multi-GPU · fees extra | $0.3125 | [Guide](https://picksignals.ai/run/deepseek-r1-70b) |
| DeepSeek-R1 671B · Q4 | 492 GB | RTX PRO 6000 Blackwell Max-Q Workstation Edition · multi-GPU · fees extra | $3.0303 | [Guide](https://picksignals.ai/run/deepseek-r1-671b) |
| DeepSeek-V3 · Q4 | 492 GB | RTX PRO 6000 Blackwell Max-Q Workstation Edition · multi-GPU · fees extra | $3.0303 | [Guide](https://picksignals.ai/run/deepseek-v3) |
| Qwen4-35B-A3B · Q4 | 45 GB | RTX 3090 · multi-GPU · fees extra | $0.1944 | [Guide](https://picksignals.ai/run/qwen4-35b-a3b) |
| Qwen3.8-27B · Q4 | 25 GB | RTX 3090 · multi-GPU · fees extra | $0.1944 | [Guide](https://picksignals.ai/run/qwen3-8-27b) |
| Qwen3.5-9B · Q4 | 9 GB | A16 · single GPU | $0.0281 | [Guide](https://picksignals.ai/run/qwen3-5-9b) |
| Qwen2.5 72B Instruct · Q4 | 56 GB | A40 · multi-GPU · fees extra | $0.3125 | [Guide](https://picksignals.ai/run/qwen-2-5-72b) |
| Qwen2.5-Coder 32B Instruct · Q4 | 28 GB | RTX 3090 · multi-GPU · fees extra | $0.1944 | [Guide](https://picksignals.ai/run/qwen-2-5-coder-32b) |
| Qwen3 32B · Q4 | 28 GB | RTX 3090 · multi-GPU · fees extra | $0.1944 | [Guide](https://picksignals.ai/run/qwen-3-32b) |
| Llama 3.3 70B Instruct · Q4 | 55 GB | A40 · multi-GPU · fees extra | $0.3125 | [Guide](https://picksignals.ai/run/llama-3-3-70b) |
| Llama 3.1 8B Instruct · Q4 | 8 GB | RTX 3070 · single GPU · fees extra | $0.0271 | [Guide](https://picksignals.ai/run/llama-3-1-8b) |
| Llama 3.1 405B Instruct · Q4 | 300 GB | RTX PRO 6000 Blackwell Max-Q Workstation Edition · multi-GPU · fees extra | $1.5152 | [Guide](https://picksignals.ai/run/llama-3-1-405b) |
| Mistral Large 2 · Q4 | 97 GB | A100 PCIE · multi-GPU · fees extra | $0.6925 | [Guide](https://picksignals.ai/run/mistral-large-2) |
| Gemma 3 27B IT · Q4 | 24 GB | RTX 3090 · single GPU · fees extra | $0.0833 | [Guide](https://picksignals.ai/run/gemma-3-27b) |
| Gemma 4 26B A4B IT · Q4 | 23 GB | A16 · multi-GPU | $0.0548 | [Guide](https://picksignals.ai/run/gemma-4-26b-a4b-it) |
| FLUX.1 \[dev\] · MIN | 16 GB | RTX 5060 Ti · single GPU · fees extra | $0.0625 | [Guide](https://picksignals.ai/run/flux-1-dev) |
| SDXL in ComfyUI · MIN | 8 GB | RTX 3070 · single GPU · fees extra | $0.0271 | [Guide](https://picksignals.ai/run/sdxl-comfyui) |
| Wan2.1 T2V-14B · MIN | 16 GB | RTX 5060 Ti · single GPU · fees extra | $0.0625 | [Guide](https://picksignals.ai/run/wan-2-1-14b) |
| HunyuanVideo · MIN | 45 GB | A6000 · single GPU · fees extra | $0.2292 | [Guide](https://picksignals.ai/run/hunyuan-video) |
| FLUX.2 \[dev\] · MIN | 24 GB | RTX 3090 · single GPU · fees extra | $0.0833 | [Guide](https://picksignals.ai/run/flux-2-dev) |
| Qwen-Image 2.1 · MIN | 12 GB | A16 · single GPU | $0.0281 | [Guide](https://picksignals.ai/run/qwen-image-2-1) |
| Z-Image-Turbo · MIN | 8 GB | RTX 3070 · single GPU · fees extra | $0.0271 | [Guide](https://picksignals.ai/run/z-image-turbo) |
| MiniMax H3 · MIN | 24 GB | RTX 3090 · single GPU · fees extra | $0.0833 | [Guide](https://picksignals.ai/run/minimax-h3) |
| Wan2.2 T2V-A14B · MIN | 24 GB | RTX 3090 · single GPU · fees extra | $0.0833 | [Guide](https://picksignals.ai/run/wan-2-2-a14b) |
| LTX-2.5 · MIN | 32 GB | A100 SXM4 · single GPU · fees extra | $0.2083 | [Guide](https://picksignals.ai/run/ltx-2-5) |
| HunyuanVideo 1.5 · MIN | 14 GB | A16 · single GPU | $0.0281 | [Guide](https://picksignals.ai/run/hunyuan-video-1-5) |
<!-- END:MODEL_TABLE -->

## Data files

| File | Contents |
| --- | --- |
| [Latest JSON](data/latest-daily-min.json) | Daily GPU minima and medians, provider prices, model estimates and the latest eligible offer count. |
| [Latest CSV](data/latest-daily-min.csv) | One row per GPU and provider for the latest published UTC day. |
| [Historical CSV](data/history/daily-min-history.csv) | All collected dates with columns `date,gpu,provider,min_usd_hr`. |

GitHub Actions checks the [public summary](https://picksignals.ai/api/open-daily-summary.json) for the previous UTC day at 00:37, 04:37, 10:37 and 16:37 UTC. GitHub can delay scheduled runs. Each attempt checks the snapshot date and only commits changed files. A corrected price replaces the row with the same date, GPU and provider. A stale or invalid latest edition leaves the previous files in place.

The updater checks the last seven closed UTC days for gaps. It recovers missing provider prices from verified daily editions when available. If an archive is unavailable, the current edition can still publish. The workflow flags the gap and retries on its next run.

**Historical coverage.** Older CSV rows contain only provider minima. We removed rates below the per-GPU price floors and left gaps where no qualifying price survived. The December 23, 2026 edition combines validated daily provider lows with medians, model estimates and an offer count from the archived 14:30 UTC sample. On December 24, coverage of medians and model estimates begins with the first collection after the upgrade.

<a name="picksignals-mcp-server-claude-code--cursor"></a>

## PickSignals MCP Server

Run [picksignals-mcp](https://www.npmjs.com/package/picksignals-mcp) from npm with Node.js 22 or later. No API key or global installation is required.

```sh
npx -y picksignals-mcp
```

The read-only server waits for MCP messages on standard input. Press Ctrl+C to stop a manual run. If you configure a client below, it starts the server for you.

Ask “Which providers had two H100s on demand at the last check?” to compare the lowest confirmed rate from each matching provider. Each quote includes its check time and full instance price. Open the returned PickSignals link for individual machines and detailed specs. The three daily tools let you filter by GPU memory, compare providers and track historical lows.

### Codex

With the [Codex CLI](https://developers.openai.com/codex/mcp/) installed, run this once in your terminal.

```sh
codex mcp add picksignals -- npx -y picksignals-mcp
```

Run `codex mcp list` to check that `picksignals` is enabled. Codex saves the entry in `~/.codex/config.toml` and starts the server for you.

### Cursor, Claude Code, Claude Desktop and Windsurf

Add the following JSON to your client configuration. If you already have `mcpServers`, add only the `picksignals` entry.

```json
{
  "mcpServers": {
    "picksignals": { "command": "npx", "args": ["-y", "picksignals-mcp"] }
  }
}
```

Try asking “How has the daily low for an H100 changed over the last 14 days?”

[Client setup guide](https://picksignals.ai/mcp) · [Tools and offline behavior](mcp/README.md) · [Official MCP Registry](https://registry.modelcontextprotocol.io/?q=io.github.luhayes%2Fpicksignals-mcp) · [Registry manifest](mcp/server.json)

## Usage

Two standalone Python 3 examples read the published files from GitHub Raw. From a checkout, run either command.

```sh
python3 examples/cheapest_by_vram.py --vram 48
python3 examples/training_cost.py --gpu H100 --hours 100
```

- [Find the three cheapest qualifying models](examples/cheapest_by_vram.py). `--vram` is a minimum in GB **per GPU**. Each result uses the provider and price recorded for the model's daily low. The script joins the CSV to the same edition's JSON, which supplies VRAM for that configuration.
- [Estimate training cost by provider](examples/training_cost.py). The example multiplies the selected GPU's daily rate by the requested hours for **one GPU**. A missing rate displays as `No daily quote`. Storage, network traffic, fees and changes in availability can affect the actual bill.

Read the historical CSV with pandas:

```python
import pandas as pd
url = "https://raw.githubusercontent.com/luhayes/open-gpu-pricing/main/data/history/daily-min-history.csv"
prices = pd.read_csv(url, parse_dates=["date"])
```

Download the same file with curl:

```sh
curl -fL --retry 2 \
  https://raw.githubusercontent.com/luhayes/open-gpu-pricing/main/data/history/daily-min-history.csv \
  -o daily-min-history.csv
```

To run the updater locally, use Node.js 22 or later. Run `npm test` to check the updater and `npm run update -- --daily` to run the scheduled date checks and gap recovery. To replay one historical correction, set `SUMMARY_URL` to a verified edition and run `npm run update` without the flag. Both commands use only Node.js built-ins.

## Citation & license

Credit [PickSignals.ai](https://picksignals.ai) when reusing the data, link to [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and identify any changes you made. Include the UTC snapshot date so readers can reproduce your results.

Suggested citation: **PickSignals.ai, Open Cloud GPU Pricing Dataset, UTC snapshot YYYY-MM-DD.** [Source](https://picksignals.ai) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

The data, generated pricing tables and trend chart use [CC BY 4.0](data/LICENSE). The scripts, examples, workflow and MCP server code use the [MIT License](LICENSE).
