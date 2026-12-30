"""Build the static website into _site/ from the files in data/."""
import datetime as dt
import hashlib
import html
import json
import os
import shutil

from common import BENCHMARKS, MODEL_EXTRAS, MODEL_FIELDS, ROOT, STAGES, number, read_csv, read_json

OUT = ROOT / "_site"
SCRIPTS = ["vendor/vue.js", "vendor/chart.js", "data.js", "core.js", "timeline.js", "flow.js", "vlm.js", "pruning.js", "compare.js", "main.js"]


def scores(row):
    return {b: number(row.get(b)) for b in BENCHMARKS if number(row.get(b)) is not None}


def collect():
    methods = {m["Method"]: m for m in read_csv("methods_auto.csv") + read_csv("methods.csv")}
    pruning = [{
        "method": r["Method"], "base": r["Base model"], "tokens": int(r["Tokens"]), "stage": r["Stage"],
        "source": r["Source"], "checked": r["Checked"] == "yes", "auto": auto, "scores": scores(r),
        "flops": number(r["FLOPs (T)"]), "latency": number(r["Latency (ms)"]),
    } for name, auto in (("pruning.csv", False), ("pruning_auto.csv", True)) for r in read_csv(name)]
    notes = {n["Model"]: n for n in read_csv("model_notes.csv")}
    models = []
    for source, name in (("leaderboard", "models_leaderboard.csv"), ("authors", "models_manual.csv")):
        for r in read_csv(name):
            r = {**r, **{k: v for k, v in notes.get(r["Model"], {}).items() if v}}
            info = {f: r.get(f) or "" for f in MODEL_FIELDS}
            models.append({
                "name": info["Model"], "org": info["Organisation"], "date": info["Released"],
                "size": number(info["Parameters (B)"]), "encoder": info["Vision encoder"], "projector": info["Projector"],
                "reduction": info["Token reduction"], "llm": info["Language model"], "open": info["Open"] == "yes",
                "link": info["Link"], "source": source, "scores": scores(r),
                "extra": {f: r[f] for f in MODEL_EXTRAS if r.get(f)},
            })
    return {
        "benchmarks": [{"name": b, "max": top} for b, (top, _) in BENCHMARKS.items()], "stages": STAGES,
        "methods": {k: {"venue": m["Venue"], "year": int(m["Year"]), "paper": m["Paper"], "code": m["Code"]} for k, m in methods.items()},
        "pruning": pruning, "models": models, "awaiting": read_json("awaiting.json", []),
        "state": read_json("state.json", {}),
    }


def link(url, text):
    return '<a href="%s" target="_blank" rel="noopener">%s <span aria-hidden="true">↗</span></a>' % (html.escape(url), text) if url else ""


def main():
    site, data = read_json("site.json", {}), collect()
    repo = site.get("repo_url") or (os.environ.get("GITHUB_REPOSITORY") and "https://github.com/" + os.environ["GITHUB_REPOSITORY"]) or ""
    data["repo"], data["contact"] = repo, site.get("contact_email") or ""
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(ROOT / "static", OUT / "static", ignore=shutil.ignore_patterns("*.template.html"))
    (OUT / "data").mkdir()
    for name in ("pruning.csv", "pruning_auto.csv", "methods.csv", "methods_auto.csv", "models_leaderboard.csv", "models_manual.csv"):
        if (ROOT / "data" / name).exists():
            shutil.copy(ROOT / "data" / name, OUT / "data" / name)
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    (OUT / "static" / "data.js").write_text("window.HUB=" + payload + ";\n", encoding="utf-8")
    checked = max(data["state"].values(), default=str(dt.date.today()))
    page = (ROOT / "static" / "index.template.html").read_text(encoding="utf-8")
    # A new address for changed files, so browsers do not mix old and new ones.
    version = hashlib.sha256(b"".join(f.read_bytes() for f in sorted((OUT / "static").rglob("*")) if f.is_file())).hexdigest()[:10]
    for token, value in {
        "NAME": html.escape(site["name"]), "DESCRIPTION": html.escape(site["description"]),
        "PAPERS": link(site.get("papers_url"), "Browse papers"),
        "CORRECT": link(repo and repo + "/issues/new", "Report a wrong score"),
        "SCRIPTS": "\n".join('<script src="static/%s?v={{VERSION}}"></script>' % f for f in SCRIPTS),
        "METHODS": str(len(data["methods"])), "MODELS": str(len(data["models"])),
        "UPDATED": dt.date.fromisoformat(checked).strftime("%-d %B %Y"), "VERSION": version,
    }.items():
        page = page.replace("{{%s}}" % token, value)
    (OUT / "index.html").write_text(page, encoding="utf-8")
    print("Built %s: %d pruning results, %d models" % (OUT / "index.html", len(data["pruning"]), len(data["models"])))


if __name__ == "__main__":
    main()
