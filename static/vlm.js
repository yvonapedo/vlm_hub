/* Vision-language models: timeline, add, comparison, flow, search, benchmarks, size chart, edit. */
(function () {
  "use strict";
  const { BENCH, topOf, MONTHS, QUALITY, store, ui, num, show, amount, shortAmount, familyOf, sized, link, unique, matches, token, tone, parts } = Hub;
  const PAGES = [["timeline", "Timeline"], ["add", "Add VLM"], ["comparison", "Comparison"], ["flow", "Flow"], ["search", "Search"], ["benchmarks", "Benchmarks"], ["size", "Size vs. score"], ["edit", "Edit"]];
  const LIMIT = 8;
  const released = (m) => (m.year || 9999) * 10000 + (MONTHS.indexOf(m.month) + 1) * 100 + (m.day || 0);
  const date = (m) => [m.day, m.month, m.year].filter(Boolean).join(" ");
  const tech = (m) => [m.before_encoder, m.encoder, m.after_encoder, m.projector, m.after_projector, m.decoder].filter((v) => v && v !== "None").join(" → ");
  const item = (m) => ({ id: m.id, label: sized(m), sub: m.venue, find: [m.encoder, m.decoder].join(" ") });
  const byId = (ids) => ids.map((id) => store.models.find((m) => m.id === id)).filter(Boolean);
  const start = (...names) => names.map((n) => "m:" + n).filter((id) => store.models.some((m) => m.id === id));
  const availability = (v) => link(v) ? "Link" : v;
  const SIZES = [["Up to 3B", 0, 3e9], ["3B to 10B", 3e9, 10e9], ["10B to 40B", 10e9, 40e9], ["Over 40B", 40e9, Infinity]];
  const SIZE_TONES = ["var(--z1)", "var(--z2)", "var(--z3)", "var(--z4)"];
  const UNKNOWN = "Size not disclosed", sizeName = (m) => { const n = amount(m.size_params), s = n == null ? null : SIZES.find(([, lo, hi]) => n > lo && n <= hi); return s ? s[0] : UNKNOWN; };
  const sizeTone = (m) => { const n = amount(m.size_params); return n == null ? "var(--ghost)" : SIZE_TONES[SIZES.findIndex(([, lo, hi]) => n > lo && n <= hi)]; };

  const FIELDS = [
    { title: "Model", fields: [{ key: "title", label: "Model name", hint: "LLaVA-1.5-7B", required: true }, { key: "venue", label: "Venue or organisation", hint: "CVPR" }, { key: "year", label: "Year", type: "number", required: true },
      { key: "month", label: "Month", options: MONTHS }, { key: "day", label: "Day", type: "number", hint: "15" }] },
    { title: "Architecture", fields: [{ key: "before_encoder", label: "Before encoder", hint: "Patch embedding" }, { key: "encoder", label: "Encoder", hint: "ViT-L/14" }, { key: "after_encoder", label: "After encoder", hint: "Token merging" },
      { key: "text_encoder", label: "Text encoder", hint: "BERT" }, { key: "projector", label: "Projector", hint: "2-layer MLP" }, { key: "after_projector", label: "After projector", hint: "LayerNorm" }, { key: "decoder", label: "Decoder", hint: "Vicuna-7B" }] },
    { title: "Details", fields: [{ key: "size_params", label: "Size (parameters)", hint: "7B or 500M" }, { key: "flops", label: "FLOPs", hint: "1.6T" }, { key: "code", label: "Code link", hint: "https://github.com/…" }, { key: "ckpt", label: "Checkpoint link", hint: "https://huggingface.co/…" },
      { key: "quality", label: "Quality", options: QUALITY }, { key: "citations", label: "Citations", type: "number" }, { key: "notes", label: "Notes", type: "text", wide: true }] },
    { title: "Benchmarks", fields: BENCH.map((b) => ({ key: b.key, label: b.label, hint: b.max >= 1000 ? "out of " + b.max : "" })) },
  ];
  const blank = () => Object.assign(Object.fromEntries(FIELDS.flatMap((s) => s.fields).map((f) => [f.key, ""])), { year: new Date().getFullYear() });
  const { Add, Edit } = Hub.editor("models", { sections: FIELDS, blank, nameKey: "title", noun: "VLM", find: ["title", "venue", "encoder", "decoder"],
    meta: (m) => [m.year, m.venue || "No venue", m.encoder || "No encoder", m.decoder || "No decoder"].join(" · ") });

  /* ---------- timeline ---------- */
  const Page = { ModelTimeline: {
    components: parts,
    data: () => ({ layout: "horizontal", by: "date", dir: 1, year: "", venue: "", sizes: [] }),
    computed: {
      years: () => unique(store.models, "year"), venues: () => unique(store.models, "venue"),
      inScope() { return store.models.filter((m) => (!this.year || m.year === this.year) && (!this.venue || m.venue === this.venue)); },
      sizeOptions() { return SIZES.map(([name], i) => [name, SIZE_TONES[i]]).concat([[UNKNOWN, "var(--ghost)"]]).map(([name, tone]) => ({ name, tone, count: this.inScope.filter((m) => sizeName(m) === name).length })); },
      rows() {
        const key = { date: released, name: (m) => m.title.toLowerCase(), params: (m) => amount(m.size_params), citations: (m) => num(m.citations), quality: (m) => { const q = QUALITY.indexOf(m.quality); return q < 0 ? null : -q; }, venue: (m) => (m.venue || "").toLowerCase() }[this.by];
        return this.inScope.filter((m) => !this.sizes.length || this.sizes.includes(sizeName(m))).map((m) => [key(m), m])
          .sort(([a, m], [b, n]) => a == null || b == null ? (a == null) - (b == null) : (a < b ? -1 : a > b ? 1 : 0) * this.dir || released(m) - released(n)).map((x) => x[1]);
      },
      groups() {
        const found = new Map();
        // Entries of the visitor never join a published family, which could move or recolour it.
        const published = new Set(this.rows.filter((m) => m.edit !== "1").map((m) => familyOf(m.title)));
        this.rows.forEach((m) => { const f = familyOf(m.title), k = m.edit === "1" ? (published.has(f) ? f + " (yours)" : f) : f; if (!found.has(k)) found.set(k, []); found.get(k).push(m); });
        return [...found].map(([title, list]) => ({ key: title, title, year: list[0].year, month: list[0].month, mark: this.mark(list[0]), date: date(list[0]), tone: sizeTone(list[0]), sub: list[0].venue, temp: list.every((m) => m.edit === "1"), note: list[0].notes, tech: tech(list[0]),
          rows: list.map((m) => ({ id: m.id, label: m.title, size: sized(m) === m.title ? "" : m.size_params, row: m })) }));
      },
    },
    methods: {
      // Heading of a column when the timeline is not in date order.
      mark(m) { return { name: m.title[0].toUpperCase(), params: m.size_params || "Undisclosed", citations: m.citations ? m.citations + " citations" : "No count", quality: m.quality || "Not rated", venue: m.venue || "No venue" }[this.by]; },
      drop(g) { Hub.askDelete("models", g.rows.map((r) => r.row)); },
      open({ row, group }) { ui.detail = row ? { kind: "model", row } : { kind: "family", group }; },
      save() {
        const cols = [["Venue", "venue"], ["Year", "year"], ["Month", "month"], ["Day", "day"], ["Title", "title"], ["before_encoder", "before_encoder"], ["Encoder", "encoder"], ["after_encoder", "after_encoder"], ["text_encoder", "text_encoder"], ["Projector", "projector"], ["after_projector", "after_projector"], ["Decoder", "decoder"],
          ["Size Params", "size_params"], ["FLOPs", "flops"], ["Code", "code"], ["CKPT", "ckpt"], ["Quality", "quality"], ["Citations", "citations"], ["Notes", "notes"], ["edit", "edit"]].concat(BENCH.map((b) => [b.label, b.key]));
        Hub.download("vlm_timeline", cols.map((c) => c[0]), this.rows.map((m) => cols.map((c) => m[c[1]])));
      },
    },
    template: `<div class="controls"><div class="switch" role="group" aria-label="Layout"><button type="button" :aria-pressed="String(layout === 'horizontal')" @click="layout = 'horizontal'">Horizontal</button><button type="button" :aria-pressed="String(layout === 'vertical')" @click="layout = 'vertical'">Vertical</button></div>
      <label>Sort by <select v-model="by"><option value="date">Date</option><option value="name">Name</option><option value="params">Parameters</option><option value="citations">Citations</option><option value="quality">Quality</option><option value="venue">Venue</option></select></label>
      <button type="button" class="btn" @click="dir = -dir">{{ dir > 0 ? '↑ Ascending' : '↓ Descending' }}</button>
      <label>Year <select v-model="year"><option value="">All</option><option v-for="y in years" :key="y" :value="y">{{ y }}</option></select></label>
      <label>Venue <select v-model="venue"><option value="">All</option><option v-for="v in venues" :key="v">{{ v }}</option></select></label>
      <button type="button" class="btn end" @click="save">Export CSV</button></div>
      <own-entries kind="models" noun="VLM"></own-entries>
      <legend-filter label="Size" :options="sizeOptions" v-model="sizes"></legend-filter>
      <timeline :groups="groups" :layout="layout" :dated="by === 'date'" @open="open" @remove="drop"></timeline>`,
  } };

  /* ---------- comparison ---------- */
  const AXES = [["size_params", "Parameters"], ["flops", "FLOPs"], ["citations", "Citations"], ["year", "Year"]].concat(BENCH.map((b) => [b.key, b.label]));
  const LOG = new Set(["size_params", "flops", "citations"]);
  const measure = (m, key) => key === "size_params" || key === "flops" ? amount(m[key]) : num(m[key]);
  const pointNames = { id: "names", afterDatasetsDraw(chart) {
    const c = chart.ctx; c.save(); c.font = "600 12px system-ui"; c.fillStyle = token("--ink");
    chart.data.datasets.forEach((d, i) => { if (d.named) chart.getDatasetMeta(i).data.forEach((p) => { const end = p.x > chart.chartArea.right - 130; c.textAlign = end ? "right" : "left"; c.fillText(d.label, p.x + (end ? -12 : 12), p.y - 6); }); });
    c.restore();
  } };
  function scatter(datasets, xKey, yKey, xName, yName) {
    const o = Hub.base(), points = datasets.flatMap((d) => d.data);
    const scale = (side, key, name) => {
      const values = points.map((p) => p[side]), low = Math.min(...values), high = Math.max(...values), pad = (high - low) * .08 || 1;
      if (!LOG.has(key)) return Hub.axis(name, { suggestedMin: Math.max(0, low - pad), suggestedMax: Math.min(topOf[key] || Infinity, high + pad), ticks: { color: token("--muted"), callback: (v) => key === "year" ? (Number.isInteger(v) ? String(v) : "") : +v.toFixed(2) } });
      // Round steps on the log axis; closer ones when the values span less than a factor of ten.
      const min = low * .8, max = high * 1.25, steps = max / min < 12 ? [1, 1.5, 2, 3, 4, 5, 6, 8] : max / min < 2000 ? [1, 2, 5] : [1];
      const marks = Array.from({ length: 16 }, (_, e) => steps.map((n) => n * 10 ** e)).flat().filter((v) => v >= min && v <= max);
      return Hub.axis(name + " (log scale)", { type: "logarithmic", min, max, afterBuildTicks: (a) => { a.ticks = marks.map((value) => ({ value })); }, ticks: { color: token("--muted"), autoSkip: false, callback: shortAmount } });
    };
    o.scales = { x: scale("x", xKey, xName), y: scale("y", yKey, yName) };
    o.layout = { padding: { top: 14, right: 14 } };
    o.plugins.legend.display = false;
    const text = (v, key) => key === "year" ? String(v) : LOG.has(key) ? shortAmount(v) : show(v, key);
    o.plugins.tooltip.callbacks = { title: () => "", label: (c) => " " + c.raw.name + ": " + xName + " " + text(c.raw.x, xKey) + ", " + yName + " " + text(c.raw.y, yKey) };
    return Vue.markRaw({ type: "scatter", data: { datasets }, options: o, plugins: [pointNames] });
  }

  Page.ModelComparison = {
    components: parts,
    setup() { const ids = Vue.ref(start("LLaVA-1.6-Vicuna-7B", "LLaVA-OneVision-7B", "Qwen2.5-VL-3B")); return { ids, tones: Hub.useTones(ids, 5) }; },
    data: () => ({ x: "size_params", y: "mmvet", AXES }),
    computed: {
      items: () => store.models.map(item), rows() { return byId(this.ids); },
      points() { return this.rows.map((m) => ({ m, x: measure(m, this.x), y: measure(m, this.y) })).filter((p) => p.x != null && p.y != null); },
      chart() {
        if (!this.points.length) return null;
        const name = (k) => AXES.find((a) => a[0] === k)[1];
        return scatter(this.points.map((p) => ({ label: sized(p.m), named: true, data: [{ x: p.x, y: p.y, name: sized(p.m) }], backgroundColor: token("--s" + (this.tones[p.m.id] + 1)), borderColor: token("--panel"), borderWidth: 2, pointRadius: 8, pointHoverRadius: 10 })), this.x, this.y, name(this.x), name(this.y));
      },
      groups() { return this.rows.slice().sort((a, b) => released(a) - released(b)).map((m) => ({ key: m.id, title: m.title, year: m.year, month: m.month, date: date(m), tone: tone(this.tones[m.id]), sub: m.venue, rows: [{ id: m.id, label: m.title, size: sized(m) === m.title ? "" : m.size_params, row: m }] })); },
      fields: () => [["venue", "Venue"], ["year", "Year"], ["date", "Release date", date], ["before_encoder", "Before encoder", 0, 1], ["encoder", "Encoder"], ["after_encoder", "After encoder", 0, 1], ["text_encoder", "Text encoder", 0, 1], ["projector", "Projector"], ["after_projector", "After projector", 0, 1], ["decoder", "Decoder"],
        ["size_params", "Size (parameters)"], ["flops", "FLOPs"], ["code", "Code"], ["ckpt", "Checkpoint"], ["quality", "Quality"], ["citations", "Citations"], ["notes", "Notes"]].map(([key, label, text, optional]) => ({ key, label, text: text || null, optional })),
    },
    methods: { sized, open({ row }) { ui.detail = { kind: "model", row }; } },
    template: `<picker short title="Models to compare" :items="items" v-model="ids" :max="5" :tones="tones" placeholder="Search by name, encoder or decoder"></picker>
      <template v-if="rows.length"><h3 class="block">Timeline</h3><timeline :groups="groups" layout="horizontal" @open="open"></timeline>
        <h3 class="block">Chart</h3><div class="controls"><label>Horizontal axis <select v-model="x"><option v-for="a in AXES" :key="a[0]" :value="a[0]">{{ a[1] }}</option></select></label><label>Vertical axis <select v-model="y"><option v-for="a in AXES" :key="a[0]" :value="a[0]">{{ a[1] }}</option></select></label>
          <span class="hint" v-if="points.length < rows.length">{{ rows.length - points.length }} left out: no value for one of these axes.</span></div>
        <div class="figure" v-if="chart"><chart-box :config="chart" label="Scatter chart of the selected models" :height="380"></chart-box></div><p v-else class="empty">None of these models has a value for both axes.</p>
        <h3 class="block">Properties</h3><properties :rows="rows" :fields="fields" :name="sized"></properties></template>
      <p v-else class="empty">Select two to five models to compare them.</p>`,
  };

  /* ---------- flow ---------- */
  Page.ModelFlow = {
    components: parts, data: () => ({ ids: start("LLaVA-OneVision-7B"), playing: !Hub.calm }),
    computed: { items: () => store.models.map(item), rows() { return byId(this.ids); } },
    template: `<picker short title="Models to draw" :items="items" v-model="ids" :max="5" placeholder="Search models"></picker>
      <template v-if="rows.length"><div class="controls"><button type="button" class="btn" @click="playing = !playing">{{ playing ? 'Pause animation' : 'Play animation' }}</button><span class="hint">Blue is text, green is the image, purple is both after fusion. The number of blocks only hints at the size of each part.</span></div>
        <flow-diagram v-for="m in rows" :key="m.id" :model="m" :playing="playing"></flow-diagram></template>
      <p v-else class="empty">Select a model to see how text and image move through it.</p>`,
  };

  /* ---------- search ---------- */
  const benchColumns = (list) => list.map((b) => ({ key: b.key, label: b.label, bench: true }));
  const COLUMNS = [{ key: "title", label: "Name", left: true, text: (m) => m.title }, { key: "venue", label: "Venue", left: true }, { key: "year", label: "Year" }, { key: "month", label: "Month", left: true, sort: (m) => MONTHS.indexOf(m.month) + 1 || null },
    { key: "size_params", label: "Parameters", sort: (m) => amount(m.size_params) }, { key: "before_encoder", label: "Before encoder", left: true }, { key: "encoder", label: "Encoder", left: true }, { key: "after_encoder", label: "After encoder", left: true }, { key: "text_encoder", label: "Text encoder", left: true },
    { key: "projector", label: "Projector", left: true }, { key: "after_projector", label: "After projector", left: true }, { key: "decoder", label: "Decoder", left: true }, { key: "flops", label: "FLOPs", sort: (m) => amount(m.flops) }, { key: "code", label: "Code", left: true, text: (m) => availability(m.code), href: (m) => link(m.code) },
    { key: "ckpt", label: "Checkpoint", left: true, text: (m) => availability(m.ckpt), href: (m) => link(m.ckpt) }, { key: "quality", label: "Quality", left: true, sort: (m) => { const q = QUALITY.indexOf(m.quality); return q < 0 ? null : q; } }, { key: "citations", label: "Citations", sort: (m) => num(m.citations) }, { key: "notes", label: "Notes", left: true }];
  const none = () => ({ q: "", year: "", venue: "", quality: "", code: "", ckpt: "" });
  const has = (v) => !!v && v !== "No" && v !== "-";
  Page.ModelSearch = {
    components: parts, data: () => ({ f: none(), QUALITY, version: 0 }),
    computed: {
      years: () => unique(store.models, "year"), venues: () => unique(store.models, "venue"), total: () => store.models.length,
      rows() {
        const f = this.f, want = (v, m) => !v || (v === "yes") === has(m);
        return store.models.filter((m) => (!f.year || m.year === f.year) && (!f.venue || m.venue === f.venue) && (!f.quality || m.quality === f.quality) && want(f.code, m.code) && want(f.ckpt, m.ckpt) && matches(f.q, m.title, m.venue, m.encoder, m.projector, m.after_encoder, m.decoder, m.notes, m.size_params, m.flops))
          .sort((a, b) => released(a) - released(b));
      },
      // Architecture columns nobody has filled in are left out.
      columns: () => COLUMNS.filter((c) => !/^(before|after|text)_/.test(c.key) || store.models.some((m) => m[c.key])).concat(benchColumns(BENCH)),
    },
    methods: { open(row) { ui.detail = { kind: "model", row }; }, clear() { this.f = none(); this.version++; } },
    template: `<div class="controls"><input type="search" v-model="f.q" placeholder="Search name, venue, encoder, decoder or notes" aria-label="Search models" class="big">
      <label>Year <select v-model="f.year"><option value="">All</option><option v-for="y in years" :key="y" :value="y">{{ y }}</option></select></label>
      <label>Venue <select v-model="f.venue"><option value="">All</option><option v-for="v in venues" :key="v">{{ v }}</option></select></label>
      <label>Quality <select v-model="f.quality"><option value="">All</option><option v-for="q in QUALITY" :key="q">{{ q }}</option></select></label>
      <label>Code <select v-model="f.code"><option value="">All</option><option value="yes">Available</option><option value="no">Not available</option></select></label>
      <label>Checkpoint <select v-model="f.ckpt"><option value="">All</option><option value="yes">Available</option><option value="no">Not available</option></select></label>
      <button type="button" class="btn" @click="clear">Clear filters</button></div>
      <p class="hint" role="status">Showing {{ rows.length }} of {{ total }} models. Click a row for details, or a heading to sort.</p>
      <data-table v-if="rows.length" :key="version" :columns="columns" :rows="rows" clickable @open="open"></data-table><p v-else class="empty">No model matches. Try fewer filters.</p>`,
  };

  /* ---------- benchmarks ---------- */
  Page.ModelBenchmarks = {
    components: parts,
    setup() { const ids = Vue.ref(start("LLaVA-1.6-Vicuna-7B", "SmolVLM-Instruct", "Qwen2.5-VL-3B")); return { ids, tones: Hub.useTones(ids, LIMIT) }; },
    data: () => ({ keys: ["mmmu", "mathvista", "sqa", "textvqa", "pope", "mme_total", "mmbench", "mmvet"], BENCH, LIMIT }),
    computed: {
      items: () => store.models.filter((m) => BENCH.some((b) => num(m[b.key]) != null)).map(item), rows() { return byId(this.ids); },
      benches() { return BENCH.filter((b) => this.keys.includes(b.key)); },
      entries() { return this.rows.filter((m) => this.tones[m.id] != null).map((m) => ({ id: m.id, label: sized(m), row: m, tone: this.tones[m.id] })); },
      chart() { return this.entries.length && this.benches.length > 2 ? Hub.radar(this.entries, this.benches) : null; },
      columns() { return [{ key: "title", label: "Model", left: true }, { key: "size_params", label: "Size", sort: (m) => amount(m.size_params) }].concat(benchColumns(this.benches)); },
    },
    methods: { open(row) { ui.detail = { kind: "model", row }; } },
    template: `<div class="split"><div><picker title="Models" :items="items" v-model="ids" :tones="tones" placeholder="Search models with scores"></picker><checks title="Benchmarks" :options="BENCH" v-model="keys"></checks></div>
      <div><template v-if="rows.length && benches.length"><div class="figure" v-if="chart"><chart-box :config="chart" label="Radar chart of the selected models" :height="520"></chart-box></div><p v-else class="empty">Select at least three benchmarks to draw the radar chart.</p>
        <p class="hint">A gap in a line means the score is not reported. MME and OCRBench are drawn as a share of their maximum.<template v-if="rows.length > LIMIT"> Charts show the first {{ LIMIT }} of {{ rows.length }} models; the table has all of them.</template></p>
        </template><p v-else class="empty">Select models and benchmarks to compare them.</p></div></div>
      <template v-if="rows.length && benches.length"><h3 class="block">Scores</h3><data-table :columns="columns" :rows="rows" :tones="tones" best clickable @open="open"></data-table>
        <h3 class="block">Score by score</h3><bars :entries="entries" :benches="benches"></bars></template>`,
  };

  /* ---------- size against score, all models ---------- */
  Page.ModelSize = {
    components: parts, data: () => ({ y: "mmbench", BENCH }),
    computed: {
      rows() { return store.models.filter((m) => num(m[this.y]) != null && amount(m.size_params)); },
      hidden() { return store.models.filter((m) => num(m[this.y]) != null && !amount(m.size_params)).length; },
      chart() {
        const b = BENCH.find((x) => x.key === this.y);
        return this.rows.length ? scatter([{ label: b.label, data: this.rows.map((m) => ({ x: amount(m.size_params), y: num(m[this.y]), name: m.title, id: m.id })), backgroundColor: token("--compact") + "99", borderColor: token("--panel"), borderWidth: 1, pointRadius: 5, pointHoverRadius: 8 }], "size_params", this.y, "Parameters", b.label) : null;
      },
    },
    template: `<div class="controls"><label>Benchmark <select v-model="y"><option v-for="b in BENCH" :key="b.key" :value="b.key">{{ b.label }}</option></select></label></div>
      <div class="figure" v-if="chart"><chart-box :config="chart" label="Score of every model against its size" :height="480"></chart-box></div><p v-else class="empty">No model has both a size and this score.</p>
      <p class="hint">{{ rows.length }} models. {{ hidden }} more have a score but do not disclose their size.</p>`,
  };

  Hub.parts.VlmSection = {
    components: Object.assign({ ModelAdd: Add, ModelEdit: Edit }, Page, parts),
    data: () => ({ ui, PAGES, view: { timeline: "ModelTimeline", add: "ModelAdd", comparison: "ModelComparison", flow: "ModelFlow", search: "ModelSearch", benchmarks: "ModelBenchmarks", size: "ModelSize", edit: "ModelEdit" } }),
    template: `<div><sub-tabs :pages="PAGES" section="vlm"></sub-tabs><keep-alive><component :is="view[ui.page.vlm]"></component></keep-alive></div>`,
  };

  /* ---------- details ---------- */
  Hub.parts.ModelDetail = {
    components: parts, props: ["detail"], emits: ["close"],
    computed: {
      m() { return this.detail.row; },
      facts() { const m = this.m; return [["Venue", m.venue], ["Released", date(m)], ["Before encoder", m.before_encoder, 1], ["Encoder", m.encoder], ["After encoder", m.after_encoder, 1], ["Text encoder", m.text_encoder, 1], ["Projector", m.projector], ["After projector", m.after_projector, 1], ["Decoder", m.decoder], ["Size", m.size_params], ["FLOPs", m.flops], ["Quality", m.quality], ["Citations", m.citations], ["Code", m.code], ["Checkpoint", m.ckpt]].filter((f) => f[1] || !f[2]); },
      scores() { return BENCH.filter((b) => num(this.m[b.key]) != null); },
      from() { return { leaderboard: "Scores from the OpenVLM Leaderboard.", authors: "Scores reported by the authors.", you: "Added by you. Not checked." }[this.m.source]; },
    },
    methods: { link, show, lastDay: Hub.lastDay, pick(row) { ui.detail = { kind: "model", row }; } },
    template: `<hub-dialog v-if="detail.kind === 'family'" :title="detail.group.title" @close="$emit('close')"><p>{{ detail.group.rows.length }} versions. Choose one for its details.</p><ul class="mine"><li v-for="r in detail.group.rows" :key="r.id"><button type="button" @click="pick(r.row)"><strong>{{ r.label }}</strong><span>{{ r.row.size_params || 'Size not disclosed' }}</span></button></li></ul></hub-dialog>
      <hub-dialog v-else :title="m.title" @close="$emit('close')"><p v-if="m.edit === '1'" class="warning slim">Added by you and not checked. Only you can see it, and it is deleted on {{ lastDay(m) }}.</p><dl class="facts"><div v-for="f in facts" :key="f[0]"><dt>{{ f[0] }}</dt><dd><a v-if="link(f[1])" :href="f[1]" target="_blank" rel="noopener">{{ f[1].replace(/^https?:\\/\\//, '') }}</a><template v-else>{{ f[1] || '–' }}</template></dd></div></dl>
        <p v-if="m.notes">{{ m.notes }}</p><template v-if="scores.length"><h3>Benchmarks</h3><dl class="facts scores"><div v-for="b in scores" :key="b.key"><dt>{{ b.label }}</dt><dd>{{ show(m[b.key], b.key) }}</dd></div></dl><p class="hint">{{ from }}</p></template><p v-else class="hint">No scores yet.</p></hub-dialog>`,
  };
})();
