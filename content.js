// المرحلة 4: المحاضرات والملفات والواجبات (واجهة الطالب + إدارة الأدمن).
// لا يوجد رفع ملفات (Firebase Storage يحتاج الخطة المدفوعة): المحتوى بروابط YouTube أو Drive أو PDF أو صور، أو نص مكتوب.

const TYPES = { youtube: "فيديو YouTube", video: "رابط فيديو", upload: "فيديو مرفوع", pdf: "ملف PDF / مذكرة", image: "صورة", note: "شرح مكتوب" };
const safeUrl = u => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : ""; } catch { return ""; } };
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
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };
const fmtDate = ts => ts && ts.toDate ? ts.toDate().toLocaleString("ar-EG") : "";

// عرض المحتوى (يستخدمه الطالب والأدمن)
function renderContent(box, c) {
  box.innerHTML = "";
  const url = safeUrl(c.url || "");
  if (c.type === "youtube") {
    const id = youtubeId(c.url || "");
    if (id) box.append(el("iframe", { src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`, title: "فيديو المحاضرة", allowFullscreen: true, loading: "lazy", style: "width:100%;aspect-ratio:16/9;border:0;border-radius:12px" }));
  } else if (c.type === "image" && url) {
    box.append(el("img", { src: url, alt: "صورة المحتوى", loading: "lazy" }));
  } else if (url) {
    box.append(el("a", { href: url, target: "_blank", rel: "noopener noreferrer", className: "btn" }, c.type === "pdf" ? "فتح الملف" : "فتح الرابط"));
  }
  if (c.body) box.append(el("p", { style: "white-space:pre-wrap" }, c.body));
}

/* ================= الطالب ================= */
export function initStudentContent(fb, user, data, h) {
  const { F, db } = fb, { $, notice, errMsg, GRADES } = h;
  const grade = data.grade;

  // --- المحاضرات ---
  const lecList = $("#lecList");
  (async () => {
    try {
      const snap = await F.getDocs(F.query(F.collection(db, "lectures"), F.where("published", "==", true), F.where("grade", "==", grade)));
      const items = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(l => l.kind !== "video" && l.kind !== "memo").sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      lecList.innerHTML = "";
      if (!items.length) return lecList.append(el("p", { className: "empty" }, "لا توجد محاضرات لصفك حتى الآن."));
      items.forEach(l => {
        const btn = el("button", { type: "button", className: "btn" }, "فتح");
        btn.setAttribute("aria-label", "فتح " + l.title);
        btn.onclick = () => openLecture(l);
        const priceTxt = l.access === "paid" ? `مدفوع${l.price ? " - " + l.price + " جنيه" : ""}` : "مجاني";
        lecList.append(el("article", { className: "card" }, el("h3", {}, l.title), el("p", { className: "muted" }, l.description || ""), el("span", { className: "badge" }, TYPES[l.type] || ""), " ", el("span", { className: "badge" }, priceTxt), el("br"), btn));
      });
    } catch (e) { lecList.innerHTML = ""; lecList.append(el("p", { className: "notice error" }, errMsg(e))); }
  })();
  async function openLecture(l) {
    const dlg = $("#lecDialog"), box = $("#lecContent"); $("#lecTitle").textContent = l.title; box.innerHTML = ""; notice($("#lecNotice"), "");
    dlg.showModal();
    try {
      const s = await F.getDoc(F.doc(db, "lectureContent", l.id));
      if (!s.exists()) return notice($("#lecNotice"), "المحتوى غير متاح.");
      renderContent(box, s.data());
    } catch (e) {
      notice($("#lecNotice"), l.access === "paid" ? "هذا المحتوى مدفوع. تواصل مع الإدارة للحصول على الوصول." : errMsg(e));
    }
  }
  $("#lecClose").onclick = () => { $("#lecContent").innerHTML = ""; $("#lecDialog").close(); };

  // --- الواجبات ---
  const hwList = $("#hwList");
  (async () => {
    try {
      const snap = await F.getDocs(F.query(F.collection(db, "homework"), F.where("published", "==", true), F.where("grade", "==", grade)));
      const items = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      hwList.innerHTML = "";
      if (!items.length) return hwList.append(el("p", { className: "empty" }, "لا توجد واجبات حاليًا."));
      items.forEach(w => {
        const btn = el("button", { type: "button", className: "btn" }, "فتح الواجب");
        btn.setAttribute("aria-label", "فتح " + w.title);
        btn.onclick = () => openHomework(w);
        hwList.append(el("article", { className: "card" }, el("h3", {}, w.title), el("p", { className: "muted" }, w.description || ""), w.dueAt ? el("span", { className: "badge" }, "آخر موعد: " + fmtDate(w.dueAt)) : "", el("br"), btn));
      });
    } catch (e) { hwList.innerHTML = ""; hwList.append(el("p", { className: "notice error" }, errMsg(e))); }
  })();
  async function openHomework(w) {
    const dlg = $("#hwDialog"); $("#hwTitle").textContent = w.title; notice($("#hwNotice"), "");
    renderContent($("#hwContent"), { type: w.link ? "link" : "note", url: w.link, body: w.body });
    const form = $("#hwForm"), text = $("#hw-text"), link = $("#hw-link"), status = $("#hwStatus");
    text.value = ""; link.value = ""; status.textContent = ""; form.hidden = false;
    const late = w.dueAt && w.dueAt.toDate() < new Date();
    let sub = null;
    try { const s = await F.getDoc(F.doc(db, "homework", w.id, "submissions", user.uid)); if (s.exists()) sub = s.data(); } catch {}
    if (sub) { text.value = sub.text || ""; link.value = sub.link || ""; status.textContent = sub.status === "graded" ? `تم التصحيح. الدرجة: ${sub.score ?? "—"}${sub.feedback ? " | ملاحظات: " + sub.feedback : ""}` : "تم التسليم، في انتظار التصحيح. يمكنك تعديل الإجابة قبل التصحيح."; }
    if ((sub && sub.status === "graded") || late) { form.hidden = true; if (late && !sub) status.textContent = "انتهى موعد التسليم."; }
    form.onsubmit = async e => {
      e.preventDefault(); notice($("#hwNotice"), "");
      const t = text.value.trim(), l = link.value.trim();
      if (!t && !l) return notice($("#hwNotice"), "اكتب إجابتك أو ضع رابطًا.");
      if (l && !safeUrl(l)) return notice($("#hwNotice"), "الرابط لازم يبدأ بـ https://");
      const doc = { uid: user.uid, studentName: data.fullName || "", text: t, link: l, status: "submitted", submittedAt: F.serverTimestamp() };
      try {
        await F.setDoc(F.doc(db, "homework", w.id, "submissions", user.uid), doc);
        notice($("#hwNotice"), "تم تسليم الواجب.", "success");
      } catch (err) { notice($("#hwNotice"), errMsg(err)); }
    };
    dlg.showModal();
  }
  $("#hwClose").onclick = () => $("#hwDialog").close();
}

/* ================= الأدمن ================= */
export function initAdminContent(fb, adm, h) {
  const can = p => adm.role === "owner" || !!(adm.perms && adm.perms[p]);
  if (can("content")) lecturesAdmin(fb, h, can("students")); else h.$("#lecNoPerm").hidden = false;
  if (can("homework")) homeworkAdmin(fb, h); else h.$("#hwNoPerm").hidden = false;
}

function lecturesAdmin(fb, h, canGrant) {
  const { F, db } = fb, { $, notice, errMsg, fieldError, logActivity } = h;
  $("#lecPanel").hidden = false;
  const form = $("#lecForm"), note = $("#lecAdminNotice"), list = $("#lecAdminList");
  let editing = null, items = [];
  const sync = () => { $("#lc-url-wrap").hidden = $("#lc-type").value === "note"; $("#lc-price-wrap").hidden = $("#lc-access").value !== "paid"; };
  $("#lc-type").onchange = sync; $("#lc-access").onchange = sync; sync();
  const reset = () => { editing = null; form.reset(); $("#lecFormTitle").textContent = "إضافة محاضرة"; $("#lcCancel").hidden = true; sync(); };
  $("#lcCancel").onclick = reset;

  async function load() {
    list.innerHTML = "";
    const snap = await F.getDocs(F.collection(db, "lectures"));
    items = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(l => l.kind !== "video" && l.kind !== "memo").sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    if (!items.length) list.append(el("p", { className: "empty" }, "لا توجد محاضرات بعد."));
    items.forEach(l => {
      const edit = el("button", { type: "button", className: "btn ghost" }, "تعديل");
      const del = el("button", { type: "button", className: "btn ghost danger" }, "حذف");
      const row = el("div", { className: "row-actions" }, edit, del);
      edit.onclick = async () => {
        editing = l.id; $("#lecFormTitle").textContent = "تعديل المحاضرة"; $("#lcCancel").hidden = false;
        $("#lc-title").value = l.title; $("#lc-desc").value = l.description || ""; $("#lc-grade").value = l.grade; $("#lc-type").value = l.type; $("#lc-access").value = l.access; $("#lc-price").value = l.price || ""; $("#lc-pub").checked = !!l.published;
        const c = await F.getDoc(F.doc(db, "lectureContent", l.id)); const cd = c.exists() ? c.data() : {};
        $("#lc-url").value = cd.url || ""; $("#lc-body").value = cd.body || ""; sync(); $("#lc-title").focus();
      };
      del.onclick = async () => {
        if (!confirm("حذف هذه المحاضرة نهائيًا؟")) return;
        try { await F.deleteDoc(F.doc(db, "lectureContent", l.id)); await F.deleteDoc(F.doc(db, "lectures", l.id)); await logActivity(fb, "حذف محاضرة", l.title); load(); } catch (e) { notice(note, errMsg(e)); }
      };
      const card = el("article", { className: "card" }, el("h3", {}, l.title), el("span", { className: "badge" }, h.GRADES[l.grade] || ""), " ", el("span", { className: "badge" }, l.published ? "منشور" : "مخفي"), " ", el("span", { className: "badge" }, l.access === "paid" ? "مدفوع" : "مجاني"), row);
      if (canGrant && l.access === "paid") {
        const email = el("input", { type: "email", dir: "ltr", placeholder: "بريد الطالب", id: "grant-" + l.id });
        const lab = el("label", { htmlFor: "grant-" + l.id }, "منح وصول لطالب"); const go = el("button", { type: "button", className: "btn ghost" }, "منح");
        go.onclick = async () => {
          try {
            const q = await F.getDocs(F.query(F.collection(db, "users"), F.where("email", "==", email.value.trim()), F.limit(1)));
            if (q.empty) return notice(note, "لا يوجد طالب بهذا البريد.");
            await F.setDoc(F.doc(db, "users", q.docs[0].id, "entitlements", l.id), { grantedBy: fb.auth.currentUser.uid, at: F.serverTimestamp() });
            await logActivity(fb, "منح وصول لمحاضرة", l.title + " | " + email.value.trim()); email.value = ""; notice(note, "تم منح الوصول.", "success");
          } catch (e) { notice(note, errMsg(e)); }
        };
        card.append(el("div", { className: "field" }, lab, email), go);
      }
      list.append(card);
    });
  }

  form.onsubmit = async e => {
    e.preventDefault(); notice(note, "");
    const title = $("#lc-title"), type = $("#lc-type").value, url = $("#lc-url"), body = $("#lc-body").value.trim(), access = $("#lc-access").value;
    const price = access === "paid" ? Number($("#lc-price").value || 0) : 0;
    const ok = [fieldError(title, title.value.trim() ? "" : "اكتب العنوان."), fieldError(url, type === "note" || safeUrl(url.value.trim()) ? "" : "اكتب رابطًا صحيحًا يبدأ بـ https://")];
    if (type === "note" && !body) { notice(note, "اكتب الشرح المكتوب."); return; }
    if (type === "youtube" && !youtubeId(url.value.trim())) { fieldError(url, "رابط YouTube غير صحيح."); return; }
    if (ok.includes(false)) return;
    if (access === "paid" && (!(price >= 0) || Number.isNaN(price))) { notice(note, "السعر غير صحيح."); return; }
    const meta = { title: title.value.trim(), description: $("#lc-desc").value.trim(), grade: $("#lc-grade").value, type, access, price, published: $("#lc-pub").checked };
    const content = { type, url: type === "note" ? "" : url.value.trim(), body };
    try {
      const prev = editing ? items.find(x => x.id === editing) : null;
      let id = editing;
      if (id) await F.updateDoc(F.doc(db, "lectures", id), meta);
      else id = (await F.addDoc(F.collection(db, "lectures"), { ...meta, createdAt: F.serverTimestamp() })).id;
      await F.setDoc(F.doc(db, "lectureContent", id), content);
      await logActivity(fb, editing ? "تعديل محاضرة" : "إضافة محاضرة", meta.title);
      // أول ما المحاضرة تتنشر، الطلبة المستهدفين يلاقوا إشعار (مش مع كل تعديل)
      if (meta.published && !(prev && prev.published)) {
        await h.notifyStudents(fb, { title: "محاضرة جديدة: " + meta.title, body: meta.description || "", target: meta.grade, kind: "lecture", refId: id });
      }
      reset(); notice(note, "تم الحفظ.", "success"); load();
    } catch (err) { notice(note, errMsg(err)); }
  };
  load().catch(e => notice(note, errMsg(e)));
}

function homeworkAdmin(fb, h) {
  const { F, db } = fb, { $, notice, errMsg, fieldError, logActivity } = h;
  $("#hwPanel").hidden = false;
  const form = $("#hwAdminForm"), note = $("#hwAdminNotice"), list = $("#hwAdminList");
  let editing = null, wasPublished = false;
  const reset = () => { editing = null; wasPublished = false; form.reset(); $("#hwFormTitle").textContent = "إضافة واجب"; $("#hwCancel").hidden = true; };
  $("#hwCancel").onclick = reset;

  async function load() {
    list.innerHTML = "";
    const snap = await F.getDocs(F.collection(db, "homework"));
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    if (!items.length) list.append(el("p", { className: "empty" }, "لا توجد واجبات بعد."));
    items.forEach(w => {
      const edit = el("button", { type: "button", className: "btn ghost" }, "تعديل");
      const subs = el("button", { type: "button", className: "btn" }, "التسليمات");
      const del = el("button", { type: "button", className: "btn ghost danger" }, "حذف");
      edit.onclick = () => {
        editing = w.id; wasPublished = !!w.published; $("#hwFormTitle").textContent = "تعديل الواجب"; $("#hwCancel").hidden = false;
        $("#hw-title").value = w.title; $("#hw-desc").value = w.description || ""; $("#hw-grade").value = w.grade; $("#hw-url").value = w.link || ""; $("#hw-body").value = w.body || ""; $("#hw-pub").checked = !!w.published;
        $("#hw-due").value = w.dueAt ? new Date(w.dueAt.toDate().getTime() - w.dueAt.toDate().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ""; $("#hw-title").focus();
      };
      del.onclick = async () => {
        if (!confirm("حذف الواجب؟ تسليمات الطلاب ستبقى في قاعدة البيانات لكن لن تظهر.")) return;
        try { await F.deleteDoc(F.doc(db, "homework", w.id)); await logActivity(fb, "حذف واجب", w.title); load(); } catch (e) { notice(note, errMsg(e)); }
      };
      subs.onclick = () => openSubmissions(w);
      list.append(el("article", { className: "card" }, el("h3", {}, w.title), el("span", { className: "badge" }, h.GRADES[w.grade] || ""), " ", el("span", { className: "badge" }, w.published ? "منشور" : "مخفي"), w.dueAt ? el("p", { className: "muted" }, "آخر موعد: " + fmtDate(w.dueAt)) : "", el("div", { className: "row-actions" }, subs, edit, del)));
    });
  }

  async function openSubmissions(w) {
    const dlg = $("#subDialog"), box = $("#subList"); $("#subTitle").textContent = "تسليمات: " + w.title; box.innerHTML = ""; notice($("#subNotice"), ""); dlg.showModal();
    try {
      const snap = await F.getDocs(F.collection(db, "homework", w.id, "submissions"));
      if (snap.empty) return box.append(el("p", { className: "empty" }, "لا توجد تسليمات بعد."));
      snap.forEach(d => {
        const s = d.data(), score = el("input", { type: "number", min: "0", id: "sc-" + d.id, value: s.score ?? "" }), fb2 = el("input", { id: "fe-" + d.id, value: s.feedback || "" });
        const save = el("button", { type: "button", className: "btn" }, "حفظ التقييم");
        save.onclick = async () => {
          try { await F.updateDoc(F.doc(db, "homework", w.id, "submissions", d.id), { score: Number(score.value), feedback: fb2.value.trim(), status: "graded", gradedAt: F.serverTimestamp() }); await logActivity(fb, "تصحيح واجب", w.title + " | " + (s.studentName || d.id)); notice($("#subNotice"), "تم الحفظ.", "success"); } catch (e) { notice($("#subNotice"), errMsg(e)); }
        };
        const kids = [el("h3", {}, s.studentName || d.id), el("p", { style: "white-space:pre-wrap" }, s.text || "")];
        if (safeUrl(s.link || "")) kids.push(el("a", { href: safeUrl(s.link), target: "_blank", rel: "noopener noreferrer" }, "رابط الإجابة"));
        kids.push(el("div", { className: "field" }, el("label", { htmlFor: score.id }, "الدرجة"), score), el("div", { className: "field" }, el("label", { htmlFor: fb2.id }, "ملاحظات"), fb2), save);
        box.append(el("article", { className: "card" }, ...kids));
      });
    } catch (e) { notice($("#subNotice"), errMsg(e)); }
  }
  $("#subClose").onclick = () => $("#subDialog").close();

  form.onsubmit = async e => {
    e.preventDefault(); notice(note, "");
    const title = $("#hw-title"), link = $("#hw-url"), due = $("#hw-due").value;
    const ok = [fieldError(title, title.value.trim() ? "" : "اكتب العنوان."), fieldError(link, !link.value.trim() || safeUrl(link.value.trim()) ? "" : "الرابط لازم يبدأ بـ https://")];
    if (ok.includes(false)) return;
    const data = { title: title.value.trim(), description: $("#hw-desc").value.trim(), grade: $("#hw-grade").value, link: link.value.trim(), body: $("#hw-body").value.trim(), published: $("#hw-pub").checked, dueAt: due ? F.Timestamp.fromDate(new Date(due)) : null };
    try {
      let id = editing;
      if (id) await F.updateDoc(F.doc(db, "homework", id), data);
      else id = (await F.addDoc(F.collection(db, "homework"), { ...data, createdAt: F.serverTimestamp() })).id;
      await logActivity(fb, editing ? "تعديل واجب" : "إضافة واجب", data.title);
      // أول ما الواجب يتنشر، الطلبة المستهدفين يلاقوا إشعار (مش مع كل تعديل)
      if (data.published && !(editing && wasPublished)) {
        await h.notifyStudents(fb, { title: "واجب جديد: " + data.title, body: data.description || (data.dueAt ? "آخر موعد للتسليم: " + fmtDate(data.dueAt) : ""), target: data.grade, kind: "homework", refId: id });
      }
      reset(); notice(note, "تم الحفظ.", "success"); load();
    } catch (err) { notice(note, errMsg(err)); }
  };
  load().catch(e => notice(note, errMsg(e)));
}
