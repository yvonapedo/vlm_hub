/* The timeline: a stage you drag and zoom, or a vertical list by year.
   groups: [{ key, title, year, month, mark, date, tone, sub, note, tech, rows: [{ id, label, size, row }] }]
   dated: the groups are in date order, so they are gathered by year and month. Otherwise they simply follow each other. */
(function () {
  "use strict";
  const { ui, calm } = Hub;
  const RIBBON = 40, GAP = 14, LEAD = .42, MAX = 280, NOW = new Date().getFullYear();
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // Mouse pointers drawn in the colour of the section.
  function pointers(fill, edge) {
    const make = (size, x, y, body, spare) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><g fill="${fill}" stroke="${edge}" stroke-width="2" stroke-linejoin="round">${body}</g></svg>`)}") ${x} ${y}, ${spare}`;
    const disc = '<circle cx="20" cy="20" r="17"/>', line = (d) => `<path d="${d}" fill="none" stroke-width="3" stroke-linecap="round"/>`;
    return {
      "--cur": make(32, 3, 3, '<path d="M3 3 29 13 18 17.5 13.5 29Z"/><path d="M18 17.5 26 26" fill="none" stroke-width="5.5" stroke-linecap="round"/><path d="M18 17.5 26 26" fill="none" stroke="' + fill + '" stroke-width="2.6" stroke-linecap="round"/>', "default"),
      "--cur-drag": make(40, 20, 20, disc + line("M10 20h20M14 15l-5 5 5 5M26 15l5 5-5 5"), "grabbing"),
      "--cur-left": make(40, 20, 20, disc + line("M28 20H12M19 12l-8 8 8 8"), "pointer"),
      "--cur-right": make(40, 20, 20, disc + line("M12 20h16M21 12l8 8-8 8"), "pointer"),
    };
  }

  Hub.parts.Timeline = {
    props: { groups: Array, layout: String, legend: Array, dated: { type: Boolean, default: true }, rows: { type: Number, default: 7 }, noun: { type: String, default: "models" } },
    emits: ["open", "remove"],
    data: () => ({ width: 0, unit: 0, pan: 0, glide: false, dragging: false, guide: null, tip: null, cursors: {}, opened: null, all: false }),
    computed: {
      // Columns are placed in units of one column, so zooming only changes the unit.
      plan() {
        const columns = [], years = [], per = this.rows * 2;
        let x = 0, year, column;
        this.groups.forEach((g) => {
          if (this.dated && (!years.length || g.year !== year)) {
            if (years.length) years[years.length - 1].end = x;
            year = g.year; column = null;
            years.push({ key: "y" + years.length, year, start: x, count: 0 });
            x += LEAD;
          }
          const mark = this.dated ? g.month || "" : "";
          if (!column || column.mark !== mark || column.groups.length >= per) {
            const same = column && this.dated && column.mark === mark;
            column = { key: "c" + columns.length, mark, label: this.dated ? (same ? "" : mark.slice(0, 3)) : g.mark || "", year: g.year, x, groups: [] };
            columns.push(column); x += 1;
          }
          column.groups.push(g);
          if (this.dated) years[years.length - 1].count++;
        });
        if (years.length) years[years.length - 1].end = x + .15;
        const tall = Math.max(1, ...columns.map((c) => Math.ceil(c.groups.length / 2)));
        return { columns, years, units: x + .15, tall, most: Math.max(1, ...years.map((y) => y.count)) };
      },
      fit() { return this.width / this.plan.units; },
      least() { return Math.min(this.fit, 150); },
      level() { return this.unit < 66 ? "blocks" : this.unit < 172 ? "names" : "details"; },
      step() { return this.level === "details" ? 45 : 27; },
      axis() { return this.plan.tall * this.step + GAP + (!this.dated ? 14 : this.level === "blocks" ? 34 : 52); },
      height() { return this.axis + RIBBON + GAP + this.plan.tall * this.step + 12; },
      size() { return this.plan.units * this.unit; },
      chips() {
        return this.plan.columns.flatMap((c) => c.groups.map((g, i) => {
          const k = Math.floor(i / 2), up = i % 2 === 0;
          return { g, key: g.key, up, style: { "--c": g.tone, left: c.x * this.unit + 3 + "px", width: Math.max(6, this.unit - 6) + "px", height: this.step - 4 + "px", top: (up ? this.axis - GAP - (k + 1) * this.step + 2 : this.axis + RIBBON + GAP + k * this.step + 2) + "px" } };
        }));
      },
      stems() { return this.plan.columns.map((c) => { const n = c.groups.length, up = Math.ceil(n / 2) * this.step, down = Math.floor(n / 2) * this.step; return { key: c.key, style: { left: (c.x + .5) * this.unit + "px", top: this.axis - GAP - up + "px", height: up + down + RIBBON + 2 * GAP + "px" } }; }); },
      inView() { return this.plan.years.filter((y) => y.end * this.unit + this.pan > 24 && y.start * this.unit + this.pan < this.width - 24).map((y) => y.key); },
      more() { return { left: this.pan < -2, right: this.pan + this.size > this.width + 2 }; },
      // Vertical list: one section per year.
      sections() {
        if (!this.dated) return [{ key: "all", list: this.all ? this.groups : this.groups.slice(0, 40) }];
        const out = [];
        this.groups.forEach((g) => { if (!out.length || out[out.length - 1].year !== g.year) out.push({ key: "s" + g.year, year: g.year, list: [] }); out[out.length - 1].list.push(g); });
        return out;
      },
      isOpen() {
        if (this.opened) return this.opened;
        const now = this.current(this.sections);
        return now ? [now.key] : [];
      },
    },
    watch: {
      groups() { this.opened = null; this.all = false; this.tip = null; if (this.width) this.home(); },
      layout() { this.tip = null; this.$nextTick(() => this.observe()); },
      "ui.theme"() { this.$nextTick(() => this.tint()); },
    },
    setup: () => ({ ui }),
    mounted() { this.tint(); this.observe(); },
    activated() { this.tint(); },
    deactivated() { this.tip = this.guide = null; },
    beforeUnmount() { if (this.watcher) this.watcher.disconnect(); },
    methods: {
      tint() { const css = getComputedStyle(this.$refs.root); this.cursors = pointers((css.getPropertyValue("--tone") || css.getPropertyValue("--ink")).trim(), css.getPropertyValue("--panel").trim()); },
      observe() {
        if (this.watcher) this.watcher.disconnect();
        if (!this.$refs.stage) return;
        this.watcher = new ResizeObserver(() => requestAnimationFrame(() => {
          if (!this.$refs.stage) return;
          const w = this.$refs.stage.clientWidth;
          if (!w || w === this.width) return;
          const first = !this.width; this.width = w;
          if (first) this.home(); else this.zoomTo(this.unit, w / 2);
        }));
        this.watcher.observe(this.$refs.stage);
      },
      current: (list) => list.find((y) => y.year === NOW) || list.filter((y) => y.year && y.year < NOW).sort((a, b) => b.year - a.year)[0] || list[list.length - 1],
      limit(pan) { return this.size <= this.width ? (this.width - this.size) / 2 : clamp(pan, this.width - this.size, 0); },
      home() {
        this.glide = false;
        this.unit = clamp(this.fit, 142, 200);
        const y = this.dated && this.current(this.plan.years);
        if (y) this.show(y); else this.pan = this.limit(0);
      },
      // The whole year when it fits; otherwise its start. A short year keeps its neighbours in view.
      show(y) { const a = y.start * this.unit, b = y.end * this.unit; this.pan = this.limit(b - a > this.width ? -a : this.width / 2 - (a + b) / 2); },
      jump(y) { this.glide = true; this.show(y); },
      zoomTo(unit, at) { const point = (at - this.pan) / this.unit; this.unit = clamp(unit, this.least, MAX); this.pan = this.limit(at - point * this.unit); this.tip = null; },
      zoom(f) { this.glide = true; this.zoomTo(this.unit * f, this.width / 2); },
      whole() { this.glide = true; this.zoomTo(this.least, 0); },
      page(d) { this.glide = true; this.pan = this.limit(this.pan - d * this.width * .75); this.tip = null; },
      wheel(e) {
        const x = e.clientX - this.$refs.stage.getBoundingClientRect().left;
        if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.glide = false; this.zoomTo(this.unit * Math.exp(-clamp(e.deltaY, -60, 60) * .008), x); }
        else if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) { e.preventDefault(); this.glide = false; this.pan = this.limit(this.pan - (e.deltaX || e.deltaY)); this.tip = null; }
      },
      keys(e) {
        const act = { ArrowLeft: () => this.page(-.4), ArrowRight: () => this.page(.4), "+": () => this.zoom(1.35), "=": () => this.zoom(1.35), "-": () => this.zoom(1 / 1.35), 0: () => this.whole() }[e.key];
        if (act && !e.ctrlKey && !e.metaKey) { e.preventDefault(); act(); }
      },
      down(e) {
        if (e.button) return;
        this.touches = this.touches || new Map();
        if (e.isPrimary) { this.touches.clear(); this.moved = false; }
        this.touches.set(e.pointerId, e.clientX);
        this.grab = { x: e.clientX, pan: this.pan };
        if (this.touches.size === 2) { const [a, b] = [...this.touches.values()]; this.pinch = { gap: Math.max(20, Math.abs(a - b)), unit: this.unit }; }
      },
      move(e) {
        const box = this.$refs.stage.getBoundingClientRect(), x = e.clientX - box.left;
        if (this.touches && this.touches.has(e.pointerId)) {
          this.touches.set(e.pointerId, e.clientX);
          if (this.touches.size === 2) { const [a, b] = [...this.touches.values()]; this.moved = true; this.glide = false; this.zoomTo(this.pinch.unit * Math.max(20, Math.abs(a - b)) / this.pinch.gap, (a + b) / 2 - box.left); return; }
          if (!this.dragging && Math.abs(e.clientX - this.grab.x) > 4) { this.dragging = this.moved = true; this.glide = false; this.tip = this.guide = null; this.$refs.stage.setPointerCapture(e.pointerId); }
          if (this.dragging) { this.pan = this.limit(this.grab.pan + e.clientX - this.grab.x); return; }
        }
        if (e.pointerType === "touch" || !this.dated) return;
        const at = (x - this.pan) / this.unit, c = this.plan.columns.find((k) => at >= k.x && at < k.x + 1);
        if (!c) { this.guide = null; return; }
        const n = this.plan.columns.filter((k) => k.year === c.year && k.mark === c.mark).reduce((s, k) => s + k.groups.length, 0);
        this.guide = { x, text: [c.mark, c.year || "Undated"].filter(Boolean).join(" ") + (c.mark ? ", " + n : ""), side: x > this.width - 90 ? "end" : x < 90 ? "start" : "" };
      },
      up(e) {
        if (this.touches) this.touches.delete(e.pointerId);
        this.dragging = false;
        const left = this.touches && [...this.touches.values()][0];
        if (left != null) this.grab = { x: left, pan: this.pan };
      },
      leave() { this.guide = null; },
      drop(g) { if (this.moved) { this.moved = false; return; } this.tip = null; this.$emit("remove", g); },
      pick(g) { if (this.moved) { this.moved = false; return; } this.tip = null; this.$emit("open", g.rows.length > 1 ? { group: g } : { row: g.rows[0].row, group: g }); },
      hover(g, e) {
        if (this.dragging) return;
        const r = e.currentTarget.getBoundingClientRect(), w = 290, below = r.top < 230;
        this.tip = { g, style: { left: clamp(r.left + r.width / 2 - w / 2, 10, Math.max(10, innerWidth - w - 10)) + "px", width: w + "px", top: below ? r.bottom + 9 + "px" : "auto", bottom: below ? "auto" : document.documentElement.clientHeight - r.top + 9 + "px", "--c": g.tone } };
      },
      // Moving through the names with the keyboard brings each one into view.
      focus(c, e) {
        if (!e.currentTarget.matches(":focus-visible")) return;
        const a = parseFloat(c.style.left) + this.pan, b = a + parseFloat(c.style.width);
        if (a < 50 || b > this.width - 50) { this.glide = false; this.pan = this.limit(this.width / 2 - parseFloat(c.style.left)); }
        this.$nextTick(() => this.hover(c.g, { currentTarget: e.target }));
      },
      badge: (g) => g.rows.length > 1 ? "×" + g.rows.length : g.rows[0].size || "",
      strength(y) { const i = this.plan.years.map((q) => q.year).sort().indexOf(y.year), n = this.plan.years.length; return y.year === NOW ? "100%" : 14 + 24 * (i / Math.max(1, n - 1)) + "%"; },
      toggle(key) { this.opened = this.isOpen.includes(key) ? this.isOpen.filter((k) => k !== key) : this.isOpen.concat(key); },
      openAll() { this.opened = this.isOpen.length === this.sections.length ? [] : this.sections.map((s) => s.key); },
      isNow: (y) => y.year === NOW,
    },
    template: `<div ref="root" class="tl" :style="cursors"><div class="legend" v-if="legend"><span v-for="l in legend" :key="l[0]"><i :style="{'--c': l[1]}"></i>{{ l[0] }}</span></div>
      <p v-if="!groups.length" class="empty">Nothing matches these filters.</p>
      <template v-else-if="layout === 'horizontal'">
        <div class="tl-bar" v-if="groups.length > 5"><div class="tl-years" v-if="dated"><button v-for="y in plan.years" :key="y.key" type="button" :class="{ on: inView.includes(y.key) }" @click="jump(y)"><i :style="{ height: 4 + 22 * Math.sqrt(y.count / plan.most) + 'px' }"></i>{{ y.year || 'Undated' }}<small>{{ y.count }}</small></button></div>
          <div class="tl-zoom" role="group" aria-label="Zoom"><button type="button" class="btn" aria-label="Zoom out" :disabled="unit <= least + .5" @click="zoom(1 / 1.35)">−</button><button type="button" class="btn" aria-label="Zoom in" :disabled="unit >= 279" @click="zoom(1.35)">+</button><button type="button" class="btn" @click="whole">Show all</button></div></div>
        <div class="tl-frame"><div class="tl-stage" ref="stage" tabindex="0" role="region" aria-label="Timeline. Use the arrow keys to move, plus and minus to zoom." :class="[level, { glide, dragging }]" :style="{ height: height + 'px' }"
          @wheel="wheel" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @pointerleave="leave" @keydown="keys">
          <div class="tl-plane" :style="{ transform: 'translateX(' + pan + 'px)', width: size + 'px' }">
            <div v-for="(y, i) in plan.years" :key="y.key" class="tl-band" :class="{ odd: i % 2 }" :style="{ left: y.start * unit + 'px', width: (y.end - y.start) * unit + 'px' }"><span aria-hidden="true">{{ y.year }}</span></div>
            <i v-for="s in stems" :key="s.key" class="tl-stem" :style="s.style"></i>
            <div v-if="!dated" class="tl-ribbon plain" :style="{ top: axis + 'px', left: 0, width: size + 'px' }"></div>
            <div v-for="y in plan.years" :key="'r' + y.key" class="tl-ribbon tl-year" :class="{ now: isNow(y) }" :style="{ top: axis + 'px', left: y.start * unit + 'px', width: (y.end - y.start) * unit + 11 + 'px', '--mix': strength(y) }"><b>{{ y.year || 'Undated' }}</b></div>
            <template v-if="level !== 'blocks'"><span v-for="c in plan.columns" :key="'m' + c.key" class="tl-month" :class="{ now: dated && c.year === ${NOW} }" :style="{ top: axis + 'px', left: c.x * unit + 'px', width: unit + 'px' }">{{ c.label }}</span></template>
            <button v-for="c in chips" :key="c.key" type="button" class="tl-chip" :class="{ up: c.up, temp: c.g.temp }" :style="c.style" :aria-label="c.g.title + (badge(c.g) ? ', ' + badge(c.g) : '')" @click="pick(c.g)" @pointerenter="hover(c.g, $event)" @pointerleave="tip = null" @focus="focus(c, $event)" @blur="tip = null"><span>{{ c.g.title }}</span><b v-if="badge(c.g)">{{ badge(c.g) }}</b><small v-if="level === 'details'">{{ c.g.sub }}</small></button>
            <template v-if="level !== 'blocks'"><button v-for="c in chips.filter((c) => c.g.temp)" :key="'x' + c.key" type="button" class="tl-x" :style="{ left: parseFloat(c.style.left) + parseFloat(c.style.width) - 21 + 'px', top: parseFloat(c.style.top) + parseFloat(c.style.height) / 2 - 9 + 'px' }" :aria-label="'Delete ' + c.g.title" @click="drop(c.g)">×</button></template>
          </div>
          <div v-if="guide && !dragging" class="tl-guide" :class="guide.side" :style="{ left: guide.x + 'px' }"><span>{{ guide.text }}</span></div></div>
          <button v-if="more.left" type="button" class="tl-side left" aria-label="Move left" @click="page(-1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H5M11 5l-7 7 7 7"/></svg></button><button v-if="more.right" type="button" class="tl-side right" aria-label="Move right" @click="page(1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 5l7 7-7 7"/></svg></button></div>
        <p class="hint" v-if="groups.length > 5">Drag to move. Pinch, or hold Ctrl or ⌘ and scroll, to zoom. Click a name for its details.</p>
        <div v-if="tip" class="tl-tip" :style="tip.style" aria-hidden="true"><strong>{{ tip.g.title }}</strong><p>{{ [tip.g.sub, tip.g.date || tip.g.year].filter(Boolean).join(' · ') }}</p><p v-if="tip.g.rows.length > 1">{{ tip.g.rows.length }} versions: {{ tip.g.rows.map(r => r.row.size_params || r.label).join(', ') }}</p><p v-else-if="tip.g.rows[0].size">{{ tip.g.rows[0].size }}</p><p v-if="tip.g.tech" class="tech">{{ tip.g.tech }}</p></div>
      </template>
      <template v-else><div class="btns" v-if="dated && sections.length > 1"><button type="button" class="btn small" @click="openAll">{{ isOpen.length === sections.length ? 'Close all years' : 'Open all years' }}</button></div>
        <section v-for="s in sections" :key="s.key" class="vt-section"><h3 v-if="dated" class="vt-head"><button type="button" class="vt-year" :class="{ now: isNow(s) }" :aria-expanded="String(isOpen.includes(s.key))" @click="toggle(s.key)">{{ s.year || 'Undated' }}<small>{{ s.list.length }} {{ s.list.length === 1 ? noun.slice(0, -1) : noun }}</small></button></h3>
          <ol class="vt" v-if="!dated || isOpen.includes(s.key)"><li v-for="g in s.list" :key="g.key" class="vt-item" :class="{ temp: g.temp }" :style="{'--c': g.tone}"><div class="vt-card"><button v-if="g.temp" type="button" class="btn small danger vt-x" :aria-label="'Delete ' + g.title" @click="$emit('remove', g)">Delete</button><h4>{{ g.title }}</h4><p class="vt-sub">{{ [g.sub, g.date].filter(Boolean).join(' · ') }}</p>
            <div class="vt-names"><button v-for="r in g.rows" :key="r.id" type="button" class="btn small" @click="$emit('open', { row: r.row, group: g })">{{ r.label }}<b v-if="r.size">{{ r.size }}</b></button></div><p v-if="g.note">{{ g.note }}</p><p v-if="g.tech" class="vt-sub">{{ g.tech }}</p></div></li></ol></section>
        <button v-if="!dated && groups.length > sections[0].list.length" type="button" class="btn more" @click="all = true">Show all {{ groups.length }}</button></template></div>`,
  };
})();
