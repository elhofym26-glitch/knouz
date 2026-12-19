// قسم الفيديوهات: المدرس يرفع فيديو من موبايله، والطالب بيتفرّج عليه جوه المنصة.
// الفيديو بيتخزن كـ«محاضرة» بنوع kind:"video"، فبيستخدم نفس صلاحيات المحاضرات
// في قواعد فايربيز — مفيش أي تغيير مطلوب في الـ Rules.
// الرفع بيروح على كلاوديناري (نفس مسار رفع الملفات)، والتحويلات بتتظبط على الرابط.

import { protectNode, uploadToCloudinary, uploadReady, uploadErrText } from "./extras.js";

const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };
const safeUrl = u => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : ""; } catch { return ""; } };
const fmtDur = s => { const t = Math.round(Number(s) || 0); if (!t) return ""; const m = Math.floor(t / 60), r = t % 60; return m + ":" + (r < 10 ? "0" : "") + r; };
const fmtMB = n => { const b = Number(n) || 0; return b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + " كيلو" : (Math.round(b / (1024 * 1024) * 10) / 10) + " ميجا"; };

// حد كلاوديناري في الخطة المجانية: أقصى حجم للفيديو 100 ميجا، وأقصى حجم لأي تحويل عليه 40 ميجا.
const TRANSFORM_MAX = 40 * 1024 * 1024;
const GRADES = { prep1: "الأول الإعدادي", prep2: "الثاني الإعدادي", prep3: "الثالث الإعدادي", sec1: "الأول الثانوي", sec2: "الثاني الثانوي", sec3: "الثالث الثانوي", bac2: "الثاني بكالوريا", all: "كل الصفوف" };

function youtubeId(u) {
  try {
    const x = new URL(u);
    if (x.hostname === "youtu.be") return x.pathname.slice(1).split("/")[0];
    if (/(^|\.)youtube\.com$/.test(x.hostname)) {
      if (x.searchParams.get("v")) return x.searchParams.get("v");
      const m = x.pathname.match(/^\/(embed|shorts|live)\/([\w-]{6,})/); if (m) return m[2];
    }
  } catch {}
  return "";
}

/* ---------- روابط كلاوديناري: تحويل الجودة وصورة الغلاف ---------- */
function cld(url) {
  const u = safeUrl(url || "").split("?")[0];
  const key = "/video/upload/";
  const i = u.indexOf(key);
  if (i === -1) return null;
  const head = u.slice(0, i + key.length);
  const tail = u.slice(i + key.length);
  return { head: head, tail: tail, noExt: tail.replace(/\.[a-z0-9]+$/i, "") };
}
function playUrl(url, w) {
  const c = cld(url);
  if (!c) return safeUrl(url || "");
  return c.head + "q_auto,w_" + w + "/" + c.tail;
}
function posterUrl(url) {
  const c = cld(url);
  if (!c) return "";
  return c.head + "so_auto,w_960,q_auto/" + c.noExt + ".jpg";
}
// الفيديو اللي أكبر من 40 ميجا كلاوديناري مش بيعمله تحويلات في الخطة المجانية، فبنشغّله زي ما هو
const transformable = v => !v.bytes || Number(v.bytes) <= TRANSFORM_MAX;

/* ---------- مشغّل الفيديو ---------- */
export function mountVideo(box, content, info = {}, opts = {}) {
  if (!box) return () => {};
  box.innerHTML = "";
  box.classList.add("video-box");
  const c = content || {};

  if (c.type === "youtube") {
    const id = youtubeId(c.url || "");
    if (!id) { box.append(el("p", { className: "notice error" }, "رابط الفيديو غير صحيح.")); return () => { box.innerHTML = ""; }; }
    const frame = el("div", { className: "video-frame" });
    frame.append(el("iframe", {
      src: "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(id) + "?rel=0&playsinline=1",
      title: opts.title || "فيديو", allow: "accelerometer; encrypted-media; gyroscope; picture-in-picture",
      allowFullScreen: true, loading: "lazy", referrerpolicy: "no-referrer"
    }));
    box.append(frame);
    return function () { box.innerHTML = ""; box.classList.remove("video-box"); };
  }

  const src = safeUrl(c.url || "");
  if (!src) { box.append(el("p", { className: "notice error" }, "الفيديو مش متاح حاليًا.")); return () => { box.innerHTML = ""; }; }

  const guard = opts.protect === false ? () => {} : protectNode(box, { name: info.name, phone: info.phone, keyboard: false });
  const canQ = transformable({ bytes: opts.bytes });
  const poster = canQ ? posterUrl(src) : "";

  const v = el("video", { className: "video-player", controls: true, playsInline: true });
  v.setAttribute("controlslist", "nodownload noplaybackrate noremoteplayback");
  v.setAttribute("disablepictureinpicture", "");
  if (poster) { v.poster = poster; v.preload = "none"; }
  else { v.preload = "metadata"; }

  const net = navigator.connection || {};
  const saveData = !!net.saveData || /(^|-)2g$/.test(net.effectiveType || "");
  let quality = canQ && !saveData ? 1280 : 640;
  v.src = canQ ? playUrl(src, quality) : src;
  box.append(v);

  let tools = null;
  if (canQ) {
    const hi = el("button", { type: "button", className: "chip" + (quality === 1280 ? " is-on" : "") }, "جودة عالية");
    const lo = el("button", { type: "button", className: "chip" + (quality === 640 ? " is-on" : "") }, "توفير النت");
    const setQ = w => {
      if (w === quality) return;
      const at = v.currentTime, playing = !v.paused;
      quality = w;
      v.src = playUrl(src, w);
      const resume = () => {
        try { if (at) v.currentTime = at; } catch (e) {}
        if (playing) v.play().catch(() => {});
        v.removeEventListener("loadedmetadata", resume);
      };
      v.addEventListener("loadedmetadata", resume);
      hi.classList.toggle("is-on", w === 1280);
      lo.classList.toggle("is-on", w === 640);
    };
    hi.onclick = () => setQ(1280);
    lo.onclick = () => setQ(640);
    tools = el("div", { className: "video-tools" }, hi, lo, el("span", { className: "muted video-hint" }, "لو النت ضعيف اختار «توفير النت»."));
    box.append(tools);
  } else if (opts.bytes) {
    box.append(el("p", { className: "muted video-hint" }, "حجم الفيديو " + fmtMB(opts.bytes) + " — بيتشغّل بجودته الأصلية."));
  }

  // لو الطالب خرج من الصفحة: نوقف الفيديو (حماية + توفير نت)
  const onVis = () => { if (document.hidden) { try { v.pause(); } catch (e) {} } };
  document.addEventListener("visibilitychange", onVis);

  return function () {
    document.removeEventListener("visibilitychange", onVis);
    try { v.pause(); } catch (e) {}
    v.removeAttribute("src");
    try { v.load(); } catch (e) {}
    guard();
    box.innerHTML = "";
    box.classList.remove("video-box", "protected", "is-blurred");
  };
}

/* ================= الطالب ================= */
export function initStudentVideos(fb, user, data, h) {
  const { F, db } = fb, { $, notice, errMsg } = h;
  const list = $("#vidList");
  if (!list) return;
  const dlg = $("#vidDialog"), box = $("#vidContent"), titleEl = $("#vidTitle"), descEl = $("#vidDesc"), noteEl = $("#vidNotice");
  let dispose = () => {};

  const stop = () => { try { dispose(); } catch (e) {} dispose = () => {}; box.innerHTML = ""; };
  if ($("#vidClose")) $("#vidClose").onclick = () => { stop(); dlg.close(); };
  if (dlg) dlg.addEventListener("close", stop);

  async function load() {
    try {
      const byGrade = g => F.getDocs(F.query(F.collection(db, "lectures"), F.where("published", "==", true), F.where("grade", "==", g)));
      const snaps = await Promise.all([byGrade(data.grade), byGrade("all").catch(() => ({ docs: [] }))]);
      const seen = new Set(), items = [];
      snaps.forEach(snap => (snap && snap.docs ? snap.docs : []).forEach(d => {
        const v = Object.assign({ id: d.id }, d.data());
        if (v.kind !== "video" || seen.has(v.id)) return;
        seen.add(v.id); items.push(v);
      }));
      items.sort((a, b) => (Number(a.order) || 999) - (Number(b.order) || 999) || (b.createdAt && b.createdAt.seconds || 0) - (a.createdAt && a.createdAt.seconds || 0));
      render(items);
    } catch (e) {
      list.innerHTML = ""; list.append(el("p", { className: "notice error" }, errMsg(e)));
    }
  }

  function render(items) {
    list.innerHTML = "";
    if (!items.length) { list.append(el("p", { className: "empty" }, "لا توجد فيديوهات لصفك حتى الآن.")); return; }
    items.forEach(v => {
      const thumb = el("div", { className: "video-thumb" });
      if (v.poster) thumb.append(el("img", { src: v.poster, alt: "", loading: "lazy", decoding: "async" }));
      else thumb.append(el("span", { className: "video-play" }, "▶"));
      if (v.duration) thumb.append(el("span", { className: "video-dur" }, fmtDur(v.duration)));
      const open = el("button", { type: "button", className: "btn" }, "شاهد الفيديو");
      open.onclick = () => openVideo(v);
      const card = el("article", { className: "card video-card" }, thumb, el("h3", {}, v.title || "فيديو"),
        v.description ? el("p", { className: "muted" }, v.description) : "", open);
      list.append(card);
    });
  }

  async function openVideo(v) {
    titleEl.textContent = v.title || "";
    if (descEl) descEl.textContent = v.description || "";
    notice(noteEl, "");
    stop();
    dlg.showModal();
    try {
      const s = await F.getDoc(F.doc(db, "lectureContent", v.id));
      if (!s.exists()) return notice(noteEl, "الفيديو مش متاح حاليًا.");
      dispose = mountVideo(box, s.data(), { name: data.fullName || "", phone: data.studentPhone || "" }, { protect: v.watermark !== false, title: v.title, bytes: v.bytes });
    } catch (e) {
      notice(noteEl, errMsg(e));
    }
  }

  load();
  return { reload: load };
}

/* ================= الأدمن ================= */
// نفس تجربة القصص: زرار واحد «ارفع فيديو» ← اختار الملف ← اكتب العنوان ← اختار الصف ← يترفع وينزل في القسم على طول.
// وكل فيديو في القائمة عليه زرار «نشر للطلاب» / «إخفاء عن الطلاب».

// بينشئ فيديو من ملف اترفع خلاص على كلاوديناري (بيستخدمه زرار «إضافة جديد» العام كمان)
export async function createVideoFromUpload(fb, opts) {
  const { F, db } = fb;
  const out = opts.out || {};
  const title = (opts.title || "").trim() || "فيديو";
  const grade = opts.grade || "all";
  const poster = (Number(out.bytes) || 0) <= TRANSFORM_MAX ? posterUrl(out.secure_url) : "";
  const meta = {
    title: title,
    description: opts.description || "",
    grade: grade,
    kind: "video",
    type: "upload",
    access: "free",
    url: out.secure_url,
    poster: poster,
    duration: out.duration || 0,
    bytes: out.bytes || 0,
    order: Number(opts.order) || 1,
    watermark: opts.watermark !== false,
    published: opts.published !== false
  };
  const id = (await F.addDoc(F.collection(db, "lectures"), Object.assign({}, meta, { createdAt: F.serverTimestamp() }))).id;
  await F.setDoc(F.doc(db, "lectureContent", id), { type: "upload", url: out.secure_url, body: "" });
  if (opts.notify) {
    try { await opts.notify({ title: "فيديو جديد: " + title, body: meta.description, target: grade, kind: "video", refId: id }); } catch (e) {}
  }
  return id;
}

export function initAdminVideos(fb, adm, h) {
  const { F, db } = fb, { $, notice, errMsg, fieldError, logActivity, notifyStudents } = h;
  const can = p => adm.role === "owner" || !!(adm.perms && adm.perms[p]);
  const noPerm = $("#vidNoPerm"), panel = $("#vidPanel");
  if (!can("content")) { if (noPerm) noPerm.hidden = false; return; }
  if (panel) panel.hidden = false;

  const list = $("#vidAdminList"), note = $("#vidNotice2");
  const dlg = $("#vdDialog"), form = $("#vdForm"), dnote = $("#vidNotice3");
  const fileIn = $("#vd-file"), ytIn = $("#vd-yt"), titleIn = $("#vd-title"), descIn = $("#vd-desc"),
        gradeIn = $("#vd-grade"), orderIn = $("#vd-order"), wmIn = $("#vd-wm");
  const prog = $("#vd-progress"), bar = $("#vd-bar"), go = $("#vdGo"), fileState = $("#vd-file-state"),
        dlgTitle = $("#vdDialogTitle"), cancelBtn = $("#vdCancel");
  let editing = null, items = [], chosen = null, current = null;

  function setMode(v) {
    editing = v ? v.id : null;
    current = null;
    chosen = null;
    form.reset();
    if (wmIn) wmIn.checked = true;
    if (orderIn) orderIn.value = "1";
    if (fileState) fileState.textContent = "";
    prog.hidden = true; bar.style.width = "0%"; notice(dnote, "");
    go.disabled = false; go.textContent = v ? "احفظ التعديل" : "ارفع وانشر";
    dlgTitle.textContent = v ? "تعديل الفيديو" : "ارفع فيديو";
    if (v) {
      titleIn.value = v.title || ""; descIn.value = v.description || "";
      gradeIn.value = v.grade || "all"; orderIn.value = v.order || 1;
      wmIn.checked = v.watermark !== false;
      ytIn.value = v.type === "youtube" ? (v.url || "") : "";
      if (fileState) fileState.textContent = v.type === "upload" ? "الفيديو الحالي مرفوع — اختار ملف جديد لو عايز تبدله." : "";
    }
  }

  const openDialog = v => { setMode(v); dlg.showModal(); titleIn.focus(); };
  if ($("#vdOpen")) $("#vdOpen").onclick = () => openDialog(null);
  if ($("#vdOpenYt")) $("#vdOpenYt").onclick = () => { openDialog(null); ytIn.focus(); };
  if (cancelBtn) cancelBtn.onclick = () => dlg.close();

  if (fileIn) fileIn.onchange = () => {
    chosen = fileIn.files && fileIn.files[0] ? fileIn.files[0] : null;
    notice(dnote, "");
    if (!chosen) { if (fileState) fileState.textContent = ""; return; }
    if (fileState) fileState.textContent = chosen.name + " — " + fmtMB(chosen.size);
    if (ytIn) ytIn.value = "";
  };

  async function load() {
    list.innerHTML = "";
    try {
      const snap = await F.getDocs(F.collection(db, "lectures"));
      items = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(x => x.kind === "video")
        .sort((a, b) => (Number(a.order) || 999) - (Number(b.order) || 999) || (b.createdAt && b.createdAt.seconds || 0) - (a.createdAt && a.createdAt.seconds || 0));
      if (!items.length) { list.append(el("p", { className: "empty" }, "لسه مفيش فيديوهات. اضغط «ارفع فيديو من موبايلك» فوق.")); return; }
      items.forEach(v => list.append(card(v)));
    } catch (e) { notice(note, errMsg(e)); }
  }

  function card(v) {
    const thumb = el("div", { className: "video-thumb" });
    if (v.poster) thumb.append(el("img", { src: v.poster, alt: "", loading: "lazy", decoding: "async" }));
    else thumb.append(el("span", { className: "video-play" }, "▶"));
    if (v.duration) thumb.append(el("span", { className: "video-dur" }, fmtDur(v.duration)));

    const pub = el("button", { type: "button", className: "btn ghost" }, v.published ? "إخفاء عن الطلاب" : "نشر للطلاب");
    pub.onclick = async () => {
      try {
        await F.updateDoc(F.doc(db, "lectures", v.id), { published: !v.published });
        if (!v.published) await notifyStudents(fb, { title: "فيديو جديد: " + (v.title || ""), body: v.description || "", target: v.grade || "all", kind: "video", refId: v.id });
        await logActivity(fb, v.published ? "إخفاء فيديو" : "نشر فيديو", v.title || "");
        load();
      } catch (e) { notice(note, errMsg(e)); }
    };
    const edit = el("button", { type: "button", className: "btn ghost" }, "تعديل");
    edit.onclick = async () => {
      try { const s = await F.getDoc(F.doc(db, "lectureContent", v.id)); current = s.exists() ? s.data() : null; } catch (e) { current = null; }
      openDialog(v);
    };
    const del = el("button", { type: "button", className: "btn ghost danger" }, "حذف");
    del.onclick = async () => {
      if (!confirm("حذف الفيديو نهائيًا؟")) return;
      try {
        await F.deleteDoc(F.doc(db, "lectureContent", v.id));
        await F.deleteDoc(F.doc(db, "lectures", v.id));
        await logActivity(fb, "حذف فيديو", v.title || "");
        load();
      } catch (e) { notice(note, errMsg(e)); }
    };

    const badges = el("div", { className: "video-badges" },
      el("span", { className: "badge" }, GRADES[v.grade] || ""), " ",
      el("span", { className: "badge" }, v.published ? "منشور" : "مخفي"), " ",
      el("span", { className: "badge" }, v.type === "youtube" ? "YouTube" : "مرفوع"));

    return el("article", { className: "card video-card" }, thumb, el("h3", {}, v.title || "فيديو"),
      v.description ? el("p", { className: "muted" }, v.description) : "", badges,
      el("div", { className: "row-actions" }, pub, edit, del));
  }

  form.onsubmit = async e => {
    e.preventDefault(); notice(dnote, "");
    if (go.disabled) return;
    const title = titleIn.value.trim();
    const yt = (ytIn.value || "").trim();
    if (!title) { fieldError(titleIn, "اكتب عنوان الفيديو."); return notice(dnote, "اكتب عنوان الفيديو."); }
    if (yt && !youtubeId(yt)) { fieldError(ytIn, "رابط YouTube غير صحيح."); return; }
    if (!chosen && !yt && !(editing && current)) { notice(dnote, "اختار فيديو من موبايلك أو حط رابط YouTube."); return; }
    if (chosen && !uploadReady()) { notice(dnote, uploadErrText(new Error("not-configured"))); return; }

    const grade = gradeIn.value || "all";
    const desc = descIn.value.trim();
    const order = Number(orderIn.value) || 1;
    const watermark = !!wmIn.checked;

    try {
      if (chosen) {
        go.disabled = true; go.textContent = "بيترفع..."; prog.hidden = false;
        const out = await uploadToCloudinary(chosen, p => { bar.style.width = p + "%"; });
        if (editing) {
          const poster = (Number(out.bytes) || 0) <= TRANSFORM_MAX ? posterUrl(out.secure_url) : "";
          await F.updateDoc(F.doc(db, "lectures", editing), {
            title: title, description: desc, grade: grade, kind: "video", type: "upload",
            access: "free",
            url: out.secure_url, poster: poster, duration: out.duration || 0, bytes: out.bytes || 0,
            order: order, watermark: watermark
          });
          await F.setDoc(F.doc(db, "lectureContent", editing), { type: "upload", url: out.secure_url, body: "" });
          await logActivity(fb, "تعديل فيديو", title);
        } else {
          await createVideoFromUpload(fb, { title: title, description: desc, grade: grade, order: order, watermark: watermark, out: out, notify: n => notifyStudents(fb, n) });
          await logActivity(fb, "إضافة فيديو", title);
        }
      } else if (yt) {
        const poster = "https://i.ytimg.com/vi/" + youtubeId(yt) + "/hqdefault.jpg";
        const meta = { title: title, description: desc, grade: grade, kind: "video", type: "youtube", access: "free", url: yt, poster: poster, order: order, watermark: false };
        if (editing) {
          await F.updateDoc(F.doc(db, "lectures", editing), meta);
          await F.setDoc(F.doc(db, "lectureContent", editing), { type: "youtube", url: yt, body: "" });
          await logActivity(fb, "تعديل فيديو", title);
        } else {
          meta.published = true; meta.bytes = 0; meta.duration = 0;
          const id = (await F.addDoc(F.collection(db, "lectures"), Object.assign({}, meta, { createdAt: F.serverTimestamp() }))).id;
          await F.setDoc(F.doc(db, "lectureContent", id), { type: "youtube", url: yt, body: "" });
          await logActivity(fb, "إضافة فيديو", title);
          await notifyStudents(fb, { title: "فيديو جديد: " + title, body: desc, target: grade, kind: "video", refId: id });
        }
      } else {
        await F.updateDoc(F.doc(db, "lectures", editing), { title: title, description: desc, grade: grade, access: "free", order: order, watermark: watermark });
        await logActivity(fb, "تعديل فيديو", title);
      }
      notice(note, editing ? "تم الحفظ." : "اترفع ونزل في قسم الفيديوهات.", "success");
      dlg.close();
      load();
    } catch (err) {
      const m = String((err && err.message) || "");
      notice(dnote, (m === "not-configured" || m.indexOf("too-big") === 0 || m.indexOf("upload-failed") === 0) ? uploadErrText(err) : errMsg(err));
      go.disabled = false; go.textContent = editing ? "احفظ التعديل" : "ارفع وانشر"; prog.hidden = true;
    }
  };

  load();
  return { reload: load };
}
