"""Daily refresh. Three steps, each independent of the others:

1. The OpenVLM Leaderboard, for models and their scores  -> data/models_leaderboard.csv
2. arXiv, for the scores in newly found pruning papers   -> data/pruning_auto.csv, data/methods_auto.csv
3. LeanMLLM Hub, for new pruning papers without scores   -> data/awaiting.json

data/pruning.csv, data/methods.csv and data/models_manual.csv are edited by hand and never touched.
"""
import datetime as dt
import json
import re
import sys
import time
import urllib.error
import urllib.request

import read_papers
from common import BENCHMARKS, METHOD_FIELDS, MODEL_FIELDS, PRUNING_FIELDS, read_csv, read_json, write_csv, write_json

LEADERBOARD = "http://opencompass.openxlab.space/assets/OpenVLM.json"
PAPERS = "https://yvonapedo.github.io/lean-mllm-hub/papers.json"
AWAITING_DAYS = 120
ARXIV_PAGE = "https://arxiv.org/html/"
ARXIV_PAUSE = 15       # seconds between requests, as arxiv.org/robots.txt asks
PAPERS_PER_RUN = 25    # new papers come first, then older ones until all are read
RETRY_DAYS = (3, 45)   # try again every 3 days for a web version, while a paper is under 45 days old
ORGANISATIONS = {"nvidia": "NVIDIA", "deepseek": "DeepSeek", "vivo": "vivo", "huggingface": "Hugging Face",
                 "hugging face": "Hugging Face", "byte dance": "ByteDance", "bytedance": "ByteDance"}


def fetch_text(url):
    request = urllib.request.Request(url, headers={"User-Agent": "vlm-hub/1.0"})
    with urllib.request.urlopen(request, timeout=90) as response:
        return response.read().decode("utf-8", "replace")


def fetch(url):
    return json.loads(fetch_text(url))


def score(entry, column):
    result = entry.get(column) or {}
    value = result.get("Overall", result.get("Final Score"))
    # The feed writes 0 for runs that failed.
    return value if isinstance(value, (int, float)) and value > 0 else ""


def parse_leaderboard(feed):
    rows = []
    for name, entry in feed["results"].items():
        meta = entry["META"]
        date = re.fullmatch(r"(\d{4})/(\d{1,2})/(\d{1,2})", str(meta.get("Time", "")).strip())
        size = re.fullmatch(r"([\d.]+)\s*([BM])", str(meta.get("Parameters") or "").strip())
        method = meta.get("Method") or ["", ""]
        link = method[1] if len(method) > 1 and str(method[1]).startswith("http") else ""
        org = str(meta.get("Org") or "").strip()
        row = {
            "Model": name.strip(), "Organisation": ORGANISATIONS.get(org.lower(), org),
            "Released": "%s-%02d-%02d" % (date[1], int(date[2]), int(date[3])) if date else "",
            "Parameters (B)": "%g" % (float(size[1]) / (1000 if size[2] == "M" else 1)) if size else "",
            "Vision encoder": meta.get("Vision Model") or "", "Language model": meta.get("Language Model") or "",
            "Open": "yes" if meta.get("OpenSource") == "Yes" else "no", "Link": link,
        }
        row.update({b: score(entry, column) for b, (_, column) in BENCHMARKS.items() if column})
        rows.append(row)
    return rows


def update_leaderboard():
    old = {r["Model"]: r for r in read_csv("models_leaderboard.csv")}
    rows = {r["Model"]: r for r in parse_leaderboard(fetch(LEADERBOARD))}
    if len(rows) < 200 or len(rows) < 0.8 * len(old):
        raise ValueError("the leaderboard returned only %d models; keeping the current file" % len(rows))
    new = [m for m in rows if m not in old]
    merged = sorted({**old, **rows}.values(), key=lambda r: r["Model"].lower())
    write_csv("models_leaderboard.csv", MODEL_FIELDS + [b for b, (_, c) in BENCHMARKS.items() if c], merged)
    print("Leaderboard: %d models, %d new" % (len(merged), len(new)))


def arxiv_id(text):
    match = re.search(r"\d{4}\.\d{4,5}", text or "")
    return match.group(0) if match else ""


def fetch_papers():
    papers = fetch(PAPERS)["papers"]
    if len(papers) < 100:
        raise ValueError("LeanMLLM Hub returned only %d papers" % len(papers))
    return sorted((p for p in papers if p["topic"] == "image-pruning" and p["arxiv"]), key=lambda p: p["date"], reverse=True)


def to_read(papers, log, by_hand, today):
    """Papers to read now: first those not read yet, newest first, then those that had no web version."""
    every, until = RETRY_DAYS
    unread, again = [], []
    for paper in papers:
        last = log.get(paper["arxiv"])
        if paper["arxiv"] in by_hand:
            continue
        if not last or last["reader"] != read_papers.VERSION:
            unread.append(paper)
        elif last["result"] == "no web version":
            age = (today - dt.date.fromisoformat(paper["date"])).days
            if age <= until and (today - dt.date.fromisoformat(last["read"])).days >= every:
                again.append(paper)
    return unread + again


def update_scores(today, papers):
    log = read_json("papers_read.json", {})
    methods = {m["Method"]: m for m in read_csv("methods_auto.csv")}
    results = read_csv("pruning_auto.csv")
    by_hand = {arxiv_id(m["Paper"]) for m in read_csv("methods.csv")}
    taken = {read_papers.simple(m["Method"]): arxiv_id(m["Paper"]) for m in read_csv("methods.csv") + list(methods.values())}
    added = tried = failed = 0
    for paper in to_read(papers, log, by_hand, today)[:PAPERS_PER_RUN]:
        if tried:
            time.sleep(ARXIV_PAUSE)
        tried += 1
        name, rows, result = "", [], "no scores found"
        try:
            name, rows = read_papers.read_paper(fetch_text(ARXIV_PAGE + paper["arxiv"]), paper)
        except urllib.error.HTTPError as error:
            if error.code != 404:  # busy or blocked: leave the rest for tomorrow
                failed += 1
                print("arXiv answered %d for %s; stopping" % (error.code, paper["arxiv"]), file=sys.stderr)
                break
            result = "no web version"
        except (OSError, ValueError, IndexError, KeyError, AssertionError) as error:
            failed += 1
            print("%s could not be read: %s" % (paper["arxiv"], error), file=sys.stderr)
            continue
        if rows and taken.get(read_papers.simple(name), paper["arxiv"]) != paper["arxiv"]:
            rows, result = [], "the name %s is already in use" % name
        if rows:
            result = "added"
            added += 1
            taken[read_papers.simple(name)] = paper["arxiv"]
            results = [r for r in results if r["Source"] != paper["arxiv"]] + rows
            methods[name] = {"Method": name, "Venue": paper["venue"] or "arXiv", "Year": paper["date"][:4],
                             "Paper": "https://arxiv.org/abs/" + paper["arxiv"], "Code": paper["code"] or ""}
        log[paper["arxiv"]] = {"read": str(today), "reader": read_papers.VERSION, "result": result}
    # Once a paper is in methods.csv, the rows entered by hand replace the automatic ones.
    results = [r for r in results if r["Source"] not in by_hand]
    known = {p["arxiv"]: p for p in papers}
    for method in methods.values():  # a venue or a code link is often announced later
        paper = known.get(arxiv_id(method["Paper"]))
        if paper:
            method["Venue"], method["Code"] = paper["venue"] or method["Venue"], paper["code"] or method["Code"]
    used = {r["Method"] for r in results}
    write_csv("pruning_auto.csv", PRUNING_FIELDS, sorted(results, key=lambda r: (r["Method"].lower(), r["Base model"], int(r["Tokens"]))))
    write_csv("methods_auto.csv", METHOD_FIELDS, sorted((m for m in methods.values() if m["Method"] in used), key=lambda m: m["Method"].lower()))
    write_json("papers_read.json", log)
    print("Scores: %d papers read, %d with results; %d results in total" % (tried, added, len(results)))
    if failed and failed >= tried:
        raise ValueError("no paper could be read")


def update_awaiting(today, papers):
    have = {arxiv_id(m["Paper"]) for m in read_csv("methods.csv") + read_csv("methods_auto.csv")}
    cutoff = str(today - dt.timedelta(days=AWAITING_DAYS))
    waiting = [{"title": p["title"], "authors": p["authors"], "date": p["date"], "arxiv": p["arxiv"],
                "venue": p["venue"], "code": p["code"], "summary": p["summary"]}
               for p in papers if p["date"] >= cutoff and p["arxiv"] not in have]
    write_json("awaiting.json", waiting)
    print("Awaiting scores: %d papers" % len(waiting))


def main():
    today = dt.datetime.now(dt.timezone.utc).date()
    state, failed = read_json("state.json", {}), []
    papers = []

    def find_papers():
        papers.extend(fetch_papers())
        update_awaiting(today, papers)

    def read_scores():
        if papers:
            update_scores(today, papers)
            update_awaiting(today, papers)

    for name, job in (("leaderboard", update_leaderboard), ("papers", find_papers), ("scores", read_scores)):
        try:
            job()
            state[name] = str(today)
        except Exception as error:  # one source being down must not block the other
            failed.append(name)
            print("%s failed: %s" % (name, error), file=sys.stderr)
    write_json("state.json", state)
    if failed:
        sys.exit("Not updated: " + ", ".join(failed))


if __name__ == "__main__":
    main()
