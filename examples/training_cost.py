import argparse, csv, io, math
from urllib.request import urlopen

url = "https://raw.githubusercontent.com/luhayes/open-gpu-pricing/main/data/latest-daily-min.csv"
providers = ["Vast.ai", "RunPod", "Novita", "Spheron", "Verda", "Lium", "Thunder Compute", "Clore.ai", "Shadeform"]
parser = argparse.ArgumentParser(description="Estimate the compute cost of one GPU at each provider's daily minimum.")
parser.add_argument("--gpu", default="H100")
parser.add_argument("--hours", required=True, type=float)
args = parser.parse_args()
if not math.isfinite(args.hours) or args.hours <= 0: parser.error("--hours must be finite and positive")
with urlopen(url, timeout=15) as src:
    rows = list(csv.DictReader(io.TextIOWrapper(src, encoding="utf-8", newline="")))
if not rows: raise SystemExit("Awaiting the first published snapshot.")
rates = {r["provider"]: float(r["min_usd_hr"]) for r in rows if r["gpu"].casefold() == args.gpu.casefold()}
print(f'{rows[0]["date"]} UTC | {args.gpu} | {args.hours:g} GPU-hours | estimated compute (USD)')
for provider in providers:
    estimate = f"${rates[provider] * args.hours:,.2f}" if provider in rates else "No daily quote"
    print(f"{provider:<16} {estimate}")
