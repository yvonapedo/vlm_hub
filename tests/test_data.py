"""Data checks: python3 -m unittest discover tests"""
import collections
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_site
import read_papers
import update_data
from common import BENCHMARKS, STAGES, number, read_csv


class Pruning(unittest.TestCase):
    rows = read_csv("pruning.csv") + read_csv("pruning_auto.csv")

    def test_methods_are_described(self):
        known = {m["Method"] for m in read_csv("methods.csv") + read_csv("methods_auto.csv")} | {"Unpruned", "No image tokens"}
        self.assertEqual({r["Method"] for r in self.rows} - known, set())

    def test_no_duplicates(self):
        count = collections.Counter((r["Method"], r["Base model"], r["Tokens"], r["Stage"], r["Source"]) for r in self.rows)
        self.assertEqual([k for k, n in count.items() if n > 1], [])

    def test_values(self):
        for r in self.rows:
            where = "%s, %s, %s tokens" % (r["Method"], r["Base model"], r["Tokens"])
            self.assertIn(r["Stage"], STAGES + [""], where)
            self.assertIn(r["Checked"], ("yes", "no"), where)
            self.assertFalse(r["MME perception"] and r["MME total"], where + ": fill in one MME scale only")
            self.assertTrue(any(number(r.get(b)) for b in BENCHMARKS), where + ": no scores")
            # Two different benchmarks with the same decimals mean a column was pasted twice.
            if r["ScienceQA"]:
                self.assertNotEqual(r["ScienceQA"], r["TextVQA"], where + ": ScienceQA equals TextVQA")


class Models(unittest.TestCase):
    def test_all_scores_in_range(self):
        for name in ("pruning.csv", "pruning_auto.csv", "models_leaderboard.csv", "models_manual.csv"):
            for r in read_csv(name):
                for bench, (top, _) in BENCHMARKS.items():
                    value = number(r.get(bench))
                    if value is not None:
                        self.assertTrue(0 < value <= top, "%s: %s %s = %s" % (name, list(r.values())[0], bench, value))

    def test_names_are_unique(self):
        names = [m["name"] for m in build_site.collect()["models"]]
        self.assertEqual([n for n, c in collections.Counter(names).items() if c > 1], [])

    def test_notes_refer_to_models(self):
        names = {m["name"] for m in build_site.collect()["models"]}
        self.assertEqual({n["Model"] for n in read_csv("model_notes.csv")} - names, set())


    def test_every_listed_script_exists(self):
        static = build_site.ROOT / "static"
        self.assertEqual([f for f in build_site.SCRIPTS if f != "data.js" and not (static / f).exists()], [])

    def test_quality_labels(self):
        for name in ("models_manual.csv", "model_notes.csv"):
            for r in read_csv(name):
                self.assertIn(r["Quality"], ("", "Excellent", "Very Good", "Good", "Fair", "Poor"), r["Model"])


class Feed(unittest.TestCase):
    def test_parse(self):
        meta = {"Method": ["M", "https://x.org"], "Parameters": "500M", "Org": "Nvidia", "Time": "2025/1/5", "OpenSource": "Yes"}
        row = update_data.parse_leaderboard({"results": {"M": {"META": meta, "POPE": {"Overall": 80.5}, "TextVQA_VAL": {"Overall": 0.0}, "MME": {"Overall": "N/A"}}}})[0]
        self.assertEqual((row["Parameters (B)"], row["Released"], row["Organisation"]), ("0.5", "2025-01-05", "NVIDIA"))
        self.assertEqual((row["POPE"], row["TextVQA"], row["MME total"]), (80.5, "", ""))


def page(rows, caption="Results on LLaVA-1.5-7B"):
    cells = lambda row: "".join('<td colspan="5">%s</td>' % c if len(row) == 1 else "<td>%s</td>" % c for c in row)
    return "<figure><figcaption>%s</figcaption><table>%s</table></figure>" % (caption, "".join("<tr>%s</tr>" % cells(r) for r in rows))


class Reader(unittest.TestCase):
    paper = {"arxiv": "2612.00001", "title": "NewPrune: Fewer Tokens", "labels": {"Pruning Stage": ["Intra-LLM"]}}
    head = ["Method", "GQA", "SQA", "POPE", "MME"]
    full = ["Vanilla", "61.9", "69.5", "85.9", "1862"]
    kept = ["Retain 64 Tokens (<math alttext=\"\\downarrow\"><mi>x</mi></math> 88.9%)"]
    ours = ["NewPrune (Ours)", "58.1", "<b>68.2</b>", "83.0", "1,701"]

    def read(self, rows, **more):
        return read_papers.read_paper(page(rows, **more), self.paper)[1]

    def test_reads_only_the_own_method(self):
        rows = self.read([self.head, self.full, self.kept, ["FastV", "46.1", "51.1", "48.0", "1256"], self.ours])
        self.assertEqual(len(rows), 1)
        expect = {"Method": "NewPrune", "Base model": "LLaVA-1.5-7B", "Tokens": 64, "Stage": "Inside the LLM", "GQA": "58.1",
                  "ScienceQA": "68.2", "POPE": "83", "MME total": "1701", "Source": "2612.00001", "Checked": "no"}
        self.assertEqual(rows[0], expect)

    def test_needs_the_known_unpruned_scores(self):
        self.assertEqual(self.read([self.head, self.kept, self.ours]), [])
        self.assertEqual(self.read([self.head, ["Vanilla", "50", "60", "70", "1862"], self.kept, self.ours]), [])

    def test_a_column_that_does_not_match_is_left_out(self):
        rows = self.read([self.head, ["Vanilla", "61.9", "69.5", "85.9", "2300"], self.kept, self.ours])
        self.assertEqual([k for k in rows[0] if k.startswith("MME")], [])

    def test_other_models_and_missing_token_counts_are_skipped(self):
        self.assertEqual(self.read([self.head, self.full, self.kept, self.ours], caption="Results on Qwen2.5-VL-7B"), [])
        self.assertEqual(self.read([self.head, self.full, ["Retain 10%"], self.ours]), [])
        self.assertEqual(self.read([self.head, self.full, self.kept, ["Qwen2.5-VL-7B"], self.ours]), [])

    def test_order_of_reading(self):
        today = update_data.dt.date(2026, 12, 30)
        papers = [{"arxiv": a, "date": d} for a, d in (("5", "2026-12-29"), ("4", "2026-12-20"), ("3", "2026-12-10"), ("2", "2026-12-01"), ("1", "2024-01-01"))]
        seen = lambda result: {"read": "2026-12-25", "reader": read_papers.VERSION, "result": result}
        log = {"4": seen("no web version"), "3": seen("no scores found"), "2": seen("added")}
        self.assertEqual([p["arxiv"] for p in update_data.to_read(papers, log, {"5"}, today)], ["1", "4"])


if __name__ == "__main__":
    unittest.main()
