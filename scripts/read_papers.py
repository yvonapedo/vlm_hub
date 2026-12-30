"""Read pruning results from the web version of a paper on arXiv.

A result is taken only when all of this holds; anything else is left for a person to add:

- the table is about one model whose unpruned scores we already know (see REFERENCE)
- the table repeats those unpruned scores, which proves that each column was understood
- the number of visual tokens kept is written out
- the row is the paper's own method, not a method it compares against
"""
import re
from html.parser import HTMLParser

from common import BENCHMARKS, STAGES, number, read_csv

VERSION = 1            # raise it to have every paper read again
MATCH = 0.035          # how far an unpruned score may be from the known one
NEEDED = 3             # benchmarks that must match before a table is trusted
BASES = {"LLaVA-1.5-7B": 576, "LLaVA-1.5-13B": 576, "LLaVA-NeXT-7B": 2880}
STAGE_LABELS = {"Pre-encoder": "Vision encoder", "Vision encoder": "Vision encoder", "Projector / Pre-LLM": "Pre-LLM",
                "Intra-LLM": "Inside the LLM", "Multi-stage": "Multi-stage"}
HEADERS = {
    "gqa": "GQA", "vqav2": "VQAv2", "vqa2": "VQAv2", "vizwiz": "VizWiz", "vizwizvqa": "VizWiz", "viz": "VizWiz",
    "sqa": "ScienceQA", "sqai": "ScienceQA", "sqaimg": "ScienceQA", "scienceqa": "ScienceQA", "scienceqaimg": "ScienceQA", "scienceqaimage": "ScienceQA",
    "textvqa": "TextVQA", "vqat": "TextVQA", "vqatext": "TextVQA", "tvqa": "TextVQA", "tqa": "TextVQA", "pope": "POPE", "mme": "MME",
    "mmb": "MMBench", "mmben": "MMBench", "mmbench": "MMBench", "mmbenchen": "MMBench",
    "mmbcn": "MMBench-CN", "mmbenchcn": "MMBench-CN",
}


class Tables(HTMLParser):
    """Collects (caption, rows) for every table; a row is a list of [text, colspan, rowspan]."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.found, self.figures, self.open = [], [], []
        self.caption = self.math = 0
        self.cell = None

    def put(self, text):
        if self.caption and self.figures:
            self.figures[-1]["caption"] += text
        elif self.cell is not None:
            self.cell[0] += text

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "figure":
            self.figures.append({"caption": "", "tables": []})
        elif tag == "figcaption":
            self.caption += 1
        elif tag == "math":
            self.math += 1
            if self.math == 1:
                self.put(attrs.get("alttext") or "")
        elif tag == "table":
            self.open.append((self.cell, []))
            self.cell = None
        elif tag == "tr" and self.open:
            self.open[-1][1].append([])
        elif tag in ("td", "th") and self.open:
            rows = self.open[-1][1]
            if not rows:
                rows.append([])
            self.cell = ["", span(attrs.get("colspan")), span(attrs.get("rowspan"))]
            rows[-1].append(self.cell)
        elif tag == "br":
            self.put(" ")

    def handle_data(self, data):
        if not self.math:
            self.put(data)

    def handle_endtag(self, tag):
        if tag == "math":
            self.math = max(0, self.math - 1)
        elif tag == "figcaption":
            self.caption = max(0, self.caption - 1)
        elif tag == "table" and self.open:
            self.cell, rows = self.open.pop()
            if self.cell is not None:  # a table used for layout inside a cell
                self.cell[0] += " ".join(c[0] for r in rows for c in r)
            elif self.figures:
                self.figures[-1]["tables"].append(rows)
        elif tag == "figure" and self.figures:
            figure = self.figures.pop()
            self.found += [(clean(figure["caption"]), grid(t)) for t in figure["tables"]]


def span(text):
    return min(60, max(1, int(text))) if str(text or "").isdigit() else 1


def clean(text):
    """Plain text without LaTeX commands and marks such as arrows and daggers."""
    text = re.sub(r"\\(?:math|text)(?:bf|rm|it|sf|tt|normal|cal|bb)\b|\\(?:text|bm|boldsymbol|underline|uline)\b", "", text)
    text = re.sub(r"\\(?:down|up)arrow|\\d?dagger|[↓↑†‡⋆★*{}$^]", " ", text.replace("\\%", "%"))
    return re.sub(r"\s+", " ", text).strip()


def grid(rows):
    """Repeat merged cells, so that every row has one text per column."""
    out, held = [], {}
    for row in rows:
        line, cells = [], [(clean(t), c, r) for t, c, r in row]
        while cells or len(line) in held:
            at = len(line)
            if at in held:
                text, left = held.pop(at)
                if left > 1:
                    held[at] = (text, left - 1)
                line.append(text)
                continue
            text, wide, tall = cells.pop(0)
            for i in range(wide):
                if tall > 1:
                    held[at + i] = (text, tall - 1)
                line.append(text)
        out.append(line)
    return out


def base_of(text):
    """The one supported model that a text names, or None."""
    text = re.sub(r"[\s_]", "-", text.lower())
    found = set()
    for family, sizes in re.findall(r"llava-?(?:v)?(1\.5|1\.6|next)((?:-?(?:vicuna|\d+b)(?:-v1\.5)?)*)", text):
        size = re.search(r"\d+b", sizes)
        found.add("LLaVA-%s-%s" % ("1.5" if family == "1.5" else "NeXT", (size[0] if size else "7b").upper()))
    base = found.pop() if len(found) == 1 else None
    return base if base in BASES else None


def other_model(text):
    return re.search(r"qwen|internvl|video|onevision|\bov\b|llama-?3|mini-?gemini|instructblip|cogvlm|phi-?\d", text, re.I)


def value(text):
    match = re.fullmatch(r"(\d{1,2}(?:,\d{3})|\d+)(\.\d+)?(?:\s*(?:±|\\pm)\s*[\d.]+|\s*\(?[+-]\s*[\d.]+%?\)?)?", text)
    return float(match[1].replace(",", "") + (match[2] or "")) if match else None


def budget(text):
    """Visual tokens kept, from a heading such as "Retain 192 Tokens (66.7%)"."""
    match = re.search(r"(?<![\d.])(\d{1,4})\s*(?:visual |vision |image )?tokens?\b", text, re.I) or re.search(r"\b(?:tokens?|K)\s*=\s*(\d{1,4})\b(?!\s*%)", text)
    return int(match[1]) if match else None


def simple(name):
    return re.sub(r"[^a-z0-9+]", "", name.lower())


def reference():
    """Known unpruned scores: {model: {benchmark: [values]}}."""
    known = {b: {} for b in BASES}
    for row in read_csv("pruning.csv"):
        if row["Method"] == "Unpruned" and row["Base model"] in known:
            for bench in BENCHMARKS:
                if number(row.get(bench)) is not None:
                    known[row["Base model"]].setdefault(bench, []).append(number(row[bench]))
    return known


def close(score, options):
    return any(abs(score - o) <= MATCH * o for o in options)


def header(rows):
    """(row index, {column: benchmark}) of the row that names the benchmarks."""
    for i, row in enumerate(rows[:4]):
        columns = {}
        for at, text in enumerate(row):
            bench = HEADERS.get(re.sub(r"[^a-z0-9]", "", re.sub(r"\(.*?\)|\[.*?\]|\bacc\b|\bf1\b", "", text.lower())))
            if bench:
                columns[at] = bench
        if len(columns) >= NEEDED:
            return i, columns
    return None


OURS = re.compile(r"\(?\bours?\b\)?", re.I)


def read_table(caption, rows, name, known):
    """Results of the paper's own method in one table: [(model, tokens, {benchmark: score})]."""
    head = header(rows)
    if not head:
        return []
    top, columns = head
    above = " ".join(t for r in rows[:top] for t in dict.fromkeys(r))
    if len(set(columns.values())) < len(columns) or other_model(above):
        return []  # several models side by side
    base = base_of(above) or (None if other_model(caption) else base_of(caption))
    first = min(columns)
    token_column = next((i for i, t in enumerate(rows[top][:first]) if re.fullmatch(r"#?\s*(visual |vision )?tokens?( kept)?", t, re.I)), None)
    kept, trusted, results = None, {}, []
    for row in rows[top + 1:]:
        if len(row) <= max(columns):
            continue
        if len(set(row)) == 1 or not any(value(row[c]) is not None for c in columns):  # a heading between the rows
            text = " ".join(dict.fromkeys(row))
            if other_model(text):
                base = None
            elif base_of(text):
                base = base_of(text)
            kept = budget(text) if budget(text) is not None else (None if "%" in text or re.search(r"retain|keep|ratio", text, re.I) else kept)
            continue
        labels = [re.sub(r"\[[\d, ]*\]", "", t).strip() for t in row[:first]]
        label = " ".join(dict.fromkeys(labels))
        if base is None and len(labels) == 1 and not other_model(above + caption):
            base = base_of(label)  # "LLaVA-1.5-7B" as the name of the unpruned row
        tokens = kept
        if token_column is not None:
            tokens = int(row[token_column]) if re.fullmatch(r"\d{1,4}", row[token_column]) else None
        elif budget(label) is not None:
            tokens = budget(label)
        if base is None:
            continue
        scores = {columns[c]: value(row[c]) for c in columns if value(row[c]) is not None}
        full = re.search(r"vanilla|upper bound|unpruned|full model|original|baseline|no pruning", label, re.I) or base_of(label) == base
        if full and tokens in (None, BASES[base]) and not OURS.search(label):
            good = {}
            for bench, score in scores.items():
                for target in (("MME total", "MME perception") if bench == "MME" else (bench,)):
                    if close(score, known[base].get(target, [])):
                        good[bench] = (target, score)
            trusted[base] = good if len(good) >= NEEDED else {}
            continue
        own = any(OURS.search(t) and simple(OURS.sub("", re.sub(r"\(.*?\)", "", t))) in ("", simple(name)) or simple(t) == simple(name) for t in labels)
        if not own or not tokens or tokens >= BASES[base] or not trusted.get(base):
            continue
        taken = {}
        for bench, score in scores.items():
            if bench in trusted[base]:
                target, whole = trusted[base][bench]
                if 0.3 * whole <= score <= min(1.1 * whole, BENCHMARKS[target][0]):
                    taken[target] = score
        # Equal decimals in two columns are nearly always a slip in the paper or in the reading.
        if len(taken) >= NEEDED and taken.get("ScienceQA", 0) != taken.get("TextVQA", 1):
            results.append((base, tokens, taken))
    return results


def name_of(paper, tables):
    """The method's name: from the hub, the title ("Name: ...") or its "Name (ours)" rows."""
    text = paper["title"] + " " + paper.get("abstract", "")
    counts = {}
    for _, rows in tables:
        for row in rows:
            for cell in dict.fromkeys(row[:3]):
                if OURS.search(cell):
                    label = re.sub(r"[\s\-:,]+$", "", re.sub(r"\(.*?\)", "", OURS.sub("", re.sub(r"\((.*?)\)", lambda m: "" if OURS.search(m[1]) else m[0], cell)))).strip(" -:,()")
                    if 2 < len(label) < 25 and simple(label) in simple(text):
                        counts[label] = counts.get(label, 0) + 1
    title = re.match(r"([A-Za-z][\w+\-².]{1,23}):\s", paper["title"])
    if paper.get("name"):
        return paper["name"]
    if title and (re.search(r"[A-Z].*[A-Z]", title[1]) or simple(title[1]) in map(simple, counts)):
        return title[1]
    return max(counts, key=counts.get) if counts else ""


def read_paper(page, paper):
    """(method name, [{column of pruning.csv: value}]) for one paper."""
    parser = Tables()
    parser.feed(page)
    name = name_of(paper, parser.found)
    if not name:
        return "", []
    known, found = reference(), {}
    for caption, rows in parser.found:
        for base, tokens, scores in read_table(caption, rows, name, known):
            spot = found.setdefault((base, tokens), {})
            if not spot or all(spot[b] == s for b, s in scores.items() if b in spot):  # the first table wins
                spot.update({b: s for b, s in scores.items() if not (b.startswith("MME ") and any(k.startswith("MME ") for k in spot))})
    label = (paper.get("labels") or {}).get("Pruning Stage") or []
    stage = STAGE_LABELS.get(label[0], "") if len(label) == 1 else "Multi-stage" if label else ""
    assert stage in STAGES + [""]
    return name, [{"Method": name, "Base model": base, "Tokens": tokens, "Stage": stage, **{b: "%g" % round(s, 2) for b, s in scores.items()},
                   "Source": paper["arxiv"], "Checked": "no"} for (base, tokens), scores in sorted(found.items())]
