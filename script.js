import { firebaseConfig, isConfigured, brand } from "./firebase-config.js";
import { initStudentContent, initAdminContent } from "./content.js";
import { initStudentExams, initAdminExams } from "./exams.js";
import { initStudentExtras, initAdminExtras } from "./extras.js";
import { initStudentVideos, initAdminVideos } from "./videos.js";
import { initStudentPosts, initAdminPosts } from "./posts.js";
import { initStudentBooks, initAdminBooks } from "./books.js";
import { initStudentNotes, initAdminNotes } from "./notes.js";
import { initStudentAssistant } from "./assistant.js";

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
// ---------- أيقونات مرسومة بالكود، مش معتمدة على وجود الحرف في الخط ----------
function paintIcons() {
  const mb = $("#menuBtn");
  if (mb && !mb.querySelector(".bars")) mb.innerHTML = '<span class="bars" aria-hidden="true"><i></i><i></i><i></i></span>';
  const tb = $("#themeBtn");
  if (tb) {
    const dark = document.documentElement.dataset.theme === "dark";
    tb.innerHTML = dark
      ? '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4.1" fill="currentColor"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4L17 7M7 17l-1.6 1.6"/></g></svg>'
      : '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M20.4 14.6A8.6 8.6 0 0 1 9.4 3.6a8.4 8.4 0 1 0 11 11z" fill="currentColor"/></svg>';
  }
}
paintIcons();

const themeBtn = $("#themeBtn");
if (themeBtn) themeBtn.addEventListener("click", () => {
  const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = t; localStorage.setItem("theme", t); paintIcons();
});

function notice(el, text, type = "error") {
  if (!el) return;
  el.textContent = text; el.className = "notice " + (text ? type : "");
  if (text && el.tabIndex === -1) el.focus();
}

// Firebase بيتحمّل في الخلفية. أي زرار محتاجه بيستنى التحميل بدل ما يطلع رسالة خطأ.
let fbRef = null, readyResolve = null;
const fbReady = new Promise(r => { readyResolve = r; });
const getFb = () => fbRef;
async function whenReady(maxMs = 25000) {
  if (fbRef) return fbRef;
  await Promise.race([fbReady, new Promise(r => setTimeout(r, maxMs))]);
  return fbRef;
}
function onFatal(err) {
  console.error(err);
  notice(globalNotice, "حدث خطأ غير متوقع: " + ((err && err.message) || "") + " — أعد تحميل الصفحة.", "error");
}

// ---------- drawer & sections ----------
const drawer = $("#drawer"), scrim = $("#scrim"), menuBtn = $("#menuBtn");
function setDrawer(open) {
  if (!drawer) return;
  drawer.hidden = false; drawer.classList.toggle("open", open);
  if (scrim) scrim.hidden = !open;
  if (menuBtn) menuBtn.setAttribute("aria-expanded", String(open));
  if (open) $("a", drawer)?.focus(); else menuBtn?.focus();
}
if (menuBtn) menuBtn.addEventListener("click", () => setDrawer(!drawer.classList.contains("open")));
if (scrim) scrim.addEventListener("click", () => setDrawer(false));
document.addEventListener("keydown", e => { if (e.key === "Escape" && drawer && drawer.classList.contains("open")) setDrawer(false); });

let navHandler = null;

// ---------- أيقونات الأقسام (SVG مرسومة، مش خط) ----------
const ICONS = {
  home:'<path d="M3.5 11.3 12 3.8l8.5 7.5V20a1 1 0 0 1-1 1h-4.6v-6H9.1v6H4.5a1 1 0 0 1-1-1z"/>',
  video:'<rect x="3" y="6.5" width="12.5" height="11" rx="2"/><path d="M15.5 11.5 20.5 8.6v6.8l-5-2.9z"/>',
  exam:'<path d="M15.5 4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M15.5 4v4H19"/><path d="M9 13.5h6M9 16.5h4"/>',
  homework:'<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 3.5h6v3H9z"/><path d="M9 12h6M9 15.5h4"/>',
  library:'<path d="M5 4.5h10.5A3.5 3.5 0 0 1 19 8v12H8.5A3.5 3.5 0 0 1 5 16.5z"/><path d="M5 16.5h14"/>',
  stories:'<path d="M7 4h11v13a3 3 0 0 1-3 3H8a2.5 2.5 0 0 1 0-5h10"/><path d="M10 8h5M10 11h4"/>',
  results:'<path d="M4 20V13M10 20V6M16 20v-5"/><path d="M3 20h18"/>',
  certs:'<circle cx="12" cy="9" r="5"/><path d="M8.6 13.3 7 21l5-2.6L17 21l-1.6-7.7"/>',
  notifs:'<path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 4 1.4 5.3 1.9 5.8H4.6c.5-.5 1.9-1.8 1.9-5.8z"/><path d="M10 19a2 2 0 0 0 4 0"/>',
  schedule:'<rect x="4" y="5.5" width="16" height="15" rx="2"/><path d="M8 3.5v4M16 3.5v4M4 10.5h16"/>',
  profile:'<circle cx="12" cy="8.2" r="3.6"/><path d="M4.8 20c1.2-3.5 3.9-5.2 7.2-5.2s6 1.7 7.2 5.2"/>',
  contact:'<path d="M4 5.5h16v11H9.5L4 20.5z"/>',
  users:'<circle cx="9.5" cy="8" r="3.4"/><path d="M2.8 19c1-3.2 3.5-4.8 6.7-4.8S15 15.8 16 19"/><path d="M16.6 5.2a3 3 0 0 1 0 5.6M18 14.6c1.9.6 3.1 2 3.6 4.4"/>',
  folder:'<path d="M3 7.5a2 2 0 0 1 2-2h3.8l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  trophy:'<path d="M8 4h8v4.5a4 4 0 0 1-8 0z"/><path d="M8 5.5H5.2v1.8a3.2 3.2 0 0 0 3.2 3.2M16 5.5h2.8v1.8a3.2 3.2 0 0 1-3.2 3.2"/><path d="M12 12.5V16M9.5 20h5M10.5 20v-2.5h3V20"/>',
  mail:'<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.6 7 12 13l8.4-6"/>',
  shield:'<path d="M12 3.5 19 6v5.5c0 4-2.9 7-7 9-4.1-2-7-5-7-9V6z"/><path d="M9.5 12l1.8 1.8 3.4-3.6"/>'
};
function iconSvg(key) {
  const body = ICONS[key];
  if (!body) return "";
  return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
}

function buildNav(items, container) {
  const ul = $("#navList"); if (!ul || !container) return;
  ul.innerHTML = "";
  items.forEach(([id, label, icon]) => {
    const li = document.createElement("li"), a = document.createElement("a");
    a.href = "#" + id; a.innerHTML = iconSvg(icon) + "<span>" + label + "</span>"; li.append(a); ul.append(li);
  });
  // على الشاشات الكبيرة القائمة بتظهر ثابتة على الجنب، فمش محتاجين زرار ☰
  document.body.classList.toggle("has-nav", items.length > 0);
  if (items.length && drawer && window.matchMedia("(min-width:1024px)").matches) drawer.hidden = false;
  const show = () => {
    const id = location.hash.slice(1);
    const target = items.find(i => i[0] === id) ? id : items[0][0];
    $$(".sect", container).forEach(s => s.hidden = s.id !== target);
    $$("a", ul).forEach(a => a.removeAttribute("aria-current"));
    $(`a[href="#${target}"]`, ul)?.setAttribute("aria-current", "page");
    const sec = document.getElementById(target);
    document.title = ((sec && sec.dataset.title) || "") + " | " + brand.name;
    if (drawer && drawer.classList.contains("open")) setDrawer(false);
  };
  if (navHandler) window.removeEventListener("hashchange", navHandler);
  navHandler = show; window.addEventListener("hashchange", show); show();
}

const STUDENT_NAV = [["s-home","الرئيسية","home"],["s-posts","المنشورات","stories"],["s-lectures","المحاضرات","video"],["s-notes","المذكرات","folder"],["s-videos","الفيديوهات","video"],["s-exams","الامتحانات","exam"],["s-homework","الواجبات","homework"],["s-books","كتب ومراجع","library"],["s-stories","قصص","stories"],["s-results","درجاتي ونتائجي","results"],["s-certs","شهاداتي","certs"],["s-notifs","الإشعارات","notifs"],["s-schedule","المواعيد","schedule"],["s-profile","الملف الشخصي","profile"],["s-contact","التواصل مع الإدارة","contact"]];
const ADMIN_NAV = [["a-dashboard","الإحصائيات","results"],["a-students","إدارة الطلاب","users"],["a-posts","المنشورات","stories"],["a-content","المحاضرات","video"],["a-notes","المذكرات","folder"],["a-videos","الفيديوهات","video"],["a-homework","الواجبات","homework"],["a-exams","الامتحانات وبنك الأسئلة","exam"],["a-books","كتب ومراجع","library"],["a-stories","القصص","stories"],["a-notifs","الإشعارات","notifs"],["a-results","النتائج","results"],["a-rewards","الإنجازات والشهادات والترتيب","trophy"],["a-messages","الرسائل وبيانات التواصل","mail"],["a-admins","إدارة الأدمن","shield"]];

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
if (isConfigured()) boot().catch(e => { console.error(e); if (readyResolve) readyResolve(null); notice(globalNotice, "تعذر تحميل Firebase. تأكد من الإنترنت ومن إعدادات firebase-config.js."); });

async function boot() {
  const V = "10.12.0", base = `https://www.gstatic.com/firebasejs/${V}/`;
  const [{ initializeApp }, A, F] = await Promise.all([
    import(base + "firebase-app.js"), import(base + "firebase-auth.js"), import(base + "firebase-firestore.js")
  ]);
  const app = initializeApp(firebaseConfig), auth = A.getAuth(app), db = F.getFirestore(app);
  auth.languageCode = "ar";
  const appMod = await import(base + "firebase-app.js");
  fbRef = { A, F, auth, db, appMod: { initializeApp, getApps: appMod.getApps, deleteApp: appMod.deleteApp } };
  if (readyResolve) readyResolve(fbRef);
  A.onAuthStateChanged(auth, user => {
    if (page === "home") renderStudentState(fbRef, user).catch(onFatal);
    else renderAdminState(fbRef, user).catch(onFatal);
  });
  const logout = $("#logoutBtn");
  if (logout) logout.addEventListener("click", () => A.signOut(auth));
}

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
    const btn = e.submitter || $("#loginForm button[type=submit]");
    if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = "جارٍ الدخول..."; }
    notice(an, "جارٍ التحقق من البيانات...", "success");
    try {
      const fb = await whenReady();
      if (!fb) throw { code: "auth/network-request-failed" };
      await fb.A.signInWithEmailAndPassword(fb.auth, em.value.trim(), pw.value);
      notice(an, "تم الدخول. جارٍ تجهيز حسابك...", "success");
    }
    catch (err) { notice(an, errMsg(err)); }
    finally { if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label || "دخول"; } }
  });

  $("#forgotBtn").addEventListener("click", async () => {
    const em = $("#l-email");
    if (!fieldError(em, emailOk(em.value.trim()) ? "" : "اكتب بريدك أولًا ثم اضغط «نسيت كلمة المرور».")) return em.focus();
    const fb = await whenReady(); if (!fb) return notice(an, "تعذر الاتصال. تأكد من الإنترنت وأعد تحميل الصفحة.");
    try { await fb.A.sendPasswordResetEmail(fb.auth, em.value.trim()); }
    catch (err) { if (err.code === "auth/network-request-failed") return notice(an, errMsg(err)); }
    notice(an, "إذا كان هذا البريد مسجلًا، ستصلك رسالة لاستعادة كلمة المرور.", "success");
  });

  $("#registerForm").addEventListener("submit", async e => {
    e.preventDefault(); notice(an, "");
    const v = validateRegister(e.target); if (!v) return;
    const btn = e.submitter || $("#registerForm button[type=submit]");
    if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = "جارٍ إنشاء الحساب..."; }
    try {
      const fb = await whenReady();
      if (!fb) throw { code: "auth/network-request-failed" };
      const cred = await fb.A.createUserWithEmailAndPassword(fb.auth, v.email, v.pass);
      await fb.A.updateProfile(cred.user, { displayName: v.name });
      // الدور والصلاحيات تُفرض من Security Rules في المرحلة 2، لا من هنا.
      await fb.F.setDoc(fb.F.doc(fb.db, "users", cred.user.uid), {
        fullName: v.name, email: v.email, studentPhone: v.phone.replace(/\D/g, ""), parentPhone: v.parent.replace(/\D/g, ""),
        grade: v.grade, role: "student", status: "active", createdAt: fb.F.serverTimestamp()
      });
      await fb.A.sendEmailVerification(cred.user);
      notice(an, "تم إنشاء الحساب. افتح رسالة التأكيد في بريدك ثم ارجع واضغط «أكدت بريدي».", "success");
    } catch (err) { notice(an, errMsg(err)); }
    finally { if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label || "إنشاء الحساب"; } }
  });
}

// ---------- student state ----------
const VIEW_IDS = ["guestView", "verifyView", "studentView", "sessionView", "profileFixView"];
const initedStudents = new Set();

function showView(id) {
  VIEW_IDS.forEach(x => { const el = document.getElementById(x); if (el) el.hidden = x !== id; });
}
function ensureView(id, html) {
  let v = document.getElementById(id);
  if (v) return v;
  v = document.createElement("section");
  v.id = id; v.className = "card auth"; v.hidden = true; v.innerHTML = html;
  const anchor = document.getElementById("guestView");
  if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(v, anchor.nextSibling);
  else (document.querySelector("main") || document.body).append(v);
  return v;
}
// رسالة "مش عارفين نقرأ حسابك" — من غير ما نطلّع الطالب بره حسابه
function showSessionCheck(message, onRetry) {
  const v = ensureView("sessionView",
    '<h2>جارٍ التحقق من حسابك</h2><p class="muted" id="sessionMsg"></p>' +
    '<div class="actions"><button class="btn" type="button" id="sessionRetry">إعادة المحاولة</button>' +
    '<button class="btn ghost" type="button" id="sessionLogout">تسجيل الخروج</button></div>');
  v.querySelector("#sessionMsg").textContent = message;
  v.querySelector("#sessionRetry").onclick = onRetry;
  v.querySelector("#sessionLogout").onclick = async () => {
    const fb = getFb(); if (fb) await fb.A.signOut(fb.auth); else location.reload();
  };
  showView("sessionView");
}
// الحساب موجود في Firebase بس ملفه ناقص: نكمّله بدل ما نقوله "الحساب اتحذف"
function showProfileFix(fb, user) {
  const v = ensureView("profileFixView",
    '<h2>أكمل بيانات حسابك</h2>' +
    '<p class="muted">الحساب مسجّل، لكن ملفك الدراسي ناقص على السيرفر. اكتب بياناتك مرة واحدة ونكمّل عادي.</p>' +
    '<div id="fxNotice" class="notice" role="status"></div>' +
    '<form id="fixForm" novalidate>' +
    '<div class="field"><label for="fx-name">الاسم بالكامل</label><input id="fx-name" required><div class="err" id="fx-name-err"></div></div>' +
    '<div class="field"><label for="fx-phone">رقم هاتف الطالب</label><input id="fx-phone" type="tel" dir="ltr" placeholder="01XXXXXXXXX" required><div class="err" id="fx-phone-err"></div></div>' +
    '<div class="field"><label for="fx-parent">رقم هاتف ولي الأمر</label><input id="fx-parent" type="tel" dir="ltr" placeholder="01XXXXXXXXX" required><div class="err" id="fx-parent-err"></div></div>' +
    '<div class="field"><label for="fx-grade">الصف الدراسي</label><select id="fx-grade" required><option value="">اختر الصف</option>' +
    Object.keys(GRADES).map(k => '<option value="' + k + '">' + GRADES[k] + '</option>').join("") +
    '</select><div class="err" id="fx-grade-err"></div></div>' +
    '<button class="btn" type="submit">حفظ ومتابعة</button></form>');
  const form = v.querySelector("#fixForm"), n = v.querySelector("#fx-name"), ph = v.querySelector("#fx-phone"),
        pa = v.querySelector("#fx-parent"), g = v.querySelector("#fx-grade"), note = v.querySelector("#fxNotice");
  if (!n.value) n.value = user.displayName || "";
  form.onsubmit = async e => {
    e.preventDefault(); notice(note, "");
    const ok = [
      fieldError(n, n.value.trim().split(/\s+/).filter(Boolean).length >= 3 ? "" : "اكتب الاسم الثلاثي على الأقل."),
      fieldError(ph, phoneOk(ph.value) ? "" : "اكتب رقم هاتف مصري صحيحًا من 11 رقمًا."),
      fieldError(pa, phoneOk(pa.value) ? "" : "اكتب رقم ولي الأمر صحيحًا من 11 رقمًا."),
      fieldError(g, GRADES[g.value] ? "" : "اختر الصف الدراسي.")
    ];
    if (ok.includes(false)) return;
    const btn = e.submitter || form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      await fb.F.setDoc(fb.F.doc(fb.db, "users", user.uid), {
        fullName: n.value.trim(), email: user.email || "",
        studentPhone: ph.value.replace(/\D/g, ""), parentPhone: pa.value.replace(/\D/g, ""),
        grade: g.value, role: "student", status: "active", createdAt: fb.F.serverTimestamp()
      });
      notice(note, "تم الحفظ. جارٍ فتح حسابك...", "success");
      await renderStudentState(fb, user);
    } catch (err) { notice(note, errMsg(err)); }
    finally { if (btn) btn.disabled = false; }
  };
  showView("profileFixView");
}

async function renderStudentState(fb, user) {
  const logoutBtn = $("#logoutBtn"), menu = $("#menuBtn"), teacher = $("#teacherLink");
  if (logoutBtn) logoutBtn.hidden = !user;
  if (menu) menu.hidden = !(user && user.emailVerified);
  if (teacher) teacher.hidden = true;
  if (!user) { showView("guestView"); return; }

  // حساب أدمن فعّال: لا نسجّل خروجه، نعرض له رابط دخول المعلم فقط
  try {
    const as = await fb.F.getDoc(fb.F.doc(fb.db, "admins", user.uid));
    if (as.exists() && as.data().active === true) {
      showView("guestView");
      if (menu) menu.hidden = true;
      const box = $("#auth"); if (box) box.hidden = true;
      if (teacher) teacher.hidden = false;
      return;
    }
  } catch (e) { console.warn("تعذر قراءة صلاحية الأدمن", e); }
  const authBox = $("#auth"); if (authBox) authBox.hidden = false;

  if (!user.emailVerified) {
    showView("verifyView");
    const ve = $("#verifyEmail"); if (ve) ve.textContent = user.email;
    const rs = $("#resendBtn"), vb = $("#verifiedBtn");
    if (rs) rs.onclick = async () => { try { await fb.A.sendEmailVerification(user); notice(globalNotice, "تم إرسال الرسالة مرة أخرى.", "success"); } catch (e) { notice(globalNotice, errMsg(e)); } };
    if (vb) vb.onclick = async () => {
      try { await user.reload(); } catch (e) { return notice(globalNotice, errMsg(e)); }
      try { await fb.auth.currentUser.getIdToken(true); } catch (e) { /* لو فيه مشكلة القواعد هتقولها */ }
      if (fb.auth.currentUser.emailVerified) renderStudentState(fb, fb.auth.currentUser);
      else notice(globalNotice, "لم يتم تأكيد البريد بعد.");
    };
    return;
  }

  // ملف الطالب: أي خطأ في القراءة مش معناه إن الحساب محذوف
  let data = null;
  try {
    const s = await fb.F.getDoc(fb.F.doc(fb.db, "users", user.uid));
    data = s.exists() ? s.data() : null;
  } catch (e) {
    console.error("تعذر قراءة ملف الطالب", e);
    return showSessionCheck("تعذر الوصول لبيانات حسابك دلوقتي. ده اتصال أو صلاحيات، وحسابك زي ما هو. جرّب تاني.", () => renderStudentState(fb, user));
  }
  if (!data) return showProfileFix(fb, user);
  if (data.status === "suspended" || data.status === "deleted" || data.status === "blocked") {
    await fb.A.signOut(fb.auth);
    return notice(globalNotice, data.status === "suspended" ? "هذا الحساب موقوف. تواصل مع الإدارة." : "هذا الحساب محذوف. تواصل مع الإدارة.");
  }
  fb.F.updateDoc(fb.F.doc(fb.db, "users", user.uid), { lastLoginAt: fb.F.serverTimestamp() }).catch(() => {});

  const name = data.fullName || user.displayName || "";
  const ht = $("#homeTitle"); if (ht) ht.textContent = name ? `أهلًا ${name.split(" ")[0]}` : "أهلًا";
  const hg = $("#homeGrade"); if (hg) hg.textContent = GRADES[data.grade] || "";
  const dl = $("#profData");
  if (dl) {
    dl.innerHTML = "";
    [["الاسم", name], ["البريد الإلكتروني", user.email], ["هاتف الطالب", data.studentPhone], ["هاتف ولي الأمر", data.parentPhone], ["الصف", GRADES[data.grade]]].forEach(([k, v]) => {
      const dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = k; dt.style.fontWeight = "700"; dd.textContent = v || "—"; dd.style.marginInlineStart = "0"; dd.style.marginBottom = ".6rem";
      dl.append(dt, dd);
    });
  }
  showView("studentView");
  buildNav(STUDENT_NAV, $("#studentView"));
  // لوحات الأقسام تتظبط مرة واحدة لكل حساب، عشان مستمعين الأزرار ما يتكرروش مع كل تحديث للتوكن
  if (!initedStudents.has(user.uid)) {
    initedStudents.add(user.uid);
    const safe = (label, fn) => { try { fn(); } catch (e) { console.error(label, e); } };
    safe("bindProfile", () => bindProfile(fb, user, data));
    safe("homeEdit", () => bindHomeEdit(fb, user, data));
    // الأقسام التقيلة بتتظبط بعد ما الصفحة تبقى جاهزة، واحدة ورا التانية — عشان الدخول ما يعلّقش
    const jobs = [
      ["content", () => initStudentContent(fb, user, data, helpers)],
      ["notes", () => initStudentNotes(fb, user, data, helpers)],
      ["exams", () => initStudentExams(fb, user, data, helpers)],
      ["extras", () => initStudentExtras(fb, user, data, helpers)],
      ["videos", () => initStudentVideos(fb, user, data, helpers)],
      ["posts", () => initStudentPosts(fb, user, data, helpers)],
      ["books", () => initStudentBooks(fb, user, data, helpers)],
      ["assistant", () => initStudentAssistant(fb, user, data)]
    ];
    const idle = window.requestIdleCallback || (fn => setTimeout(fn, 1));
    let k = 0;
    const runNext = () => {
      if (k >= jobs.length) return;
      const [label, job] = jobs[k++];
      idle(() => { safe(label, job); setTimeout(runNext, 40); }, { timeout: 1200 });
    };
    runNext();
  }
}

// تعديل بيانات الطالب من لوحته الأساسية
function bindHomeEdit(fb, user, data) {
  const form = $("#homeEdit"), btn = $("#homeEditBtn"), note = $("#homeEditNotice");
  if (!form || !btn) return;
  const n = $("#hq-name"), p = $("#hq-phone"), q = $("#hq-parent");
  const fill = () => { if (n) n.value = data.fullName || ""; if (p) p.value = data.studentPhone || ""; if (q) q.value = data.parentPhone || ""; };
  fill();
  btn.onclick = () => { form.hidden = !form.hidden; if (!form.hidden) { fill(); notice(note, ""); n && n.focus(); } };
  const cancel = $("#homeEditCancel");
  if (cancel) cancel.onclick = () => { form.hidden = true; notice(note, ""); };
  form.onsubmit = async e => {
    e.preventDefault(); notice(note, "");
    const ok = [
      fieldError(n, n.value.trim().split(/\s+/).filter(Boolean).length >= 3 ? "" : "اكتب الاسم الثلاثي على الأقل."),
      fieldError(p, phoneOk(p.value) ? "" : "اكتب رقم هاتف مصري صحيحًا."),
      fieldError(q, phoneOk(q.value) ? "" : "اكتب رقم ولي الأمر صحيحًا.")
    ];
    if (ok.includes(false)) return;
    const submit = form.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    try {
      const name = n.value.trim();
      await fb.F.updateDoc(fb.F.doc(fb.db, "users", user.uid), {
        fullName: name, studentPhone: p.value.replace(/\D/g, ""), parentPhone: q.value.replace(/\D/g, "")
      });
      try { await fb.A.updateProfile(user, { displayName: name }); } catch (e2) { /* الاسم في الملف اتحدث */ }
      data.fullName = name; data.studentPhone = p.value.replace(/\D/g, ""); data.parentPhone = q.value.replace(/\D/g, "");
      const ht = $("#homeTitle"); if (ht) ht.textContent = "أهلًا " + name.split(" ")[0];
      const pd = $("#profData");
      if (pd) { pd.querySelectorAll("dd").forEach((dd, i) => { if (i === 0) dd.textContent = name; if (i === 2) dd.textContent = data.studentPhone; if (i === 3) dd.textContent = data.parentPhone; }); }
      notice(note, "تم حفظ بياناتك.", "success");
      form.hidden = true;
    } catch (err) { notice(note, errMsg(err)); }
    finally { if (submit) submit.disabled = false; }
  };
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
    const btn = e.submitter || $("#loginForm button[type=submit]");
    if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = "جارٍ الدخول..."; }
    notice(an, "جارٍ التحقق من البيانات...", "success");
    try {
      const fb = await whenReady();
      if (!fb) throw { code: "auth/network-request-failed" };
      await fb.A.signInWithEmailAndPassword(fb.auth, em.value.trim(), pw.value);
    } catch (err) { notice(an, errMsg(err)); }
    finally { if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label || "دخول"; } }
  });
}
const helpers = { $, $$, notice, fieldError, errMsg, logActivity, GRADES, phoneOk, notifyStudents };

// إشعار الطلبة: بيتكتب في مجموعة notifications بنفس نظام الجمهور (كل الطلبة أو صف)، فالطالب المستهدف يلاقيه في سجل إشعاراته
async function notifyStudents(fb, n = {}) {
  if (!fb || !n.title) return;
  try {
    await fb.F.addDoc(fb.F.collection(fb.db, "notifications"), {
      title: n.title, body: n.body || "", target: n.target || "all",
      kind: n.kind || "general", refId: n.refId || "", auto: true,
      createdBy: fb.auth.currentUser ? fb.auth.currentUser.uid : "",
      createdAt: fb.F.serverTimestamp()
    });
  } catch (e) { console.error("notifyStudents", e); }
}
const PERMS = [["students","إدارة الطلاب"],["content","المحاضرات"],["homework","الواجبات"],["exams","الامتحانات وبنك الأسئلة"],["library","القصص"],["notifs","الإشعارات"],["results","النتائج"]];

async function logActivity(fb, action, target = "") {
  try { await fb.F.addDoc(fb.F.collection(fb.db, "activity"), { actorUid: fb.auth.currentUser.uid, action, target, at: fb.F.serverTimestamp() }); } catch (e) { console.error(e); }
}

const initedAdmins = new Set();

async function renderAdminState(fb, user) {
  const login = $("#adminLogin"), view = $("#adminView"), lo = $("#logoutBtn"), menu = $("#menuBtn"), site = $("#siteLink");
  if (lo) lo.hidden = !user;
  if (!user) {
    if (login) login.hidden = false;
    if (view) view.hidden = true;
    if (menu) menu.hidden = true;
    if (site) site.hidden = true;
    return;
  }
  // الصلاحية الحقيقية تفرضها Firestore Rules. هذه القراءة تحدد ما يظهر فقط.
  let adm = null, readErr = null;
  try { const s = await fb.F.getDoc(fb.F.doc(fb.db, "admins", user.uid)); adm = s.exists() ? s.data() : null; }
  catch (e) { readErr = e; }
  if (readErr) {
    console.error("تعذر قراءة صلاحية الأدمن", readErr);
    if (login) login.hidden = true;
    if (view) view.hidden = true;
    return showSessionCheck("تعذر الوصول لبيانات صلاحيتك دلوقتي. جرّب تاني من غير ما تسجّل خروج.", () => renderAdminState(fb, user));
  }
  if (!adm || adm.active !== true) {
    await fb.A.signOut(fb.auth);
    return notice($("#authNotice"), "هذا الحساب ليس لديه صلاحية الأدمن.");
  }
  const isOwner = adm.role === "owner";
  if (login) login.hidden = true;
  if (view) view.hidden = false;
  if (menu) menu.hidden = false;
  if (site) site.hidden = false;
  const hasP = k => isOwner || !!(adm.perms && adm.perms[k]);
  const items = ADMIN_NAV.filter(([id]) => id !== "a-admins" || isOwner);
  // القائمة الأول: لو قسم وقع، باقي الأقسام تفضل شغالة
  buildNav(items, view);
  const safe = (label, fn) => { try { fn(); } catch (e) { console.error(label, e); } };
  safe("stats", () => { loadStats(fb, hasP("students"), hasP("content"), hasP("homework"), hasP("exams") || hasP("results"), hasP("results")).catch(e => console.error(e)); });
  if (!initedAdmins.has(user.uid)) {
    initedAdmins.add(user.uid);
    safe("content", () => initAdminContent(fb, adm, helpers));
    safe("notes", () => initAdminNotes(fb, adm, helpers));
    safe("books", () => initAdminBooks(fb, adm, helpers));
    safe("videos", () => initAdminVideos(fb, adm, helpers));
    safe("posts", () => initAdminPosts(fb, adm, helpers));
    safe("exams", () => initAdminExams(fb, { exams: hasP("exams"), results: hasP("results") }, helpers));
    safe("extras", () => initAdminExtras(fb, { library: hasP("library"), notifs: hasP("notifs"), results: hasP("results"), students: hasP("students") }, helpers));
    safe("students", () => initStudentsPanel(fb, isOwner || !!(adm.perms && adm.perms.students)));
    if (isOwner) safe("admins", () => initAdminsPanel(fb));
    else { const nb = $("#adminsNotOwner"); if (nb) nb.hidden = false; }
  }
}

async function loadStats(fb, canStudents, canContent, canHw, canEx, canResults) {
  const { F, db } = fb, grid = $("#statsGrid");
  if (!grid) return;
  const c = (...w) => F.getCountFromServer(F.query(F.collection(db, "users"), ...w));
  const cc = n => F.getCountFromServer(F.collection(db, n));
  // متوسط درجات الطلاب: متوسط نسب نتائج الامتحانات المصححة (نفس بيانات الترتيب)، و"—" لو لسه مفيش نتائج.
  const avgResults = async () => {
    const snap = await F.getDocs(F.collection(db, "leaderboard"));
    const pcts = snap.docs.map(d => d.data()).map(r => r.percent).filter(p => typeof p === "number" && isFinite(p));
    if (!pcts.length) return null;
    return Math.round(pcts.reduce((s, p) => s + p, 0) / pcts.length) + "%";
  };
  const jobs = [
    ["إجمالي الطلاب", canStudents ? async () => (await c(F.where("role", "==", "student"))).data().count : null],
    ["الطلاب النشطون", canStudents ? async () => (await c(F.where("role", "==", "student"), F.where("status", "==", "active"))).data().count : null],
    ["الحسابات الموقوفة", canStudents ? async () => (await c(F.where("role", "==", "student"), F.where("status", "==", "suspended"))).data().count : null],
    ["عدد المحاضرات", canContent ? async () => (await cc("lectures")).data().count : null],
    ["عدد الامتحانات", canEx ? async () => (await cc("exams")).data().count : null],
    ["عدد الواجبات", canHw ? async () => (await cc("homework")).data().count : null],
    ["متوسط درجات الطلاب", canResults ? avgResults : null]
  ];
  // كل الأرقام بتتجاب مع بعض بالتوازي بدل ما تستنى واحد ورا التاني
  const values = await Promise.all(jobs.map(async ([title, run]) => {
    if (!run) return [title, "—"];
    try { const out = await run(); return [title, out == null ? "—" : String(out)]; }
    catch (e) { console.error("stat", title, e); return [title, "تعذر التحميل"]; }
  }));
  grid.innerHTML = "";
  values.forEach(([t, v]) => {
    const a = document.createElement("article"), h = document.createElement("h2"), d = document.createElement("div");
    a.className = "card"; h.textContent = t; h.style.fontSize = "1rem"; d.className = "stat"; d.textContent = v; a.append(h, d); grid.append(a);
  });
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



// ---------- حالة الاتصال: التطبيق شغال من الكاش، والبيانات بتحتاج نت ----------
(function () {
  const el = document.getElementById("globalNotice");
  if (!el) return;
  const OFFLINE_TEXT = "مفيش إنترنت دلوقتي. التطبيق فاتح من الكاش، وأي بيانات جديدة هتظهر لما النت يرجع.";
  function paint() {
    if (navigator.onLine) {
      if (el.dataset.offline === "1") { el.dataset.offline = "0"; notice(el, "", ""); }
      return;
    }
    el.dataset.offline = "1";
    notice(el, OFFLINE_TEXT, "info");
  }
  window.addEventListener("offline", paint);
  window.addEventListener("online", paint);
  if (!navigator.onLine) paint();
})();
