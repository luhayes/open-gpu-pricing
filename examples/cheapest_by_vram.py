import argparse, csv, io, json
from urllib.request import urlopen

base = "https://raw.githubusercontent.com/luhayes/open-gpu-pricing/main/data/"
parser = argparse.ArgumentParser(description="Find up to three model minima by reported VRAM per GPU.")
parser.add_argument("--vram", required=True, type=int, metavar="GB")
vram = parser.parse_args().vram
if vram <= 0: parser.error("--vram must be positive")
with urlopen(base + "latest-daily-min.json", timeout=15) as src:
    snapshot = json.load(src)
if not snapshot: raise SystemExit("Awaiting the first published snapshot.")
with urlopen(base + "latest-daily-min.csv", timeout=15) as src:
    rows = list(csv.DictReader(io.TextIOWrapper(src, encoding="utf-8", newline="")))
if {r["date"] for r in rows} != {snapshot["snapshot_date"]}: raise SystemExit("Snapshot dates differ. Retry.")
eligible = {(g["cheapest_usd_hr"], g["gpu"], g["cheapest_provider"]): g["vram_gb"] for g in snapshot["gpu_summary"] if g["vram_gb"] >= vram}
quoted = {(float(r["min_usd_hr"]), r["gpu"], r["provider"]) for r in rows}
if not eligible.keys() <= quoted: raise SystemExit("Snapshot prices differ. Retry.")
print(f'{snapshot["snapshot_date"]} UTC | {len(eligible)} qualifying model minima | up to three results')
for price, gpu, provider in sorted(eligible)[:3]:
    print(f"{gpu} ({eligible[price, gpu, provider]} GB)\t{provider}\t${price:.6g}/GPU-hour")
