import csv
import io
import json
import runpy
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"
RAW = "https://raw.githubusercontent.com/luhayes/open-gpu-pricing/main/data/"
DAY = "2026-01-01"


def run_example(script, args, rows, summary=None):
    stream = io.StringIO(newline="")
    writer = csv.writer(stream)
    writer.writerow(("date", "gpu", "provider", "min_usd_hr"))
    writer.writerows(rows)
    files = {RAW + "latest-daily-min.csv": stream.getvalue(), RAW + "latest-daily-min.json": json.dumps(summary)}
    output = io.StringIO()
    with patch("urllib.request.urlopen", side_effect=lambda url, timeout: io.BytesIO(files[url].encode())), \
            patch("sys.argv", [script, *args]), redirect_stdout(output):
        runpy.run_path(str(EXAMPLES / script), run_name="__main__")
    return output.getvalue()


class ExamplesTest(unittest.TestCase):
    def test_vram_uses_the_winning_configuration_and_orders_three_distinct_models(self):
        # A different provider has no published VRAM, even if its GPU name matches.
        rows = [(DAY, "H100", "A", 1.0), (DAY, "H100", "B", 1.1)]
        models = [("H100", 80, 1.0), ("L40S", 45, 0.2), ("H200", 141, 1.5),
                  ("A100 80GB", 80, 0.8), ("B200", 192, 2.0)]
        rows += [(DAY, gpu, "A", price) for gpu, _, price in models[1:]]
        summary = {"snapshot_date": DAY, "gpu_summary": [
            {"gpu": gpu, "vram_gb": vram, "cheapest_provider": "A", "cheapest_usd_hr": price}
            for gpu, vram, price in models]}
        lines = run_example("cheapest_by_vram.py", ["--vram", "48"], rows, summary).splitlines()
        self.assertEqual([line.split(" (")[0] for line in lines[1:]], ["A100 80GB", "H100", "H200"])
        self.assertIn("0 qualifying", run_example("cheapest_by_vram.py", ["--vram", "256"], rows, summary))
        with self.assertRaisesRegex(SystemExit, "dates differ"):
            run_example("cheapest_by_vram.py", ["--vram", "48"], rows, {**summary, "snapshot_date": "2026-01-02"})
        with self.assertRaisesRegex(SystemExit, "prices differ"):
            run_example("cheapest_by_vram.py", ["--vram", "48"], rows[1:], summary)

    def test_training_cost_uses_requested_gpu_and_leaves_missing_providers_unpriced(self):
        rows = [(DAY, "H100", "Vast.ai", 1.5), (DAY, "RTX 5090", "RunPod", 0.25)]
        lines = run_example("training_cost.py", ["--gpu", "h100", "--hours", "2.5"], rows).splitlines()
        self.assertIn("2.5 GPU-hours", lines[0])
        self.assertEqual(len(lines[1:]), 9)
        self.assertTrue(lines[1].endswith("$3.75"))
        self.assertEqual(sum(line.endswith("No daily quote") for line in lines), 8)

    def test_examples_handle_an_unpublished_snapshot(self):
        for file, args in [("cheapest_by_vram.py", ["--vram", "48"]), ("training_cost.py", ["--hours", "5"])]:
            with self.subTest(file=file), self.assertRaisesRegex(SystemExit, "first published snapshot"):
                run_example(file, args, [])
