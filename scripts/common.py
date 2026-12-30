"""File locations, the CSV format and the benchmark list. Standard library only."""
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

# name: (highest possible score, column in the leaderboard feed)
BENCHMARKS = {
    "GQA": (100, None), "VQAv2": (100, None), "VizWiz": (100, None),
    "ScienceQA": (100, "ScienceQA_TEST"), "TextVQA": (100, "TextVQA_VAL"), "POPE": (100, "POPE"),
    "MME perception": (2000, None), "MME total": (2800, "MME"),
    "MMBench": (100, "MMBench_TEST_EN"), "MMBench-CN": (100, "MMBench_TEST_CN"),
    "MMMU": (100, "MMMU_VAL"), "MathVista": (100, "MathVista"), "MM-Vet": (100, "MMVet"),
    "MMStar": (100, "MMStar"), "AI2D": (100, "AI2D"), "OCRBench": (1000, "OCRBench"),
    "SEED-IMG": (100, "SEEDBench_IMG"), "LLaVA-Bench": (120, "LLaVABench"),  # relative to GPT-4, so it can pass 100
}
STAGES = ["Vision encoder", "Pre-LLM", "Inside the LLM", "Multi-stage"]
PRUNING_FIELDS = ["Method", "Base model", "Tokens", "Stage", "GQA", "VQAv2", "VizWiz", "ScienceQA", "TextVQA", "POPE", "MME perception",
                  "MME total", "MMBench", "MMBench-CN", "FLOPs (T)", "Latency (ms)", "Source", "Checked"]
METHOD_FIELDS = ["Method", "Venue", "Year", "Paper", "Code"]
MODEL_FIELDS = ["Model", "Organisation", "Released", "Parameters (B)", "Vision encoder", "Projector",
                "Token reduction", "Language model", "Open", "Link"]
# Optional details, filled in by hand in models_manual.csv and model_notes.csv.
MODEL_EXTRAS = ["Venue", "Before encoder", "Text encoder", "After projector", "FLOPs", "Quality", "Citations", "Code", "Notes"]


def read_csv(name):
    path = DATA / name
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8-sig") as handle:
        return list(csv.DictReader(handle))


def write_csv(name, fields, rows):
    with (DATA / name).open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fields, extrasaction="ignore", lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def read_json(name, default):
    path = DATA / name
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def write_json(name, value):
    (DATA / name).write_text(json.dumps(value, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")


def number(text):
    text = str(text or "").strip()
    return float(text) if text else None
