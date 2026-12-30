# VLM Research Hub

Compare visual token pruning methods and compact vision-language models on shared benchmarks. Companion to [LeanMLLM Hub](https://yvonapedo.github.io/lean-mllm-hub/), which collects the papers.

Site: https://yvonapedo.github.io/vlm_hub/

## What is on the site

| Section | Pages |
| --- | --- |
| Compare | Radar chart and table for up to five VLMs and five pruning results |
| VLMs | Timeline, Add, Comparison, Flow, Search, Benchmarks, Size vs. score, Edit |
| Pruning | Timeline, Add, Comparison, Search, Benchmarks, Tokens vs. score, Awaiting scores, Edit |
| Get in touch | Opens an email to `contact_email` in `data/site.json` (the address is public). If it is empty, opens a GitHub issue instead |

What a visitor adds is temporary: it stays in their own browser, nobody else sees it, and it is deleted after 7 days. The site asks them to get in touch if they want it added permanently. To publish something for everyone, change the files in `data/`.

## Results that are added automatically

Every day the site adds, without any work from you:

- **Models and their scores**, from the OpenVLM Leaderboard.
- **Pruning results**, read from the tables in the web version of new papers on arXiv (`scripts/read_papers.py`). 25 papers a day, new ones first, then older ones until all have been read.

A pruning result is only taken when the table repeats the known unpruned scores of LLaVA-1.5-7B, LLaVA-1.5-13B or LLaVA-NeXT-7B, because that proves the columns were understood, and only for the paper's own method. Papers without such a table stay under "Awaiting scores". The site marks these results as "read automatically".

- **To correct or confirm one:** move its rows from `pruning_auto.csv` to `pruning.csv` with `Checked` set to `yes`, and its line from `methods_auto.csv` to `methods.csv`. The automatic update never touches it again.
- **To remove one:** delete its rows from `pruning_auto.csv`. It does not come back.

## Add a pruning result by hand

1. Add a row to `data/pruning.csv`. Leave a cell empty when the paper gives no score.
2. If the method is new, describe it in `data/methods.csv`. `Year` sets its place on the timeline.
3. Push to `main`. The checks run first; if they pass, the site is republished.

| Column | Meaning |
| --- | --- |
| `Tokens` | Visual tokens kept |
| `Stage` | `Vision encoder`, `Pre-LLM`, `Inside the LLM` or `Multi-stage` |
| `MME perception` / `MME total` | Fill in **one**. Perception only goes up to 2000 (unpruned LLaVA-1.5-7B is about 1506). The total goes up to 2800 (about 1862). |
| `Source` | arXiv ID of the paper whose table the numbers come from |
| `Checked` | `yes` once the numbers have been matched to that table |

The method then disappears from "Awaiting scores", because its paper is listed in `methods.csv`.

## Data files

| File | Updated by |
| --- | --- |
| `pruning.csv`, `methods.csv` | You |
| `models_manual.csv` | You: models that the leaderboard does not have |
| `model_notes.csv` | You: corrections and extra details (projector, quality, FLOPs, notes) for leaderboard models |
| `models_leaderboard.csv` | Daily, from the OpenVLM Leaderboard. Do not edit; use `model_notes.csv`. |
| `pruning_auto.csv`, `methods_auto.csv` | Daily, from new papers on arXiv |
| `papers_read.json` | Daily: which papers have been read, and what came of it |
| `awaiting.json` | Daily, from LeanMLLM Hub |

## Run it locally

Python 3.9 or later, no packages to install.

```sh
python3 scripts/update_data.py            # refresh the automatic files; takes about 7 minutes, as arXiv asks for a pause between papers
python3 -m unittest discover tests        # check the data
python3 scripts/build_site.py             # then open _site/index.html
```

`static/style.css` is shared with LeanMLLM Hub; keep the two copies identical. Everything specific to this site is in `static/hub.css`. `static/vendor/` holds unmodified copies of Vue 3.5.13 and Chart.js 4.4.7 (both MIT).
