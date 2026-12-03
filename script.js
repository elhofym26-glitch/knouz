import { firebaseConfig, isConfigured, brand } from "./firebase-config.js";
import { initStudentContent, initAdminContent } from "./content.js";
import { initStudentExams, initAdminExams } from "./exams.js";
import { initStudentExtras, initAdminExtras } from "./extras.js";

window.__lmsReady = "phase2";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const page = document.body.dataset.page;

const GRADES = { prep1:"الصف الأول الإعدادي", prep2:"الصف الثاني الإعدادي", prep3:"الصف الثالث الإعدادي", sec1:"الصف الأول الثانوي", sec2:"الصف الثاني الثانوي", sec3:"الصف الثالث الثانوي", bac2:"الصف الثاني بكالوريا" };
const ERR = {
  "auth/invalid-credential":"البريد الإلكتروني أو كلمة المرور غير صحيحة.",
  "auth/user-not-found":"البريد الإلكتروني أو كلمة المرور غير صحيحة.",
  "auth/wrong-password":"البريد الإلكتروني أو كلمة المرور غير صحيحة.",
  "auth/email-already-in-use":"هذا البريد مسجل بالفعل. جرّب تسجيل الدخول.",
  "auth/requires-recent-login":"سجّل الدخول من جديد ثم حاول مرة أخرى.",
  "auth/weak-password":"كلمة المرور ضعيفة.",
  "auth/too-many-requests":"محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.",
  "auth/network-request-failed":"تعذر الاتصال بالإنترنت.",
  "permission-denied":"ليس لديك صلاحية لهذه العملية."
};
const errMsg = e => ERR[e?.code] || "حدث خطأ غير متوقع. حاول مرة أخرى.";

// ---------- brand & theme ----------
$$("[data-brand=logo]").forEach(i => i.src = brand.logo);
$$("[data-brand=hero]").forEach(i => i.src = brand.hero);
$$("[data-brand=name]").forEach(i => i.textContent = brand.name);
$("#themeBtn").addEventListener("click", () => {
  const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = t; localStorage.setItem("theme", t);
});

function notice(el, text, type = "error") {
  el.textContent = text; el.className = "notice " + (text ? type : "");
  if (text && el.tabIndex === -1) el.focus();
}

// ---------- drawer & sections ----------
const drawer = $("#drawer"), scrim = $("#scrim"), menuBtn = $("#menuBtn");
function setDrawer(open) {
  drawer.hidden = false; drawer.classList.toggle("open", open); scrim.hidden = !open;
  menuBtn.setAttribute("aria-expanded", String(open));
  if (open) $("a", drawer)?.focus(); else menuBtn.focus();
}
menuBtn.addEventListener("click", () => setDrawer(!drawer.classList.contains("open")));
scrim.addEventListener("click", () => setDrawer(false));
document.addEventListener("keydown", e => { if (e.key === "Escape" && drawer.classList.contains("open")) setDrawer(false); });

let navHandler = null;
function buildNav(items, container) {
  const ul = $("#navList"); ul.innerHTML = "";
  items.forEach(([id, label]) => {
    const li = document.createElement("li"), a = document.createElement("a");
    a.href = "#" + id; a.textContent = label; li.append(a); ul.append(li);
  });
  const show = () => {
    const id = location.hash.slice(1);
    const target = items.find(i => i[0] === id) ? id : items[0][0];
    $$(".sect", container).forEach(s => s.hidden = s.id !== target);
    $$("a", ul).forEach(a => a.removeAttribute("aria-current"));
    $(`a[href="#${target}"]`, ul)?.setAttribute("aria-current", "page");
    document.title = ($("#" + target).dataset.title || "") + " | " + brand.name;
    if (drawer.classList.contains("open")) setDrawer(false);
  };
  if (navHandler) window.removeEventListener("hashchange", navHandler);
  navHandler = show; window.addEventListener("hashchange", show); show();
}

const STUDENT_NAV = [["s-home","الرئيسية"],["s-lectures","المحاضرات"],["s-exams","الامتحانات"],["s-homework","الواجبات"],["s-library","المكتبة الأدبية"],["s-results","درجاتي ونتائجي"],["s-certs","شهاداتي"],["s-notifs","الإشعارات"],["s-schedule","المواعيد"],["s-profile","الملف الشخصي"],["s-contact","التواصل مع الإدارة"]];
const ADMIN_NAV = [["a-dashboard","الإحصائيات"],["a-students","إدارة الطلاب"],["a-content","المحاضرات والملفات"],["a-homework","الواجبات"],["a-exams","الامتحانات وبنك الأسئلة"],["a-library","المكتبة الأدبية"],["a-notifs","الإشعارات"],["a-results","النتائج"],["a-rewards","الإنجازات والشهادات والترتيب"],["a-messages","الرسائل وبيانات التواصل"],["a-admins","إدارة الأدمن"]];

// ---------- validation ----------
function fieldError(input, msg) {
  const out = $("#" + input.id + "-err"); if (out) out.textContent = msg || "";
  input.setAttribute("aria-invalid", msg ? "true" : "false");
  if (out) {
    const ids = new Set((input.getAttribute("aria-describedby") || "").split(" ").filter(Boolean));
    ids.add(out.id); input.setAttribute("aria-describedby", [...ids].join(" "));
  }
  return !msg;
}
const phoneOk = v => /^01[0125]\d{8}$/.test(v.replace(/[\s-]/g, ""));
const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

function validateRegister(f) {
  const g = id => $("#" + id, f);
  const v = { name:g("r-name").value.trim(), email:g("r-email").value.trim(), phone:g("r-phone").value, parent:g("r-parent").value, grade:g("r-grade").value, pass:g("r-pass").value, pass2:g("r-pass2").value };
  const res = [
    fieldError(g("r-name"), v.name.split(/\s+/).filter(Boolean).length >= 3 ? "" : "اكتب الاسم الثلاثي على الأقل."),
    fieldError(g("r-email"), emailOk(v.email) ? "" : "اكتب بريدًا إلكترونيًا صحيحًا."),
    fieldError(g("r-phone"), phoneOk(v.phone) ? "" : "اكتب رقم هاتف مصري صحيحًا من 11 رقمًا."),
    fieldError(g("r-parent"), !phoneOk(v.parent) ? "اكتب رقم هاتف ولي الأمر صحيحًا من 11 رقمًا." : (v.parent.replace(/\D/g,"") === v.phone.replace(/\D/g,"") ? "رقم ولي الأمر يجب أن يختلف عن رقمك." : "")),
    fieldError(g("r-grade"), GRADES[v.grade] ? "" : "اختر الصف الدراسي."),
    fieldError(g("r-pass"), v.pass.length >= 8 && /[A-Za-z\u0600-\u06FF]/.test(v.pass) && /\d/.test(v.pass) ? "" : "8 أحرف على الأقل، وتحتوي على حروف وأرقام."),
    fieldError(g("r-pass2"), v.pass === v.pass2 ? "" : "كلمتا المرور غير متطابقتين.")
  ];
  const firstBad = res.indexOf(false);
  if (firstBad >= 0) { $$("input,select", f)[firstBad].focus(); return null; }
  return v;
}

// ---------- boot ----------
const globalNotice = $("#globalNotice");
if (location.protocol === "file:") {
  notice(globalNotice, "افتح الموقع عن طريق Live Server في VS Code (زر Go Live) أو من رابط على الإنترنت. فتح الملف مباشرة لا يعمل.", "error");
}
if (!isConfigured()) {
  notice(globalNotice, "المنصة غير مربوطة بـ Firebase بعد. املأ ملف firebase-config.js ثم أعد تحميل الصفحة.", "error");
}
// الواجهة تعمل فورًا، وFirebase يُحمَّل بعدها.
if (page === "home") initGuestUI(null);
if (page === "admin") initAdminLogin(null);
if (isConfigured()) boot().catch(e => { console.error(e); notice(globalNotice, "تعذر تحميل Firebase. تأكد من الإنترنت ومن إعدادات firebase-config.js."); });

async function boot() {
  const V = "10.12.0", base = `https://www.gstatic.com/firebasejs/${V}/`;
  const [{ initializeApp }, A, F] = await Promise.all([
    import(base + "firebase-app.js"), import(base + "firebase-auth.js"), import(base + "firebase-firestore.js")
  ]);
  const app = initializeApp(firebaseConfig), auth = A.getAuth(app), db = F.getFirestore(app);
  auth.languageCode = "ar";
  fbRef = { A, F, auth, db, appMod: { initializeApp, deleteApp: (await import(base + "firebase-app.js")).deleteApp } };
  A.onAuthStateChanged(auth, user => page === "home" ? renderStudentState(fbRef, user) : renderAdminState(fbRef, user));
  $("#logoutBtn").addEventListener("click", () => A.signOut(auth));
}

let fbRef = null;
const getFb = () => fbRef;

// ---------- guest (login / register) ----------
function initGuestUI() {
  const tabs = { login: $("#tab-login"), register: $("#tab-register") }, panels = { login: $("#loginPanel"), register: $("#registerPanel") };
  const select = k => { for (const n in tabs) { const on = n === k; tabs[n].setAttribute("aria-selected", on); tabs[n].tabIndex = on ? 0 : -1; panels[n].hidden = !on; } };
  tabs.login.onclick = () => select("login"); tabs.register.onclick = () => select("register");
  $$(".tabs button").forEach(b => b.addEventListener("keydown", e => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") { const k = b === tabs.login ? "register" : "login"; select(k); tabs[k].focus(); }
  }));
  $$("[data-open-auth]").forEach(a => a.addEventListener("click", () => select(a.dataset.openAuth)));
  const an = $("#authNotice");

  $("#loginForm").addEventListener("submit", async e => {
    e.preventDefault(); notice(an, "");
    const em = $("#l-email"), pw = $("#l-pass");
    const ok = [fieldError(em, emailOk(em.value.trim()) ? "" : "اكتب بريدًا إلكترونيًا صحيحًا."), fieldError(pw, pw.value ? "" : "اكتب كلمة المرور.")];
    if (ok.includes(false)) return (ok[0] ? pw : em).focus();
    const fb = getFb(); if (!fb) return notice(an, "Firebase لم يتحمّل بعد. انتظر ثانية وحاول مرة أخرى.");
    const btn = e.submitter; btn.disabled = true;
    try { await fb.A.signInWithEmailAndPassword(fb.auth, em.value.trim(), pw.value); }
    catch (err) { notice(an, errMsg(err)); } finally { btn.disabled = false; }
  });

  $("#forgotBtn").addEventListener("click", async () => {
    const em = $("#l-email");
    if (!fieldError(em, emailOk(em.value.trim()) ? "" : "اكتب بريدك أولًا ثم اضغط «نسيت كلمة المرور».")) return em.focus();
    const fb = getFb(); if (!fb) return notice(an, "Firebase لم يتحمّل بعد. انتظر ثانية وحاول مرة أخرى.");
    try { await fb.A.sendPasswordResetEmail(fb.auth, em.value.trim()); }
    catch (err) { if (err.code === "auth/network-request-failed") return notice(an, errMsg(err)); }
    notice(an, "إذا كان هذا البريد مسجلًا، ستصلك رسالة لاستعادة كلمة المرور.", "success");
  });

  $("#registerForm").addEventListener("submit", async e => {
    e.preventDefault(); notice(an, "");
    const v = validateRegister(e.target); if (!v) return;
    const fb = getFb(); if (!fb) return notice(an, "Firebase لم يتحمّل بعد. انتظر ثانية وحاول مرة أخرى.");
    const btn = e.submitter; btn.disabled = true;
    try {
      const cred = await fb.A.createUserWithEmailAndPassword(fb.auth, v.email, v.pass);
      await fb.A.updateProfile(cred.user, { displayName: v.name });
      // الدور والصلاحيات تُفرض من Security Rules في المرحلة 2، لا من هنا.
      await fb.F.setDoc(fb.F.doc(fb.db, "users", cred.user.uid), {
        fullName: v.name, email: v.email, studentPhone: v.phone.replace(/\D/g, ""), parentPhone: v.parent.replace(/\D/g, ""),
        grade: v.grade, role: "student", status: "active", createdAt: fb.F.serverTimestamp()
      });
      await fb.A.sendEmailVerification(cred.user);
    } catch (err) { notice(an, errMsg(err)); } finally { btn.disabled = false; }
  });
}

// ---------- student state ----------
async function renderStudentState(fb, user) {
  const show = id => ["guestView","verifyView","studentView"].forEach(x => $("#" + x).hidden = x !== id);
  $("#logoutBtn").hidden = !user; menuBtn.hidden = !(user && user.emailVerified);
  $("#teacherLink").hidden = true;
  if (!user) return show("guestView");
  // حساب أدمن فعّال: لا نسجّل خروجه، نعرض له رابط دخول المعلم فقط
  try {
    const as = await fb.F.getDoc(fb.F.doc(fb.db, "admins", user.uid));
    if (as.exists() && as.data().active === true) { show("guestView"); menuBtn.hidden = true; $("#auth").hidden = true; $("#teacherLink").hidden = false; return; }
  } catch {}
  $("#auth").hidden = false;
  if (!user.emailVerified) {
    show("verifyView"); $("#verifyEmail").textContent = user.email;
    $("#resendBtn").onclick = async () => { try { await fb.A.sendEmailVerification(user); notice(globalNotice, "تم إرسال الرسالة مرة أخرى.", "success"); } catch (e) { notice(globalNotice, errMsg(e)); } };
    $("#verifiedBtn").onclick = async () => { await user.reload(); try { await fb.auth.currentUser.getIdToken(true); } catch {} if (fb.auth.currentUser.emailVerified) renderStudentState(fb, fb.auth.currentUser); else notice(globalNotice, "لم يتم تأكيد البريد بعد."); };
    return;
  }
  // تحديث التوكن عشان القواعد تشوف email_verified الجديد
  try { await user.getIdToken(true); } catch {}
  show("studentView");
  let data = {};
  try { const s = await fb.F.getDoc(fb.F.doc(fb.db, "users", user.uid)); data = s.exists() ? s.data() : {}; }
  catch (e) { notice(globalNotice, errMsg(e)); }
  if (data.status !== "active") {
    await fb.A.signOut(fb.auth);
    return notice(globalNotice, data.status === "suspended" ? "هذا الحساب موقوف. تواصل مع الإدارة." : "هذا الحساب غير موجود أو تم حذفه.");
  }
  fb.F.updateDoc(fb.F.doc(fb.db, "users", user.uid), { lastLoginAt: fb.F.serverTimestamp() }).catch(() => {});
  const name = data.fullName || user.displayName || "";
  $("#homeTitle").textContent = name ? `أهلًا ${name.split(" ")[0]}` : "أهلًا";
  $("#homeGrade").textContent = GRADES[data.grade] || "";
  const dl = $("#profData"); dl.innerHTML = "";
  [["الاسم", name], ["البريد الإلكتروني", user.email], ["هاتف الطالب", data.studentPhone], ["هاتف ولي الأمر", data.parentPhone], ["الصف", GRADES[data.grade]]].forEach(([k, v]) => {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = k; dt.style.fontWeight = "700"; dd.textContent = v || "—"; dd.style.marginInlineStart = "0"; dd.style.marginBottom = ".6rem";
    dl.append(dt, dd);
  });
  bindProfile(fb, user, data);
  initStudentContent(fb, user, data, helpers);
  initStudentExtras(fb, user, data, helpers);
  initStudentExams(fb, user, data, helpers);
  buildNav(STUDENT_NAV, $("#studentView"));
}

function bindProfile(fb, user, data) {
  const pn = $("#profNotice");
  $("#p-name").value = data.fullName || ""; $("#p-phone").value = data.studentPhone || ""; $("#p-parent").value = data.parentPhone || "";
  $("#profileForm").onsubmit = async e => {
    e.preventDefault(); notice(pn, "");
    const n = $("#p-name"), p = $("#p-phone"), q = $("#p-parent");
    const ok = [fieldError(n, n.value.trim().split(/\s+/).length >= 3 ? "" : "اكتب الاسم الثلاثي على الأقل."), fieldError(p, phoneOk(p.value) ? "" : "رقم غير صحيح."), fieldError(q, phoneOk(q.value) ? "" : "رقم غير صحيح.")];
    if (ok.includes(false)) return;
    try {
      await fb.F.updateDoc(fb.F.doc(fb.db, "users", user.uid), { fullName: n.value.trim(), studentPhone: p.value.replace(/\D/g, ""), parentPhone: q.value.replace(/\D/g, "") });
      await fb.A.updateProfile(user, { displayName: n.value.trim() });
      $("#homeTitle").textContent = "أهلًا " + n.value.trim().split(" ")[0];
      notice(pn, "تم حفظ البيانات.", "success");
    } catch (err) { notice(pn, errMsg(err)); }
  };
  $("#passForm").onsubmit = async e => {
    e.preventDefault(); notice(pn, "");
    const o = $("#pw-old"), w = $("#pw-new"), w2 = $("#pw-new2");
    const ok = [fieldError(o, o.value ? "" : "اكتب كلمة المرور الحالية."), fieldError(w, w.value.length >= 8 && /\d/.test(w.value) && /[A-Za-z\u0600-\u06FF]/.test(w.value) ? "" : "8 أحرف على الأقل، حروف وأرقام."), fieldError(w2, w.value === w2.value ? "" : "غير متطابقة.")];
    if (ok.includes(false)) return;
    try {
      await fb.A.reauthenticateWithCredential(user, fb.A.EmailAuthProvider.credential(user.email, o.value));
      await fb.A.updatePassword(user, w.value);
      e.target.reset(); notice(pn, "تم تغيير كلمة المرور.", "success");
    } catch (err) { notice(pn, errMsg(err)); }
  };
}

// ---------- admin ----------
function initAdminLogin() {
  $("#loginForm").addEventListener("submit", async e => {
    e.preventDefault(); const an = $("#authNotice"); notice(an, "");
    const em = $("#l-email"), pw = $("#l-pass");
    const ok = [fieldError(em, emailOk(em.value.trim()) ? "" : "اكتب بريدًا إلكترونيًا صحيحًا."), fieldError(pw, pw.value ? "" : "اكتب كلمة المرور.")];
    if (ok.includes(false)) return;
    const fb = getFb(); if (!fb) return notice(an, "Firebase لم يتحمّل بعد. انتظر ثانية وحاول مرة أخرى.");
    try { await fb.A.signInWithEmailAndPassword(fb.auth, em.value.trim(), pw.value); } catch (err) { notice(an, errMsg(err)); }
  });
}
const helpers = { $, $$, notice, fieldError, errMsg, logActivity, GRADES, phoneOk };
const PERMS = [["students","إدارة الطلاب"],["content","المحاضرات والملفات"],["homework","الواجبات"],["exams","الامتحانات وبنك الأسئلة"],["library","المكتبة الأدبية"],["notifs","الإشعارات"],["results","النتائج"]];

async function logActivity(fb, action, target = "") {
  try { await fb.F.addDoc(fb.F.collection(fb.db, "activity"), { actorUid: fb.auth.currentUser.uid, action, target, at: fb.F.serverTimestamp() }); } catch (e) { console.error(e); }
}

async function renderAdminState(fb, user) {
  const login = $("#adminLogin"), view = $("#adminView");
  $("#logoutBtn").hidden = !user;
  if (!user) { login.hidden = false; view.hidden = true; menuBtn.hidden = true; $("#siteLink").hidden = true; return; }
  // الصلاحية الحقيقية تفرضها Firestore Rules. هذه القراءة تحدد ما يظهر فقط.
  let adm = null;
  try { const s = await fb.F.getDoc(fb.F.doc(fb.db, "admins", user.uid)); adm = s.exists() ? s.data() : null; } catch {}
  if (!adm || adm.active !== true) {
    await fb.A.signOut(fb.auth);
    return notice($("#authNotice"), "هذا الحساب ليس لديه صلاحية الأدمن.");
  }
  const isOwner = adm.role === "owner";
  login.hidden = true; view.hidden = false; menuBtn.hidden = false;
  $("#siteLink").hidden = false;
  const hasP = k => isOwner || !!(adm.perms && adm.perms[k]);
  await loadStats(fb, hasP("students"), hasP("content"), hasP("homework"), hasP("exams") || hasP("results"));
  const items = ADMIN_NAV.filter(([id]) => id !== "a-admins" || isOwner);
  buildNav(items, view);
  initAdminContent(fb, adm, helpers);
  initAdminExams(fb, { exams: hasP("exams"), results: hasP("results") }, helpers);
  initAdminExtras(fb, { library: hasP("library"), notifs: hasP("notifs"), results: hasP("results"), students: hasP("students") }, helpers);
  initStudentsPanel(fb, isOwner || !!(adm.perms && adm.perms.students));
  if (isOwner) initAdminsPanel(fb);
  else { $("#adminsNotOwner").hidden = false; }
}

async function loadStats(fb, canStudents, canContent, canHw, canEx) {
  const { F, db } = fb, cc = n => (({ lectures: canContent, homework: canHw, exams: canEx })[n] ? F.getCountFromServer(F.collection(db, n)).then(r => r.data().count) : null), c = (...w) => F.getCountFromServer(F.query(F.collection(db, "users"), ...w)).then(r => r.data().count);
  const vals = [
    ["إجمالي الطلاب", (canStudents ? c(F.where("role", "==", "student")) : null)],
    ["الطلاب النشطون", (canStudents ? c(F.where("role", "==", "student"), F.where("status", "==", "active")) : null)],
    ["الحسابات الموقوفة", (canStudents ? c(F.where("role", "==", "student"), F.where("status", "==", "suspended")) : null)],
    ["عدد المحاضرات", cc("lectures")], ["عدد الامتحانات", cc("exams")], ["عدد الواجبات", cc("homework")], ["متوسط درجات الطلاب", null]
  ];
  const grid = $("#statsGrid"); grid.innerHTML = "";
  for (const [t, p] of vals) {
    let v = "—"; if (p) { try { v = String(await p); } catch { v = "تعذر التحميل"; } }
    const a = document.createElement("article"), h = document.createElement("h2"), d = document.createElement("div");
    a.className = "card"; h.textContent = t; h.style.fontSize = "1rem"; d.className = "stat"; d.textContent = v; a.append(h, d); grid.append(a);
  }
}

function initAdminsPanel(fb) {
  $("#adminsOwner").hidden = false;
  const { F, A, db } = fb, note = $("#adminsNotice");
  const pb = $("#permBoxes"); pb.innerHTML = "";
  PERMS.forEach(([k, label]) => { const l = document.createElement("label"), i = document.createElement("input"); i.type = "checkbox"; i.value = k; l.append(i, document.createTextNode(label)); pb.append(l); });

  async function refresh() {
    const list = $("#adminsList"); list.innerHTML = "";
    const snap = await F.getDocs(F.collection(db, "admins"));
    snap.forEach(d => {
      const a = d.data(), card = document.createElement("article"); card.className = "card";
      const h = document.createElement("h3"); h.textContent = a.name || a.email;
      const meta = document.createElement("p"); meta.dir = "auto"; meta.textContent = a.email;
      const badge = document.createElement("span"); badge.className = "badge"; badge.textContent = a.role === "owner" ? "المالك" : (a.active ? "نشط" : "موقوف");
      card.append(h, meta, badge);
      if (a.role !== "owner") {
        const boxes = document.createElement("fieldset"); boxes.className = "perms"; const lg = document.createElement("legend"); lg.textContent = "الصلاحيات"; boxes.append(lg);
        PERMS.forEach(([k, label]) => { const l = document.createElement("label"), i = document.createElement("input"); i.type = "checkbox"; i.value = k; i.checked = !!(a.perms && a.perms[k]); l.append(i, document.createTextNode(label)); boxes.append(l); });
        const row = document.createElement("div"); row.className = "row-actions";
        const save = document.createElement("button"); save.type = "button"; save.className = "btn"; save.textContent = "حفظ الصلاحيات";
        const tog = document.createElement("button"); tog.type = "button"; tog.className = "btn ghost"; tog.textContent = a.active ? "إلغاء الصلاحيات (إيقاف)" : "إعادة التفعيل";
        const perms = () => Object.fromEntries(PERMS.map(([k]) => [k, !!$(`input[value="${k}"]`, boxes).checked]));
        save.onclick = async () => { try { await F.setDoc(F.doc(db, "admins", d.id), { ...a, perms: perms() }); await logActivity(fb, "تعديل صلاحيات أدمن", a.email); notice(note, "تم الحفظ.", "success"); refresh(); } catch (e) { notice(note, errMsg(e)); } };
        tog.onclick = async () => { try { await F.setDoc(F.doc(db, "admins", d.id), { ...a, active: !a.active }); await logActivity(fb, a.active ? "إيقاف أدمن" : "تفعيل أدمن", a.email); refresh(); } catch (e) { notice(note, errMsg(e)); } };
        row.append(save, tog); card.append(boxes, row);
      }
      list.append(card);
    });
  }

  $("#addAdminForm").onsubmit = async e => {
    e.preventDefault(); notice(note, "");
    const n = $("#aa-name"), m = $("#aa-email"), p = $("#aa-pass");
    const ok = [fieldError(n, n.value.trim() ? "" : "اكتب الاسم."), fieldError(m, emailOk(m.value.trim()) ? "" : "بريد غير صحيح."), fieldError(p, p.value.length >= 8 ? "" : "8 أحرف على الأقل.")];
    if (ok.includes(false)) return;
    const btn = e.submitter; btn.disabled = true;
    try {
      // تطبيق ثانوي حتى لا يتم تسجيل خروج المالك أثناء إنشاء الحساب (يعمل على الخطة المجانية).
      const { initializeApp, getApps, deleteApp } = fb.appMod;
      const sec = initializeApp(firebaseConfig, "secondary-" + Date.now());
      const sAuth = A.getAuth(sec);
      let uid;
      try { uid = (await A.createUserWithEmailAndPassword(sAuth, m.value.trim(), p.value)).user.uid; await A.signOut(sAuth); }
      finally { await deleteApp(sec); }
      const perms = Object.fromEntries(PERMS.map(([k]) => [k, !!$(`#permBoxes input[value="${k}"]`).checked]));
      await F.setDoc(F.doc(db, "admins", uid), { name: n.value.trim(), email: m.value.trim(), role: "admin", active: true, perms, createdAt: F.serverTimestamp() });
      await logActivity(fb, "إضافة أدمن", m.value.trim());
      e.target.reset(); notice(note, "تمت إضافة الأدمن. أعطه البريد وكلمة المرور المؤقتة بشكل خاص.", "success"); refresh();
    } catch (err) { notice(note, errMsg(err)); } finally { btn.disabled = false; }
  };
  refresh().catch(e => notice(note, errMsg(e)));
}

// ---------- إدارة الطلاب (المرحلة 3) ----------
function initStudentsPanel(fb, allowed) {
  if (!allowed) { $("#studentsNoPerm").hidden = false; return; }
  $("#studentsPanel").hidden = false;
  const { F, db } = fb, list = $("#studentsList"), note = $("#studentsNotice"), dlg = $("#studentDialog");
  let all = [], current = null;
  const fmt = ts => ts && ts.toDate ? ts.toDate().toLocaleString("ar-EG") : "—";

  async function load() {
    notice(note, "");
    try {
      const snap = await F.getDocs(F.query(F.collection(db, "users"), F.where("role", "==", "student"), F.limit(1000)));
      all = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      all.sort((a, b) => (a.fullName || "").localeCompare(b.fullName || "", "ar"));
      render();
    } catch (e) { notice(note, errMsg(e)); }
  }
  function render() {
    const q = $("#f-q").value.trim().toLowerCase(), g = $("#f-grade").value, s = $("#f-status").value;
    const rows = all.filter(u => (!q || (u.fullName || "").toLowerCase().includes(q) || (u.email || "").toLowerCase().includes(q)) && (!g || u.grade === g) && (!s || u.status === s));
    $("#studentsCount").textContent = `عدد النتائج: ${rows.length} من ${all.length}`;
    list.innerHTML = "";
    if (!rows.length) { const p = document.createElement("p"); p.className = "empty"; p.textContent = all.length ? "لا توجد نتائج مطابقة." : "لا يوجد طلاب مسجلون بعد."; list.append(p); return; }
    rows.forEach(u => {
      const card = document.createElement("article"); card.className = "card";
      const h = document.createElement("h3"); h.textContent = u.fullName || "—";
      const m = document.createElement("p"); m.dir = "ltr"; m.style.textAlign = "start"; m.textContent = u.email || "";
      const gr = document.createElement("p"); gr.className = "muted"; gr.textContent = GRADES[u.grade] || "";
      const b = document.createElement("span"); b.className = "badge"; b.textContent = u.status === "active" ? "نشط" : "موقوف";
      const btn = document.createElement("button"); btn.type = "button"; btn.className = "btn ghost"; btn.textContent = "عرض وتعديل";
      btn.setAttribute("aria-label", "عرض وتعديل " + (u.fullName || ""));
      btn.onclick = () => openStudent(u);
      card.append(h, m, gr, b, document.createElement("br"), btn); list.append(card);
    });
  }
  function openStudent(u) {
    current = u; notice($("#sdNotice"), "");
    $("#sd-name").value = u.fullName || ""; $("#sd-email").value = u.email || ""; $("#sd-phone").value = u.studentPhone || ""; $("#sd-parent").value = u.parentPhone || ""; $("#sd-grade").value = u.grade || "prep1";
    $("#sd-meta").textContent = `تاريخ التسجيل: ${fmt(u.createdAt)} | آخر دخول: ${fmt(u.lastLoginAt)} | الحالة: ${u.status === "active" ? "نشط" : "موقوف"}`;
    $("#sdToggle").textContent = u.status === "active" ? "إيقاف الحساب" : "تفعيل الحساب";
    dlg.showModal();
  }
  async function patch(data, action) {
    const ref = F.doc(db, "users", current.id);
    await F.updateDoc(ref, data); Object.assign(current, data);
    await logActivity(fb, action, current.email); render();
  }
  $("#studentFilters").addEventListener("input", render);
  $("#studentFilters").addEventListener("submit", e => e.preventDefault());
  $("#sdClose").onclick = () => dlg.close();
  $("#studentForm").onsubmit = async e => {
    e.preventDefault(); const sn = $("#sdNotice"); notice(sn, "");
    const n = $("#sd-name"), p = $("#sd-phone"), q = $("#sd-parent");
    const ok = [fieldError(n, n.value.trim().split(/\s+/).length >= 3 ? "" : "اكتب الاسم الثلاثي."), fieldError(p, phoneOk(p.value) ? "" : "رقم غير صحيح."), fieldError(q, phoneOk(q.value) ? "" : "رقم غير صحيح.")];
    if (ok.includes(false)) return;
    try { await patch({ fullName: n.value.trim(), studentPhone: p.value.replace(/\D/g, ""), parentPhone: q.value.replace(/\D/g, ""), grade: $("#sd-grade").value }, "تعديل بيانات طالب"); notice(sn, "تم الحفظ.", "success"); }
    catch (err) { notice(sn, errMsg(err)); }
  };
  $("#sdToggle").onclick = async () => {
    const next = current.status === "active" ? "suspended" : "active";
    try { await patch({ status: next }, next === "active" ? "تفعيل طالب" : "إيقاف طالب"); openStudent(current); notice($("#sdNotice"), next === "active" ? "تم تفعيل الحساب." : "تم إيقاف الحساب.", "success"); }
    catch (err) { notice($("#sdNotice"), errMsg(err)); }
  };
  $("#sdDelete").onclick = async () => {
    if (!confirm("حذف بيانات هذا الطالب نهائيًا؟ لا يمكن التراجع.")) return;
    try { await F.deleteDoc(F.doc(db, "users", current.id)); await logActivity(fb, "حذف طالب", current.email); all = all.filter(u => u.id !== current.id); dlg.close(); render(); }
    catch (err) { notice($("#sdNotice"), errMsg(err)); }
  };
  load();
}


