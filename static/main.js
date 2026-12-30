/* Page shell: sections, theme, contact form, details window. */
(function () {
  "use strict";
  const { RAW, ui, store, parts } = Hub;
  const SECTIONS = ["compare", "vlm", "pruning", "contact"];

  const ContactSection = {
    data: () => ({ name: "", email: "", subject: "", text: "", mail: RAW.contact, repo: RAW.repo }),
    computed: { ready() { return this.mail || this.repo; } },
    created() { this.fill(); }, activated() { this.fill(); },
    methods: {
      send() {
        const subject = this.subject || "VLM Research Hub";
        if (this.mail) window.open("mailto:" + this.mail + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent((this.text + "\n\n" + this.name + "\n" + this.email).replace(/\n/g, "\r\n")), "_self");
        else window.open(Hub.issue(subject, this.text + (this.name ? "\n\n" + this.name : "")), "_blank", "noopener");
        Hub.say(this.mail ? "Your email app opens with the message. Send it from there." : "GitHub opens with the message. Submit it from there.");
      },
      fill() { if (ui.draft) { this.subject = ui.draft.subject; this.text = ui.draft.text; ui.draft = null; } },
      async copy() {
        try { await navigator.clipboard.writeText(this.mail); Hub.say("Address copied"); } catch (e) { Hub.say("Copying is blocked here. Select the address instead."); }
      },
    },
    template: `<div class="contact"><div class="panel-head"><h2>Get in touch</h2><p v-if="mail">Questions, corrections or ideas for working together are welcome. The button opens your email app with the message filled in.</p><p v-else-if="repo">Questions, corrections or ideas for working together are welcome. The button opens a GitHub issue with the message filled in. Issues are public.</p><p v-else>The contact form is not set up yet.</p></div>
      <form class="entry" @submit.prevent="send"><fieldset class="fields" :disabled="!ready"><legend>Your message</legend><label><span>Your name</span><input v-model="name" autocomplete="name" :required="!!mail"></label><label v-if="mail"><span>Your email</span><input v-model="email" type="email" autocomplete="email" required></label>
        <label class="wide"><span>Subject</span><input v-model="subject"></label><label class="wide"><span>Message</span><textarea v-model="text" rows="7" required></textarea></label></fieldset><div class="btns"><button class="btn primary" :disabled="!ready">{{ mail ? 'Open in email app' : 'Continue on GitHub' }}</button></div></form>
      <p v-if="mail" class="direct">No email app on this device? Write to <a :href="'mailto:' + mail">{{ mail }}</a> <button type="button" class="btn small" @click="copy">Copy address</button></p></div>`,
  };

  // The address remembers the page, for example #vlm/flow. Without one, the last page opens.
  function restore(text) {
    const [section, page] = String(text || "").replace("#", "").split("/");
    if (!SECTIONS.includes(section)) return false;
    ui.section = section;
    const pages = { vlm: "timeline add comparison flow search benchmarks size edit", pruning: "timeline add comparison search benchmarks curves awaiting edit" }[section];
    if (pages && pages.split(" ").includes(page)) ui.page[section] = page;
    return true;
  }
  if (!restore(location.hash)) { try { restore(localStorage.getItem("vlmhub.page")); } catch (e) { /* private mode */ } }
  addEventListener("hashchange", () => restore(location.hash));
  const where = Vue.computed(() => ui.section + (ui.page[ui.section] ? "/" + ui.page[ui.section] : ""));
  Vue.watch(where, (w) => { Hub.write("vlmhub.page", w); if (location.hash !== "#" + w) history.pushState(null, "", "#" + w); });

  const app = Vue.createApp({
    components: Object.assign({ ContactSection }, parts),
    data: () => ({ ui }),
    computed: {
      sections: () => [["compare", "Compare", "VLMs against pruning results", ""], ["vlm", "VLMs", store.models.length + " models", "compact"], ["pruning", "Pruning", new Set(store.pruning.map((r) => r.Pruning_Method).filter((m) => !Hub.BASELINE.has(m))).size + " methods, " + store.pruning.length + " results", "pruning"], ["contact", "Get in touch", "Questions and corrections", ""]],
      view() { return { compare: "CompareSection", vlm: "VlmSection", pruning: "PruningSection", contact: "ContactSection" }[ui.section]; },
    },
    methods: { sized: Hub.sized, go(id) { ui.section = id; }, title(r) { return Hub.titleOf(ui.asking.kind, r); },
      drop() { const { kind, rows } = ui.asking; const text = rows.length === 1 ? Hub.titleOf(kind, rows[0]) + " deleted" : rows.length + " entries deleted"; Hub.remove(kind, rows.map((r) => r.id)); ui.asking = null; Hub.say(text); } },
    template: `<nav class="routes" aria-label="Sections"><button v-for="s in sections" :key="s[0]" type="button" :class="s[3]" :aria-pressed="String(ui.section === s[0])" @click="go(s[0])"><strong>{{ s[1] }}</strong><span>{{ s[2] }}</span></button></nav>
      <section id="panel" tabindex="-1" :class="{ compact: ui.section === 'vlm', pruning: ui.section === 'pruning' }"><keep-alive><component :is="view"></component></keep-alive></section>
      <template v-if="ui.detail"><method-detail v-if="ui.detail.kind === 'method'" :key="ui.detail.name" :detail="ui.detail" @close="ui.detail = null"></method-detail><model-detail v-else :key="ui.detail.kind" :detail="ui.detail" @close="ui.detail = null"></model-detail></template>
      <hub-dialog v-if="ui.asking" narrow :title="ui.asking.rows.length === 1 ? 'Delete ' + title(ui.asking.rows[0]) + '?' : 'Delete your ' + ui.asking.rows.length + ' entries?'" @close="ui.asking = null"><p>{{ ui.asking.rows.length === 1 ? 'This removes it' : ui.asking.rows.map(title).join(', ') + '. This removes them' }} from this browser and cannot be undone. Published entries are not affected.</p><div class="btns"><button type="button" class="btn danger" @click="drop">Yes, delete</button><button type="button" class="btn" @click="ui.asking = null">Cancel</button></div></hub-dialog>
      <div id="toast" role="status" aria-live="polite" :class="{ on: ui.message }">{{ ui.message }}</div>`,
  });
  app.mount("#app");

  const button = document.getElementById("theme");
  Vue.watchEffect(() => { button.textContent = ui.theme === "dark" ? "Light" : "Dark"; });
  button.addEventListener("click", () => Hub.setTheme(ui.theme === "dark" ? "light" : "dark"));
})();
