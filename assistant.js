// assistant.js — «مساعد كنوز»: مساعد ذكاء اصطناعي للطالب جوه المنصة.
// المفتاح مش هنا: الشات بيروح لسيرفر صغير (Cloudflare Worker) هو اللي بيكلم Gemini.

const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };
const LS_URL = "knouz-ai-url";
const MAX_KEEP = 20;
const STYLE_ID = "knz-assist-style";

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const st = el("style", { id: STYLE_ID });
  st.textContent = `
.kz-fab{position:fixed;inset-inline-end:1rem;bottom:1rem;z-index:70;border:0;border-radius:999px;padding:.7rem 1.05rem;background:#0f766e;color:#fff;font-weight:700;font-size:.9rem;box-shadow:0 6px 20px rgba(15,118,110,.35);cursor:pointer;display:flex;align-items:center;gap:.4rem}
.kz-fab[hidden]{display:none}
.kz-panel{position:fixed;inset-inline-end:.6rem;bottom:.6rem;z-index:71;width:min(24rem,calc(100vw - 1.2rem));height:min(34rem,calc(100vh - 2rem));background:#fff;border-radius:1rem;box-shadow:0 18px 50px rgba(15,23,42,.3);display:flex;flex-direction:column;overflow:hidden;border:1px solid #e2e8f0}
.kz-panel[hidden]{display:none}
.kz-head{display:flex;align-items:center;gap:.5rem;padding:.65rem .85rem;background:#16344f;color:#fff}
.kz-head b{flex:1;font-size:.95rem}
.kz-head button{background:rgba(255,255,255,.16);border:0;color:#fff;border-radius:.5rem;width:1.8rem;height:1.8rem;cursor:pointer;font-size:1rem}
.kz-log{flex:1;overflow:auto;padding:.7rem;display:flex;flex-direction:column;gap:.55rem;background:#f8fafc}
.kz-msg{max-width:88%;padding:.5rem .7rem;border-radius:.8rem;font-size:.9rem;line-height:1.7;white-space:pre-wrap;word-break:break-word}
.kz-msg.me{align-self:flex-start;background:#0f766e;color:#fff;border-end-start-radius:.2rem}
.kz-msg.bot{align-self:flex-end;background:#fff;border:1px solid #e2e8f0;border-end-end-radius:.2rem}
.kz-msg.sys{align-self:center;background:#fef3c7;color:#92400e;border-radius:.5rem;font-size:.8rem}
.kz-form{display:flex;gap:.4rem;padding:.55rem;border-top:1px solid #e2e8f0;background:#fff}
.kz-form textarea{flex:1;resize:none;border:1px solid #cbd5e1;border-radius:.6rem;padding:.45rem .6rem;font-family:inherit;font-size:.9rem;max-height:6rem}
.kz-form button{border:0;background:#0f766e;color:#fff;border-radius:.6rem;padding:0 .9rem;font-weight:700;cursor:pointer}
.kz-form button:disabled{opacity:.5;cursor:default}
.kz-tip{font-size:.72rem;color:#64748b;padding:0 .7rem .4rem;background:#fff}
@media print{.kz-fab,.kz-panel{display:none!important}}
`;
  document.head.append(st);
}

// رابط السيرفر: من firebase-config.js (ai.url) لو موجود، أو من المتصفح
let cfgAiUrl = "";
(async () => {
  try { const m = await import("./firebase-config.js"); cfgAiUrl = String((m.ai && m.ai.url) || "").trim().replace(/\/$/, ""); }
  catch (e) { cfgAiUrl = ""; }
})();
const aiUrl = () => {
  let local = "";
  try { local = (localStorage.getItem(LS_URL) || "").trim(); } catch (e) { local = ""; }
  return local || cfgAiUrl;
};

export function initStudentAssistant(fb, user, data) {
  if (!user) return;
  injectStyles();
  const storeKey = "knouz-assist-" + user.uid;
  let history = [];
  try { history = JSON.parse(localStorage.getItem(storeKey) || "[]"); } catch (e) { history = []; }
  if (!Array.isArray(history)) history = [];

  const fab = el("button", { type: "button", className: "kz-fab", title: "مساعد كنوز" }, "💬 مساعد كنوز");
  const log = el("div", { className: "kz-log" });
  const input = el("textarea", { rows: 1, placeholder: "اسأل في النحو أو البلاغة أو أي حاجة في العربي…", "aria-label": "سؤالك للمساعد" });
  const sendBtn = el("button", { type: "submit" }, "إرسال");
  const form = el("form", { className: "kz-form" }, input, sendBtn);
  const panel = el("section", { className: "kz-panel", hidden: true, "aria-label": "مساعد كنوز" },
    el("div", { className: "kz-head" }, el("b", {}, "مساعد كنوز"), el("button", { type: "button", title: "إغلاق" }, "×")),
    log,
    el("p", { className: "kz-tip" }, "المساعد بيشرح ويوجّه، مش بيحل الواجب بدالك."),
    form);
  document.body.append(fab, panel);
  panel.querySelector(".kz-head button").onclick = () => { panel.hidden = true; fab.hidden = false; };

  const paint = () => {
    log.innerHTML = "";
    if (!history.length) {
      log.append(el("div", { className: "kz-msg bot" }, "أهلًا" + (data && data.fullName ? " " + data.fullName.split(" ")[0] : "") + ".\nاسألني في أي حاجة في اللغة العربية: إعراب، نحو، بلاغة، أدب، أو تعبير. وأنا أشرحلك خطوة خطوة."));
    }
    history.forEach(m => log.append(el("div", { className: "kz-msg " + (m.role === "assistant" ? "bot" : "me") }, m.content)));
    log.scrollTop = log.scrollHeight;
  };
  const save = () => { try { localStorage.setItem(storeKey, JSON.stringify(history.slice(-MAX_KEEP))); } catch (e) {} };

  fab.onclick = () => {
    panel.hidden = false; fab.hidden = true;
    paint();
    if (!aiUrl()) {
      log.append(el("div", { className: "kz-msg sys" }, "المساعد لسه مش متشغّل. المدرس محتاج يفعّله من إعدادات المنصة."));
      log.scrollTop = log.scrollHeight;
    }
    input.focus();
  };

  let busy = false;
  form.onsubmit = async e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || busy) return;
    const url = aiUrl();
    if (!url) { log.append(el("div", { className: "kz-msg sys" }, "المساعد مش متظبط لسه.")); return; }
    history.push({ role: "user", content: text });
    input.value = ""; paint(); save();
    busy = true; sendBtn.disabled = true;
    const typing = el("div", { className: "kz-msg bot" }, "…");
    log.append(typing); log.scrollTop = log.scrollHeight;
    try {
      const token = await fb.auth.currentUser.getIdToken();
      const res = await fetch(url + "/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({
          messages: history.slice(-12),
          grade: (data && data.grade) ? (data.grade) : "",
          name: (data && data.fullName) ? data.fullName.split(" ")[0] : ""
        })
      });
      const out = await res.json().catch(() => ({}));
      typing.remove();
      if (!res.ok) throw new Error(out.error || ("خطأ (" + res.status + ")"));
      history.push({ role: "assistant", content: out.reply || "مش قادر أرد دلوقتي." });
    } catch (err) {
      typing.remove();
      history.push({ role: "assistant", content: "تعذر الرد: " + ((err && err.message) || "خطأ") });
    } finally {
      busy = false; sendBtn.disabled = false;
      paint(); save();
    }
  };
  input.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
  });
}
