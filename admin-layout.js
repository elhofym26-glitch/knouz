/* ترتيب لوحة الأدمن
   كل قسم بيفتح على القائمة بس، وفيه زرار «إضافة» بيفتح فورم القسم ده لوحده،
   وفلتر صف بيفلتر القائمة. مفيش أي تغيير في الحفظ ولا في أسماء الـ collections:
   ده كله عرض بس (إظهار/إخفاء + فلترة الكروت اللي اتطبعت بالفعل). */

const GRADES = {
  prep1: "الصف الأول الإعدادي",
  prep2: "الصف الثاني الإعدادي",
  prep3: "الصف الثالث الإعدادي",
  sec1: "الصف الأول الثانوي",
  sec2: "الصف الثاني الثانوي",
  sec3: "الصف الثالث الثانوي",
  bac2: "الصف الثاني بكالوريا"
};

/* النصوص اللي بتظهر في البادج لما المحتوى يكون لكل الطلبة */
const ALL_TEXT = ["لكل الطلبة", "كل الطلبة", "كل الصفوف", "لكل الصفوف", "لكل الطلاب", "كل الطلاب"];

const BLOCKS = [
  { form: "lecForm", list: "lecAdminList", notice: "lecAdminNotice", cancel: "lcCancel", label: "إضافة محاضرة", grade: true },
  { form: "vdAddCard", list: "vidAdminList", notice: "vidNotice2", label: "إضافة فيديو", grade: true, noEditHook: true, dialog: "vdDialog" },
  { form: "postForm", list: "poList", notice: "poNotice", label: "إضافة منشور", grade: false },
  { form: "bkForm", list: "bkAdminList", notice: "bkAdminNotice", cancel: "bkCancel", label: "إضافة مذكرة", grade: true },
  { form: "hwAdminForm", list: "hwAdminList", notice: "hwAdminNotice", cancel: "hwCancel", label: "إضافة واجب", grade: true },
  { form: "exForm", list: "exAdminList", notice: "exAdminNotice", cancel: "exCancel", label: "إضافة امتحان", grade: true },
  { form: "bqForm", list: "bqList", notice: "bqNotice", cancel: "bqCancel", label: "إضافة سؤال للبنك", grade: false },
  { form: "stForm", list: "stAdminList", notice: "stNote", cancel: "stCancel", label: "إضافة قصة", grade: true },
  { form: "ntForm", list: "ntAdminList", notice: "ntNote", cancel: "ntCancel", label: "إضافة إشعار", grade: true },
  { form: "acForm", list: "acList", notice: "acNote", cancel: "acCancel", label: "إضافة إنجاز", grade: false },
  { form: "crForm", list: "crList", notice: "crNote", cancel: "crCancel", label: "إضافة شرط شهادة", grade: false },
  { form: "csForm", list: "msgList", notice: "csNote", label: "تعديل بيانات التواصل", grade: false, noEditHook: true },
  { form: "addAdminForm", list: "adminsList", notice: "adminsNotice", label: "إضافة أدمن", grade: false }
];

const byId = id => document.getElementById(id);

/* الصف بتاع الكارت: بنقراه من البادجات اللي الكارت نفسه طبعها
   (زي «الصف الأول الإعدادي» أو «لصف: الصف الأول الإعدادي» أو «كل الصفوف»). */
function gradeFromCard(card) {
  if (card.dataset.grade) return card.dataset.grade;
  let found = "";
  const badges = card.querySelectorAll(".badge");
  for (const b of badges) {
    const t = (b.textContent || "").trim();
    if (!t) continue;
    for (const k in GRADES) {
      if (t === GRADES[k] || t.endsWith(GRADES[k])) { found = k; break; }
    }
    if (found) break;
    if (ALL_TEXT.includes(t)) { found = "all"; break; }
  }
  return found || "all";
}

function filterList(block) {
  const list = byId(block.list);
  if (!list) return;
  const want = block.select ? block.select.value : "";
  const cards = list.querySelectorAll("article.card");
  let shown = 0;
  cards.forEach(card => {
    const g = gradeFromCard(card);
    card.dataset.grade = g;
    const ok = !want || g === want || g === "all";
    card.hidden = !ok;
    if (ok) shown++;
  });
  if (block.empty) block.empty.hidden = !(want && cards.length && !shown);
}

function setup(block) {
  const form = byId(block.form);
  if (!form) return;
  const list = byId(block.list);

  const bar = document.createElement("div");
  bar.className = "admin-toolbar";

  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = "btn admin-add";
  addBtn.textContent = "+ " + block.label;
  addBtn.setAttribute("aria-controls", block.form);
  addBtn.setAttribute("aria-expanded", "false");

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "btn ghost admin-close";
  closeBtn.textContent = "إغلاق";
  closeBtn.hidden = true;

  bar.append(addBtn, closeBtn);

  if (block.grade) {
    const wrap = document.createElement("label");
    wrap.className = "admin-filter";
    const cap = document.createElement("span");
    cap.textContent = "الصف:";
    const sel = document.createElement("select");
    sel.setAttribute("aria-label", "فلتر الصف في " + block.label);
    sel.append(new Option("كل الصفوف", ""));
    Object.keys(GRADES).forEach(k => sel.append(new Option(GRADES[k], k)));
    sel.onchange = () => filterList(block);
    block.select = sel;
    wrap.append(cap, sel);
    bar.append(wrap);
  }

  form.parentNode.insertBefore(bar, form);
  form.hidden = true;

  if (list && block.grade) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.hidden = true;
    empty.textContent = "مفيش عناصر في الصف ده.";
    list.parentNode.insertBefore(empty, list.nextSibling);
    block.empty = empty;
  }

  const show = () => {
    form.hidden = false;
    addBtn.hidden = true;
    closeBtn.hidden = false;
    addBtn.setAttribute("aria-expanded", "true");
    const first = form.querySelector("input:not([type=hidden]),select,textarea");
    if (first) { try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); } }
    try { form.scrollIntoView({ block: "start", behavior: "smooth" }); } catch (e) { form.scrollIntoView(); }
  };
  const hide = () => {
    form.hidden = true;
    addBtn.hidden = false;
    closeBtn.hidden = true;
    addBtn.setAttribute("aria-expanded", "false");
  };
  block.show = show;
  block.hide = hide;

  addBtn.onclick = show;
  closeBtn.onclick = () => {
    const c = block.cancel && byId(block.cancel);
    if (c && !c.hidden) { try { c.click(); } catch (e) {} }
    hide();
  };
  const cancelBtn = block.cancel && byId(block.cancel);
  if (cancelBtn) cancelBtn.addEventListener("click", hide);

  /* بعد الحفظ: الفورم يقفل والقائمة تتحدّث (الموديول بيعمل الاتنين، إحنا بنقفل بس) */
  const note = block.notice && byId(block.notice);
  if (note) {
    new MutationObserver(() => {
      if (note.classList.contains("success") && (note.textContent || "").trim()) hide();
    }).observe(note, { childList: true, characterData: true, subtree: true });
  }

  /* الفيديو: فورم الإضافة بيفتح في نافذة، فلما النافذة تقفل الكارت يرجع مخفي */
  if (block.dialog) {
    const d = byId(block.dialog);
    if (d) d.addEventListener("close", hide);
  }

  if (list) {
    new MutationObserver(() => filterList(block)).observe(list, { childList: true });
    filterList(block);
  }
}

BLOCKS.forEach(block => { try { setup(block); } catch (e) { console.error("admin layout:", block.form, e); } });

/* زرار «تعديل» في أي قائمة بيفتح فورم القسم بتاعها */
document.addEventListener("click", e => {
  const btn = e.target && e.target.closest ? e.target.closest("button") : null;
  if (!btn) return;
  const t = (btn.textContent || "").trim();
  if (!t || t.indexOf("تعديل") !== 0) return;
  const block = BLOCKS.find(b => !b.noEditHook && b.list && byId(b.list) && byId(b.list).contains(btn));
  if (block && block.show) block.show();
}, true);
