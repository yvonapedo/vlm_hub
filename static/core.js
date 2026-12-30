/* Shared by every section: data, saved entries, theme, and the common components. */
window.Hub = (function () {
  "use strict";
  const { reactive, computed, watch, markRaw } = Vue;
  const RAW = window.HUB;
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const QUALITY = ["Excellent", "Very Good", "Good", "Fair", "Poor"];

  /* ---------- benchmarks ---------- */
  // key, label, name in the data files, key in the pruning table
  const BENCH = [
    ["mmmu", "MMMU", "MMMU"], ["mathvista", "MathVista", "MathVista"], ["vqav2", "VQAv2", "VQAv2", "VQA_v2"], ["gqa", "GQA", "GQA", "GQA"],
    ["vizwiz", "VizWiz", "VizWiz", "VizWiz"], ["sqa", "ScienceQA", "ScienceQA", "SQA"], ["textvqa", "TextVQA", "TextVQA", "VQA_Text"],
    ["pope", "POPE", "POPE", "POPE"], ["mme", "MME perception", "MME perception", "MME"], ["mme_total", "MME total", "MME total", "MME_total"],
    ["mmbench", "MMBench", "MMBench", "MMB"], ["mmbench_cn", "MMBench-CN", "MMBench-CN", "MM-CN"], ["seed_img", "SEED-IMG", "SEED-IMG"],
    ["llavabench_wild", "LLaVA-Bench", "LLaVA-Bench"], ["mmvet", "MM-Vet", "MM-Vet"], ["mmstar", "MMStar", "MMStar"], ["ai2d", "AI2D", "AI2D"], ["ocrbench", "OCRBench", "OCRBench"],
  ].map(([key, label, name, prune]) => ({ key, label, name, prune, max: RAW.benchmarks.find((b) => b.name === name).max }));
  const PRUNE_BENCH = BENCH.filter((b) => b.prune).map((b) => ({ key: b.prune, label: b.label, name: b.name, max: b.max }));
  const topOf = {};
  BENCH.concat(PRUNE_BENCH).forEach((b) => { topOf[b.key] = b.max; });

  // "1519/332" is accepted for MME and read as the first number.
  const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
  const show = (v, key) => { const n = num(v); return n == null ? "–" : topOf[key] >= 1000 ? String(Math.round(n)) : n.toFixed(1); };
  // Scores out of 1000, 2000 or 2800 are drawn as a percentage of the maximum.
  const percent = (v, key) => { const n = num(v); return n == null ? null : topOf[key] >= 1000 ? Math.round(1000 * n / topOf[key]) / 10 : n; };
  const amount = (text) => {
    const m = String(text || "").match(/([\d.]+)\s*([KMBT]?)/i);
    return m && num(m[1]) != null ? num(m[1]) * ({ K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[m[2].toUpperCase()] || 1) : null;
  };
  const shortAmount = (v) => { for (const [n, u] of [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]]) if (v >= n) return +(v / n).toFixed(1) + u; return String(v); };
  const familyOf = (name) => { const f = name.replace(/[-_ ]?(?<![\w.])\d+(\.\d+)?[BM](?![a-z])/gi, "").trim(); return f.length > 1 ? f : name; };
  const sized = (m) => m.size_params && !m.title.toLowerCase().includes(m.size_params.toLowerCase()) ? m.title + " (" + m.size_params + ")" : m.title;
  const link = (v) => /^https?:\/\//.test(v || "") ? v : "";

  /* ---------- published data ---------- */
  function models() {
    return RAW.models.map((m) => {
      const [y, mo, d] = m.date ? m.date.split("-").map(Number) : [], x = m.extra;
      const row = {
        id: "m:" + m.name, title: m.name, venue: x.Venue || m.org, year: y || null, month: mo ? MONTHS[mo - 1] : "", day: d || null,
        before_encoder: x["Before encoder"] || "", encoder: m.encoder, after_encoder: m.reduction, text_encoder: x["Text encoder"] || "",
        projector: m.projector, after_projector: x["After projector"] || "", decoder: m.llm,
        size_params: m.size == null ? "" : m.size < 1 ? +(m.size * 1000).toFixed(1) + "M" : m.size + "B",
        flops: x.FLOPs || "", citations: x.Citations || "", quality: x.Quality || "", code: x.Code || (m.open ? "Yes" : "No"), ckpt: m.link || (m.open ? "Yes" : "No"),
        notes: x.Notes || "", source: m.source, edit: "0",
      };
      BENCH.forEach((b) => { row[b.key] = m.scores[b.name] == null ? "" : m.scores[b.name]; });
      return row;
    });
  }

  const BASELINE = new Set(["Unpruned", "No image tokens"]);
  function pruning() {
    const paperName = {};
    Object.entries(RAW.methods).forEach(([name, m]) => { const id = (m.paper.match(/\d{4}\.\d{4,5}(v\d+)?/) || [])[0]; if (id && !paperName[id]) paperName[id] = name; });
    const versions = {};
    RAW.pruning.forEach((r) => {
      const v = versions[r.method + r.base] = versions[r.method + r.base] || { stages: new Set(), sources: new Set() };
      v.stages.add(r.stage); v.sources.add(r.source);
    });
    return RAW.pruning.map((r) => {
      const m = RAW.methods[r.method] || {}, v = versions[r.method + r.base], more = [];
      if (v.stages.size > 1) more.push(r.stage.toLowerCase().replace("llm", "LLM"));
      if (v.sources.size > 1 && r.source && paperName[r.source] !== r.method) more.push("in " + (paperName[r.source] || r.source));
      const row = {
        id: "p:" + [r.method, r.stage, r.base, r.tokens, r.source].join("|"), Pruning_Method: r.method, variant: r.method + (more.length ? " (" + more.join(", ") + ")" : ""),
        Venue: m.venue || "Baseline", Year: m.year || null, Pruning_Location: r.stage || (BASELINE.has(r.method) ? "None" : "Not stated"), Pruned_Target: BASELINE.has(r.method) ? "None" : "Visual tokens",
        VLM: r.base, Token_Retention: String(r.tokens), FLOPs: r.flops == null ? "" : r.flops, "Inference (ms)": r.latency == null ? "" : r.latency,
        GitHub: m.code || "", paper: m.paper || "", checked: r.checked, auto: r.auto,
        source: r.source ? "https://arxiv.org/abs/" + r.source : m.paper || "", sourceName: r.source ? (paperName[r.source] || "arXiv") + " paper" : m.paper ? r.method + " paper" : "", edit: "0",
      };
      PRUNE_BENCH.forEach((b) => { row[b.key] = r.scores[b.name] == null ? "" : r.scores[b.name]; });
      return row;
    });
  }

  /* ---------- entries added by the visitor ---------- */
  // Only these are stored in the browser, so updates to the published data always show up.
  // They are temporary: each one is deleted a week after it was added.
  const DAYS = 7, DAY = 864e5;
  const daysLeft = (r) => Math.max(1, Math.ceil((r.added + DAYS * DAY - Date.now()) / DAY));
  const leaves = (r) => { const n = daysLeft(r); return n === 1 ? "less than a day left" : n + " days left"; };
  const lastDay = (r) => new Date(r.added + DAYS * DAY).toLocaleDateString("en", { day: "numeric", month: "long" });
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); return true; } catch (e) { return false; } };
  const KEYS = { models: ["vlmhub.models", "vlmTimeline"], pruning: ["vlmhub.pruning", "pruningTimeline"] };
  function own(kind) {
    let rows = read(KEYS[kind][0]);
    // Entries added in the earlier version of the hub are carried over.
    if (!rows) rows = (read(KEYS[kind][1]) || []).filter((r) => String(r.edit) === "1");
    // The week of an entry from before this rule starts now. A date in the future means the clock was changed.
    const now = Date.now();
    return rows.map((r, i) => tidy(kind, Object.assign({}, r, { id: r.id || "u:" + kind + now + i, edit: "1", source: "you", added: r.added > 0 && r.added <= now ? r.added : now }))).filter((r) => r.added + DAYS * DAY > now);
  }
  function tidy(kind, r) {
    if (kind === "pruning") Object.assign(r, { variant: r.Pruning_Method, Year: num(r.Year), Token_Retention: String(r.Token_Retention || ""), sourceName: "Added by you", checked: true, source: "" });
    else Object.assign(r, { year: num(r.year), day: num(r.day), size_params: String(r.size_params || "") });
    return r;
  }
  const store = reactive({ models: models().concat(own("models")), pruning: pruning().concat(own("pruning")) });
  const persist = (kind) => write(KEYS[kind][0], JSON.stringify(store[kind].filter((r) => r.edit === "1")));
  function save(kind, entry) {
    const row = tidy(kind, Object.assign({}, entry, { edit: "1", source: "you", id: entry.id || "u:" + kind + Date.now() + Math.random().toString(36).slice(2, 7), added: entry.added || Date.now() }));
    const at = store[kind].findIndex((r) => r.id === row.id);
    if (at < 0) store[kind].push(row); else store[kind].splice(at, 1, row);
    return persist(kind);
  }
  // Published entries can never be removed here.
  function remove(kind, ids) { const gone = new Set([].concat(ids)); store[kind] = store[kind].filter((r) => r.edit !== "1" || !gone.has(r.id)); return persist(kind); }
  const mine = (kind) => store[kind].filter((r) => r.edit === "1");
  function expire() {
    Object.keys(KEYS).forEach((kind) => { const old = mine(kind).filter((r) => r.added + DAYS * DAY <= Date.now()).map((r) => r.id); if (old.length) remove(kind, old); });
  }
  Object.keys(KEYS).forEach(persist);
  setInterval(expire, 6e4);
  document.addEventListener("visibilitychange", expire);

  /* ---------- page state ---------- */
  const ui = reactive({ theme: document.documentElement.dataset.theme === "dark" ? "dark" : "light", message: "", section: "compare", page: { vlm: "timeline", pruning: "timeline" }, detail: null, asking: null, draft: null });
  let timer;
  function say(text) { ui.message = text; clearTimeout(timer); timer = setTimeout(() => { ui.message = ""; }, 3500); }
  function setTheme(name) { document.documentElement.dataset.theme = name; ui.theme = name; write("theme", name); }
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
  // Reading ui.theme makes every chart redraw with the right colours when the theme changes.
  const token = (name) => ui.theme && getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const tone = (i) => "var(--s" + (i + 1) + ")";

  // Keep each entry on its colour until it is removed. `from` is the first colour to use.
  function assign(before, ids, limit) {
    const after = {};
    ids.slice(0, limit).forEach((id) => { if (before[id] != null && before[id] < limit) after[id] = before[id]; });
    ids.slice(0, limit).forEach((id) => { if (after[id] == null) { const used = new Set(Object.values(after)); let i = 0; while (used.has(i)) i++; after[id] = i; } });
    return after;
  }
  function useTones(ids, limit) {
    const tones = Vue.ref({});
    watch(ids, (list) => { tones.value = assign(tones.value, list, limit); }, { immediate: true, deep: true, flush: "sync" });
    return tones;
  }

  const unique = (rows, key) => [...new Set(rows.map((r) => r[key]).filter((v) => v !== "" && v != null))].sort((a, b) => typeof a === "number" ? a - b : String(a).localeCompare(String(b), "en", { numeric: true }));
  const fold = (t) => String(t).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const matches = (query, ...parts) => { const hay = fold(parts.filter(Boolean).join(" ")); return fold(query).split(/\s+/).every((w) => hay.includes(w)); };

  function download(name, headers, rows) {
    const cell = (v) => { v = String(v == null ? "" : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const url = URL.createObjectURL(new Blob([[headers, ...rows].map((r) => r.map(cell).join(",")).join("\n") + "\n"], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name + "_" + new Date().toISOString().slice(0, 10) + ".csv" });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say("Saved " + a.download);
  }
  const issue = (title, body) => RAW.repo ? RAW.repo + "/issues/new?title=" + encodeURIComponent(title) + "&body=" + encodeURIComponent(body) : "";

  /* ---------- charts ---------- */
  Chart.defaults.font.family = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
  if (calm) Chart.defaults.animation = false;
  const base = () => ({
    responsive: true, maintainAspectRatio: false, animation: calm ? false : { duration: 350 },
    plugins: {
      legend: { position: "bottom", labels: { color: token("--ink"), usePointStyle: true, pointStyleWidth: 28, padding: 16, font: { size: 13 },
        generateLabels: (chart) => chart.data.datasets.map((d, i) => ({ text: d.label, datasetIndex: i, hidden: !chart.isDatasetVisible(i), pointStyle: "line", strokeStyle: d.borderColor, lineWidth: 3, lineDash: d.borderDash || [], fontColor: token("--ink") })) } },
      tooltip: { backgroundColor: token("--ink"), titleColor: token("--bg"), bodyColor: token("--bg"), padding: 10, cornerRadius: 6, boxPadding: 5, usePointStyle: true },
    },
  });
  const axis = (title, more) => Object.assign({ title: { display: true, text: title, color: token("--muted"), font: { size: 13 } }, ticks: { color: token("--muted") }, grid: { color: token("--line") }, border: { color: token("--line") } }, more);

  // entries: [{ label, row, tone, dash }], benches: [{ key(row), label }]
  function radar(entries, benches) {
    const options = base();
    options.scales = { r: { min: 0, max: 100, angleLines: { color: token("--line") }, grid: { color: token("--line") }, pointLabels: { color: token("--ink"), font: { size: 13, weight: "600" } }, ticks: { stepSize: 25, color: token("--muted"), backdropColor: "transparent" } } };
    options.plugins.tooltip.callbacks = { label: (c) => { const b = benches[c.dataIndex], e = entries[c.datasetIndex], k = b.keyOf ? b.keyOf(e) : b.key; return " " + e.label + ": " + show(e.row[k], k) + (b.max >= 1000 ? " of " + b.max : ""); } };
    return markRaw({ type: "radar", options, data: { labels: benches.map((b) => b.label), datasets: entries.map((e) => {
      const color = token("--s" + (e.tone + 1)), values = benches.map((b) => { const k = b.keyOf ? b.keyOf(e) : b.key, v = percent(e.row[k], k); return v == null ? null : Math.min(100, v); });
      // A shape with missing corners must not look filled.
      return { label: e.label, spanGaps: false, borderColor: color, backgroundColor: color + "14", fill: !values.includes(null), borderWidth: 2, borderDash: e.dash ? [6, 4] : [], pointBackgroundColor: color, pointBorderColor: token("--panel"), pointBorderWidth: 1, pointRadius: 4, pointHoverRadius: 6, data: values };
    }) } });
  }

  const ChartBox = {
    props: { config: Object, label: String, height: { type: Number, default: 440 } },
    template: `<div class="chart" :style="{height: height + 'px'}"><canvas ref="canvas" role="img" :aria-label="label"></canvas></div>`,
    mounted() { this.draw(); this.stop = watch(() => this.config, () => this.draw(), { flush: "post" }); },
    beforeUnmount() { this.stop(); if (this.chart) this.chart.destroy(); },
    methods: { draw() { if (this.chart) this.chart.destroy(); this.chart = this.config ? markRaw(new Chart(this.$refs.canvas, this.config)) : null; } },
  };

  /* ---------- components ---------- */
  const SubTabs = {
    props: ["pages", "section"],
    setup: (p) => ({ ui, go: (id) => { ui.page[p.section] = id; } }),
    template: `<nav class="subtabs" aria-label="Pages"><button v-for="[id, name] in pages" :key="id" type="button" :aria-current="ui.page[section] === id ? 'page' : null" @click="go(id)">{{ name }}</button></nav>`,
  };

  // Search box, list with check marks, and chips for what is selected.
  const Picker = {
    props: { items: Array, modelValue: Array, max: Number, tones: Object, title: String, placeholder: String, dash: Boolean, short: Boolean },
    emits: ["update:modelValue"],
    data: () => ({ query: "" }),
    computed: {
      found() { return this.query ? this.items.filter((i) => matches(this.query, i.label, i.sub, i.find)) : this.items; },
      chosen() { return this.modelValue.map((id) => this.items.find((i) => i.id === id)).filter(Boolean); },
    },
    methods: {
      tone,
      toggle(id) {
        if (this.modelValue.includes(id)) return this.$emit("update:modelValue", this.modelValue.filter((i) => i !== id));
        if (this.max && this.chosen.length >= this.max) return say("You can select up to " + this.max + ". Remove one first.");
        this.$emit("update:modelValue", this.chosen.map((c) => c.id).concat(id));
      },
    },
    template: `<div class="picker">
      <h3>{{ title }} <span class="count">{{ chosen.length }}{{ max ? ' of ' + max : '' }}</span></h3>
      <slot></slot>
      <div class="chips" v-if="chosen.length">
        <span class="chip" v-for="c in chosen" :key="c.id"><i v-if="tones && tones[c.id] != null" :class="{ dash }" :style="{'--c': tone(tones[c.id])}"></i>{{ c.label }}<button type="button" :aria-label="'Remove ' + c.label" @click="toggle(c.id)">×</button></span>
        <button type="button" class="btn small" @click="$emit('update:modelValue', [])">Clear all</button>
      </div>
      <input type="search" v-model="query" :placeholder="placeholder" :aria-label="placeholder" autocomplete="off">
      <div class="options" :class="{ short }" role="group" :aria-label="title">
        <button v-for="i in found" :key="i.id" type="button" role="checkbox" :aria-checked="String(modelValue.includes(i.id))" @click="toggle(i.id)"><span class="tick" aria-hidden="true"></span><span>{{ i.label }}<small v-if="i.sub">{{ i.sub }}</small></span></button>
        <p v-if="!found.length" class="empty small">Nothing matches your search.</p>
      </div></div>`,
  };

  const Checks = {
    props: { options: Array, modelValue: Array, title: String, scroll: Boolean },
    emits: ["update:modelValue"],
    methods: { flip(k) { const on = this.modelValue.includes(k); this.$emit("update:modelValue", this.options.map((o) => o.key).filter((x) => x === k ? !on : this.modelValue.includes(x))); } },
    template: `<fieldset class="checks" :class="{ scroll }"><legend>{{ title }}</legend>
      <div class="btns"><button type="button" class="btn small" @click="$emit('update:modelValue', options.map(o => o.key))">Select all</button><button type="button" class="btn small" @click="$emit('update:modelValue', [])">Clear</button></div>
      <div class="boxes"><label v-for="o in options" :key="o.key"><input type="checkbox" :checked="modelValue.includes(o.key)" @change="flip(o.key)">{{ o.label }}</label></div></fieldset>`,
  };

  // columns: { key, label, left, sort(row), text(row), href(row), bench }
  const DataTable = {
    props: { columns: Array, rows: Array, clickable: Boolean, best: Boolean, tones: Object, limit: { type: Number, default: 60 }, start: Array },
    emits: ["open"],
    data() { return { by: this.start ? this.start[0] : "", dir: this.start ? this.start[1] : 1, all: false }; },
    computed: {
      sorted() {
        const c = this.columns.find((x) => x.key === this.by);
        if (!c) return this.rows;
        const value = (r) => c.sort ? c.sort(r) : c.bench ? num(r[c.key]) : r[c.key];
        const blank = (v) => v == null || v === "";
        return this.rows.map((r) => [value(r), r]).sort(([a], [b]) => blank(a) || blank(b) ? blank(a) - blank(b) : (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "en", { numeric: true })) * this.dir).map((x) => x[1]);
      },
      shown() { return this.all ? this.sorted : this.sorted.slice(0, this.limit); },
      top() { const t = {}; if (this.best && this.rows.length > 1) this.columns.filter((c) => c.bench).forEach((c) => { t[c.key] = Math.max(...this.rows.map((r) => num(r[c.key])).filter((v) => v != null)); }); return t; },
    },
    methods: {
      tone, num,
      order(c) { if (this.by === c.key) this.dir = -this.dir; else { this.by = c.key; this.dir = c.left ? 1 : -1; } },
      text(r, c) { return c.bench ? show(r[c.key], c.key) : c.text ? c.text(r) || "–" : r[c.key] == null || r[c.key] === "" ? "–" : r[c.key]; },
      href: (r, c) => c.href ? c.href(r) : "",
      state(c) { return this.by === c.key ? (this.dir > 0 ? "ascending" : "descending") : "none"; },
    },
    template: `<div class="tablewrap" tabindex="0" role="region" aria-label="Table, scrolls sideways"><table>
      <thead><tr><th v-for="c in columns" :key="c.key" scope="col" :class="{ left: c.left }" :aria-sort="state(c)"><button type="button" @click="order(c)">{{ c.label }}</button></th></tr></thead>
      <tbody><tr v-for="r in shown" :key="r.id" :class="{ click: clickable }" @click="clickable && $emit('open', r)">
        <template v-for="(c, i) in columns" :key="c.key">
          <th v-if="!i" scope="row"><i v-if="tones && tones[r.id] != null" class="swatch" :style="{'--c': tone(tones[r.id])}"></i><button v-if="clickable" type="button" class="plain" @click.stop="$emit('open', r)">{{ text(r, c) }}</button><template v-else>{{ text(r, c) }}</template></th>
          <td v-else :class="{ left: c.left, best: c.bench && num(r[c.key]) != null && num(r[c.key]) === top[c.key] }" :title="c.left ? text(r, c) : null"><a v-if="href(r, c)" :href="href(r, c)" target="_blank" rel="noopener" @click.stop>{{ text(r, c) }}</a><template v-else>{{ text(r, c) }}</template></td>
        </template></tr></tbody></table></div>
      <button v-if="sorted.length > shown.length" type="button" class="btn more" @click="all = true">Show all {{ sorted.length }}</button>`,
  };

  // One property per line, one selected entry per column.
  const Properties = {
    props: ["rows", "fields", "name"],
    methods: { link, text: (r, f) => { const v = f.text ? f.text(r) : r[f.key]; return v == null || v === "" ? "–" : v; }, filled(f) { return !f.optional || this.rows.some((r) => r[f.key]); } },
    template: `<div class="tablewrap" tabindex="0" role="region" aria-label="Comparison table"><table class="props"><thead><tr><th scope="col">Property</th><th v-for="r in rows" :key="r.id" scope="col" class="left">{{ name(r) }}</th></tr></thead>
      <tbody><template v-for="f in fields" :key="f.key"><tr v-if="filled(f)"><th scope="row">{{ f.label }}</th><td v-for="r in rows" :key="r.id" class="left wrap"><a v-if="link(text(r, f))" :href="text(r, f)" target="_blank" rel="noopener">Link</a><template v-else>{{ text(r, f) }}</template></td></tr></template></tbody></table></div>`,
  };

  const Bars = {
    props: ["entries", "benches"],
    methods: { show, tone, num, width(e, b) { const top = Math.max(...this.entries.map((x) => num(x.row[b.key]) || 0)); return top ? 100 * (num(e.row[b.key]) || 0) / top + "%" : 0; } },
    template: `<div class="panels"><figure class="figure" v-for="b in benches" :key="b.key"><figcaption>{{ b.label }}</figcaption>
      <div class="barrow" v-for="e in entries" :key="e.id" :style="{'--tone': tone(e.tone)}"><span>{{ e.label }}</span><b v-if="num(e.row[b.key]) != null">{{ show(e.row[b.key], b.key) }}</b><span v-else class="none">Not reported</span><div class="track"><div class="fill" v-if="num(e.row[b.key]) != null" :style="{ width: width(e, b) }"></div></div></div></figure></div>`,
  };

  // sections: [{ title, fields: [{ key, label, type, options, hint, wide }] }]
  const EntryForm = {
    props: ["sections", "entry"],
    template: `<fieldset v-for="s in sections" :key="s.title" class="fields"><legend>{{ s.title }}</legend>
      <label v-for="f in s.fields" :key="f.key" :class="{ wide: f.wide }"><span>{{ f.label }}</span>
        <select v-if="f.options" v-model="entry[f.key]"><option value="">–</option><option v-for="o in f.options" :key="o">{{ o }}</option></select>
        <textarea v-else-if="f.type === 'text'" v-model="entry[f.key]" rows="3" :placeholder="f.hint"></textarea>
        <input v-else v-model="entry[f.key]" :type="f.type || 'text'" :step="f.type === 'number' ? 1 : null" :required="f.required" :placeholder="f.hint"></label></fieldset>`,
  };

  // Every way to delete goes through one question, shown by main.js.
  const askDelete = (kind, rows) => { ui.asking = { kind, rows }; };
  const titleOf = (kind, r) => kind === "models" ? r.title : r.Pruning_Method;
  function askPermanent(kind, r, sections) {
    const noun = kind === "models" ? "VLM" : "pruning method";
    ui.draft = { subject: "Please add a " + noun + ": " + titleOf(kind, r), text: "I would like this " + noun + " to be added permanently.\n\nWhere the numbers come from (link to the paper): \n\n" + sections.flatMap((s) => s.fields).filter((f) => r[f.key] !== "" && r[f.key] != null).map((f) => f.label + ": " + r[f.key]).join("\n") };
    ui.detail = null; ui.section = "contact";
  }

  // Shown above each timeline while the visitor has entries of their own.
  const OwnEntries = {
    props: { kind: String, noun: String },
    computed: { list() { return mine(this.kind); } },
    methods: { leaves, name(r) { return titleOf(this.kind, r); }, ask(rows) { askDelete(this.kind, rows); }, open(r) { ui.detail = this.kind === "models" ? { kind: "model", row: r } : { kind: "method", name: r.Pruning_Method }; } },
    template: `<div v-if="list.length" class="own" role="region" aria-label="Your temporary entries"><div class="own-head"><p><strong>Your temporary {{ list.length === 1 ? noun : noun + 's' }}</strong> Only you can see {{ list.length === 1 ? 'it' : 'them' }}, in this browser. Deleted after ${DAYS} days.</p><button type="button" class="btn small danger" @click="ask(list)">{{ list.length === 1 ? 'Delete' : 'Delete all ' + list.length }}</button></div>
      <ul><li v-for="r in list" :key="r.id"><button type="button" class="own-name" @click="open(r)">{{ name(r) }}<small>{{ leaves(r) }}</small></button><button type="button" class="own-x" :aria-label="'Delete ' + name(r)" @click="ask([r])">×</button></li></ul></div>`,
  };

  // The colour legend of a timeline, which is also its filter. Nothing picked means everything is shown.
  const LegendFilter = {
    props: { label: String, options: Array, modelValue: Array }, emits: ["update:modelValue"],
    computed: { total() { return this.options.reduce((n, o) => n + o.count, 0); } },
    methods: { toggle(name) {
      const next = this.modelValue.includes(name) ? this.modelValue.filter((n) => n !== name) : this.modelValue.concat(name);
      this.$emit("update:modelValue", next.length === this.options.length ? [] : next);
    } },
    template: `<div class="pick" role="group" :aria-label="'Show by ' + label.toLowerCase()"><span>{{ label }}</span><button type="button" :aria-pressed="String(!modelValue.length)" @click="$emit('update:modelValue', [])">All<small>{{ total }}</small></button>
      <button v-for="o in options" :key="o.name" type="button" :aria-pressed="String(modelValue.includes(o.name))" :disabled="!o.count && !modelValue.includes(o.name)" :style="{ '--c': o.tone }" @click="toggle(o.name)"><i></i>{{ o.name }}<small>{{ o.count }}</small></button></div>`,
  };

  const Dialog = {
    props: { title: String, narrow: Boolean }, emits: ["close"],
    mounted() { this.$refs.box.showModal(); },
    // close() hands the focus back to where it was; Esc arrives as the dialog's own close event.
    methods: { shut() { this.$refs.box.close(); this.$emit("close"); } },
    template: `<dialog ref="box" :class="{ narrow }" :aria-label="title" @close="$emit('close')" @click.self="shut"><div class="inside"><header><h2>{{ title }}</h2><button type="button" class="btn small" @click="shut">Close</button></header><slot></slot></div></dialog>`,
  };

  // Add and Edit work the same way for models and pruning results.
  function editor(kind, { sections, blank, nameKey, noun, meta, find }) {
    const Add = {
      components: { EntryForm }, setup: () => ({ sections, noun, DAYS }),
      data: () => ({ entry: blank() }),
      methods: {
        clear() { this.entry = blank(); },
        contact() { ui.section = "contact"; },
        add() {
          const name = String(this.entry[nameKey]).trim();
          if (!name) return say("Fill in the name first.");
          const kept = save(kind, Object.assign({}, this.entry, { [nameKey]: name }));
          say(kept ? name + " added for " + DAYS + " days. Only you can see it." : name + " added, but this browser blocks saving, so it is lost on reload");
          this.clear();
          ui.page[kind === "models" ? "vlm" : "pruning"] = "timeline";
        },
      },
      template: `<div class="panel-head"><h2>Add a {{ noun }}</h2><p>Try it on the timeline and in every comparison next to the published results.</p></div>
        <div class="warning" role="note"><strong>Your entry is temporary</strong><p>It stays in this browser, where only you can see it, and is deleted after {{ DAYS }} days. It is not published, because we cannot check where the numbers come from.</p><p>To have it added permanently, <button type="button" class="linklike" @click="contact">get in touch</button> and include a link to the paper.</p></div>
        <form class="entry" @submit.prevent="add"><entry-form :sections="sections" :entry="entry"></entry-form><div class="btns"><button class="btn primary">Add {{ noun }}</button><button type="button" class="btn" @click="clear">Clear</button></div></form>`,
    };
    const Edit = {
      components: { EntryForm }, setup: () => ({ sections, noun, meta }),
      data: () => ({ query: "", entry: null }),
      computed: {
        mine: () => mine(kind),
        found() { return this.mine.filter((r) => matches(this.query, ...find.map((k) => r[k]))); },
      },
      methods: {
        name: (r) => r[nameKey], leaves, lastDay,
        permanent() { askPermanent(kind, this.entry, sections); },
        open(r) { this.entry = Object.assign(blank(), r); },
        add() { ui.page[kind === "models" ? "vlm" : "pruning"] = "add"; },
        keep() { if (!String(this.entry[nameKey]).trim()) return say("The name cannot be empty."); save(kind, this.entry); say(this.entry[nameKey] + " updated"); this.entry = null; },
        drop() { askDelete(kind, [this.entry]); },
      },
      // The entry may be deleted, or expire, while it is open.
      watch: { mine(list) { if (this.entry && !list.some((r) => r.id === this.entry.id)) this.entry = null; } },
      template: `<div v-if="!entry"><div class="panel-head"><h2>Edit your entries</h2><p>You can change or delete what you added in this browser. Each entry is deleted after ${DAYS} days. Published entries cannot be changed here.</p></div>
        <template v-if="mine.length"><div class="controls"><input type="search" v-model="query" placeholder="Search your entries" aria-label="Search your entries"></div>
          <ul class="mine"><li v-for="r in found" :key="r.id"><button type="button" @click="open(r)"><strong>{{ name(r) }}</strong><span>{{ meta(r) }} · {{ leaves(r) }}</span></button></li></ul><p v-if="!found.length" class="empty">Nothing matches your search.</p></template>
        <p v-else class="empty">You have not added anything yet. <button type="button" class="btn" @click="add">Add a {{ noun }}</button></p></div>
      <div v-else><div class="panel-head"><h2>Editing {{ name(entry) }}</h2><p>Temporary: it is deleted on {{ lastDay(entry) }}. Saving changes does not extend this.</p></div>
        <form class="entry" @submit.prevent="keep"><entry-form :sections="sections" :entry="entry"></entry-form>
          <div class="btns"><button class="btn primary">Save changes</button><button type="button" class="btn" @click="entry = null">Cancel</button><button type="button" class="btn" @click="permanent">Ask to add it permanently</button><button type="button" class="btn danger" @click="drop">Delete</button></div></form></div>`,
    };
    return { Add, Edit };
  }

  return { RAW, MONTHS, QUALITY, BENCH, PRUNE_BENCH, BASELINE, topOf, num, show, percent, amount, shortAmount, familyOf, sized, link, store, save, remove, titleOf, lastDay, askDelete, ui, say, setTheme, calm, token, tone, assign, useTones, unique, matches, download, issue, read, write, base, axis, radar, editor,
    parts: { ChartBox, SubTabs, Picker, Checks, DataTable, Properties, Bars, EntryForm, OwnEntries, LegendFilter, HubDialog: Dialog } };
})();
