# Open Cloud GPU Pricing Dataset

> This dataset updates daily for benchmarks and research. [PickSignals.ai](https://picksignals.ai) checks live availability every 15 minutes and provides 7-day price trends and price-drop email alerts.

<!-- LAST_UPDATED --> Latest UTC snapshot: 2026-12-23 · 3,492 eligible offers in the latest sample

## GPU price trends

![Daily minimum USD per GPU-hour for H100, A100 80GB and RTX 4090](charts/gpu-trends.svg)

Each point is the lowest price across reporting providers for that GPU and UTC day. The window covers up to 30 calendar days through the latest archived date. Gaps mark days without an observation. [Download the historical CSV](data/history/daily-min-history.csv)

## Daily GPU prices

Prices are in USD per GPU-hour. The minimum is the lowest qualifying rate seen during the UTC day. The median includes each eligible offer once per observation, so a price that stays available longer contributes more samples. **Live Offers** opens the current listings.

<!-- START:GPU_TABLE -->
| GPU | VRAM | Lowest $/hr | Median $/hr | Cheapest Provider | Live Offers |
| --- | ---: | ---: | ---: | --- | --- |
| RTX 3090 | 24 GB | $0.0833 | $0.2083 | [Clore.ai](https://picksignals.ai/providers/clore) | [Live offers](https://picksignals.ai/gpu/rtx-3090#rental-offers) |
| RTX 4090 | 24 GB | $0.1833 | $0.42 | [Clore.ai](https://picksignals.ai/providers/clore) | [Live offers](https://picksignals.ai/gpu/rtx-4090#rental-offers) |
| RTX 5090 | 32 GB | $0.25 | $0.60 | [Clore.ai](https://picksignals.ai/providers/clore) | [Live offers](https://picksignals.ai/gpu/rtx-5090#rental-offers) |
| L40S | 48 GB | $0.46 | $1.50 | [Lium](https://picksignals.ai/providers/lium) | [Live offers](https://picksignals.ai/gpu/l40s#rental-offers) |
| A100 80GB | 80 GB | $0.50 | $1.512 | [Lium](https://picksignals.ai/providers/lium) | [Live offers](https://picksignals.ai/gpu/a100#rental-offers) |
| H100 | 80 GB | $1.25 | $2.8971 | [Clore.ai](https://picksignals.ai/providers/clore) | [Live offers](https://picksignals.ai/gpu/h100#rental-offers) |
| H200 | 141 GB | $1.365 | $4.10 | [Spheron](https://picksignals.ai/providers/spheron) | [Live offers](https://picksignals.ai/gpu/h200#rental-offers) |
| B200 | 192 GB | $4.7922 | $8.44 | [Spheron](https://picksignals.ai/providers/spheron) | [Live offers](https://picksignals.ai/gpu/b200#rental-offers) |
<!-- END:GPU_TABLE -->

*VRAM shows nominal memory per card, and PickSignals filters implausible peer-to-peer hardware reports and price outliers before calculating daily rates.*

## GPU cloud provider reference

The GPU column shows which of [H100](https://picksignals.ai/gpu/h100), [H200](https://picksignals.ai/gpu/h200), [B200](https://picksignals.ai/gpu/b200) and [RTX 5090](https://picksignals.ai/gpu/rtx-5090) had a price in the latest snapshot. A dash means none of those four had a qualifying quote. Spot terms describe each platform. The CSV combines the rental types tracked for each provider into one daily low. [Pricing methodology](https://picksignals.ai/methodology)

<!-- START:PROVIDER_TABLE -->
| Provider | Billing | Spot support and coverage | Example workload | Selected GPUs quoted | Compare with |
| --- | --- | --- | --- | --- | --- |
| [Vast.ai](https://picksignals.ai/providers/vast-ai) | Host-set on-demand rates | [Interruptible bids](https://vast.ai/article/Rental-Types), on-demand sampled | Batch inference on independent hosts | H100, H200, RTX 5090 | [RunPod](https://picksignals.ai/compare/runpod-vs-vast-ai) |
| [RunPod](https://picksignals.ai/providers/runpod) | Community or Secure Cloud Pods | Check the selected Pod tier. [On-demand rates](https://docs.runpod.io/pods/pricing) sampled. | Containerized inference and notebooks | H100, H200, B200, RTX 5090 | [Vast.ai](https://picksignals.ai/compare/runpod-vs-vast-ai) |
| [Novita AI](https://picksignals.ai/providers/novita) | GPU instances, storage billed separately | [Spot instances](https://blogs.novita.ai/novita-ai-spot-instances/), on-demand sampled | Deploy an inference service on a GPU instance | — | [RunPod](https://picksignals.ai/compare/runpod-vs-novita) |
| [Spheron](https://picksignals.ai/providers/spheron) | Dedicated, Spot and Cluster instances | [Spot by configuration](https://www.spheron.network/features/on-demand-instances/) | Compare regions across underlying clouds | H100, H200, B200 | [RunPod](https://picksignals.ai/compare/runpod-vs-spheron) |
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
| DeepSeek-R1 671B · Q4 | 492 GB | A100 SXM4 · multi-GPU | $10.00 | [Guide](https://picksignals.ai/run/deepseek-r1-671b) |
| DeepSeek-V3 · Q4 | 492 GB | A100 SXM4 · multi-GPU | $10.00 | [Guide](https://picksignals.ai/run/deepseek-v3) |
| Qwen3.5-9B · Q4 | 9 GB | RTX 3060 · single GPU | $0.0365 | [Guide](https://picksignals.ai/run/qwen3-5-9b) |
| Llama 3.1 405B Instruct · Q4 | 300 GB | A100 PCIE · multi-GPU | $4.2701 | [Guide](https://picksignals.ai/run/llama-3-1-405b) |
| FLUX.1 \[dev\] · MIN | 16 GB | RTX A4000 · single GPU | $0.0604 | [Guide](https://picksignals.ai/run/flux-1-dev) |
| Wan2.1 T2V-14B · MIN | 16 GB | RTX A4000 · single GPU | $0.0604 | [Guide](https://picksignals.ai/run/wan-2-1-14b) |
| HunyuanVideo · MIN | 45 GB | L40 · single GPU | $0.33 | [Guide](https://picksignals.ai/run/hunyuan-video) |
| Qwen-Image 2.1 · MIN | 12 GB | RTX 3060 · single GPU | $0.0365 | [Guide](https://picksignals.ai/run/qwen-image-2-1) |
<!-- END:MODEL_TABLE -->

## Data files

| File | Contents |
| --- | --- |
| [Latest JSON](data/latest-daily-min.json) | Daily GPU minima and medians, provider prices, model estimates and the latest eligible offer count. |
| [Latest CSV](data/latest-daily-min.csv) | One row per GPU and provider for the latest published UTC day. |
| [Historical CSV](data/history/daily-min-history.csv) | All collected dates with columns `date,gpu,provider,min_usd_hr`. |

GitHub Actions checks the [public summary](https://picksignals.ai/api/open-daily-summary.json) daily at 03:00 UTC. A successful update adds rows for a new date. A corrected price replaces the row with the same date, GPU and provider. An unavailable or invalid summary leaves the previous files in place.

**Historical coverage.** Older CSV rows contain only provider minima. We removed rates below the per-GPU price floors and left gaps where no qualifying price survived. The December 23, 2026 edition combines validated daily provider lows with medians, model estimates and an offer count from the archived 14:30 UTC sample. On December 24, coverage of medians and model estimates begins with the first collection after the upgrade.

## PickSignals MCP Server (Claude Code / Cursor)

Ask your agent for the cheapest GPU with the memory you need, compare H100 rates by provider, or look up a GPU’s daily price history. The read-only server returns dated USD-per-GPU-hour prices and links to live stock on PickSignals.ai.

After npm publication, add this to your client’s MCP configuration (Node.js 22+).

```json
{
  "mcpServers": {
    "picksignals": { "command": "npx", "args": ["-y", "picksignals-mcp"] }
  }
}
```

To use the server from a checkout, build it with `npm ci --prefix mcp && npm run build --prefix mcp` and launch `node mcp/dist/index.js`. [Configuration, tools and offline behavior](mcp/README.md)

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

To run the updater locally, use Node.js 22 or later. Run `npm test` to check the updater and `npm run update` to fetch the latest edition. Both commands use only Node.js built-ins. Set `SUMMARY_URL` to test against another endpoint serving the same public schema.

## Citation & license

Credit [PickSignals.ai](https://picksignals.ai) when reusing the data, link to [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and identify any changes you made. Include the UTC snapshot date so readers can reproduce your results.

Suggested citation: **PickSignals.ai, Open Cloud GPU Pricing Dataset, UTC snapshot YYYY-MM-DD.** [Source](https://picksignals.ai) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

The data, generated pricing tables and trend chart use CC BY 4.0. The scripts, examples, workflow and MCP server code use the MIT License. [License terms](LICENSE)
