// المرحلة 6: القصص، الإشعارات، الإنجازات والشهادات والترتيب، التواصل مع الإدارة.
// الإنجازات والشهادات تُحسب من نتائج الطالب الحقيقية (يرسلها exams.js). الترتيب من مجموعة leaderboard التي يكتبها الأدمن عند التصحيح.

const STORIES_CAT = "قصص";
const ACH_TYPES = { done: "عدد الامتحانات المكتملة", passed: "عدد الامتحانات الناجحة", avg: "متوسط النسبة المئوية (%)", perfect: "عدد الامتحانات بدرجة كاملة" };
const MSG_TYPES = { inquiry: "استفسار", complaint: "شكوى", help: "طلب مساعدة" };
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };
const fmt = ts => ts && ts.toDate ? ts.toDate().toLocaleString("ar-EG") : "";
const safeUrl = u => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : ""; } catch { return ""; } };
// الجمهور: كل عنصر ليه aud = "all" أو مفتاح صف. العناصر القديمة من غير aud بتظهر لكل الطلبة.
const audOk = (i, g) => !i.aud || i.aud === "all" || i.aud === g;
const audLabel = (a, G) => (!a || a === "all") ? "لكل الطلبة" : "لصف: " + (G[a] || a);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// معاينة الملف جوه الكارت: صورة أو فيديو أو زرار يفتح الـ PDF، من غير ما يظهر أي رابط
function mediaPreview(url) {
  const u = safeUrl(url || "");
  if (!u) return el("span", {});
  const low = u.toLowerCase().split("?")[0];
  const isPdf = low.endsWith(".pdf");
  if (isPdf) return el("a", { className: "btn ghost card-media-btn", href: u, target: "_blank", rel: "noopener" }, "افتح الملف (PDF)");
  if (/\.(mp4|webm|mov|m4v)$/.test(low) || u.includes("/video/upload/")) {
    const v = el("video", { className: "card-media", controls: true, preload: "metadata" });
    v.src = u; return v;
  }
  if (/\.(mp3|m4a|wav|ogg|aac)$/.test(low) || u.includes("/audio/")) {
    const a = el("audio", { className: "card-media", controls: true, preload: "metadata" });
    a.src = u; return a;
  }
  if (/\.(png|jpe?g|webp|gif|avif)$/.test(low) || u.includes("/image/upload/")) {
    const img = el("img", { className: "card-media", alt: "", loading: "lazy" });
    img.src = u; return img;
  }
  return el("a", { className: "btn ghost card-media-btn", href: u, target: "_blank", rel: "noopener" }, "افتح الملف");
}

const btn = (t, danger) => el("button", { type: "button", className: "btn ghost" + (danger ? " danger" : "") }, t);
const earned = (a, s) => !!s && ({ done: s.done, passed: s.passed, avg: s.avgPct == null ? -1 : s.avgPct, perfect: s.perfect })[a.type] >= a.threshold && s.done >= 1;

/* ================= الطالب ================= */
export function initStudentExtras(fb, user, data, h) {
  const { F, db } = fb, { $, notice, errMsg, GRADES } = h;
  const grade = data.grade;
  const sorted = arr => arr.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));


  // --- القصص ---
  (async () => {
    const box = $("#storyList");
    if (!box) return;
    try {
      const snap = await F.getDocs(F.query(F.collection(db, "library"), F.where("published", "==", true)));
      const rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(i => i.category === STORIES_CAT).filter(i => audOk(i, grade))
        .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      box.innerHTML = "";
      if (!rows.length) { box.append(el("p", { className: "empty" }, "لا توجد قصص منشورة حتى الآن.")); return; }
      const open = i => {
        $("#storyTitleD").textContent = i.title;
        $("#storyBodyD").textContent = i.body || "";
        const l = $("#storyLink"), u = safeUrl(i.url || ""); l.hidden = !u; if (u) l.href = u;
        $("#storyDialog").showModal();
      };
      $("#storyClose").onclick = () => $("#storyDialog").close();
      rows.forEach(i => {
        const b = el("button", { type: "button", className: "btn" }, "قراءة القصة");
        b.onclick = () => open(i);
        box.append(el("article", { className: "card" }, el("h3", {}, i.title), el("p", { className: "muted" }, (i.body || "").slice(0, 120)), b));
      });
    } catch (e) { box.innerHTML = ""; box.append(el("p", { className: "notice error" }, errMsg(e))); }
  })();

  // --- الإشعارات: بتوصل تلقائيًا أول ما الأدمن ينشر جديد (محاضرة / واجب / امتحان / قصة / إشعار) ---
  (() => {
    const box = $("#ntList"), home = $("#homeNotifs"), devState = $("#ntDeviceState"), devBtn = $("#ntEnable");
    if (!box) return;
    const seenKey = "knouz.seenNotifs";
    const seenNow = () => { try { return new Set(JSON.parse(localStorage.getItem(seenKey) || "[]")); } catch { return new Set(); } };
    const saveSeen = s => { try { localStorage.setItem(seenKey, JSON.stringify(Array.from(s).slice(-300))); } catch {} };
    let items = [], known = null;

    function badge(n) {
      const a = document.querySelector('#navList a[href="#s-notifs"]');
      if (!a) return;
      let b = a.querySelector(".badge");
      if (!n) { if (b) b.remove(); return; }
      if (!b) { b = el("span", { className: "badge", style: "margin-inline-start:.4rem" }); a.append(b); }
      b.textContent = String(n);
    }
    const unread = () => { const s = seenNow(); return items.filter(n => !s.has(n.id)); };

    function paint() {
      box.innerHTML = "";
      const s = seenNow();
      if (!items.length) box.append(el("p", { className: "empty" }, "لا توجد إشعارات حاليًا."));
      items.forEach(n => box.append(el("article", { className: "card" },
        el("h3", {}, n.title), s.has(n.id) ? "" : el("span", { className: "badge" }, "جديد"),
        el("p", { style: "white-space:pre-wrap" }, n.body || ""),
        el("p", { className: "muted" }, fmt(n.createdAt) + (n.target === "all" ? "" : " | لصفك")))));
      if (home) {
        home.className = ""; home.innerHTML = "";
        if (!items.length) home.textContent = "لا توجد إشعارات حاليًا.";
        items.slice(0, 3).forEach(n => home.append(el("article", { className: "card" }, el("h3", {}, n.title), el("p", {}, (n.body || "").slice(0, 100)))));
      }
      badge(unread().length);
    }
    function markSeen() { const s = seenNow(); items.forEach(n => s.add(n.id)); saveSeen(s); paint(); }

    async function deviceNotify(title, body) {
      try {
        if (!("Notification" in window) || Notification.permission !== "granted") return;
        const opts = { body: String(body || "").slice(0, 120), icon: "assets/logo-128.png", badge: "assets/logo-128.png", tag: "knouz-notif" };
        const reg = navigator.serviceWorker ? await navigator.serviceWorker.getRegistration() : null;
        if (reg && reg.showNotification) await reg.showNotification(title, opts);
        else new Notification(title, opts);
      } catch (e) { console.error("deviceNotify", e); }
    }

    async function load(first) {
      try {
        const [a, b] = await Promise.all([
          F.getDocs(F.query(F.collection(db, "notifications"), F.where("target", "==", "all"))),
          F.getDocs(F.query(F.collection(db, "notifications"), F.where("target", "==", grade)))]);
        items = sorted([...a.docs, ...b.docs].map(d => ({ id: d.id, ...d.data() })));
        if (!first && known) items.filter(n => !known.has(n.id)).slice(0, 3).forEach(n => deviceNotify(n.title, n.body || ""));
        known = new Set(items.map(n => n.id));
        paint();
      } catch (e) { if (first) { box.innerHTML = ""; box.append(el("p", { className: "notice error" }, errMsg(e))); } }
    }

    if (devBtn) {
      const syncDev = () => {
        if (!("Notification" in window)) { devState.textContent = "المتصفح ده مش بيدعم إشعارات الجهاز. الجديد هيظهر في سجل الإشعارات هنا."; devBtn.hidden = true; return; }
        if (Notification.permission === "granted") { devState.textContent = "إشعارات الجهاز مفعّلة: أي جديد هيوصلك تنبيه وأنت فاتح الموقع."; devBtn.hidden = true; }
        else if (Notification.permission === "denied") { devState.textContent = "الإشعارات ممنوعة من إعدادات المتصفح. تقدر تسمح بيها من إعدادات الموقع."; devBtn.hidden = true; }
        else { devState.textContent = "شغّل الإشعارات عشان يوصلك تنبيه أول ما ينزل جديد وأنت فاتح الموقع."; devBtn.hidden = false; }
      };
      syncDev();
      devBtn.onclick = async () => {
        try { await Notification.requestPermission(); } catch (e) {}
        syncDev();
        if ("Notification" in window && Notification.permission === "granted") deviceNotify("إشعارات كنوز شغالة", "من هنا هتوصلك تنبيهات الجديد.");
      };
    }

    // الإشعارات بتتقري من جديد كل دقيقتين (والصفحة مفتوحة) عشان الجديد يوصل من غير إعادة تحميل
    setInterval(() => { if (!document.hidden) load(false); }, 120000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) load(false); });
    window.addEventListener("hashchange", () => { if (location.hash === "#s-notifs") markSeen(); });
    load(true).then(() => { if (location.hash === "#s-notifs") markSeen(); });
  })();

  // --- الإنجازات والشهادات والترتيب ---
  let achs = [], rules = [], ranking = { metric: "avg", minExams: 1, countMissing: false, showNames: false }, board = [];
  const ready = (async () => {
    try {
      const [a, c, r, b] = await Promise.all([
        F.getDocs(F.collection(db, "achievements")), F.getDocs(F.collection(db, "certRules")), F.getDoc(F.doc(db, "settings", "ranking")),
        F.getDocs(F.query(F.collection(db, "leaderboard"), F.where("grade", "==", grade)))]);
      achs = a.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.active !== false);
      rules = c.docs.map(d => ({ id: d.id, ...d.data() }));
      if (r.exists()) ranking = { ...ranking, ...r.data() };
      board = b.docs.map(d => d.data());
    } catch (e) { console.error(e); }
  })();
  async function renderRewards(s) {
    await ready;
    const got = achs.filter(a => earned(a, s)), pts = got.reduce((t, a) => t + (a.points || 0), 0);
    $("#stAch").textContent = String(got.length);
    for (const id of ["achList", "achList2"]) {
      const box = $("#" + id); if (!box) continue; box.innerHTML = "";
      if (!achs.length) box.append(el("p", { className: "empty" }, "لم يضف المعلم إنجازات بعد."));
      achs.forEach(a => { const ok = earned(a, s); box.append(el("article", { className: "card" + (ok ? "" : " locked") }, el("h3", {}, (ok ? "✔ " : "🔒 ") + a.title), el("p", { className: "muted" }, a.description || ""), el("span", { className: "badge" }, `${ACH_TYPES[a.type]}: ${a.threshold}`), " ", el("span", { className: "badge" }, `${a.points || 0} نقطة`))); });
    }
    $("#ptsBox").textContent = `نقاطك: ${pts}`;
    // الشهادات
    const cl = $("#certList"); cl.innerHTML = "";
    if (!rules.length) cl.append(el("p", { className: "empty" }, "لم يحدد المعلم شروط الشهادات بعد."));
    rules.forEach(r => {
      const ok = s && s.passed >= (r.minPassed || 0) && (s.avgPct ?? -1) >= (r.minAvg || 0) && s.done >= 1;
      const card = el("article", { className: "card" + (ok ? "" : " locked") }, el("h3", {}, r.title), el("p", { className: "muted" }, `الشرط: النجاح في ${r.minPassed || 0} امتحان على الأقل ومتوسط ${r.minAvg || 0}% أو أكثر.`));
      if (ok) { const b = el("button", { type: "button", className: "btn" }, "عرض وطباعة الشهادة"); b.onclick = () => cert(r); card.append(b); }
      else card.append(el("p", { className: "muted" }, "لم تستوفِ الشرط بعد."));
      cl.append(card);
    });
    renderRank(s);
  }
  function cert(r) {
    const w = window.open("", "_blank"); if (!w) return notice($("#ctNote"), "اسمح بالنوافذ المنبثقة لطباعة الشهادة.");
    const date = new Date().toLocaleDateString("ar-EG");
    w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>شهادة</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Aref+Ruqaa:wght@700&display=swap"><style>.k{font-family:\"Aref Ruqaa\",serif;font-size:34px;color:#1b3a6b;margin:6px 0}body{font-family:Cairo,Tahoma,sans-serif;text-align:center;padding:40px}.p{border:8px double #1b3a6b;padding:60px 30px;max-width:800px;margin:auto}h1{color:#1b3a6b;font-size:42px}h2{font-size:34px;margin:30px 0}p{font-size:20px}</style></head><body><div class="p"><img src="${esc((document.querySelector("[data-brand=logo]") || {}).src || "")}" alt="" style="height:90px"><div class="k">عاشق اللغة العربية</div><h1>شهادة تقدير</h1><p>تشهد كنوز اللغة العربية للأستاذ محمد عبد القادر بأن الطالب</p><h2>${esc(data.fullName || "")}</h2><p>${esc(GRADES[grade] || "")}</p><p>قد حصل على: ${esc(r.title)}</p>${r.text ? `<p>${esc(r.text)}</p>` : ""}<p>التاريخ: ${esc(date)}</p></div><script>window.onload=function(){window.print()}<\/script></body></html>`);
    w.document.close();
  }
  function renderRank(s) {
    const box = $("#rankBox"), rk = $("#stRank"); box.innerHTML = ""; box.append(el("h2", {}, "الترتيب"));
    const total = (s ? s.exams.length : 0), by = {};
    board.forEach(r => { (by[r.uid] = by[r.uid] || []).push(r); });
    const rows = Object.entries(by).map(([uid, l]) => {
      const sum = l.reduce((t, x) => t + x.score, 0), pct = l.reduce((t, x) => t + x.percent, 0);
      const den = ranking.countMissing ? Math.max(total, l.length) : l.length;
      return { uid, n: l.length, name: l[0].name, val: ranking.metric === "total" ? sum : pct / den };
    }).filter(r => r.n >= (ranking.minExams || 1)).sort((a, b) => b.val - a.val);
    const me = rows.findIndex(r => r.uid === user.uid);
    rk.textContent = me >= 0 ? `${me + 1} / ${rows.length}` : "—";
    if (!rows.length) { box.append(el("p", { className: "empty" }, "لا يوجد ترتيب بعد. يظهر بعد تصحيح الامتحانات.")); return; }
    box.append(el("p", { className: "muted" }, `الترتيب حسب ${ranking.metric === "total" ? "مجموع الدرجات" : "متوسط النسبة المئوية"}${ranking.minExams > 1 ? ` (لمن أدى ${ranking.minExams} امتحانات على الأقل)` : ""}.`));
    box.append(el("p", {}, me >= 0 ? `ترتيبك: ${me + 1} من ${rows.length}` : "لم تدخل الترتيب بعد (لم تستوفِ الحد الأدنى من الامتحانات)."));
    const ol = el("ol");
    rows.slice(0, 10).forEach(r => ol.append(el("li", {}, `${r.uid === user.uid ? "أنت" : (ranking.showNames && r.name) || "طالب"} - ${ranking.metric === "total" ? r.val : Math.round(r.val) + "%"}`)));
    box.append(ol);
    // الترتيب في كل امتحان
    const per = el("div"); (s ? s.exams : []).forEach(ex => {
      const l = board.filter(x => x.examId === ex.id).sort((a, b) => b.percent - a.percent), i = l.findIndex(x => x.uid === user.uid);
      if (i >= 0) per.append(el("p", {}, `${ex.title}: ترتيبك ${i + 1} من ${l.length}`));
    });
    if (per.children.length) box.append(el("h3", {}, "ترتيبك في كل امتحان"), per);
  }
  window.addEventListener("lms-stats", e => renderRewards(e.detail));
  if (window.__lmsStats) renderRewards(window.__lmsStats); else renderRewards(null);

  // --- التواصل مع الإدارة ---
  (async () => {
    const info = $("#ctInfo");
    try {
      const s = await F.getDoc(F.doc(db, "settings", "contact")); info.innerHTML = "";
      if (!s.exists()) info.append(el("p", { className: "muted" }, "لم تتم إضافة أرقام التواصل بعد. يمكنك إرسال رسالة من النموذج."));
      else { const d = s.data(); [["الهاتف", d.phones], ["واتساب", d.whatsapp], ["البريد", d.email], ["مواعيد الرد", d.hours]].forEach(([k, v]) => { if (v) info.append(el("p", {}, `${k}: ${v}`)); }); }
    } catch (e) { info.textContent = errMsg(e); }
    await loadMsgs();
  })();
  async function loadMsgs() {
    const box = $("#ctList"); box.innerHTML = "";
    try {
      const s = await F.getDocs(F.query(F.collection(db, "messages"), F.where("uid", "==", user.uid)));
      const items = sorted(s.docs.map(d => ({ id: d.id, ...d.data() })));
      if (!items.length) return box.append(el("p", { className: "empty" }, "لا توجد رسائل سابقة."));
      items.forEach(m => box.append(el("article", { className: "card" }, el("h3", {}, m.subject), el("span", { className: "badge" }, MSG_TYPES[m.type]), " ", el("span", { className: "badge" }, m.reply ? "تم الرد" : "في الانتظار"), el("p", { style: "white-space:pre-wrap" }, m.body), m.reply ? el("p", { className: "notice success" }, "رد الإدارة: " + m.reply) : "")));
    } catch (e) { box.append(el("p", { className: "notice error" }, errMsg(e))); }
  }
  $("#ctForm").onsubmit = async e => {
    e.preventDefault(); const note = $("#ctNote"); notice(note, "");
    const subj = $("#ct-subject").value.trim(), body = $("#ct-body").value.trim();
    if (!subj || !body) return notice(note, "اكتب العنوان والرسالة.");
    try {
      await F.addDoc(F.collection(db, "messages"), { uid: user.uid, studentName: data.fullName || "", grade, type: $("#ct-type").value, subject: subj, body, status: "open", createdAt: F.serverTimestamp() });
      $("#ctForm").reset(); notice(note, "تم إرسال رسالتك. سيرد عليك المعلم هنا.", "success"); loadMsgs();
    } catch (err) { notice(note, errMsg(err)); }
  };
}

/* ================= الأدمن ================= */

// =====================================================================
// الرفع المباشر: «إضافة جديد» يفتح ملفات الموبايل، الملف يترفع على كلاوديناري،
// والناتج بيتحفظ في قاعدة البيانات. الأدمن مش بيشوف أي رابط.
// =====================================================================
const UPLOAD = {
  cloud: "wydjfqec",         // اسم الحساب على كلاوديناري (Cloud name)
  preset: "knouz_admin",     // اسم الـ unsigned upload preset
  folder: "knouz",
  limits: { image: 10, raw: 10, video: 100 }   // ميجابايت، حدود الخطة المجانية
};

function uploadKind(file) {
  const t = (file.type || "").toLowerCase();
  if (t.startsWith("image/")) return "image";
  if (t.startsWith("video/") || t.startsWith("audio/")) return "video";
  return "raw";
}
function uploadReady() { return !!(UPLOAD.cloud && UPLOAD.preset); }
function mb(n) { return Math.round((n / (1024 * 1024)) * 10) / 10; }

function uploadToCloudinary(file, onProgress) {
  return new Promise((resolve, reject) => {
    if (!uploadReady()) return reject(new Error("not-configured"));
    const kind = uploadKind(file);
    const ceiling = UPLOAD.limits[kind] || 10;
    if (file.size > ceiling * 1024 * 1024) {
      return reject(new Error("too-big:" + mb(file.size) + ":" + ceiling));
    }
    const fd = new FormData();
    fd.append("file", file);
    fd.append("upload_preset", UPLOAD.preset);
    if (UPLOAD.folder) fd.append("folder", UPLOAD.folder);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "https://api.cloudinary.com/v1_1/" + UPLOAD.cloud + "/auto/upload");
    xhr.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => {
      let out = null;
      try { out = JSON.parse(xhr.responseText); } catch (e) {}
      if (xhr.status >= 200 && xhr.status < 300 && out && out.secure_url) return resolve(out);
      reject(new Error("upload-failed:" + ((out && out.error && out.error.message) || xhr.status)));
    };
    xhr.onerror = () => reject(new Error("upload-failed:network"));
    xhr.send(fd);
  });
}

function uploadErrText(e) {
  const m = (e && e.message) || "";
  if (m === "not-configured") return "الرفع لسه مش متظبط. محتاج اسم حساب كلاوديناري واسم الـ preset.";
  if (m.startsWith("too-big:")) {
    const p = m.split(":");
    return "الملف كبير: " + p[1] + " ميجا، والحد الأقصى " + p[2] + " ميجا للفيديوهات و10 ميجا للصور وملفات PDF. صغّر الملف وجرّب تاني.";
  }
  if (m.indexOf("network") > -1) return "النت قطع أثناء الرفع. جرّب تاني.";
  if (m.indexOf("preset") > -1) return "إعدادات الرفع على كلاوديناري ناقصة (الـ preset). كلّم الإدارة.";
  return "الرفع ما نجحش. جرّب تاني أو جرّب ملف أصغر.";
}

function initAdminUploader(fb, perms, h) {
  const { F, db } = fb, { $, notice, errMsg, notifyStudents } = h;
  const openBtn = $("#upOpen"), dlg = $("#upDialog");
  if (!openBtn || !dlg) return;
  if (!(perms.library || perms.notifs)) return;
  openBtn.hidden = false;

  const form = $("#upForm"), fileIn = $("#up-file"), titleIn = $("#up-title"), sectIn = $("#up-sect"),
        bodyIn = $("#up-body"), preview = $("#up-preview"), prog = $("#up-progress"), bar = $("#up-bar"),
        note = $("#upNote"), go = $("#upGo"), cancel = $("#upCancel");
  let chosen = null;

  function resetForm() {
    form.reset(); chosen = null; preview.innerHTML = ""; prog.hidden = true; bar.style.width = "0%"; notice(note, "");
    go.disabled = false; go.textContent = "نشر";
  }
  function close() { dlg.hidden = true; openBtn.hidden = false; resetForm(); }
  function open() { dlg.hidden = false; openBtn.hidden = true; if (!uploadReady()) notice(note, "الرفع لسه مش متظبط. محتاج اسم حساب كلاوديناري واسم الـ preset.", "info"); titleIn.focus(); }

  openBtn.onclick = open;
  cancel.onclick = close;
  dlg.addEventListener("click", e => { if (e.target === dlg) close(); });

  fileIn.onchange = () => {
    chosen = fileIn.files && fileIn.files[0] ? fileIn.files[0] : null;
    preview.innerHTML = ""; notice(note, "");
    if (!chosen) return;
    const kind = uploadKind(chosen), ceiling = UPLOAD.limits[kind] || 10;
    const line = el("p", { className: "muted" }, chosen.name + " — " + mb(chosen.size) + " ميجا");
    preview.append(line);
    if (chosen.size > ceiling * 1024 * 1024) {
      notice(note, uploadErrText(new Error("too-big:" + mb(chosen.size) + ":" + ceiling)));
      return;
    }
    if (kind === "image") {
      const img = el("img", { className: "up-thumb", alt: "" });
      img.src = URL.createObjectURL(chosen); preview.append(img);
    } else if (kind === "video") {
      const v = el("video", { className: "up-thumb", controls: "" });
      v.src = URL.createObjectURL(chosen); preview.append(v);
    }
  };

  form.onsubmit = async e => {
    e.preventDefault(); notice(note, "");
    const title = titleIn.value.trim();
    if (!title) return notice(note, "اكتب عنوان.");
    if (!chosen) return notice(note, "اختار ملف من موبايلك الأول.");
    if (!uploadReady()) return notice(note, uploadErrText(new Error("not-configured")));
    go.disabled = true; go.textContent = "بيترفع..."; prog.hidden = false;
    try {
      const out = await uploadToCloudinary(chosen, p => { bar.style.width = p + "%"; });
      const sect = sectIn.value, body = bodyIn.value.trim();
      if (sect === "notifs") {
        await F.addDoc(F.collection(db, "notifications"), { title, body: body || title, url: out.secure_url, target: $("#up-aud").value || "all", createdBy: fb.auth.currentUser.uid, createdAt: F.serverTimestamp() });
      } else if (sect === "videos") {
        // فيديو: بينزل في قسم الفيديوهات على طول، والطالب بيتفرّج عليه جوه المنصة
        const mod = await import("./videos.js");
        await mod.createVideoFromUpload(fb, {
          title, description: body, grade: $("#up-aud").value || "all", out,
          notify: n => notifyStudents(fb, n)
        });
      } else {
        await F.addDoc(F.collection(db, "library"), {
          title, category: STORIES_CAT,
          body, url: out.secure_url, aud: $("#up-aud").value || "all", published: true, createdAt: F.serverTimestamp()
        });
        // القصة الجديدة توصل للطلبة المستهدفين كإشعار على طول
        await notifyStudents(fb, { title: "قصة جديدة: " + title, body, target: $("#up-aud").value || "all", kind: "story" });
      }
      notice(note, "تم النشر.", "success");
      setTimeout(close, 900);
    } catch (err) {
      notice(note, uploadErrText(err));
      go.disabled = false; go.textContent = "نشر";
      prog.hidden = true;
    }
  };

  // حقول «رابط» القديمة بقت رفع ملف، من غير ما يكتب أي لينك
  [["#st-url", "stories"]].forEach(([sel, sect]) => {
    const urlInput = $(sel); if (!urlInput) return;
    const field = urlInput.closest(".field"); if (!field) return;
    const label = field.querySelector("label"); if (label) label.textContent = "ملف من موبايلك (اختياري)";
    urlInput.type = "hidden"; urlInput.removeAttribute("required");
    const pick = el("input", { type: "file", accept: "image/*,application/pdf,video/*,audio/*", className: "file-input" });
    const state = el("p", { className: "muted up-state" }, "");
    pick.onchange = async () => {
      const f = pick.files && pick.files[0]; if (!f) return;
      if (!uploadReady()) { notice(state, uploadErrText(new Error("not-configured"))); pick.value = ""; return; }
      notice(state, "بيترفع... " + mb(f.size) + " ميجا");
      try {
        const out = await uploadToCloudinary(f, p => { state.textContent = "بيترفع... " + p + "%"; });
        urlInput.value = out.secure_url;
        state.textContent = "تم رفع " + f.name + ". هيظهر مع الحفظ.";
      } catch (err) { notice(state, uploadErrText(err)); pick.value = ""; }
    };
    field.append(pick, state);
  });
}

export function initAdminExtras(fb, perms, h) {
  const { F, db } = fb, { $, notice, errMsg, logActivity, GRADES } = h;
  const gate = (ok, panel, noPerm, fn) => { if (ok) { $(panel).hidden = false; fn(); } else $(noPerm).hidden = false; };
  try { initAdminUploader(fb, perms, h); } catch (e) { console.error("uploader", e); }

  function crud(c) {
    let editing = null, items = [];
    const reset = () => { editing = null; c.form.reset(); c.cancel.hidden = true; if (c.onReset) c.onReset(); };
    c.cancel.onclick = reset;
    async function load() {
      const s = await F.getDocs(F.collection(db, c.coll));
      items = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(c.filter || (() => true)).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      c.list.innerHTML = ""; if (!items.length) c.list.append(el("p", { className: "empty" }, "لا يوجد شيء بعد."));
      items.forEach(it => {
        const edit = btn("تعديل"), del = btn("حذف", true);
        edit.onclick = () => { editing = it.id; c.cancel.hidden = false; c.fill(it); c.form.querySelector("input,textarea").focus(); };
        del.onclick = async () => { if (!confirm("حذف نهائي؟")) return; try { await F.deleteDoc(F.doc(db, c.coll, it.id)); await logActivity(fb, "حذف " + c.label, it.title || ""); load(); } catch (e) { notice(c.note, errMsg(e)); } };
        c.list.append(el("article", { className: "card" }, ...c.card(it), el("div", { className: "row-actions" }, edit, del)));
      });
    }
    c.form.onsubmit = async e => {
      e.preventDefault(); notice(c.note, ""); const d = c.getData(); if (typeof d === "string") return notice(c.note, d);
      try {
        const old = items.find(x => x.id === editing); d.createdAt = old ? old.createdAt : F.serverTimestamp();
        if (editing) await F.setDoc(F.doc(db, c.coll, editing), d); else await F.addDoc(F.collection(db, c.coll), d);
        await logActivity(fb, (editing ? "تعديل " : "إضافة ") + c.label, d.title || ""); reset(); await load(); notice(c.note, "تم الحفظ.", "success");
      } catch (err) { notice(c.note, errMsg(err)); }
    };
    load().catch(e => notice(c.note, errMsg(e)));
  }

  // القصص (نفس مجموعة المكتبة بعلامة قسم "قصص"، فمش محتاجة قواعد جديدة)
  gate(perms.library, "#stPanel", "#stNoPerm", () => {
    crud({ coll: "library", label: "قصة", filter: i => i.category === STORIES_CAT, form: $("#stForm"), cancel: $("#stCancel"), note: $("#stNote"), list: $("#stAdminList"),
      getData() { const t = $("#st-title").value.trim(), b = $("#st-body").value.trim(), u = $("#st-url").value.trim(); if (!t) return "اكتب عنوان القصة."; if (!b && !u) return "اكتب نص القصة أو ضع رابطًا."; if (u && !safeUrl(u)) return "الرابط لازم يبدأ بـ https://"; return { title: t, category: STORIES_CAT, body: b, url: u, aud: $("#st-aud").value || "all", published: $("#st-pub").checked }; },
      fill(i) { $("#st-title").value = i.title; $("#st-body").value = i.body || ""; $("#st-url").value = i.url || ""; $("#st-aud").value = i.aud || "all"; $("#st-pub").checked = !!i.published; },
      card: i => [el("h3", {}, i.title), el("p", { className: "muted" }, (i.body || "").slice(0, 120)), el("span", { className: "badge" }, audLabel(i.aud, GRADES)), " ", el("span", { className: "badge" }, i.published ? "منشورة" : "مخفية"), mediaPreview(i.url)] });
  });
  // الإشعارات
  gate(perms.notifs, "#ntPanel", "#ntNoPerm", () => {
    crud({ coll: "notifications", label: "إشعار", form: $("#ntForm"), cancel: $("#ntCancel"), note: $("#ntNote"), list: $("#ntAdminList"),
      getData() { const t = $("#nt-title").value.trim(); if (!t) return "اكتب عنوان الإشعار."; return { title: t, body: $("#nt-body").value.trim(), target: $("#nt-aud").value || "all", createdBy: fb.auth.currentUser.uid }; },
      fill(i) { $("#nt-title").value = i.title; $("#nt-body").value = i.body || ""; $("#nt-aud").value = i.target || "all"; },
      card: i => [el("h3", {}, i.title), el("p", {}, i.body || ""), el("span", { className: "badge" }, audLabel(i.target, GRADES)), mediaPreview(i.url)] });
  });
  // الإنجازات والشهادات والترتيب
  gate(perms.results, "#rwPanel", "#rwNoPerm", () => {
    $("#ac-type").append(...Object.entries(ACH_TYPES).map(([k, v]) => el("option", { value: k }, v)));
    const num = (id, min = 0) => { const v = Number($("#" + id).value); return v >= min ? v : null; };
    crud({ coll: "achievements", label: "إنجاز", form: $("#acForm"), cancel: $("#acCancel"), note: $("#acNote"), list: $("#acList"),
      getData() { const t = $("#ac-title").value.trim(), th = num("ac-th", 1), p = num("ac-pts"); if (!t) return "اكتب اسم الإنجاز."; if (th === null) return "اكتب الحد المطلوب (رقم 1 أو أكثر)."; if (p === null) return "اكتب عدد النقاط."; return { title: t, description: $("#ac-desc").value.trim(), type: $("#ac-type").value, threshold: th, points: p, active: $("#ac-on").checked }; },
      fill(i) { $("#ac-title").value = i.title; $("#ac-desc").value = i.description || ""; $("#ac-type").value = i.type; $("#ac-th").value = i.threshold; $("#ac-pts").value = i.points; $("#ac-on").checked = i.active !== false; },
      card: i => [el("h3", {}, i.title), el("p", { className: "muted" }, i.description || ""), el("span", { className: "badge" }, `${ACH_TYPES[i.type]}: ${i.threshold}`), " ", el("span", { className: "badge" }, i.points + " نقطة"), " ", el("span", { className: "badge" }, i.active === false ? "متوقف" : "فعال")] });
    crud({ coll: "certRules", label: "شرط شهادة", form: $("#crForm"), cancel: $("#crCancel"), note: $("#crNote"), list: $("#crList"),
      getData() { const t = $("#cr-title").value.trim(), p = num("cr-passed"), a = Number($("#cr-avg").value); if (!t) return "اكتب اسم الشهادة."; if (p === null) return "اكتب عدد الامتحانات الناجحة المطلوب."; if (!(a >= 0 && a <= 100)) return "المتوسط من 0 إلى 100."; return { title: t, minPassed: p, minAvg: a, text: $("#cr-text").value.trim() }; },
      fill(i) { $("#cr-title").value = i.title; $("#cr-passed").value = i.minPassed; $("#cr-avg").value = i.minAvg; $("#cr-text").value = i.text || ""; },
      card: i => [el("h3", {}, i.title), el("p", { className: "muted" }, `نجاح في ${i.minPassed} امتحان على الأقل ومتوسط ${i.minAvg}% أو أكثر.`)] });
    // قواعد الترتيب
    (async () => {
      try { const s = await F.getDoc(F.doc(db, "settings", "ranking")); if (s.exists()) { const d = s.data(); $("#rk-metric").value = d.metric; $("#rk-min").value = d.minExams; $("#rk-missing").checked = !!d.countMissing; $("#rk-names").checked = !!d.showNames; } } catch (e) { notice($("#rkNote"), errMsg(e)); }
    })();
    $("#rkForm").onsubmit = async e => {
      e.preventDefault(); const min = parseInt($("#rk-min").value, 10); if (!(min >= 1)) return notice($("#rkNote"), "الحد الأدنى للامتحانات رقم 1 أو أكثر.");
      try { await F.setDoc(F.doc(db, "settings", "ranking"), { metric: $("#rk-metric").value, minExams: min, countMissing: $("#rk-missing").checked, showNames: $("#rk-names").checked }); await logActivity(fb, "تعديل قواعد الترتيب"); notice($("#rkNote"), "تم الحفظ. أعد فتح نتائج كل امتحان لتحديث الترتيب.", "success"); } catch (err) { notice($("#rkNote"), errMsg(err)); }
    };
  });
  // الرسائل وأرقام التواصل
  gate(perms.students, "#msPanel", "#msNoPerm", () => {
    (async () => {
      try { const s = await F.getDoc(F.doc(db, "settings", "contact")); if (s.exists()) { const d = s.data(); $("#cs-phones").value = d.phones || ""; $("#cs-wa").value = d.whatsapp || ""; $("#cs-email").value = d.email || ""; $("#cs-hours").value = d.hours || ""; } } catch (e) { notice($("#csNote"), errMsg(e)); }
    })();
    $("#csForm").onsubmit = async e => {
      e.preventDefault();
      try { await F.setDoc(F.doc(db, "settings", "contact"), { phones: $("#cs-phones").value.trim(), whatsapp: $("#cs-wa").value.trim(), email: $("#cs-email").value.trim(), hours: $("#cs-hours").value.trim() }); await logActivity(fb, "تعديل بيانات التواصل"); notice($("#csNote"), "تم الحفظ.", "success"); } catch (err) { notice($("#csNote"), errMsg(err)); }
    };
    const list = $("#msgList"), note = $("#msgNote");
    async function load() {
      const s = await F.getDocs(F.collection(db, "messages")); list.innerHTML = "";
      const items = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      if (!items.length) list.append(el("p", { className: "empty" }, "لا توجد رسائل."));
      items.forEach(m => {
        const reply = el("textarea", { rows: 2, value: m.reply || "", "aria-label": "الرد على " + m.subject }), go = el("button", { type: "button", className: "btn" }, "إرسال الرد"), del = btn("حذف", true);
        go.onclick = async () => { const r = reply.value.trim(); if (!r) return notice(note, "اكتب الرد."); try { await F.updateDoc(F.doc(db, "messages", m.id), { reply: r, status: "answered", repliedAt: F.serverTimestamp() }); await logActivity(fb, "رد على رسالة", m.subject); load(); } catch (e) { notice(note, errMsg(e)); } };
        del.onclick = async () => { if (!confirm("حذف الرسالة؟")) return; try { await F.deleteDoc(F.doc(db, "messages", m.id)); load(); } catch (e) { notice(note, errMsg(e)); } };
        list.append(el("article", { className: "card" }, el("h3", {}, m.subject), el("span", { className: "badge" }, MSG_TYPES[m.type]), " ", el("span", { className: "badge" }, GRADES[m.grade] || ""), " ", el("span", { className: "badge" }, m.reply ? "تم الرد" : "جديدة"), el("p", { className: "muted" }, `${m.studentName || ""} | ${fmt(m.createdAt)}`), el("p", { style: "white-space:pre-wrap" }, m.body), el("div", { className: "field" }, reply), el("div", { className: "row-actions" }, go, del)));
      });
    }
    load().catch(e => notice(note, errMsg(e)));
  });
}

/* =====================================================================
   حماية العرض: المحتوى المدفوع وامتحانات الـ PDF.
   المتصفح مينفعش يمنع السكرين شوت ١٠٠٪، فبنعمل اللي يخليه مش مفيد:
   علامة مائية باسم الطالب ورقمه، تضبيب لما الصفحة تخرج عن التركيز أو
   الكيبورد يفتح، ومنع الكوبي والطباعة وقايمة الزر اليمين.
   ===================================================================== */
const WM_COUNT = 42;

export function protectNode(box, info = {}) {
  if (!box) return () => {};
  const tag = [info.name, info.phone].filter(Boolean).join(" · ") || "كنوز";
  box.classList.add("protected");
  let wm = box.querySelector(":scope > .wm-layer");
  if (!wm) { wm = document.createElement("div"); wm.className = "wm-layer"; wm.setAttribute("aria-hidden", "true"); box.append(wm); }
  if (wm.dataset.tag !== tag) {
    wm.dataset.tag = tag; wm.innerHTML = "";
    for (let i = 0; i < WM_COUNT; i++) { const s = document.createElement("span"); s.textContent = tag; wm.append(s); }
  }

  const blur = () => box.classList.add("is-blurred");
  const clear = () => box.classList.remove("is-blurred");
  const onVis = () => { if (document.hidden) blur(); else clear(); };
  const inField = t => !!(t && t.closest && t.closest("input, textarea, select"));
  const stop = e => { if (inField(e.target)) return; e.preventDefault(); return false; };
  const onKey = e => {
    const k = (e.key || "").toLowerCase();
    if (!(e.ctrlKey || e.metaKey)) return;
    if (["c", "x", "s", "p", "a", "u"].indexOf(k) === -1) return;
    if (inField(e.target)) return;
    e.preventDefault();
  };
  let baseH = 0;
  const vv = window.visualViewport;
  const measure = () => { if (!box.classList.contains("is-blurred")) baseH = vv ? vv.height : window.innerHeight; };
  const onResize = () => {
    const h = vv ? vv.height : window.innerHeight;
    if (!baseH) { baseH = h; return; }
    if (h < baseH * 0.78) blur();
    else if (!document.hidden) { clear(); measure(); }
  };

  box.addEventListener("contextmenu", stop);
  box.addEventListener("copy", stop);
  box.addEventListener("cut", stop);
  box.addEventListener("dragstart", stop);
  box.addEventListener("selectstart", stop);
  box.addEventListener("keydown", onKey);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("blur", blur);
  window.addEventListener("focus", onVis);
  window.addEventListener("beforeprint", blur);
  window.addEventListener("afterprint", clear);
  const watchKeyboard = info.keyboard !== false;
  if (vv && watchKeyboard) { vv.addEventListener("resize", onResize); measure(); }

  return function dispose() {
    box.classList.remove("protected", "is-blurred");
    if (wm && wm.parentNode) wm.remove();
    box.removeEventListener("contextmenu", stop);
    box.removeEventListener("copy", stop);
    box.removeEventListener("cut", stop);
    box.removeEventListener("dragstart", stop);
    box.removeEventListener("selectstart", stop);
    box.removeEventListener("keydown", onKey);
    document.removeEventListener("visibilitychange", onVis);
    window.removeEventListener("blur", blur);
    window.removeEventListener("focus", onVis);
    window.removeEventListener("beforeprint", blur);
    window.removeEventListener("afterprint", clear);
    if (vv && watchKeyboard) vv.removeEventListener("resize", onResize);
  };
}

// رابط صفحة من ملف PDF مرفوع على كلاوديناري (كل صفحة صورة، مش الملف نفسه)
export function pdfPageUrl(url, n) {
  const u = safeUrl(url || "");
  if (!u || u.indexOf("/image/upload/") === -1) return "";
  return u.replace("/image/upload/", "/image/upload/pg_" + n + ",w_1400,q_auto,f_auto/");
}

// عرض ورقة امتحان PDF جوه المنصة: صفحات صور + علامة مائية، من غير أي رابط تحميل
export function mountPdf(box, url, info = {}, opts = {}) {
  if (!box) return () => {};
  box.innerHTML = "";
  box.classList.add("pdf-viewer");
  const disposeProtect = opts.protect === false ? function () {} : protectNode(box, { name: info.name, phone: info.phone, keyboard: opts.keyboard });
  const done = () => { box.classList.remove("pdf-viewer"); box.innerHTML = ""; disposeProtect(); };
  const u = safeUrl(url || "");
  if (!u) { box.append(el("p", { className: "notice error" }, opts.emptyText || "الملف مش متاح.")); return done; }
  if (!pdfPageUrl(u, 1)) {
    // ملف مش على كلاوديناري: بنعرضه في إطار من غير شريط أدوات (مش بنقدر نحّوله صور)
    box.append(el("iframe", { src: u + "#toolbar=0&navpanes=0&scrollbar=0&view=FitH", title: opts.title || "الملف", referrerpolicy: "no-referrer" }));
    return done;
  }
  const wrap = el("div", { className: "pdf-pages" });
  box.append(wrap);
  let n = 1, alive = true, stopped = false;
  const maxPages = opts.maxPages || 60;
  const next = () => {
    if (!alive || stopped) return;
    const pageNo = n;
    const page = el("div", { className: "pdf-page" });
    const img = el("img", { alt: "صفحة " + pageNo, loading: "lazy", decoding: "async" });
    page.append(img);
    img.onerror = () => {
      stopped = true;
      if (page.parentNode) page.remove();
      if (pageNo === 1) wrap.append(el("p", { className: "notice error" }, opts.errorText || "تعذر عرض الملف. جرّب تحدّث الصفحة."));
    };
    img.onload = () => { n++; if (typeof opts.onPage === "function") { try { opts.onPage(page, pageNo); } catch (e) { console.error(e); } } if (n <= maxPages) next(); };
    img.src = pdfPageUrl(u, pageNo);
    wrap.append(page);
  };
  next();
  return function () { alive = false; done(); };
}

export { uploadToCloudinary, uploadReady, uploadErrText, UPLOAD, mediaPreview };
