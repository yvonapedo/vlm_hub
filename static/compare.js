/* Models against pruning results on the benchmarks they share. */
(function () {
  "use strict";
  const { BENCH, store, ui, num, show, sized, unique, matches, parts } = Hub;
  const SHARED = BENCH.filter((b) => b.prune).map((b) => ({ key: b.key, label: b.label, max: b.max, keyOf: (e) => e.kind === "vlm" ? b.key : b.prune }));
  const reports = (row, keyOf, kind) => SHARED.some((b) => num(row[b.keyOf({ kind })]) != null);

  Hub.parts.CompareSection = {
    components: parts,
    setup() {
      const exists = (list, ids) => ids.filter((id) => list.some((r) => r.id === id));
      const prune = (method, tokens) => (store.pruning.find((r) => r.Pruning_Method === method && r.Token_Retention === tokens && r.VLM === "LLaVA-1.5-7B") || {}).id;
      const vlms = Vue.ref(exists(store.models, ["m:LLaVA-1.6-Vicuna-7B", "m:SmolVLM-Instruct"])), prunes = Vue.ref([prune("Unpruned", "576"), prune("CDPruner", "64")].filter(Boolean));
      return { vlms, prunes, vlmTones: Hub.useTones(vlms, 5), pruneOrder: Hub.useTones(prunes, 5) };
    },
    data: () => ({ keys: SHARED.map((b) => b.key), SHARED, f: { method: "", vlm: "", tokens: "" } }),
    computed: {
      vlmItems: () => store.models.filter((m) => reports(m, 0, "vlm")).map((m) => ({ id: m.id, label: sized(m), sub: m.venue })),
      lists: () => ({ method: unique(store.pruning, "Pruning_Method"), vlm: unique(store.pruning, "VLM"), tokens: unique(store.pruning, "Token_Retention") }),
      // Chips must survive a filter, so selected results always stay in the list.
      pruneItems() { const f = this.f; return store.pruning.filter((r) => reports(r, 0, "prune") && (this.prunes.includes(r.id) || ((!f.method || r.Pruning_Method === f.method) && (!f.vlm || r.VLM === f.vlm) && (!f.tokens || r.Token_Retention === f.tokens)))).map((r) => ({ id: r.id, label: Hub.pruneLabel(r), sub: r.sourceName })); },
      pruneTones() { return Object.fromEntries(Object.entries(this.pruneOrder).map(([id, i]) => [id, i + 5])); },
      benches() { return SHARED.filter((b) => this.keys.includes(b.key)); },
      entries() {
        const pick = (ids, list, kind, label, tones) => ids.map((id) => list.find((r) => r.id === id)).filter(Boolean).map((row) => ({ id: row.id, kind, row, label: label(row), tone: tones[row.id], dash: kind === "prune" }));
        return pick(this.vlms, store.models, "vlm", sized, this.vlmTones).concat(pick(this.prunes, store.pruning, "prune", Hub.pruneLabel, this.pruneTones));
      },
      chart() { return this.entries.length && this.benches.length > 2 ? Hub.radar(this.entries, this.benches) : null; },
      rows() { return this.entries.map((e) => Object.assign({ id: e.id, name: e.label, type: e.kind === "vlm" ? "VLM" : "Pruning", e }, Object.fromEntries(SHARED.map((b) => [b.key, e.row[b.keyOf(e)]])))); },
      columns() { return [{ key: "name", label: "Model or method", left: true }, { key: "type", label: "Type", left: true }].concat(this.benches.map((b) => ({ key: b.key, label: b.label, bench: true }))); },
      tones() { return Object.assign({}, this.vlmTones, this.pruneTones); },
    },
    methods: { open(r) { ui.detail = r.e.kind === "vlm" ? { kind: "model", row: r.e.row } : { kind: "method", name: r.e.row.Pruning_Method }; } },
    template: `<div><div class="panel-head"><h2>Prune a large model, or use a small one?</h2><p>Select up to five VLMs and five pruning results. Solid lines are VLMs, dashed lines are pruning results.</p></div>
      <div class="split"><div><picker title="VLMs" :items="vlmItems" v-model="vlms" :max="5" :tones="vlmTones" placeholder="Search VLMs"></picker>
        <picker title="Pruning results" :items="pruneItems" v-model="prunes" :max="5" :tones="pruneTones" dash placeholder="Search pruning results"><div class="mini"><select v-model="f.method" aria-label="Method"><option value="">All methods</option><option v-for="v in lists.method" :key="v">{{ v }}</option></select><select v-model="f.vlm" aria-label="VLM"><option value="">All VLMs</option><option v-for="v in lists.vlm" :key="v">{{ v }}</option></select><select v-model="f.tokens" aria-label="Tokens kept"><option value="">All token counts</option><option v-for="v in lists.tokens" :key="v">{{ v }}</option></select></div></picker>
        <checks title="Benchmarks" :options="SHARED" v-model="keys"></checks></div>
      <div><template v-if="entries.length"><div class="figure" v-if="chart"><chart-box :config="chart" label="Radar chart of the selected models and pruning results" :height="560"></chart-box></div><p v-else class="empty">Select at least three benchmarks to draw the radar chart.</p>
        <p class="hint">A gap in a line means the score is not reported. MME is drawn as a share of its maximum. Leaderboard and paper scores use different evaluation code, so read small differences with care.</p>
        <data-table v-if="benches.length" :columns="columns" :rows="rows" :tones="tones" best clickable @open="open"></data-table></template>
        <p v-else class="empty">Nothing selected. Choose VLMs or pruning results on the left.</p></div></div></div>`,
  };
})();
