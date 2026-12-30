/* Pruning methods: timeline, add, comparison, search, benchmarks, token curves, awaiting scores, edit. */
(function () {
  "use strict";
  const { RAW, PRUNE_BENCH, BASELINE, store, ui, num, show, link, unique, matches, token, tone, parts } = Hub;
  const PAGES = [["timeline", "Timeline"], ["add", "Add pruning method"], ["comparison", "Comparison"], ["search", "Search"], ["benchmarks", "Benchmarks"], ["curves", "Tokens vs. score"], ["awaiting", "Awaiting scores"], ["edit", "Edit"]];
  const LIMIT = 8;
  const STAGES = RAW.stages, stageTone = (s) => { const i = STAGES.indexOf(s); return i < 0 ? "var(--ghost)" : tone([0, 2, 1, 6][i]); };
  const full = (r) => r.variant + ", " + r.VLM + ", " + (r.Token_Retention || "?") + " tokens";
  Hub.pruneLabel = full;

  const FIELDS = [
    { title: "Method", fields: [{ key: "Pruning_Method", label: "Method name", hint: "FastV", required: true }, { key: "Venue", label: "Venue", hint: "CVPR 2026" }, { key: "Year", label: "Year", type: "number", required: true },
      { key: "Pruning_Location", label: "Pruning location", options: STAGES }, { key: "Pruned_Target", label: "Pruned target", hint: "Visual tokens" }, { key: "GitHub", label: "GitHub", hint: "https://github.com/…" }] },
    { title: "Setup", fields: [{ key: "VLM", label: "VLM", hint: "LLaVA-1.5-7B" }, { key: "Token_Retention", label: "Tokens kept", hint: "192" }, { key: "FLOPs", label: "FLOPs (T)", hint: "1.3" }, { key: "Inference (ms)", label: "Inference (ms)" }] },
    { title: "Benchmarks", fields: PRUNE_BENCH.map((b) => ({ key: b.key, label: b.label, hint: b.max >= 1000 ? "out of " + b.max : "" })) },
  ];
  const blank = () => Object.assign(Object.fromEntries(FIELDS.flatMap((s) => s.fields).map((f) => [f.key, ""])), { Year: new Date().getFullYear(), Pruned_Target: "Visual tokens" });
  const { Add, Edit } = Hub.editor("pruning", { sections: FIELDS, blank, nameKey: "Pruning_Method", noun: "pruning method", find: ["Pruning_Method", "VLM", "Venue", "Pruning_Location"],
    meta: (r) => [r.Year, r.VLM || "No VLM", r.Pruning_Location || "No location", (r.Token_Retention || "?") + " tokens"].join(" · ") });

  // One group per method, oldest first.
  const groups = Vue.computed(() => {
    const found = new Map(), published = new Set(store.pruning.filter((r) => r.edit !== "1").map((r) => r.Pruning_Method));
    // Results of the visitor get a group of their own, so they never change a published method.
    const group = (r) => r.edit === "1" && published.has(r.Pruning_Method) ? r.Pruning_Method + " (yours)" : r.Pruning_Method;
    store.pruning.filter((r) => !BASELINE.has(r.Pruning_Method)).slice().sort((a, b) => (a.Year || 9999) - (b.Year || 9999) || a.Pruning_Method.localeCompare(b.Pruning_Method))
      .forEach((r) => { const k = group(r); if (!found.has(k)) found.set(k, []); found.get(k).push(r); });
    return [...found].map(([title, list]) => {
      let places = unique(list, "Pruning_Location");
      if (places.length > 1) places = places.filter((p) => p !== "Not stated");
      return { id: title, title, list, first: list[0], places: places.join(", "), targets: unique(list, "Pruned_Target").join(", "), stage: places.length > 1 ? "Multi-stage" : places[0] };
    });
  });
  const UNSTATED = "Not stated", stageName = (g) => STAGES.includes(g.stage) ? g.stage : UNSTATED;
  const open = (row) => { ui.detail = { kind: "method", name: row.Pruning_Method }; };

  const Page = { MethodTimeline: {
    components: parts, data: () => ({ layout: "horizontal", stages: [] }),
    computed: {
      stageOptions: () => STAGES.concat(UNSTATED).map((name) => ({ name, tone: stageTone(name), count: groups.value.filter((g) => stageName(g) === name).length })),
      shown() { return groups.value.filter((g) => !this.stages.length || this.stages.includes(stageName(g))); },
      items() { return this.shown.map((g) => ({ key: g.title, title: g.title, year: g.first.Year, tone: stageTone(g.stage), sub: g.first.Venue, temp: g.list.every((r) => r.edit === "1"), list: g.list, tech: g.places, rows: [{ id: g.title, label: g.title, row: g.first }] })); },
    },
    methods: {
      open: ({ row }) => open(row),
      drop: (g) => Hub.askDelete("pruning", g.list),
      save() {
        const cols = ["Pruning_Method", "Venue", "Year", "Pruning_Location", "Pruned_Target", "VLM", "Token_Retention"].map((k) => [k, k]).concat(PRUNE_BENCH.map((b) => [b.label, b.key]), [["FLOPs (T)", "FLOPs"], ["Inference (ms)", "Inference (ms)"], ["GitHub", "GitHub"], ["Source", "source"]]);
        Hub.download("pruning_methods", cols.map((c) => c[0]), (this.stages.length ? this.shown.flatMap((g) => g.list) : store.pruning).map((r) => cols.map((c) => r[c[1]])));
      },
    },
    template: `<div class="controls"><div class="switch" role="group" aria-label="Layout"><button type="button" :aria-pressed="String(layout === 'horizontal')" @click="layout = 'horizontal'">Horizontal</button><button type="button" :aria-pressed="String(layout === 'vertical')" @click="layout = 'vertical'">Vertical</button></div><button type="button" class="btn end" @click="save">Export CSV</button></div>
      <own-entries kind="pruning" noun="pruning method"></own-entries>
      <legend-filter label="Location" :options="stageOptions" v-model="stages"></legend-filter>
      <timeline :groups="items" :layout="layout" :rows="3" noun="methods" @open="open" @remove="drop"></timeline>`,
  } };

  const PROPS = [["Venue", "Venue", (g) => g.first.Venue], ["Year", "Year", (g) => g.first.Year], ["places", "Pruning location"], ["targets", "Pruned target"], ["configs", "Configurations", (g) => g.list.length], ["GitHub", "GitHub", (g) => g.first.GitHub], ["paper", "Paper", (g) => g.first.paper]].map(([key, label, text]) => ({ key, label, text }));
  Page.MethodComparison = {
    components: parts, data: () => ({ ids: ["FastV", "VisionZip", "SVD-Prune"], PROPS }),
    computed: { items: () => groups.value.map((g) => ({ id: g.id, label: g.title, sub: [g.first.Venue, String(g.first.Venue).includes(g.first.Year) ? "" : g.first.Year].filter(Boolean).join(", ") })), rows() { return this.ids.map((id) => groups.value.find((g) => g.id === id)).filter(Boolean); } },
    methods: { link, title: (g) => g.title, value: (g, p) => (p.text ? p.text(g) : g[p.key]) || "–", details: (g) => open(g.first), drop(id) { this.ids = this.ids.filter((i) => i !== id); } },
    template: `<picker short title="Methods to compare" :items="items" v-model="ids" :max="5" placeholder="Search methods"></picker>
      <template v-if="rows.length"><div class="cards"><article v-for="g in rows" :key="g.id"><header><h3>{{ g.title }}</h3><button type="button" class="btn small" :aria-label="'Remove ' + g.title" @click="drop(g.id)">Remove</button></header>
        <dl><div v-for="p in PROPS" :key="p.key"><dt>{{ p.label }}</dt><dd><a v-if="link(value(g, p))" :href="value(g, p)" target="_blank" rel="noopener">Link</a><template v-else>{{ value(g, p) }}</template></dd></div></dl><button type="button" class="btn small" @click="details(g)">All scores</button></article></div>
        <h3 class="block">Side by side</h3><properties :rows="rows" :fields="PROPS" :name="title"></properties></template>
      <p v-else class="empty">Select two to five methods to compare them.</p>`,
  };

  const scoreColumns = (list) => list.map((b) => ({ key: b.key, label: b.label, bench: true }));
  const COLUMNS = [{ key: "variant", label: "Method", left: true }, { key: "Venue", label: "Venue", left: true }, { key: "Year", label: "Year" }, { key: "Pruning_Location", label: "Location", left: true }, { key: "Pruned_Target", label: "Target", left: true }, { key: "VLM", label: "VLM", left: true },
    { key: "Token_Retention", label: "Tokens", sort: (r) => num(r.Token_Retention) }, ...scoreColumns(PRUNE_BENCH), { key: "FLOPs", label: "FLOPs (T)", sort: (r) => num(r.FLOPs) }, { key: "Inference (ms)", label: "Inference (ms)", sort: (r) => num(r["Inference (ms)"]) },
    { key: "source", label: "Scores from", left: true, sort: (r) => r.sourceName, text: (r) => r.sourceName + (r.auto ? " (read automatically)" : r.edit === "1" || !r.checked ? " (not checked)" : ""), href: (r) => r.source }];
  const none = () => ({ q: "", year: "", venue: "", place: "", target: "" });
  Page.MethodSearch = {
    components: parts, data: () => ({ f: none(), version: 0, COLUMNS }),
    computed: {
      lists: () => ({ year: unique(store.pruning, "Year"), venue: unique(store.pruning, "Venue"), place: unique(store.pruning, "Pruning_Location"), target: unique(store.pruning, "Pruned_Target") }), total: () => store.pruning.length,
      rows() { const f = this.f; return store.pruning.filter((r) => (!f.year || r.Year === f.year) && (!f.venue || r.Venue === f.venue) && (!f.place || r.Pruning_Location === f.place) && (!f.target || r.Pruned_Target === f.target) && matches(f.q, r.variant, r.Venue, r.Pruning_Location, r.Pruned_Target, r.VLM)); },
    },
    methods: { open, clear() { this.f = none(); this.version++; } },
    template: `<div class="controls"><input type="search" v-model="f.q" placeholder="Search method, venue, VLM or location" aria-label="Search pruning results" class="big">
      <label v-for="[k, name] in [['year', 'Year'], ['venue', 'Venue'], ['place', 'Location'], ['target', 'Target']]" :key="k">{{ name }} <select v-model="f[k]"><option value="">All</option><option v-for="v in lists[k]" :key="v" :value="v">{{ v }}</option></select></label>
      <button type="button" class="btn" @click="clear">Clear filters</button></div>
      <p class="hint" role="status">Showing {{ rows.length }} of {{ total }} results. Click a row for the method, or a heading to sort.</p>
      <data-table v-if="rows.length" :key="version" :columns="COLUMNS" :rows="rows" clickable @open="open"></data-table><p v-else class="empty">Nothing matches. Try fewer filters.</p>`,
  };

  const scored = Vue.computed(() => store.pruning.filter((r) => PRUNE_BENCH.some((b) => num(r[b.key]) != null)));
  const options = (key) => unique(scored.value, key).map((v) => ({ key: v, label: v }));
  Page.MethodBenchmarks = {
    components: parts,
    setup() {
      const f = Vue.reactive({ methods: ["Unpruned", "FastV", "SparseVLM", "VisionZip", "CDPruner"], vlms: ["LLaVA-1.5-7B"], tokens: ["64", "576"] });
      // As before: an empty filter means "all", and nothing is selected while all three are empty.
      const ids = Vue.computed(() => !f.methods.length && !f.vlms.length && !f.tokens.length ? [] : scored.value.filter((r) => (!f.methods.length || f.methods.includes(r.Pruning_Method)) && (!f.vlms.length || f.vlms.includes(r.VLM)) && (!f.tokens.length || f.tokens.includes(r.Token_Retention))).map((r) => r.id));
      return { f, ids, tones: Hub.useTones(ids, LIMIT) };
    },
    data: () => ({ keys: PRUNE_BENCH.map((b) => b.key).filter((k) => k !== "MME"), PRUNE_BENCH, LIMIT }),
    computed: {
      methods: () => options("Pruning_Method"), vlms: () => options("VLM"), tokens: () => options("Token_Retention"),
      rows() { const s = new Set(this.ids); return scored.value.filter((r) => s.has(r.id)); },
      benches() { return PRUNE_BENCH.filter((b) => this.keys.includes(b.key)); },
      entries() { return this.rows.filter((r) => this.tones[r.id] != null).map((r) => ({ id: r.id, label: full(r), row: r, tone: this.tones[r.id] })); },
      chart() { return this.entries.length && this.benches.length > 2 ? Hub.radar(this.entries, this.benches) : null; },
      columns() { return [{ key: "variant", label: "Method", left: true }, { key: "VLM", label: "VLM", left: true }, { key: "Token_Retention", label: "Tokens", sort: (r) => num(r.Token_Retention) }].concat(scoreColumns(this.benches)); },
    },
    methods: { open },
    template: `<div class="filters3"><checks scroll title="Methods" :options="methods" v-model="f.methods"></checks><checks scroll title="VLMs" :options="vlms" v-model="f.vlms"></checks><checks scroll title="Tokens kept" :options="tokens" v-model="f.tokens"></checks></div>
      <checks title="Benchmarks" :options="PRUNE_BENCH" v-model="keys"></checks><p class="hint" role="status">{{ rows.length }} results match your filters.<template v-if="rows.length > LIMIT"> Charts show the first {{ LIMIT }}; the table has all of them.</template> A gap in a line means the score is not reported.</p>
      <template v-if="rows.length && benches.length"><div class="figure" v-if="chart"><chart-box :config="chart" label="Radar chart of the selected pruning results" :height="560"></chart-box></div><p v-else class="empty">Select at least three benchmarks to draw the radar chart.</p>
        <h3 class="block">Scores</h3><data-table :columns="columns" :rows="rows" :tones="tones" best clickable @open="open"></data-table><h3 class="block">Score by score</h3><bars :entries="entries" :benches="benches"></bars></template>
      <p v-else class="empty">Select methods, VLMs or token counts above.</p>`,
  };

  Page.MethodCurves = {
    components: parts,
    setup() { const ids = Vue.ref(["SVD-Prune (vision encoder)", "CDPruner", "VisionZip"]); return { ids, tones: Hub.useTones(ids, 5) }; },
    data: () => ({ vlm: "LLaVA-1.5-7B", bench: "GQA", PRUNE_BENCH }),
    computed: {
      vlms: () => unique(store.pruning, "VLM"),
      rows() { return store.pruning.filter((r) => r.VLM === this.vlm && num(r[this.bench]) != null && num(r.Token_Retention) > 0); },
      curves() { const c = {}; this.rows.filter((r) => !BASELINE.has(r.Pruning_Method)).forEach((r) => (c[r.variant] = c[r.variant] || []).push({ x: num(r.Token_Retention), y: num(r[this.bench]) })); Object.values(c).forEach((l) => l.sort((a, b) => a.x - b.x)); return c; },
      items() { return Object.keys(this.curves).sort((a, b) => a.localeCompare(b)).map((id) => ({ id, label: id })); },
      label() { return PRUNE_BENCH.find((b) => b.key === this.bench).label; },
      chart() {
        const names = Object.keys(this.curves), ref = this.rows.find((r) => r.Pruning_Method === "Unpruned");
        if (!names.length) return null;
        const xs = this.rows.map((r) => num(r.Token_Retention)), low = Math.min(...xs), high = Math.max(...xs), o = Hub.base(), marks = [1, 4, 9, 16, 32, 64, 128, 192, 288, 576, 640, 1440, 2880];
        o.scales = { x: Hub.axis("Visual tokens kept (log scale)", { type: "logarithmic", min: low * .9, max: high * 1.1, afterBuildTicks: (a) => { a.ticks = marks.filter((m) => m >= a.min && m <= a.max && (m !== 640 || this.vlm.includes("NeXT"))).map((value) => ({ value })); }, ticks: { color: token("--muted"), callback: String } }), y: Hub.axis(this.label) };
        o.plugins.legend.labels.filter = (i, d) => d.datasets[i.datasetIndex].main;
        o.plugins.tooltip.callbacks = { title: () => "", label: (c) => " " + c.dataset.label + ": " + show(c.parsed.y, this.bench) + (c.dataset.flat ? "" : " at " + c.parsed.x + " tokens") };
        const sets = names.map((n) => {
          const main = this.tones[n] != null, color = main ? token("--s" + (this.tones[n] + 1)) : token("--ghost");
          return { label: n, main, order: main ? 0 : 1, data: this.curves[n], borderColor: color + (main ? "" : "88"), backgroundColor: color, borderWidth: main ? 2.5 : 1.25, pointRadius: main ? 5 : 2.5, pointBorderColor: main ? token("--panel") : color, pointHoverRadius: 7 };
        });
        if (ref) sets.push({ label: "Unpruned (" + ref.Token_Retention + " tokens)", main: true, flat: true, order: 2, data: [{ x: low * .9, y: num(ref[this.bench]) }, { x: high * 1.1, y: num(ref[this.bench]) }], borderColor: token("--muted"), borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0 });
        return Vue.markRaw({ type: "line", data: { datasets: sets }, options: o });
      },
    },
    template: `<div class="controls"><label>VLM <select v-model="vlm"><option v-for="v in vlms" :key="v">{{ v }}</option></select></label><label>Benchmark <select v-model="bench"><option v-for="b in PRUNE_BENCH" :key="b.key" :value="b.key">{{ b.label }}</option></select></label></div>
      <div class="split"><div><picker title="Highlighted methods" :items="items" v-model="ids" :max="5" :tones="tones" placeholder="Search methods"></picker></div>
      <div><div class="figure" v-if="chart"><chart-box :config="chart" label="Score against visual tokens kept" :height="480"></chart-box></div><p v-else class="empty">No paper reports {{ label }} for this model.</p>
      <p class="hint">Each line is one method; grey lines are the ones you have not highlighted. Papers run their own evaluations, so small gaps may come from the setup. “In HiPrune” means the HiPrune authors measured it.</p></div></div>`,
  };

  Page.MethodAwaiting = {
    data: () => ({ q: "", all: false }),
    computed: { list() { return RAW.awaiting.filter((p) => matches(this.q, p.title, p.authors.join(" "))); }, shown() { return this.all ? this.list : this.list.slice(0, 30); } },
    methods: { people: (a) => a.length > 4 ? a.slice(0, 3).join(", ") + " and " + (a.length - 3) + " more" : a.join(", "), month: (d) => new Date(d).toLocaleDateString("en", { month: "short", year: "numeric", timeZone: "UTC" }), url: (id) => "https://arxiv.org/abs/" + id },
    template: `<div class="panel-head"><h2>New pruning papers without scores here</h2><p>LeanMLLM Hub found these in the last four months. Their tables could not be read automatically, or are still waiting to be read. Each paper is listed until its scores are added.</p></div>
      <div class="controls"><input type="search" v-model="q" class="big" placeholder="Search title or author" aria-label="Search papers"><span class="hint" role="status">{{ list.length }} papers</span></div>
      <div class="group pruning"><ul><li class="paper" v-for="p in shown" :key="p.arxiv"><div class="head"><h3><a :href="url(p.arxiv)" target="_blank" rel="noopener">{{ p.title }}</a></h3><time :datetime="p.date">{{ month(p.date) }}</time></div><p class="authors">{{ people(p.authors) }}</p><p class="summary">{{ p.summary }}</p>
        <div class="acts"><a :href="url(p.arxiv)" target="_blank" rel="noopener">arXiv</a><a v-if="p.code" :href="p.code" target="_blank" rel="noopener">Code</a><span class="venue" v-if="p.venue">{{ p.venue }}</span></div></li></ul></div>
      <button v-if="list.length > shown.length" type="button" class="btn more" @click="all = true">Show all {{ list.length }}</button>`,
  };

  Hub.parts.PruningSection = {
    components: Object.assign({ MethodAdd: Add, MethodEdit: Edit }, Page, parts),
    data: () => ({ ui, PAGES, view: { timeline: "MethodTimeline", add: "MethodAdd", comparison: "MethodComparison", search: "MethodSearch", benchmarks: "MethodBenchmarks", curves: "MethodCurves", awaiting: "MethodAwaiting", edit: "MethodEdit" } }),
    template: `<div><sub-tabs :pages="PAGES" section="pruning"></sub-tabs><keep-alive><component :is="view[ui.page.pruning]"></component></keep-alive></div>`,
  };

  Hub.parts.MethodDetail = {
    components: parts, props: ["detail"], emits: ["close"],
    computed: {
      list() { return store.pruning.filter((r) => r.Pruning_Method === this.detail.name); }, first() { return this.list[0]; }, own() { return this.list.filter((r) => r.edit === "1"); }, auto() { return this.list.some((r) => r.auto); },
      facts() { const r = this.first; return [["Venue", r.Venue], ["Year", r.Year], ["Pruning location", unique(this.list, "Pruning_Location").join(", ")], ["Pruned target", r.Pruned_Target], ["Paper", r.paper], ["GitHub", r.GitHub]]; },
      columns() { return COLUMNS.filter((c) => ["VLM", "Token_Retention", "source"].includes(c.key) || (c.key === "Pruning_Location" && unique(this.list, c.key).length > 1) || ((c.bench || c.key === "FLOPs" || c.key === "Inference (ms)") && this.list.some((r) => num(r[c.key]) != null))).sort((a, b) => (b.key === "VLM") - (a.key === "VLM")); },
    },
    methods: { link, lastDay: Hub.lastDay },
    template: `<hub-dialog :title="detail.name" @close="$emit('close')"><p v-if="own.length" class="warning slim">{{ own.length === list.length ? 'Added by you and not checked. Only you can see it, and it is deleted on ' + lastDay(own[0]) + '.' : 'Includes ' + own.length + ' of your own temporary results, marked “Added by you”.' }}</p><dl class="facts"><div v-for="f in facts" :key="f[0]"><dt>{{ f[0] }}</dt><dd><a v-if="link(f[1])" :href="f[1]" target="_blank" rel="noopener">{{ f[1].replace(/^https?:\\/\\//, '') }}</a><template v-else>{{ f[1] || '–' }}</template></dd></div></dl>
      <h3>Performance, {{ list.length }} configuration{{ list.length === 1 ? '' : 's' }}</h3><data-table :columns="columns" :rows="list" :start="['Token_Retention', -1]"></data-table><p v-if="auto" class="hint">These scores were read from the paper’s tables automatically. No one has checked them by hand yet, so look at the paper before you quote them.</p></hub-dialog>`,
  };
})();
