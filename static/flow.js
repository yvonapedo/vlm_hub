/* Architecture diagram with the animated path of text and image through the model. */
(function () {
  "use strict";
  const clean = (v) => { v = String(v || "").trim(); return v.toLowerCase() === "none" ? "" : v; };
  const visionBlocks = (t) => { t = t.toLowerCase(); return /bigg|6b|eva/.test(t) ? 5 : /vit-h|internvit|vit-l/.test(t) ? 4 : 3; };
  const textBlocks = (t) => { t = t.toLowerCase(); return /large|xl|bigg/.test(t) ? 5 : /base|clip|bert/.test(t) ? 4 : 3; };
  const llmBlocks = (m) => { const n = Hub.amount(m.size_params) || Hub.amount((String(m.decoder).match(/[\d.]+\s*B\b/i) || [])[0]); return !n ? 5 : n >= 20e9 ? 7 : n >= 13e9 ? 6 : n >= 7e9 ? 5 : 4; };

  Hub.parts.FlowDiagram = {
    props: { model: Object, playing: Boolean },
    computed: {
      f() {
        const m = this.model, encoder = clean(m.encoder), text = clean(m.text_encoder);
        return { before: clean(m.before_encoder), encoder: encoder || "Not disclosed", nv: visionBlocks(encoder), after: clean(m.after_encoder), text, nt: textBlocks(text),
          projector: clean(m.projector) || "Not disclosed", afterProjector: clean(m.after_projector), llm: clean(m.decoder) || "Not disclosed", nl: llmBlocks(m) };
      },
      legend() {
        const f = this.f;
        return [["before", "Before encoder", f.before], ["vision", "Vision encoder", f.encoder], ["after", "After encoder", f.after], ["text", "Text encoder", f.text], ["proj", "Projector", f.projector],
          ["afterproj", "After projector", f.afterProjector], ["fuse", "Fusion", "Concatenation"], ["llm", "Language model", f.llm]].filter((l) => l[2]);
      },
    },
    mounted() {
      this.resize = new ResizeObserver(() => this.restart());
      this.resize.observe(this.$refs.canvas);
      this.$watch("model", () => this.$nextTick(() => this.restart()));
      this.$watch("playing", () => this.restart());
    },
    activated() { this.restart(); },
    deactivated() { this.halt(); },
    beforeUnmount() { this.resize.disconnect(); this.halt(); },
    methods: {
      halt() {
        cancelAnimationFrame(this.frame);
        const c = this.$refs.canvas;
        if (c) { c.querySelectorAll(".arch-dot,.arch-trail").forEach((n) => n.remove()); c.querySelectorAll(".lit").forEach((n) => n.classList.remove("lit")); }
      },
      restart() { this.halt(); if (!this.$refs.canvas || !this.$refs.canvas.offsetWidth) return; this.connect(); if (this.playing) this.animate(); },
      box(node) {
        const c = this.$refs.canvas.getBoundingClientRect(), r = node.getBoundingClientRect();
        return { node, l: r.left - c.left, r: r.right - c.left, t: r.top - c.top, x: (r.left + r.right) / 2 - c.left, y: (r.top + r.bottom) / 2 - c.top };
      },
      stops(row) { return [...this.$refs[row].querySelectorAll("[data-stop]")].map((n) => this.box(n)); },
      // The line that takes the text tokens down to the fusion step.
      connect() {
        const last = this.stops("text").pop(), fuse = this.box(this.$refs.fuse), svg = this.$refs.svg;
        svg.setAttribute("width", this.$refs.canvas.offsetWidth); svg.setAttribute("height", this.$refs.canvas.offsetHeight);
        svg.innerHTML = `<path d="M${last.r} ${last.y}H${fuse.x}V${fuse.t - 7}"/><path class="head" d="M${fuse.x - 5} ${fuse.t - 9}h10l-5 8z"/>`;
      },
      animate() {
        const canvas = this.$refs.canvas, fuse = this.box(this.$refs.fuse), text = this.stops("text"), row = this.stops("image");
        const cut = row.findIndex((b) => b.node === this.$refs.fuse), image = row.slice(0, cut), out = row.slice(cut + 1);
        const middle = (b) => ({ x: b.x, y: b.y });
        const paths = {
          text: [...text.map(middle), { x: fuse.x, y: text[text.length - 1].y }, middle(fuse)],
          image: [...image.map(middle), middle(fuse)], merged: [middle(fuse), ...out.map(middle)],
        };
        const boxes = { text: [...text, fuse], image: [...image, fuse], merged: [fuse, ...out] };
        const make = (cls) => { const n = document.createElement("i"); n.className = cls; canvas.append(n); return n; };
        const dots = {}, trails = {};
        Object.keys(paths).forEach((k) => { dots[k] = make("arch-dot " + k); trails[k] = Array.from({ length: 14 }, () => ({ node: make("arch-trail " + k), life: 0 })); });
        const at = (points, t) => {
          const legs = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
          let left = t * legs.reduce((a, b) => a + b, 0);
          for (let i = 0; i < legs.length; i++) {
            if (left <= legs[i] || i === legs.length - 1) { const k = legs[i] ? Math.min(1, left / legs[i]) : 0; return { x: points[i].x + (points[i + 1].x - points[i].x) * k, y: points[i].y + (points[i + 1].y - points[i].y) * k }; }
            left -= legs[i];
          }
        };
        const ease = (t) => t < .5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
        const put = (n, p, scale) => { n.style.transform = `translate(${p.x}px,${p.y}px) scale(${scale})`; };
        const DUR = { travel: 3.6, merge: .5, output: 2.9, rest: 1.1 }, NEXT = { travel: "merge", merge: "output", output: "rest", rest: "travel" };
        let phase = "travel", t = 0, last = 0, since = 0;
        const move = (k, p) => {
          put(dots[k], p, 1); dots[k].style.opacity = 1;
          boxes[k].forEach((b) => { if (p.x >= b.l && p.x <= b.r && Math.abs(p.y - b.y) < 60) b.hot = true; });
          if (since > .04) { const s = trails[k].find((q) => q.life <= 0); if (s) { s.life = 1; s.p = { x: p.x + (Math.random() - .5) * 6, y: p.y + (Math.random() - .5) * 6 }; } }
        };
        const all = new Set([...boxes.text, ...boxes.image, ...boxes.merged]);
        const tick = (now) => {
          const dt = Math.min((now - (last || now)) / 1000, .1);
          last = now; t += dt / DUR[phase]; since += dt;
          if (t >= 1) { phase = NEXT[phase]; t = 0; }
          all.forEach((b) => { b.hot = false; });
          if (phase === "travel") { move("text", at(paths.text, ease(t))); move("image", at(paths.image, ease(t))); dots.merged.style.opacity = 0; }
          else if (phase === "merge") { const p = middle(fuse); put(dots.text, p, 1 - t); put(dots.image, p, 1 - t); put(dots.merged, p, t); dots.merged.style.opacity = 1; fuse.hot = true; }
          else if (phase === "output") { dots.text.style.opacity = dots.image.style.opacity = 0; move("merged", at(paths.merged, ease(t))); }
          else dots.merged.style.opacity = Math.max(0, 1 - t * 1.6);
          if (since > .04) since = 0;
          const lit = new Set([...all].filter((b) => b.hot).map((b) => b.node));
          all.forEach((b) => b.node.classList.toggle("lit", lit.has(b.node)));
          Object.values(trails).flat().forEach((s) => { if (s.life > 0) { s.life -= dt * 2.2; put(s.node, s.p, .3 + Math.max(0, s.life) * .7); s.node.style.opacity = Math.max(0, s.life * .6); } });
          this.frame = requestAnimationFrame(tick);
        };
        this.frame = requestAnimationFrame(tick);
      },
    },
    template: `<figure class="arch"><figcaption>{{ $root.sized(model) }}</figcaption>
      <div class="arch-scroll" tabindex="0" role="region" :aria-label="'Architecture of ' + model.title + ', scrolls sideways'"><div class="arch-canvas" ref="canvas"><svg ref="svg" aria-hidden="true"></svg>
        <div class="arch-row" ref="text"><div class="arch-io" data-stop>Text</div><div class="arch-box" data-stop>Tokenizer</div>
          <div v-if="f.text" class="arch-stack text" data-stop><span>Text encoder<b>{{ f.text }}</b></span><div><i v-for="i in f.nt" :key="i">Block</i></div></div></div>
        <div class="arch-row" ref="image"><div class="arch-io" data-stop>Image</div>
          <div v-if="f.before" class="arch-box before" data-stop><small>Before encoder</small>{{ f.before }}</div>
          <div class="arch-stack vision" data-stop><span>Vision encoder<b>{{ f.encoder }}</b></span><div><i v-for="i in f.nv" :key="i">Block</i></div></div>
          <div v-if="f.after" class="arch-box after" data-stop><small>After encoder</small>{{ f.after }}</div>
          <div class="arch-box proj" data-stop><small>Projector</small>{{ f.projector }}</div>
          <div v-if="f.afterProjector" class="arch-box afterproj" data-stop><small>After projector</small>{{ f.afterProjector }}</div>
          <div class="arch-box fuse" ref="fuse" data-stop>Concat</div>
          <div class="arch-stack llm" data-stop><span>Language model<b>{{ f.llm }}</b></span><div><i v-for="i in f.nl" :key="i">Block</i></div></div>
          <div class="arch-box" data-stop>LM head</div><div class="arch-io" data-stop>Output</div></div></div></div>
      <div class="legend"><span v-for="l in legend" :key="l[0]"><i :class="'c-' + l[0]"></i>{{ l[1] }}: {{ l[2] }}</span></div></figure>`,
  };
})();
