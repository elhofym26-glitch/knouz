// books.js — قسم «كتب ومراجع»: مذكرات ومراجع PDF للطالب، وإدارتها من لوحة التحكم.
// الطالب بيقرأ الملف جوه المنصة (صفحات صور عليها اسمه) أو يفتحه في تاب جديد.
import { mountPdf, pdfPageUrl, uploadToCloudinary, uploadReady, uploadErrText } from "./extras.js";

const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };
const safeUrl = u => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : ""; } catch (e) { return ""; } };
const fmtDate = ts => ts && ts.toDate ? ts.toDate().toLocaleDateString("ar-EG") : "";
const KIND = { book: "كتاب", note: "مذكرة", ref: "مرجع", exam: "نماذج امتحانات" };

/* ================= الطالب ================= */
export function initStudentBooks(fb, user, data, h) {
  const { F, db } = fb, { $, notice, errMsg } = h;
  const list = $("#bkList");
  if (!list) return;
  const grade = data.grade;

  const open = book => {
    const dlg = $("#bkDialog"), box = $("#bkContent");
    if (!dlg || !box) { const u = safeUrl(book.url); if (u) window.open(u, "_blank", "noopener"); return; }
    $("#bkTitle").textContent = book.title || "ملف";
    $("#bkDesc").textContent = book.description || "";
    notice($("#bkNotice"), "");
    box.innerHTML = "";
    dlg.showModal();
    const u = safeUrl(book.url);
    if (!u) return notice($("#bkNotice"), "الملف غير متاح.");
    if (pdfPageUrl(u, 1)) mountPdf(box, u, { name: data.fullName || "", phone: data.studentPhone || "" }, { keyboard: false });
    else box.append(el("a", { href: u, target: "_blank", rel: "noopener noreferrer", className: "btn" }, "فتح الملف"));
  };

  (async () => {
    try {
      const snap = await F.getDocs(F.query(F.collection(db, "books"), F.where("published", "==", true)));
      const items = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .filter(b => !b.grade || b.grade === "all" || b.grade === grade)
        .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      list.innerHTML = "";
      if (!items.length) return list.append(el("p", { className: "empty" }, "مفيش كتب أو مذكرات لصفك حتى الآن."));
      items.forEach(b => {
        const btn = el("button", { type: "button", className: "btn" }, "اقرأ الملف");
        btn.onclick = () => open(b);
        const info = el("div", { className: "book-info" },
          el("h3", {}, b.title || "بدون عنوان"),
          b.author ? el("p", { className: "muted" }, b.author) : "",
          b.description ? el("p", { className: "muted" }, b.description) : "",
          el("div", { className: "book-meta" },
            el("span", { className: "badge" }, KIND[b.kind] || KIND.note),
            el("span", { className: "badge" }, (!b.grade || b.grade === "all") ? "كل الصفوف" : (h.GRADES[b.grade] || ""))),
          el("div", { className: "row-actions" }, btn));
        const card = el("article", { className: "card book-card" },
          b.cover ? el("img", { src: safeUrl(b.cover), alt: "", loading: "lazy", className: "book-cover" }) : el("div", { className: "book-cover book-cover-empty" }, "PDF"),
          info);
        list.append(card);
      });
    } catch (e) {
      list.innerHTML = "";
      list.append(el("p", { className: "notice error" }, errMsg(e)));
    }
  })();

  const close = $("#bkClose");
  if (close) close.onclick = () => { const c = $("#bkContent"); if (c) c.innerHTML = ""; $("#bkDialog").close(); };
}

/* ================= الأدمن ================= */
export function initAdminBooks(fb, adm, h) {
  const can = adm.role === "owner" || !!(adm.perms && (adm.perms.content || adm.perms.library));
  const panel = document.querySelector("#bkPanel");
  if (!panel) return;
  if (!can) { const no = document.querySelector("#bkNoPerm"); if (no) no.hidden = false; return; }
  panel.hidden = false;

  const { F, db } = fb, { $, notice, errMsg, fieldError, logActivity, GRADES } = h;
  const form = $("#bkForm"), note = $("#bkAdminNotice"), listEl = $("#bkAdminList");
  let items = [], editing = null, url = "", cover = "", busy = false;

  const reset = () => {
    editing = null; url = ""; cover = ""; busy = false;
    form.reset();
    $("#bkFormTitle").textContent = "إضافة كتاب أو مذكرة";
    $("#bkCancel").hidden = true;
    $("#bkFileState").textContent = "";
    $("#bkCoverState").textContent = "";
    $("#bk-pub").checked = true;
    $("#bk-grade").value = "all";
  };
  $("#bkCancel").onclick = reset;

  const upload = async (file, onPct, label, setUrl) => {
    if (!uploadReady()) { notice(note, uploadErrText(new Error("not-configured"))); return; }
    busy = true;
    try {
      const out = await uploadToCloudinary(file, onPct);
      setUrl(out.secure_url);
      label.textContent = "تم رفع " + file.name + ".";
    } catch (e) { notice(note, uploadErrText(e)); }
    finally { busy = false; }
  };

  const fileIn = $("#bk-file"), coverIn = $("#bk-cover");
  if (fileIn) fileIn.onchange = () => {
    const f = fileIn.files && fileIn.files[0]; if (!f) return;
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") { notice(note, "الملف لازم يكون PDF."); fileIn.value = ""; return; }
    notice(note, "");
    $("#bkFileState").textContent = "بيرفع: " + f.name;
    upload(f, null, $("#bkFileState"), u => { url = u; });
  };
  if (coverIn) coverIn.onchange = () => {
    const f = coverIn.files && coverIn.files[0]; if (!f) return;
    if (!/^image\//.test(f.type)) { notice(note, "الغلاف لازم يكون صورة."); coverIn.value = ""; return; }
    $("#bkCoverState").textContent = "بيرفع الغلاف: " + f.name;
    upload(f, null, $("#bkCoverState"), u => { cover = u; });
  };

  async function load() {
    listEl.innerHTML = "";
    try {
      const snap = await F.getDocs(F.collection(db, "books"));
      items = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    } catch (e) { listEl.append(el("p", { className: "notice error" }, errMsg(e))); return; }
    if (!items.length) listEl.append(el("p", { className: "empty" }, "مفيش كتب أو مذكرات بعد."));
    items.forEach(b => {
      const edit = el("button", { type: "button", className: "btn ghost" }, "تعديل");
      const del = el("button", { type: "button", className: "btn ghost danger" }, "حذف");
      edit.onclick = () => {
        editing = b.id; url = b.url || ""; cover = b.cover || "";
        $("#bkFormTitle").textContent = "تعديل: " + (b.title || "");
        $("#bkCancel").hidden = false;
        $("#bk-title").value = b.title || ""; $("#bk-author").value = b.author || "";
        $("#bk-desc").value = b.description || ""; $("#bk-grade").value = b.grade || "all";
        $("#bk-kind").value = b.kind || "note"; $("#bk-pub").checked = !!b.published;
        $("#bkFileState").textContent = b.url ? "الملف الحالي محفوظ — لو رفعت ملف جديد هيستبدله." : "";
        $("#bkCoverState").textContent = b.cover ? "الغلاف الحالي محفوظ." : "";
        $("#bk-title").focus();
      };
      del.onclick = async () => {
        if (!confirm("حذف «" + (b.title || "") + "» نهائيًا؟")) return;
        try { await F.deleteDoc(F.doc(db, "books", b.id)); await logActivity("حذف كتاب/مذكرة", b.title || ""); load(); }
        catch (e) { notice(note, errMsg(e)); }
      };
      listEl.append(el("article", { className: "card" },
        el("h3", {}, b.title || "بدون عنوان"),
        el("span", { className: "badge" }, KIND[b.kind] || KIND.note), " ",
        el("span", { className: "badge" }, (!b.grade || b.grade === "all") ? "كل الصفوف" : (GRADES[b.grade] || "")), " ",
        el("span", { className: "badge" }, b.published ? "منشور" : "مخفي"),
        el("p", { className: "muted" }, b.description || ""),
        el("div", { className: "row-actions" }, edit, del)));
    });
  }

  form.onsubmit = async e => {
    e.preventDefault(); notice(note, "");
    const title = $("#bk-title");
    if (!fieldError(title, title.value.trim() ? "" : "اكتب عنوان الكتاب أو المذكرة.")) return;
    if (busy) return notice(note, "استنى الرفع يخلص.");
    if (!url) return notice(note, "ارفع ملف الـ PDF الأول.");
    const doc = {
      title: title.value.trim(),
      author: $("#bk-author").value.trim(),
      description: $("#bk-desc").value.trim(),
      grade: $("#bk-grade").value,
      kind: $("#bk-kind").value,
      url,
      cover,
      published: $("#bk-pub").checked
    };
    try {
      if (editing) await F.updateDoc(F.doc(db, "books", editing), doc);
      else await F.addDoc(F.collection(db, "books"), { ...doc, createdAt: F.serverTimestamp(), createdBy: fb.auth.currentUser ? fb.auth.currentUser.uid : "" });
      await logActivity(editing ? "تعديل كتاب/مذكرة" : "إضافة كتاب/مذكرة", doc.title);
      reset(); notice(note, "تم الحفظ.", "success"); load();
    } catch (err) { notice(note, errMsg(err)); }
  };

  reset();
  load();
}
