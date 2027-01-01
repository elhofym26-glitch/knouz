// notes.js — قسم «المذكرات»: الأستاذ يرفع ملف (PDF أو صورة أو أي ملف) مع عنوان وصف،
// والطالب يقراه جوه المنصة أو يحمّله على جهازه.
//
// التخزين: مجموعة lectures نفسها بعلامة kind:"memo" — زي الفيديوهات بالظبط —
// عشان القسم يشتغل بنفس صلاحيات المحاضرات الموجودة، من غير أي تعديل في قواعد فايربيز.
// الأقسام منفصلة تمامًا في الواجهة: «المحاضرات» مش بتعرض المذكرات، والعكس.

import { mountPdf, pdfPageUrl, uploadToCloudinary, uploadReady, uploadErrText } from "./extras.js";

const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };
const safeUrl = u => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : ""; } catch (e) { return ""; } };
const fmtDate = ts => ts && ts.toDate ? ts.toDate().toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" }) : "";
const mb = n => { const b = Number(n) || 0; return b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + " كيلو" : (Math.round(b / (1024 * 1024) * 10) / 10) + " ميجا"; };
const extOf = n => { const m = String(n || "").match(/\.([a-z0-9]{2,5})(\?|$)/i); return m ? m[1].toUpperCase() : ""; };
const isPdf = n => n.type === "pdf" || /\.pdf(\?|$)/i.test(n.url || "") || /\.pdf$/i.test(n.fileName || "");
const isImg = n => n.type === "image" || /\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(n.url || "");

// رابط تحميل مباشر من كلاوديناري: fl_attachment بيخلّي المتصفح ينزّل الملف بدل ما يفتحه
function downloadUrl(u) {
  const s = safeUrl(u);
  if (!s) return "";
  return s.replace(/\/(image|raw|video)\/upload\//, "/$1/upload/fl_attachment/");
}

function openFile(n, data, h) {
  const { $, notice } = h;
  const dlg = $("#noteDialog"), box = $("#noteContent");
  const u = safeUrl(n.url);
  if (!dlg || !box) { if (u) window.open(u, "_blank", "noopener"); return; }
  $("#noteTitleD").textContent = n.title || "مذكرة";
  const d = $("#noteDesc"); if (d) d.textContent = n.description || "";
  notice($("#noteNotice"), "");
  box.innerHTML = "";
  const dl = $("#noteDownload");
  if (dl) { dl.href = downloadUrl(n.url) || u || "#"; dl.hidden = !u; }
  dlg.showModal();
  if (!u) return notice($("#noteNotice"), "الملف غير متاح.");
  if (isPdf(n) && pdfPageUrl(u, 1)) {
    mountPdf(box, u, { name: (data && data.fullName) || "", phone: (data && data.studentPhone) || "" }, { keyboard: false });
  } else if (isImg(n)) {
    box.append(el("img", { src: u, alt: n.title || "مذكرة", loading: "lazy", decoding: "async", className: "note-img" }));
  } else {
    box.append(el("p", { className: "muted" }, "الملف ده مش صورة ولا PDF — تقدر تفتحه أو تحمّله من الزرار اللي تحت."));
    box.append(el("a", { className: "btn", href: u, target: "_blank", rel: "noopener noreferrer" }, "فتح الملف في تاب جديد"));
  }
}

/* ================= الطالب ================= */
export function initStudentNotes(fb, user, data, h) {
  const { F, db } = fb, { $, notice, errMsg, GRADES } = h;
  const list = $("#notesList");
  if (!list) return;
  const grade = data.grade;

  function card(n) {
    const read = el("button", { type: "button", className: "btn" }, isPdf(n) ? "اقرأ المذكرة" : "فتح الملف");
    read.onclick = () => openFile(n, data, h);
    const dl = el("a", {
      className: "btn ghost", href: downloadUrl(n.url) || safeUrl(n.url) || "#",
      target: "_blank", rel: "noopener noreferrer"
    }, "تحميل");
    const meta = el("div", { className: "note-meta" });
    if (n.subject) meta.append(el("span", { className: "badge" }, n.subject));
    meta.append(el("span", { className: "badge" }, (!n.grade || n.grade === "all") ? "كل الصفوف" : (GRADES[n.grade] || "")));
    if (n.bytes) meta.append(el("span", { className: "badge" }, mb(n.bytes)));
    const date = fmtDate(n.createdAt);
    return el("article", { className: "card note-card" },
      el("div", { className: "note-ico" }, extOf(n.fileName || n.url) || (isPdf(n) ? "PDF" : "ملف")),
      el("div", { className: "note-body" },
        el("h3", {}, n.title || "بدون عنوان"),
        n.description ? el("p", { className: "muted" }, n.description) : "",
        meta,
        el("div", { className: "row-actions" }, read, dl),
        date ? el("p", { className: "muted note-date" }, date) : ""));
  }

  const close = $("#noteClose");
  if (close) close.onclick = () => { const c = $("#noteContent"); if (c) c.innerHTML = ""; $("#noteDialog").close(); };

  (async () => {
    // استعلام واسع الأول (زي قسم «كتب ومراجع»)، ولو القواعد منعته: استعلام للصف + استعلام لـ«كل الصفوف» (زي قسم الفيديوهات)
    const byGrade = g => F.getDocs(F.query(F.collection(db, "lectures"), F.where("published", "==", true), F.where("grade", "==", g)));
    let snaps = [];
    try {
      snaps = [await F.getDocs(F.query(F.collection(db, "lectures"), F.where("published", "==", true)))];
    } catch (e) {
      try {
        snaps = await Promise.all([byGrade(grade), byGrade("all").catch(() => ({ docs: [] }))]);
      } catch (e2) {
        list.innerHTML = "";
        list.append(el("p", { className: "notice error" }, errMsg(e2)));
        return;
      }
    }
    const seen = new Set(), items = [];
    snaps.forEach(snap => (snap && snap.docs ? snap.docs : []).forEach(d => {
      const n = Object.assign({ id: d.id }, d.data());
      if (n.kind !== "memo" || seen.has(n.id)) return;
      if (n.grade && n.grade !== "all" && n.grade !== grade) return;
      seen.add(n.id); items.push(n);
    }));
    items.sort((a, b) => (b.createdAt && b.createdAt.seconds || 0) - (a.createdAt && a.createdAt.seconds || 0));
    list.innerHTML = "";
    if (!items.length) { list.append(el("p", { className: "empty" }, "مفيش مذكرات لصفك لحد الآن.")); return; }
    items.forEach(n => list.append(card(n)));
  })().catch(e => { list.innerHTML = ""; list.append(el("p", { className: "notice error" }, errMsg(e))); });
}

/* ================= الأدمن ================= */
export function initAdminNotes(fb, adm, h) {
  const { F, db } = fb, { $, notice, errMsg, fieldError, logActivity, notifyStudents, GRADES } = h;
  const can = adm.role === "owner" || !!(adm.perms && adm.perms.content);
  const panel = $("#ntPanel"), noPerm = $("#ntNoPerm");
  if (!can) { if (noPerm) noPerm.hidden = false; return; }
  if (panel) panel.hidden = false;

  const form = $("#ntForm"), fileIn = $("#nt-file"), titleIn = $("#nt-title"), subjIn = $("#nt-subject"),
        gradeIn = $("#nt-grade"), descIn = $("#nt-desc"), state = $("#nt-file-state"),
        prog = $("#nt-progress"), bar = $("#nt-bar"), note = $("#ntNotice"), go = $("#ntGo"),
        list = $("#ntAdminList"), cancelBtn = $("#ntCancel");
  let editing = null, chosen = null, existing = null;

  const reset = () => {
    editing = null; chosen = null; existing = null;
    if (form) form.reset();
    if (gradeIn) gradeIn.value = "all";
    if (state) state.textContent = "";
    if (prog) { prog.hidden = true; if (bar) bar.style.width = "0%"; }
    if (cancelBtn) cancelBtn.hidden = true;
    if (go) { go.disabled = false; go.textContent = "انشر المذكرة"; }
    notice(note, "");
  };
  if (cancelBtn) cancelBtn.onclick = reset;

  if (fileIn) fileIn.onchange = () => {
    chosen = fileIn.files && fileIn.files[0] ? fileIn.files[0] : null;
    notice(note, "");
    if (state) state.textContent = chosen ? chosen.name + " — " + mb(chosen.size) : "";
  };

  async function load() {
    list.innerHTML = "";
    let snap = null;
    try { snap = await F.getDocs(F.collection(db, "lectures")); }
    catch (e) { list.append(el("p", { className: "notice error" }, errMsg(e))); return; }
    const items = snap.docs.map(d => Object.assign({ id: d.id }, d.data()))
      .filter(n => n.kind === "memo")
      .sort((a, b) => (b.createdAt && b.createdAt.seconds || 0) - (a.createdAt && a.createdAt.seconds || 0));
    if (!items.length) { list.append(el("p", { className: "empty" }, "لسه مفيش مذكرات. ارفع أول مذكرة من الفورم فوق.")); return; }
    items.forEach(n => list.append(card(n)));
  }

  function card(n) {
    const pub = el("button", { type: "button", className: "btn ghost" }, n.published ? "إخفاء عن الطلاب" : "نشر للطلاب");
    pub.onclick = async () => {
      try {
        await F.updateDoc(F.doc(db, "lectures", n.id), { published: !n.published });
        if (!n.published) {
          try { await notifyStudents(fb, { title: "مذكرة جديدة: " + (n.title || ""), body: n.subject || n.description || "", target: n.grade || "all", kind: "memo", refId: n.id }); } catch (e2) {}
        }
        await logActivity(fb, n.published ? "إخفاء مذكرة" : "نشر مذكرة", n.title || "");
        load();
      } catch (e) { notice(note, errMsg(e)); }
    };
    const edit = el("button", { type: "button", className: "btn ghost" }, "تعديل");
    edit.onclick = () => {
      editing = n.id;
      existing = { url: n.url || "", fileName: n.fileName || "", bytes: n.bytes || 0, type: n.type || "file" };
      chosen = null;
      if (titleIn) titleIn.value = n.title || "";
      if (subjIn) subjIn.value = n.subject || "";
      if (descIn) descIn.value = n.description || "";
      if (gradeIn) gradeIn.value = n.grade || "all";
      if (fileIn) fileIn.value = "";
      if (state) state.textContent = n.url ? "الملف الحالي محفوظ — لو اخترت ملف جديد هيستبدله." : "";
      if (cancelBtn) cancelBtn.hidden = false;
      if (go) go.textContent = "احفظ التعديل";
      notice(note, "");
      if (titleIn) titleIn.focus();
    };
    const del = el("button", { type: "button", className: "btn ghost danger" }, "حذف");
    del.onclick = async () => {
      if (!confirm("حذف «" + (n.title || "") + "» نهائيًا؟")) return;
      try { await F.deleteDoc(F.doc(db, "lectures", n.id)); await logActivity(fb, "حذف مذكرة", n.title || ""); load(); }
      catch (e) { notice(note, errMsg(e)); }
    };
    return el("article", { className: "card note-card" },
      el("div", { className: "note-ico" }, extOf(n.fileName || n.url) || (isPdf(n) ? "PDF" : "ملف")),
      el("div", { className: "note-body" },
        el("h3", {}, n.title || "بدون عنوان"),
        n.description ? el("p", { className: "muted" }, n.description) : "",
        el("div", { className: "note-meta" },
          n.subject ? el("span", { className: "badge" }, n.subject) : "",
          el("span", { className: "badge" }, (!n.grade || n.grade === "all") ? "كل الصفوف" : (GRADES[n.grade] || "")),
          el("span", { className: "badge" }, n.published ? "منشور" : "مخفي")),
        el("div", { className: "row-actions" }, pub, edit, del)));
  }

  if (!form) return;
  form.onsubmit = async e => {
    e.preventDefault(); notice(note, "");
    const wasEditing = !!editing;
    const title = (titleIn.value || "").trim();
    if (!fieldError(titleIn, title ? "" : "اكتب عنوان المذكرة.")) return;
    if (!chosen && !existing) { notice(note, "اختار الملف الأول (PDF أو صورة أو أي ملف)."); return; }
    if (chosen && !uploadReady()) { notice(note, uploadErrText(new Error("not-configured"))); return; }
    if (go.disabled) return;
    go.disabled = true; go.textContent = "بيترفع...";
    try {
      let file = existing || {};
      if (chosen) {
        if (prog) prog.hidden = false;
        if (bar) bar.style.width = "0%";
        const out = await uploadToCloudinary(chosen, p => { if (bar) bar.style.width = p + "%"; go.textContent = "بيترفع " + p + "%"; });
        const fname = chosen.name || "";
        const mime = chosen.type || "";
        file = {
          url: out.secure_url,
          fileName: fname,
          bytes: chosen.size || 0,
          type: /^image\//.test(mime) ? "image" : (/\.pdf$/i.test(fname) || mime === "application/pdf") ? "pdf" : "file"
        };
      }
      const doc = {
        title,
        subject: (subjIn.value || "").trim(),
        description: (descIn.value || "").trim(),
        grade: gradeIn.value || "all",
        kind: "memo",
        published: true,
        url: file.url || "",
        fileName: file.fileName || "",
        bytes: file.bytes || 0,
        type: file.type || "file"
      };
      if (editing) {
        await F.updateDoc(F.doc(db, "lectures", editing), doc);
      } else {
        const ref = await F.addDoc(F.collection(db, "lectures"), Object.assign({}, doc, {
          createdAt: F.serverTimestamp(),
          createdBy: fb.auth.currentUser ? fb.auth.currentUser.uid : ""
        }));
        try { await notifyStudents(fb, { title: "مذكرة جديدة: " + title, body: doc.subject || doc.description || "", target: doc.grade, kind: "memo", refId: ref.id }); } catch (e2) {}
      }
      await logActivity(fb, wasEditing ? "تعديل مذكرة" : "إضافة مذكرة", title);
      reset();
      notice(note, wasEditing ? "تم الحفظ." : "تم النشر — المذكرة ظاهرة للطلبة دلوقتي.", "success");
      load();
    } catch (err) {
      const m = String((err && err.message) || "");
      notice(note, (m === "not-configured" || m.indexOf("too-big") === 0 || m.indexOf("upload-failed") === 0) ? uploadErrText(err) : errMsg(err));
    } finally {
      go.disabled = false;
      go.textContent = editing ? "احفظ التعديل" : "انشر المذكرة";
    }
  };

  reset();
  load();
}
