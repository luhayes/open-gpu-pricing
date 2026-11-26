# Open Cloud GPU Pricing Dataset

> Note: This repository publishes a daily summary snapshot (updated once every 24 hours) for benchmarks, blogs, and research. For live 15-minute availability (2,300+ exact offers), 7-day price trends, and price-drop email alerts, visit [PickSignals.ai](https://picksignals.ai).

<!-- LAST_UPDATED --> Latest UTC snapshot: awaiting the first published day.

## Daily GPU prices

Each row gives the lowest observed USD price for one GPU-hour during the snapshot day. VRAM is per GPU. The provider link describes the platform, and **Live Offers** opens the current listings for that GPU.

<!-- START:GPU_TABLE -->
| GPU | VRAM | Lowest $/hr | Cheapest Provider | Live Offers |
| --- | ---: | ---: | --- | --- |
<!-- END:GPU_TABLE -->

## AI model guides

Each estimate is the hourly price of the cheapest **whole instance** that met the model's memory and hardware requirements during the same day. The GPU column identifies the card in that instance. Follow the guide for precision settings and multi-GPU requirements.

<!-- START:MODEL_TABLE -->
| Model | Min VRAM | Cheapest GPU | Est. $/hr | Guide |
| --- | ---: | --- | ---: | --- |
<!-- END:MODEL_TABLE -->

## Data files

| File | Contents |
| --- | --- |
| [Latest JSON](data/latest-daily-min.json) | Public daily GPU minima, provider breakdown and model guide estimates. |
| [Latest CSV](data/latest-daily-min.csv) | One row per GPU and provider for the latest published UTC day. |
| [Historical CSV](data/history/daily-min-history.csv) | All collected dates with columns `date,gpu,provider,min_usd_hr». |

GitHub Actions checks the [public summary](https://picksignals.ai/api/open-daily-summary.json) daily at 03:00 UTC. A successful update adds rows for a new date. A corrected price replaces the row with the same date, GPU and provider. An unavailable or invalid summary leaves the previous files in place. Before the first edition, the JSON contains `null» and the CSVs contain only their headers.

## Usage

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

To run the updater locally, use Node.js 22 or later. Run `npm test» to check the updater and `npm run update» to fetch the latest edition. Both commands use only Node.js built-ins. Set `SUMMARY_URL» to test against another endpoint serving the same public schema.

## Citation & license

Credit [PickSignals.ai](https://picksignals.ai) when reusing the data, link to [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and identify any changes you made. Include the UTC snapshot date so readers can reproduce your results.

Suggested citation: **PickSignals.ai, Open Cloud GPU Pricing Dataset, UTC snapshot YYYY-MM-DD.** [Source](https://picksignals.ai) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

The update scripts and workflow are available under the MIT License. [License terms](LICENSE)
