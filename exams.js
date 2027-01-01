// المرحلة 5: بنك الأسئلة + الامتحانات + التصحيح + النتائج.
// ملاحظة أمان: مفاتيح الإجابات (examKeys) لا يقرأها الطالب أبدًا. التصحيح يتم من حساب الأدمن (الخطة المجانية بدون سيرفر).
import { protectNode, mountPdf, pdfPageUrl, uploadToCloudinary, uploadReady, uploadErrText } from "./extras.js";

const QT = { mcq: "اختيار من متعدد", tf: "صح وخطأ", essay: "مقالي", irab: "إعراب" };
const ST = { draft: "مخفي", published: "منشور", closed: "مغلق" };
const isAuto = t => t === "mcq" || t === "tf";
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };
// عنوان السؤال: للامتحانات اللي أسئلتها في ورقة PDF مفيش نص، فنكتب رقم السؤال بس
const qLabel = (q, i) => (q && q.text && q.text.trim()) ? `${i + 1}. ${q.text}` : `السؤال ${i + 1}`;
// إجابات ورقة الـPDF بتتخزن جوه نفس حقل answers اللي المنصة بتستخدمه في كل الامتحانات،
// وكل إجابة سطر JSON — نفس شكل الإجابات المسموح في قواعد Firestore بالظبط
const pdfNotesOf = att => {
  const a = (att && att.answers) || {};
  return Object.keys(a).map(id => {
    let v = a[id];
    if (typeof v === "string") { try { v = JSON.parse(v); } catch (e) { return null; } }
    if (!v || typeof v !== "object") return null;
    return { id, page: Number(v.page) || 1, x: Number(v.x) || 0, y: Number(v.y) || 0, text: String(v.text || "") };
  }).filter(Boolean).sort((a1, b1) => (a1.page - b1.page) || (a1.y - b1.y));
};
const pdfAnswers = notes => {
  const o = {};
  notes.forEach(n => { o[n.id] = JSON.stringify({ page: n.page, x: n.x, y: n.y, text: n.text || "" }); });
  return o;
};
const fmt = ts => ts && ts.toDate ? ts.toDate().toLocaleString("ar-EG") : "";
const pad = n => String(n).padStart(2, "0");
const toLocalInput = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

function seeded(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let s = h >>> 0;
  return () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffled(arr, seed) {
  const r = seeded(seed), a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const msOf = ts => (ts && ts.toMillis ? ts.toMillis() : 0);
// هل المحاولة منتهية (تم تسليمها أو انتهى وقتها)؟
const finished = (att, exam) => att.status === "submitted" || Date.now() > msOf(att.startedAt) + exam.durationMin * 60000 + 120000;

// حساب الدرجة: تلقائي للاختيار والصح/خطأ، ويدوي للمقالي والإعراب
function gradeAttempt(exam, keys, att, serverTs) {
  const perQ = {}; let score = 0, pending = 0;
  for (const qid of Object.keys(keys)) {
    const k = keys[qid], a = att.answers ? att.answers[qid] : undefined;
    let s;
    if (isAuto(k.type) && k.correct !== null && k.correct !== undefined) s = (a !== undefined && a === k.correct) ? k.points : 0;
    else if (att.manual && att.manual[qid] !== undefined) s = att.manual[qid];
    else { pending++; continue; }
    perQ[qid] = s; score += s;
  }
  const total = exam.total || 0;
  return { perQ, score, total, pending, graded: pending === 0, autoGraded: true, passed: total > 0 && (score / total) * 100 >= (exam.passPercent || 0), status: "submitted", gradedAt: serverTs };
}

/* ================= الطالب ================= */
export function initStudentExams(fb, user, data, h) {
  const { F, db } = fb, { $, notice, errMsg } = h;
  const grade = data.grade;
  const listBox = $("#sxList"), resBox = $("#srList");
  let exams = [];
  // العلامة المائية على أوراق الامتحانات وأسئلتها
  const who = { name: data.fullName || "", phone: data.studentPhone || "" };

  async function loadAll() {
    listBox.innerHTML = ""; listBox.append(el("p", { className: "empty" }, "جاري التحميل..."));
    try {
      const snap = await F.getDocs(F.query(F.collection(db, "exams"), F.where("grade", "==", grade), F.where("status", "in", ["published", "closed"])));
      exams = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => msOf(b.startAt) - msOf(a.startAt));
      await Promise.all(exams.map(async ex => {
        ex.attempts_list = [];
        for (let n = 1; n <= ex.attempts; n++) {
          const s = await F.getDoc(F.doc(db, "exams", ex.id, "attempts", `${user.uid}_${n}`));
          if (!s.exists()) break;
          ex.attempts_list.push({ id: s.id, ...s.data() });
        }
        // محاولة انتهى وقتها ولم تُسلَّم: نحاول تسليمها بالإجابات المحفوظة
        const last = ex.attempts_list[ex.attempts_list.length - 1];
        if (last && last.status === "in_progress" && Date.now() > msOf(last.startedAt) + ex.durationMin * 60000) {
          try { await F.updateDoc(F.doc(db, "exams", ex.id, "attempts", last.id), { status: "submitted", submittedAt: F.serverTimestamp() }); last.status = "submitted"; } catch {}
        }
      }));
      render();
    } catch (e) { listBox.innerHTML = ""; listBox.append(el("p", { className: "notice error" }, errMsg(e))); }
  }

  // الأدمن يقدر يخفي الدرجة عن الطالب (showResults = false)
  const showsResults = ex => ex.showResults !== false;
  function attemptLine(ex, a) {
    if (a.status === "in_progress" && !finished(a, ex)) return `المحاولة ${a.n}: جارية`;
    if (a.graded && showsResults(ex)) return `المحاولة ${a.n}: ${a.score} من ${a.total} - ${a.passed ? "ناجح" : "راسب"}`;
    if (a.graded) return `المحاولة ${a.n}: تم التصحيح، والدرجة مش هتظهر`;
    return `المحاولة ${a.n}: تم التسليم، في انتظار التصحيح`;
  }

  function render() {
    listBox.innerHTML = ""; resBox.innerHTML = "";
    if (!exams.length) listBox.append(el("p", { className: "empty" }, "لا توجد امتحانات لصفك حتى الآن."));
    let done = 0, pctSum = 0, pctN = 0;
    exams.forEach(ex => {
      const now = Date.now(), start = msOf(ex.startAt), end = msOf(ex.endAt), list = ex.attempts_list;
      const last = list[list.length - 1];
      const live = last && last.status === "in_progress" && now < msOf(last.startedAt) + ex.durationMin * 60000;
      const open = ex.status === "published" && now >= start && now <= end;
      let action = null, hint = "";
      if (live && ex.status === "published") action = ["متابعة الامتحان", () => openExam(ex, last)];
      else if (ex.status === "closed") hint = "الامتحان مغلق.";
      else if (now < start) hint = "يبدأ في " + fmt(ex.startAt);
      else if (now > end) hint = "انتهى موعد الامتحان.";
      else if (list.length >= ex.attempts) hint = "استنفدت كل المحاولات.";
      else if (open) action = [list.length ? "محاولة جديدة" : "ابدأ الامتحان", () => startExam(ex)];
      const card = el("article", { className: "card" },
        ...(ex.kind === "pdf" ? [el("span", { className: "badge" }, "ورقة PDF"), " "] : []),
        el("h3", {}, ex.title), el("p", { className: "muted" }, ex.description || ""),
        el("span", { className: "badge" }, `${ex.durationMin} دقيقة`), " ", el("span", { className: "badge" }, `${ex.qCount} سؤال`), " ", el("span", { className: "badge" }, `${ex.total} درجة`), " ", el("span", { className: "badge" }, `المحاولات ${list.length}/${ex.attempts}`),
        el("p", { className: "muted" }, `من ${fmt(ex.startAt)} إلى ${fmt(ex.endAt)}`));
      list.forEach(a => card.append(el("p", {}, attemptLine(ex, a))));
      if (ex.showResults === false && list.length) card.append(el("p", { className: "muted" }, "درجة هذا الامتحان مش هتظهر لك."));
      if (action) { const b = el("button", { type: "button", className: "btn" }, action[0]); b.onclick = action[1]; card.append(b); }
      else if (hint) card.append(el("p", { className: "muted" }, hint));
      listBox.append(card);

      const fin = list.filter(a => a.status === "submitted" || finished(a, ex));
      if (fin.length) {
        done++;
        const gr = fin.filter(a => a.graded && showsResults(ex));
        if (gr.length) { const best = Math.max(...gr.map(a => (a.total ? a.score / a.total * 100 : 0))); pctSum += best; pctN++; }
        const rc = el("article", { className: "card" }, el("h3", {}, ex.title));
        fin.forEach(a => {
          rc.append(el("p", {}, attemptLine(ex, a)));
          if (a.graded && showsResults(ex) && (ex.status === "closed" || now > end)) {
            const b = el("button", { type: "button", className: "btn ghost" }, `تفاصيل المحاولة ${a.n}`);
            b.onclick = () => showDetails(ex, a); rc.append(b, " ");
          }
        });
        resBox.append(rc);
      }
    });
    if (!resBox.children.length) resBox.append(el("p", { className: "empty" }, "ستظهر نتائجك هنا بعد أداء الامتحانات."));
    const stats = { done, passed: 0, avgPct: pctN ? pctSum / pctN : null, perfect: 0, exams: exams.map(x => ({ id: x.id, title: x.title })) };
    exams.forEach(ex => { const gr = ex.attempts_list.filter(a => a.graded && showsResults(ex)); if (gr.some(a => a.passed)) stats.passed++; if (gr.some(a => a.total > 0 && a.score >= a.total)) stats.perfect++; });
    window.__lmsStats = stats; window.dispatchEvent(new CustomEvent("lms-stats", { detail: stats }));
    const sc = $("#scList");
    if (sc) { sc.innerHTML = ""; if (!exams.length) sc.append(el("p", { className: "empty" }, "لا توجد مواعيد امتحانات لصفك حتى الآن.")); exams.forEach(x => sc.append(el("article", { className: "card" }, el("h3", {}, x.title), el("p", {}, `من ${fmt(x.startAt)}`), el("p", {}, `إلى ${fmt(x.endAt)}`), el("span", { className: "badge" }, `${x.durationMin} دقيقة`), " ", el("span", { className: "badge" }, ST[x.status])))); }
    const se = $("#stExams"), sa = $("#stAvg");
    if (se) se.textContent = String(done);
    if (sa) sa.textContent = pctN ? Math.round(pctSum / pctN) + "%" : "—";
  }

  async function showDetails(ex, a) {
    const dlg = $("#rsDialog"), box = $("#rsBody"); $("#rsTitle").textContent = `${ex.title} - المحاولة ${a.n}`; box.innerHTML = ""; notice($("#rsNotice"), "");
    dlg.showModal();
    try {
      const snap = await F.getDocs(F.collection(db, "exams", ex.id, "items"));
      const items = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((x, y) => x.order - y.order);
      box.append(el("p", {}, `الدرجة: ${a.score} من ${a.total} - ${a.passed ? "ناجح" : "راسب"}`));
      items.forEach((q, i) => {
        const s = a.perQ ? a.perQ[q.id] : undefined;
        box.append(el("article", { className: "card" }, el("h3", {}, qLabel(q, i)), el("p", { className: "muted" }, `درجتك: ${s === undefined ? "—" : s} من ${q.points}`), a.feedback && a.feedback[q.id] ? el("p", {}, "ملاحظة المعلم: " + a.feedback[q.id]) : ""));
      });
    } catch (e) { notice($("#rsNotice"), errMsg(e)); }
  }
  $("#rsClose").onclick = () => $("#rsDialog").close();

  async function startExam(ex) {
    const n = ex.attempts_list.length + 1, ref = F.doc(db, "exams", ex.id, "attempts", `${user.uid}_${n}`);
    notice($("#sxNotice"), "");
    const resume = async () => {
      const again = await F.getDoc(ref);
      if (!again.exists()) return false;
      await openExam(ex, { id: again.id, ...again.data() });
      return true;
    };
    try {
      // لو المحاولة موجودة بالفعل (مثلًا الطالب خرج ورجع) نكمّلها بدل ما نكتب فوقها
      if (await resume()) return;
      await F.setDoc(ref, { uid: user.uid, studentName: data.fullName || "", n, status: "in_progress", startedAt: F.serverTimestamp(), answers: {}, leaves: 0 });
      const s = await F.getDoc(ref);
      await openExam(ex, { id: s.id, ...s.data() });
    } catch (e) {
      try { if (await resume()) return; } catch (e2) {}
      notice($("#sxNotice"), errMsg(e));
    }
  }

  // امتحان ورقة PDF: الطالب بيقرأ الورقة ويدوس جنب أي سؤال يكتب إجابته في مكانها
  async function openPdfExam(ex, att) {
    const dlg = $("#exDialog"), box = $("#exPdfBox"), timer = $("#exTimer"), note = $("#exNote");
    $("#exTitleD").textContent = ex.title;
    notice(note, "");
    const ref = F.doc(db, "exams", ex.id, "attempts", att.id);
    const code = "KZ-" + String(ex.id || "").slice(-4).toUpperCase() + "-" + (att.n || 1);
    const notes = pdfNotesOf(att);
    let dirty = false, ended = false, dispose = null;
    const deadline = Math.min(msOf(att.startedAt) + ex.durationMin * 60000, msOf(ex.endAt));
    $("#exQs").innerHTML = "";
    box.innerHTML = ""; box.hidden = false;
    box.append(el("p", { className: "pdf-hint" }, "دوس في أي مكان جنب السؤال واكتب إجابتك — الإجابة بتتحفظ لوحدها."));
    const pages = new Map();

    const drawNotes = n => {
      const page = pages.get(n);
      if (!page) return;
      let layer = page.querySelector(".pdf-notes");
      if (!layer) { layer = el("div", { className: "pdf-notes" }); page.append(layer); }
      layer.innerHTML = "";
      notes.filter(x => x.page === n).forEach(nt => {
        const ta = el("textarea", { rows: 2, "aria-label": "إجابة" });
        ta.value = nt.text || "";
        ta.oninput = () => { nt.text = ta.value; dirty = true; };
        const del = el("button", { type: "button", className: "pdf-note-del", "aria-label": "حذف الإجابة" }, "×");
        del.onclick = () => { const k = notes.indexOf(nt); if (k > -1) notes.splice(k, 1); dirty = true; drawNotes(n); };
        const wrap = el("div", { className: "pdf-note" });
        wrap.style.top = (nt.y * 100) + "%";
        if (nt.x > 0.45) wrap.style.right = ((1 - nt.x) * 100) + "%"; else wrap.style.left = (nt.x * 100) + "%";
        wrap.append(ta, del);
        layer.append(wrap);
      });
    };

    dispose = mountPdf(box, ex.pdfUrl, { ...who, code }, {
      keyboard: false,
      errorText: "تعذر عرض ورقة الامتحان. جرّب تحديث الصفحة.",
      onPage: (page, n) => {
        pages.set(n, page);
        page.style.cursor = "crosshair";
        page.addEventListener("click", ev => {
          if (ended) return;
          if (ev.target.closest(".pdf-note")) return;
          const r = page.getBoundingClientRect();
          const x = Math.min(0.95, Math.max(0.02, (ev.clientX - r.left) / r.width));
          const y = Math.min(0.96, Math.max(0.01, (ev.clientY - r.top) / r.height));
          notes.push({ id: "n" + Date.now().toString(36), page: n, x, y, text: "" });
          dirty = true; drawNotes(n);
          const tas = page.querySelectorAll(".pdf-notes .pdf-note textarea");
          if (tas.length) tas[tas.length - 1].focus();
        });
        drawNotes(n);
      }
    });

    async function save() {
      if (ended || !dirty) return;
      dirty = false;
      try { await F.updateDoc(ref, { answers: pdfAnswers(notes), leaves: att.leaves || 0 }); } catch (e) { dirty = true; notice(note, "تعذر حفظ الإجابات: " + errMsg(e)); }
    }
    const auto = setInterval(save, 8000);
    const onVis = () => { if (document.hidden && !ended) save(); };
    document.addEventListener("visibilitychange", onVis);
    function stop() {
      ended = true; clearInterval(auto); clearInterval(tick);
      document.removeEventListener("visibilitychange", onVis);
      if (dispose) { dispose(); dispose = null; }
      box.hidden = true; box.innerHTML = ""; pages.clear();
    }
    async function submit(byTimer) {
      if (ended) return;
      if (!byTimer && !confirm("تسليم ورقة الإجابات؟ مش هتقدر تعدّل بعد كده.")) return;
      $("#exSubmit").disabled = true;
      try {
        await F.updateDoc(ref, { answers: pdfAnswers(notes), leaves: att.leaves || 0, status: "submitted", submittedAt: F.serverTimestamp() });
        stop(); dlg.close();
        notice($("#sxNotice"), byTimer ? "انتهى الوقت وتم تسليم إجاباتك تلقائيًا." : "تم تسليم ورقة الإجابات.", "success");
        loadAll();
      } catch (e) { $("#exSubmit").disabled = false; notice(note, "تعذر التسليم: " + errMsg(e)); }
    }
    const upd = () => {
      const left = Math.max(0, Math.round((deadline - Date.now()) / 1000));
      timer.textContent = `${pad(Math.floor(left / 60))}:${pad(left % 60)}`;
      timer.classList.toggle("is-low", left <= 300);
      if (left <= 0) submit(true);
    };
    const tick = setInterval(upd, 1000);
    upd();
    $("#exSubmit").disabled = false;
    $("#exSubmit").onclick = () => submit(false);
    $("#exLeave").onclick = async () => { await save(); stop(); dlg.close(); loadAll(); };
    dlg.oncancel = e => e.preventDefault();
    dlg.showModal();
  }

  async function openExam(ex, att) {
    // ورقة الـPDF للمدرس بس (معاينة ومراجعة). الطالب بيمتحن بالأسئلة اللي اتفككت، بواجهة سؤال-بسؤال.
    if (ex.kind === "pdf") {
      let hasItems = false;
      try {
        const s0 = await F.getDocs(F.query(F.collection(db, "exams", ex.id, "items"), F.limit(1)));
        hasItems = !s0.empty;
      } catch (e0) { hasItems = false; }
      if (!hasItems) {
        notice($("#sxNotice"), "الامتحان لسه بيتجهّز — المدرس بيفكك ورقة الأسئلة. جرّب تاني بعد شوية.");
        return;
      }
    }
    notice($("#sxNotice"), "");
    let items;
    try {
      const snap = await F.getDocs(F.collection(db, "exams", ex.id, "items"));
      items = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.order - b.order);
    } catch (e) { return notice($("#sxNotice"), errMsg(e)); }
    if (ex.shuffle && ex.kind !== "pdf") items = shuffled(items, att.id);
    const ref = F.doc(db, "exams", ex.id, "attempts", att.id);
    const ans = { ...(att.answers || {}) };
    let leaves = att.leaves || 0, dirty = false, ended = false, saving = null;
    const deadline = Math.min(msOf(att.startedAt) + ex.durationMin * 60000, msOf(ex.endAt));
    const dlg = $("#exDialog"), qbox = $("#exQs"), timer = $("#exTimer"), note = $("#exNote");
    let examDispose = protectNode(qbox, who);
    const pdfBox = $("#exPdfBox");
    if (pdfBox) { pdfBox.hidden = true; pdfBox.innerHTML = ""; }
    $("#exTitleD").textContent = ex.title; qbox.innerHTML = ""; notice(note, "");
    // ===== واجهة سؤال واحد في الشاشة =====
    const LET = ["أ", "ب", "ج", "د", "هـ", "و"];
    const answered = q => ans[q.id] !== undefined && ans[q.id] !== "";
    let idx = 0;

    const progress = el("div", { className: "q-progress" }, el("div", { className: "q-bar" }, el("span", {})), el("span", { className: "q-pct" }, "0%"));
    const answeredLine = el("p", { className: "q-answered" }, "");
    const single = el("div", { className: "q-single" });
    const prevBtn = el("button", { type: "button", className: "btn ghost" }, "السابق");
    const nextBtn = el("button", { type: "button", className: "btn" }, "التالي");
    const nav = el("div", { className: "q-nav" }, prevBtn, nextBtn);
    const jumpGrid = el("div", { className: "q-grid" });
    const jumpWrap = el("div", { className: "q-panel q-panel-flat" }, jumpGrid);
    const prevList = el("div", { className: "q-preview" });
    const prevWrap = el("details", { className: "q-panel" }, el("summary", {}, "المعاينة"), prevList);
    qbox.append(progress, answeredLine, jumpWrap, single, nav, prevWrap);

    function paintCounts() {
      const done = items.filter(answered).length;
      const pct = items.length ? Math.round((done / items.length) * 100) : 0;
      progress.querySelector(".q-bar span").style.width = pct + "%";
      progress.querySelector(".q-pct").textContent = pct + "%";
      answeredLine.textContent = `جاوبت ${done} من ${items.length} سؤال` + (done === items.length && items.length ? " — كله اتجاوب ✅" : "");
      jumpGrid.innerHTML = "";
      items.forEach((q, i) => {
        const b = el("button", { type: "button", className: "qdot" + (i === idx ? " is-now" : "") + (answered(q) ? " is-done" : "") }, String(i + 1));
        b.onclick = () => { idx = i; paint(); };
        jumpGrid.append(b);
      });
      prevList.innerHTML = "";
      items.forEach((q, i) => {
        let txt = "لم يتم اختيار إجابة";
        if (q.type === "essay") txt = answered(q) ? "مكتوب" : "لسه فاضي";
        else if (answered(q)) txt = q.type === "tf" ? (ans[q.id] ? "صح" : "خطأ") : (LET[ans[q.id]] || String(Number(ans[q.id]) + 1));
        const row = el("button", { type: "button", className: "q-prow" + (answered(q) ? " is-done" : "") },
          el("span", {}, "سؤال " + (i + 1)), el("span", { className: "q-pval" }, txt));
        row.onclick = () => { idx = i; paint(); };
        prevList.append(row);
      });
    }

    function paint() {
      const q = items[idx];
      if (!q) return;
      single.innerHTML = "";
      single.append(el("div", { className: "q-head" },
        el("span", { className: "q-count" }, "السؤال " + (idx + 1) + " من " + items.length),
        el("span", { className: "badge" }, QT[q.type] || ""),
        el("span", { className: "badge" }, (q.points || 0) + " درجة")));
      if (q.text) single.append(el("h3", { className: "q-text" }, q.text));
      if (q.type === "mcq") {
        const box = el("div", { className: "q-opts" });
        (q.options || []).forEach((o, k) => {
          const b = el("button", { type: "button", className: "opt" + (ans[q.id] === k ? " is-on" : "") },
            el("span", { className: "opt-l" }, LET[k] || String(k + 1)), el("span", { className: "opt-t" }, o));
          b.onclick = () => { ans[q.id] = k; dirty = true; saveSoon(); paint(); };
          box.append(b);
        });
        single.append(box);
      } else if (q.type === "tf") {
        const box = el("div", { className: "q-opts" });
        [[true, "صح", "✓"], [false, "خطأ", "✕"]].forEach(([v, t, mark]) => {
          const b = el("button", { type: "button", className: "opt" + (ans[q.id] === v ? " is-on" : "") },
            el("span", { className: "opt-l" }, mark), el("span", { className: "opt-t" }, t));
          b.onclick = () => { ans[q.id] = v; dirty = true; saveSoon(); paint(); };
          box.append(b);
        });
        single.append(box);
      } else {
        const t = el("textarea", { rows: 5, className: "q-answer", "aria-label": "إجابة السؤال " + (idx + 1) });
        t.value = typeof ans[q.id] === "string" ? ans[q.id] : "";
        t.oninput = () => { ans[q.id] = t.value; dirty = true; saveSoon(); paintCounts(); };
        single.append(t);
      }
      if (answered(q)) {
        const clear = el("button", { type: "button", className: "btn ghost q-clear" }, "مسح الإجابة");
        clear.onclick = () => { delete ans[q.id]; dirty = true; paint(); };
        single.append(clear);
      }
      prevBtn.disabled = idx === 0;
      nextBtn.disabled = idx === items.length - 1;
      nextBtn.textContent = idx === items.length - 1 ? "آخر سؤال" : "التالي";
      paintCounts();
    }
    prevBtn.onclick = () => { if (idx > 0) { idx--; paint(); } };
    nextBtn.onclick = () => { if (idx < items.length - 1) { idx++; paint(); } };
    paint();

    // تنقل بالكيبورد (كمبيوتر) وبالسحب (موبايل)
    const onKey = e => {
      if (ended) return;
      const tag = (e.target && e.target.tagName) || "";
      if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
      if (e.key === "ArrowLeft" && idx < items.length - 1) { idx++; paint(); }
      else if (e.key === "ArrowRight" && idx > 0) { idx--; paint(); }
    };
    document.addEventListener("keydown", onKey);
    let tsx = 0, tsy = 0;
    const onTS = e => { const t = e.touches[0]; if (t) { tsx = t.clientX; tsy = t.clientY; } };
    const onTE = e => {
      if (ended) return;
      const t = e.changedTouches[0]; if (!t) return;
      const dx = t.clientX - tsx, dy = t.clientY - tsy;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      if (dx < 0 && idx < items.length - 1) { idx++; paint(); }
      else if (dx > 0 && idx > 0) { idx--; paint(); }
    };
    single.addEventListener("touchstart", onTS, { passive: true });
    single.addEventListener("touchend", onTE, { passive: true });

    let saveT = null;
    const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(() => save(false), 1200); };

    async function save() {
      if (ended || !dirty) return;
      dirty = false;
      try { await F.updateDoc(ref, { answers: ans, leaves }); } catch (e) { dirty = true; notice(note, "تعذر حفظ الإجابات تلقائيًا: " + errMsg(e)); }
    }
    const onVis = () => { if (document.hidden && !ended) { leaves++; dirty = true; } };
    document.addEventListener("visibilitychange", onVis);
    const onUnload = e => { if (!ended) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", onUnload);
    const auto = setInterval(save, 10000);
    const stop = () => { ended = true; clearInterval(auto); clearInterval(tick); clearTimeout(saveT); document.removeEventListener("visibilitychange", onVis); document.removeEventListener("keydown", onKey); window.removeEventListener("beforeunload", onUnload); if (examDispose) { examDispose(); examDispose = null; } if (pdfBox) { pdfBox.hidden = true; pdfBox.innerHTML = ""; } };
    async function submit(byTimer) {
      if (ended) return;
      if (!byTimer) {
        const missing = items.filter(q => ans[q.id] === undefined || ans[q.id] === "").length;
        if (!confirm(missing ? `لسه ${missing} سؤال بدون إجابة. تسليم الامتحان؟ لن تستطيع التعديل بعد التسليم.` : "تسليم الامتحان؟ لن تستطيع التعديل بعد التسليم.")) return;
      }
      $("#exSubmit").disabled = true;
      try {
        await F.updateDoc(ref, { answers: ans, leaves, status: "submitted", submittedAt: F.serverTimestamp() });
        stop(); dlg.close();
        notice($("#sxNotice"), byTimer ? "انتهى الوقت وتم تسليم إجاباتك تلقائيًا." : "تم تسليم الامتحان. ستظهر الدرجة بعد التصحيح.", "success");
        loadAll();
      } catch (e) { $("#exSubmit").disabled = false; notice(note, "تعذر التسليم: " + errMsg(e) + " حاول مرة أخرى."); }
    }
    const upd = () => {
      const left = Math.max(0, Math.round((deadline - Date.now()) / 1000));
      timer.textContent = `${pad(Math.floor(left / 60))}:${pad(left % 60)}`;
      timer.classList.toggle("is-low", left <= 300);
      if (left <= 0) submit(true);
    };
    const tick = setInterval(upd, 1000);
    upd();
    $("#exSubmit").disabled = false;
    $("#exSubmit").onclick = () => submit(false);
    $("#exLeave").onclick = async () => { await save(); stop(); dlg.close(); loadAll(); };
    dlg.oncancel = e => e.preventDefault();
    dlg.showModal();
  }

  loadAll();
}

/* ================= الأدمن ================= */
export function initAdminExams(fb, perms, h) {
  const { F, db } = fb, { $, notice, errMsg, fieldError, logActivity, GRADES } = h;
  let loadResExams = null;
  if (perms.exams) { $("#exPanel").hidden = false; bankAndExams(); } else $("#exNoPerm").hidden = false;
  if (perms.exams || perms.results) { $("#resPanel").hidden = false; resultsAdmin(); } else $("#resNoPerm").hidden = false;

  function bankAndExams() {
    let bank = [], exams = [], editingQ = null, editingE = null, locked = false;
    // ---------- بنك الأسئلة ----------
    const qf = $("#bqForm"), qn = $("#bqNotice"), qlist = $("#bqList"), optsBox = $("#bqOpts");
    for (let i = 0; i < 6; i++) {
      optsBox.append(el("div", { className: "optrow" }, el("input", { type: "radio", name: "bq-correct", value: String(i), "aria-label": "الإجابة الصحيحة " + (i + 1) }), el("input", { type: "text", className: "bq-opt", placeholder: "الاختيار " + (i + 1), "aria-label": "الاختيار " + (i + 1) })));
    }
    const syncQ = () => { const t = $("#bq-type").value; $("#bq-mcq-wrap").hidden = t !== "mcq"; $("#bq-tf-wrap").hidden = t !== "tf"; $("#bq-model-wrap").hidden = isAuto(t); };
    $("#bq-type").onchange = syncQ; syncQ();
    const resetQ = () => { editingQ = null; qf.reset(); $("#bqFormTitle").textContent = "إضافة سؤال"; $("#bqCancel").hidden = true; syncQ(); };
    $("#bqCancel").onclick = resetQ;

    async function loadBank() {
      const snap = await F.getDocs(F.collection(db, "questions"));
      bank = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      renderBank(); renderPick();
    }
    function renderBank() {
      const g = $("#bf-grade").value, t = $("#bf-type").value;
      qlist.innerHTML = "";
      const rows = bank.filter(q => (!g || q.grade === g) && (!t || q.type === t));
      if (!rows.length) qlist.append(el("p", { className: "empty" }, "لا توجد أسئلة."));
      rows.forEach(q => {
        const edit = el("button", { type: "button", className: "btn ghost" }, "تعديل"), del = el("button", { type: "button", className: "btn ghost danger" }, "حذف");
        edit.onclick = () => {
          editingQ = q.id; $("#bqFormTitle").textContent = "تعديل سؤال"; $("#bqCancel").hidden = false;
          $("#bq-type").value = q.type; $("#bq-grade").value = q.grade; $("#bq-lesson").value = q.lesson || ""; $("#bq-text").value = q.text; $("#bq-points").value = q.points;
          $$opts().forEach((inp, i) => { inp.value = (q.options && q.options[i]) || ""; });
          $$radios().forEach((r, i) => { r.checked = q.type === "mcq" && q.correct === i; });
          $("#bq-tf").value = q.type === "tf" ? String(q.correct) : "true"; $("#bq-model").value = q.model || "";
          syncQ(); $("#bq-text").focus();
        };
        del.onclick = async () => { if (!confirm("حذف السؤال من البنك؟ الامتحانات الحالية لا تتأثر.")) return; try { await F.deleteDoc(F.doc(db, "questions", q.id)); await logActivity(fb, "حذف سؤال", q.text.slice(0, 40)); loadBank(); } catch (e) { notice(qn, errMsg(e)); } };
        qlist.append(el("article", { className: "card" }, el("h3", {}, q.text), el("span", { className: "badge" }, QT[q.type]), " ", el("span", { className: "badge" }, GRADES[q.grade] || ""), " ", el("span", { className: "badge" }, q.points + " درجة"), q.lesson ? el("span", { className: "badge" }, q.lesson) : "", el("div", { className: "row-actions" }, edit, del)));
      });
    }
    const $$opts = () => Array.from(optsBox.querySelectorAll(".bq-opt")), $$radios = () => Array.from(optsBox.querySelectorAll("input[type=radio]"));
    $("#bf-grade").onchange = renderBank; $("#bf-type").onchange = renderBank;

    qf.onsubmit = async e => {
      e.preventDefault(); notice(qn, "");
      const type = $("#bq-type").value, text = $("#bq-text"), pts = Number($("#bq-points").value);
      if (fieldError(text, text.value.trim() ? "" : "اكتب نص السؤال.") === false) return;
      if (!(pts > 0)) return notice(qn, "اكتب درجة السؤال (رقم أكبر من صفر).");
      const doc = { type, grade: $("#bq-grade").value, lesson: $("#bq-lesson").value.trim(), text: text.value.trim(), points: pts, options: [], correct: null, model: "" };
      if (type === "mcq") {
        const opts = $$opts().map(i => i.value.trim()), idx = $$radios().findIndex(r => r.checked);
        if (opts.filter(Boolean).length < 2) return notice(qn, "اكتب اختيارين على الأقل.");
        if (idx < 0 || !opts[idx]) return notice(qn, "حدد الإجابة الصحيحة بالدائرة بجانب اختيار مكتوب.");
        // نحذف الفراغات مع تعديل رقم الإجابة الصحيحة
        const kept = []; let c = 0; opts.forEach((o, i) => { if (o) { if (i === idx) c = kept.length; kept.push(o); } });
        doc.options = kept; doc.correct = c;
      } else if (type === "tf") doc.correct = $("#bq-tf").value === "true";
      else doc.model = $("#bq-model").value.trim();
      try {
        const old = bank.find(b => b.id === editingQ);
        doc.createdAt = old ? old.createdAt : F.serverTimestamp();
        if (editingQ) await F.setDoc(F.doc(db, "questions", editingQ), doc); else await F.addDoc(F.collection(db, "questions"), doc);
        await logActivity(fb, editingQ ? "تعديل سؤال" : "إضافة سؤال", doc.text.slice(0, 40));
        resetQ(); notice(qn, "تم حفظ السؤال.", "success"); loadBank();
      } catch (err) { notice(qn, errMsg(err)); }
    };

    // ---------- الامتحانات ----------
    const ef = $("#exForm"), en = $("#exAdminNotice"), elist = $("#exAdminList"), pick = $("#exPick");

    // --- امتحان PDF: الملف بيترفع زي ما هو، والطالب يفتحه بصفحات عليها اسمه ورقمه ---
    let pdfUrl = "", pdfName = "", pdfBusy = false;
    const pdfIn = $("#ex-pdf"), pdfState = $("#exPdfState"), pdfProg = $("#exPdfProg"), pdfBar = $("#exPdfBar");
    const PDF_HINT = pdfState ? pdfState.textContent : "";
    const syncKind = () => {
      const isPdf = $("#ex-kind").value === "pdf";
      $("#exPdfWrap").hidden = !isPdf;
      $("#exQWrap").hidden = isPdf || locked;
      $("#exLock").hidden = !(locked && !isPdf);
    };
    $("#ex-kind").onchange = syncKind;
    if (pdfIn) pdfIn.onchange = async () => {
      const f = pdfIn.files && pdfIn.files[0];
      if (!f) return;
      notice(en, "");
      if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") { notice(en, "الملف لازم يكون PDF."); pdfIn.value = ""; return; }
      if (!uploadReady()) { notice(en, uploadErrText(new Error("not-configured"))); pdfIn.value = ""; return; }
      pdfBusy = true; pdfProg.hidden = false; pdfBar.style.width = "0%"; pdfState.textContent = "بيترفع: " + f.name;
      try {
        const out = await uploadToCloudinary(f, p => { pdfBar.style.width = p + "%"; });
        pdfUrl = out.secure_url; pdfName = f.name;
        pdfState.textContent = "تم رفع " + f.name + ".";
        notice(en, "تم رفع ملف الامتحان. بيفكك الأسئلة...", "success");
      } catch (err) { pdfState.textContent = ""; pdfIn.value = ""; notice(en, uploadErrText(err)); }
      finally { pdfBusy = false; pdfProg.hidden = true; }
      if (pdfUrl) await runExtract(f);
    };

    // عرض صفحات الورقة للمدرس (من غير حماية) عشان يكتب الأسئلة اللي في الصفحات المصورة
    function renderPdfPeek(url) {
      const box = $("#exPdfPages"), wrap = $("#exPdfPeek");
      if (!box || !wrap) return;
      box.innerHTML = "";
      if (!url || !pdfPageUrl(url, 1)) { wrap.hidden = true; return; }
      wrap.hidden = false;
      let n = 1, stop = false;
      const add = () => {
        if (stop || n > 40) return;
        const img = el("img", { alt: "صفحة " + n, loading: "lazy", className: "peek-page" });
        img.onerror = () => { stop = true; img.remove(); };
        img.onload = () => { n++; add(); };
        img.src = pdfPageUrl(url, n);
        box.append(img);
      };
      add();
    }

    // رابط سيرفر الاستخراج بالذكاء الاصطناعي (Cloudflare Worker) — بيتحفظ في المتصفح
    const AI_LS = "knouz-extract-url";
    const aiUrlIn = $("#ex-ai-url");
    let cfgAiUrl = "";
    (async () => { try { const m = await import("./firebase-config.js"); cfgAiUrl = String((m.ai && m.ai.url) || "").trim().replace(/\/$/, ""); } catch (e) { cfgAiUrl = ""; } })();
    const getAiUrl = () => {
      if (aiUrlIn && aiUrlIn.value.trim()) return aiUrlIn.value.trim().replace(/\/$/, "");
      try { return (localStorage.getItem(AI_LS) || "").trim().replace(/\/$/, "") || cfgAiUrl; } catch (e) { return cfgAiUrl; }
    };
    if (aiUrlIn) {
      try { aiUrlIn.value = localStorage.getItem(AI_LS) || ""; } catch (e) {}
      aiUrlIn.onchange = () => { try { localStorage.setItem(AI_LS, aiUrlIn.value.trim()); } catch (e) {} };
    }

    // تفكيك الورقة لأسئلة: الأول من نص الـ PDF، ولو الورقة صور بنستخدم السيرفر (Gemini)
    async function runExtract(file) {
      if (!file) { notice(en, "ارفع ملف الـ PDF الأول."); return; }
      notice(en, "");
      pdfState.textContent = "بيفكك الورقة ويقرا الأسئلة...";
      try {
        const mod = await import("./extract.js");
        let out = await mod.extractQuestions(file, p => { pdfState.textContent = "بيفكك الورقة... " + p + "%"; });
        renderPdfPeek(pdfUrl);
        const aiUrl = getAiUrl();
        let usedAi = false;
        if (out.needsAi && aiUrl) {
          pdfState.textContent = "الورقة فيها صفحات صور — بيقراها الذكاء الاصطناعي...";
          try {
            const token = await fb.auth.currentUser?.getIdToken();
            out = await mod.extractWithAi(file, {
              url: aiUrl, token, title: $("#ex-title").value || "",
              onProgress: p => { pdfState.textContent = "بيجهز الصفحات... " + p + "%"; }
            });
            usedAi = true;
          } catch (e2) {
            notice(en, "تعذر الاستخراج بالذكاء الاصطناعي: " + ((e2 && e2.message) || "خطأ") + " — هنجرب نص الورقة.");
          }
        }
        if (!out.questions.length) {
          pdfState.textContent = "مفيش أسئلة اتقروا.";
          notice(en, "الورقة كلها صور (سكانر) مفيهاش نص يتقرا. حط رابط سيرفر الاستخراج في الخانة اللي فوق (أو اكتب الأسئلة بإيدك من «أضف سؤال»).");
          return;
        }
        out.questions.forEach(q => draft.push({ id: newQid(), type: q.type, text: q.text, options: q.options || [], points: q.points || (q.type === "essay" ? 2 : 1), correct: q.type === "tf" ? true : null, model: "" }));
        $("#ex-kind").value = "quiz"; syncKind(); renderDraft();
        const mcq = out.questions.filter(q => q.type === "mcq").length;
        const essay = out.questions.filter(q => q.type === "essay").length;
        pdfState.textContent = "اتقرأ " + out.questions.length + " سؤال (" + mcq + " اختيار من متعدد).";
        notice(en, "تم تحويل الورقة لأسئلة: " + out.questions.length + " سؤال (" + mcq + " اختيار، " + essay + " مقالي)" + (usedAi ? " — بالذكاء الاصطناعي" : "") + ". راجع النص، وعلّم الإجابة الصح لكل سؤال اختيار، وبعدين اضغط «انشر الامتحان».", "success");
        if ($("#ex-save")) { $("#ex-save").textContent = "انشر الامتحان"; $("#ex-save").scrollIntoView({ block: "center", behavior: "smooth" }); }
      } catch (e) {
        pdfState.textContent = "";
        notice(en, "تعذر تفكيك الورقة (" + ((e && e.message) || "خطأ") + "). تقدر تكتب الأسئلة بإيدك.");
      }
    }
    if ($("#ex-pdf-extract")) $("#ex-pdf-extract").onclick = () => runExtract(pdfIn && pdfIn.files && pdfIn.files[0]);

    let draft = [];        // أسئلة الامتحان اللي بيتكتب دلوقتي
    let draftEdit = null;  // فهرس السؤال اللي بيتعدل في المحرر (null = سؤال جديد)
    let lastQ = null;      // آخر سؤال اتضاف، لزرار «سؤال زي اللي فات»

    const newQid = () => "q" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const exOpts = $("#exqOpts");
    for (let i = 0; i < 4; i++) {
      exOpts.append(el("div", { className: "optrow" },
        el("input", { type: "radio", name: "exq-correct", value: String(i), "aria-label": "الإجابة الصح " + (i + 1) }),
        el("input", { type: "text", className: "exq-opt", placeholder: "الاختيار " + (i + 1), "aria-label": "الاختيار " + (i + 1) })));
    }
    const exOptInputs = () => Array.from(exOpts.querySelectorAll(".exq-opt"));
    const exRadios = () => Array.from(exOpts.querySelectorAll("input[type=radio]"));

    const syncComposer = () => {
      const t = $("#exq-type").value;
      $("#exq-mcq-wrap").hidden = t !== "mcq";
      $("#exq-tf-wrap").hidden = t !== "tf";
      $("#exq-model-wrap").hidden = isAuto(t);
    };
    $("#exq-type").onchange = syncComposer;

    function clearComposer() {
      draftEdit = null;
      $("#exq-text").value = ""; $("#exq-model").value = ""; $("#exq-tf").value = "true"; $("#exq-points").value = "1";
      exOptInputs().forEach(i => { i.value = ""; });
      exRadios().forEach(r => { r.checked = false; });
      $("#exqTitle").textContent = "أضف سؤال"; $("#exqCancel").hidden = true;
      notice($("#exqNote"), "");
      syncComposer();
    }
    function fillComposer(q) {
      $("#exq-type").value = q.type; $("#exq-points").value = q.points;
      $("#exq-text").value = q.text || ""; $("#exq-model").value = q.model || "";
      $("#exq-tf").value = q.type === "tf" && q.correct === false ? "false" : "true";
      exOptInputs().forEach((inp, i) => { inp.value = (q.options && q.options[i]) || ""; });
      exRadios().forEach((r, i) => { r.checked = q.type === "mcq" && q.correct === i; });
      syncComposer();
    }
    function readComposer() {
      const type = $("#exq-type").value, text = $("#exq-text").value.trim(), pts = Number($("#exq-points").value);
      if (!text) return "اكتب نص السؤال.";
      if (!(pts > 0)) return "اكتب درجة السؤال (رقم أكبر من صفر).";
      const q = { type, text, points: pts, options: [], correct: null, model: "" };
      if (type === "mcq") {
        const inputs = exOptInputs(), idx = exRadios().findIndex(r => r.checked), kept = [];
        let c = 0;
        inputs.forEach((inp, i) => { const v = inp.value.trim(); if (v) { if (i === idx) c = kept.length; kept.push(v); } });
        if (kept.length < 2) return "اكتب اختيارين على الأقل.";
        if (idx < 0 || !inputs[idx].value.trim()) return "علّم على الإجابة الصح.";
        q.options = kept; q.correct = c;
      } else if (type === "tf") q.correct = $("#exq-tf").value === "true";
      else q.model = $("#exq-model").value.trim();
      return q;
    }
    function renderDraft() {
      const box = $("#exQList");
      box.innerHTML = "";
      $("#exQCount").textContent = String(draft.length);
      $("#exQTotal").textContent = String(draft.reduce((s, q) => s + q.points, 0));
      if (!draft.length) { box.append(el("p", { className: "empty" }, "لسه مفيش أسئلة. اكتب أول سؤال تحت واضغط «أضف السؤال».")); return; }
      draft.forEach((q, i) => {
        const edit = el("button", { type: "button", className: "btn ghost" }, "تعديل");
        const del = el("button", { type: "button", className: "btn ghost danger" }, "حذف");
        const up = el("button", { type: "button", className: "btn ghost", "aria-label": "تحريك لفوق" }, "▲");
        const down = el("button", { type: "button", className: "btn ghost", "aria-label": "تحريك لتحت" }, "▼");
        edit.onclick = () => { draftEdit = i; fillComposer(q); $("#exqTitle").textContent = "تعديل السؤال " + (i + 1); $("#exqCancel").hidden = false; $("#exq-text").focus(); };
        del.onclick = () => { draft.splice(i, 1); if (draftEdit === i) clearComposer(); else if (draftEdit !== null && draftEdit > i) draftEdit--; renderDraft(); };
        up.onclick = () => { if (i === 0) return; [draft[i - 1], draft[i]] = [draft[i], draft[i - 1]]; if (draftEdit === i) draftEdit = i - 1; else if (draftEdit === i - 1) draftEdit = i; renderDraft(); };
        down.onclick = () => { if (i === draft.length - 1) return; [draft[i + 1], draft[i]] = [draft[i], draft[i + 1]]; if (draftEdit === i) draftEdit = i + 1; else if (draftEdit === i + 1) draftEdit = i; renderDraft(); };
        const kids = [el("h3", {}, qLabel(q, i)), el("span", { className: "badge" }, QT[q.type] || ""), " ", el("span", { className: "badge" }, q.points + " درجة")];
        if (q.type === "mcq" && q.options.length) {
          kids.push(el("p", { className: "muted" }, "الاختيارات: " + q.options.join(" / ")));
          const sel = el("select", { "aria-label": "الإجابة الصح للسؤال " + (i + 1) });
          sel.append(el("option", { value: "" }, "الإجابة الصح: بدون تصحيح تلقائي"));
          q.options.forEach((o, k) => sel.append(el("option", { value: String(k), selected: q.correct === k }, o)));
          sel.onchange = () => { q.correct = sel.value === "" ? null : Number(sel.value); };
          kids.push(el("div", { className: "field" }, sel));
        }
        if (q.type === "tf") kids.push(el("p", { className: "muted" }, "الإجابة الصح: " + (q.correct ? "صح" : "خطأ")));
        if (!isAuto(q.type) && q.model) kids.push(el("p", { className: "muted" }, "النموذج: " + q.model));
        kids.push(el("div", { className: "row-actions" }, up, down, edit, del));
        box.append(el("article", { className: "card" }, ...kids));
      });
    }
    $("#exqAdd").onclick = () => {
      const q = readComposer();
      if (typeof q === "string") return notice($("#exqNote"), q);
      if (draftEdit === null) { q.id = newQid(); draft.push(q); }
      else { q.id = draft[draftEdit].id; draft[draftEdit] = q; }
      lastQ = { ...q };
      clearComposer(); renderDraft();
      notice($("#exqNote"), "تم إضافة السؤال.", "success");
      $("#exq-text").focus();
    };
    $("#exqCancel").onclick = clearComposer;
    $("#exqDup").onclick = () => {
      if (!lastQ) return notice($("#exqNote"), "لسه مفيش سؤال سابق. اكتب السؤال الأول الأول.");
      fillComposer(lastQ);
      $("#exq-text").value = "";
      draftEdit = null; $("#exqTitle").textContent = "أضف سؤال"; $("#exqCancel").hidden = true;
      notice($("#exqNote"), "نفس نوع ودرجة السؤال اللي فات. اكتب النص الجديد.", "success");
      $("#exq-text").focus();
    };

    function renderPick(selected) {
      const keep = selected || new Set(Array.from(pick.querySelectorAll("input:checked")).map(i => i.value));
      pick.innerHTML = "";
      const g = $("#ex-grade").value, rows = bank.filter(q => q.grade === g);
      if (!rows.length) pick.append(el("p", { className: "empty" }, "مفيش أسئلة في البنك لهذا الصف. تقدر تكتب الأسئلة على طول فوق."));
      rows.forEach(q => pick.append(el("label", { className: "check" }, el("input", { type: "checkbox", value: q.id, checked: keep.has(q.id) }), ` ${q.text.slice(0, 80)} (${QT[q.type]} - ${q.points})`)));
    }
    $("#ex-grade").onchange = () => renderPick(new Set());
    const fromBank = q => ({ id: q.id, type: q.type, text: q.text, points: q.points, options: (q.options || []).slice(), correct: isAuto(q.type) ? q.correct : null, model: q.model || "" });
    $("#exPickAdd").onclick = () => {
      const ids = new Set(Array.from(pick.querySelectorAll("input:checked")).map(i => i.value));
      const rows = bank.filter(q => ids.has(q.id));
      if (!rows.length) return notice(en, "علّم على سؤال واحد على الأقل من البنك.");
      const have = new Set(draft.map(q => q.id));
      rows.forEach(q => { if (!have.has(q.id)) draft.push(fromBank(q)); });
      renderPick(new Set()); renderDraft();
      notice(en, `تم إضافة ${rows.length} سؤال من البنك.`, "success");
    };
    $("#exPickRandom").onclick = () => {
      const g = $("#ex-grade").value, n = parseInt($("#ex-rcount").value, 10);
      const pool = bank.filter(q => q.grade === g && !draft.some(d => d.id === q.id));
      if (!(n >= 1)) return notice(en, "اكتب عدد الأسئلة العشوائية.");
      if (!pool.length) return notice(en, "مفيش أسئلة كفاية في البنك لهذا الصف.");
      shuffled(pool, String(Math.random())).slice(0, n).forEach(q => draft.push(fromBank(q)));
      renderDraft();
      notice(en, `تم إضافة ${Math.min(n, pool.length)} سؤال عشوائي.`, "success");
    };

    const resetE = () => {
      editingE = null; locked = false; ef.reset();
      draft = []; draftEdit = null; lastQ = null; clearComposer();
      pdfUrl = ""; pdfName = ""; pdfBusy = false;
      if (pdfIn) pdfIn.value = "";
      if (pdfState) pdfState.textContent = PDF_HINT;
      if ($("#ex-total")) $("#ex-total").value = "";
      $("#ex-kind").value = "quiz"; $("#ex-kind").disabled = false;
      // افتراضيًا: يبدأ دلوقتي، ويقفل بعد 30 يوم، ومنشور — عشان الإنشاء يبقى عنوان + أسئلة + حفظ
      $("#ex-start").value = toLocalInput(new Date());
      $("#ex-end").value = toLocalInput(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));
      $("#ex-status").value = "published"; $("#ex-showres").checked = true;
      $("#exFormTitle").textContent = "امتحان جديد"; $("#exCancel").hidden = true;
      syncKind();
      renderPick(new Set()); renderDraft();
    };
    $("#exCancel").onclick = resetE;

    async function loadExams() {
      const snap = await F.getDocs(F.collection(db, "exams"));
      exams = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => msOf(b.startAt) - msOf(a.startAt));
      elist.innerHTML = "";
      if (!exams.length) elist.append(el("p", { className: "empty" }, "لا توجد امتحانات بعد."));
      exams.forEach(ex => {
        const edit = el("button", { type: "button", className: "btn ghost" }, "تعديل");
        const setSt = (st, label) => { const b = el("button", { type: "button", className: "btn ghost" }, label); b.onclick = async () => { try { await F.updateDoc(F.doc(db, "exams", ex.id), { status: st }); await logActivity(fb, "تغيير حالة امتحان إلى " + ST[st], ex.title); loadExams(); } catch (e) { notice(en, errMsg(e)); } }; return b; };
        const del = el("button", { type: "button", className: "btn ghost danger" }, "حذف");
        edit.onclick = () => editExam(ex);
        del.onclick = async () => {
          if (!confirm("حذف الامتحان وكل محاولات الطلاب فيه نهائيًا؟")) return;
          try {
            const batch = F.writeBatch(db);
            for (const sub of ["items", "attempts"]) (await F.getDocs(F.collection(db, "exams", ex.id, sub))).forEach(d => batch.delete(d.ref));
            batch.delete(F.doc(db, "examKeys", ex.id)); batch.delete(F.doc(db, "exams", ex.id));
            await batch.commit(); await logActivity(fb, "حذف امتحان", ex.title); loadExams(); loadResExams && loadResExams();
          } catch (e) { notice(en, errMsg(e)); }
        };
        const acts = el("div", { className: "row-actions" }, edit);
        if (ex.status !== "published") acts.append(setSt("published", "نشر")); if (ex.status === "published") acts.append(setSt("draft", "إخفاء"), setSt("closed", "إغلاق")); if (ex.status === "closed") acts.append(setSt("draft", "إخفاء")); acts.append(del);
        elist.append(el("article", { className: "card" }, el("h3", {}, ex.title), el("span", { className: "badge" }, ST[ex.status]), " ", el("span", { className: "badge" }, GRADES[ex.grade] || ""), " ", ...(ex.kind === "pdf" ? [el("span", { className: "badge" }, "ورقة PDF"), " "] : []), el("span", { className: "badge" }, `${ex.qCount} سؤال`), " ", el("span", { className: "badge" }, `${ex.total} درجة`), " ", el("span", { className: "badge" }, `${ex.durationMin} دقيقة`), " ", el("span", { className: "badge" }, `${ex.attempts} محاولة`), " ", el("span", { className: "badge" }, ex.showResults === false ? "الدرجة مخفية" : "الدرجة ظاهرة"), el("p", { className: "muted" }, `من ${fmt(ex.startAt)} إلى ${fmt(ex.endAt)}`), acts));
      });
    }
    async function editExam(ex) {
      editingE = ex.id; $("#exFormTitle").textContent = "تعديل امتحان"; $("#exCancel").hidden = false;
      $("#ex-title").value = ex.title; $("#ex-desc").value = ex.description || ""; $("#ex-grade").value = ex.grade;
      $("#ex-start").value = toLocalInput(ex.startAt.toDate()); $("#ex-end").value = toLocalInput(ex.endAt.toDate());
      $("#ex-dur").value = ex.durationMin; $("#ex-att").value = ex.attempts; $("#ex-pass").value = ex.passPercent;
      $("#ex-shuffle").checked = !!ex.shuffle; $("#ex-showres").checked = ex.showResults !== false; $("#ex-status").value = ex.status;
      $("#ex-kind").value = ex.kind === "pdf" ? "pdf" : "quiz";
      pdfUrl = ex.pdfUrl || ""; pdfName = ex.pdfName || ""; pdfBusy = false;
      if (pdfIn) pdfIn.value = "";
      if (pdfState) pdfState.textContent = pdfUrl ? ("الملف الحالي: " + (pdfName || "PDF") + " — لو رفعت ملف جديد هيستبدله.") : PDF_HINT;
      renderPdfPeek(pdfUrl);
      if ($("#ex-total")) $("#ex-total").value = ex.kind === "pdf" && ex.total ? String(ex.total) : "";
      draft = []; draftEdit = null; lastQ = null; clearComposer();
      try {
        const has = await F.getDocs(F.query(F.collection(db, "exams", ex.id, "attempts"), F.limit(1)));
        locked = !has.empty;
        if (!locked) {
          const [items, ks] = await Promise.all([F.getDocs(F.collection(db, "exams", ex.id, "items")), F.getDoc(F.doc(db, "examKeys", ex.id))]);
          const keys = ks.exists() ? (ks.data().keys || {}) : {};
          const rows = items.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.order - b.order);
          draft = ex.kind === "pdf" ? [] : rows.map(q => ({ id: q.id, type: q.type, text: q.text, points: q.points, options: q.options || [], correct: keys[q.id] ? keys[q.id].correct : null, model: keys[q.id] ? (keys[q.id].model || "") : "" }));
        }
      } catch (e) { notice(en, errMsg(e)); }
      renderPick(new Set(draft.map(q => q.id)));
      renderDraft();
      $("#ex-kind").disabled = locked;
      syncKind();
      $("#ex-title").focus();
    }

    ef.onsubmit = async e => {
      e.preventDefault(); notice(en, "");
      const title = $("#ex-title"), g = $("#ex-grade").value;
      const start = new Date($("#ex-start").value), end = new Date($("#ex-end").value);
      const dur = parseInt($("#ex-dur").value, 10), att = parseInt($("#ex-att").value, 10), pass = Number($("#ex-pass").value);
      if (!title.value.trim()) return fieldError(title, "اكتب عنوان الامتحان.");
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return notice(en, "حدد وقت الفتح ووقت القفل (القفل لازم يكون بعد الفتح).");
      if (!(dur >= 1 && dur <= 600)) return notice(en, "مدة الامتحان بالدقائق (من 1 إلى 600).");
      if (!(att >= 1 && att <= 20)) return notice(en, "عدد المحاولات من 1 إلى 20.");
      if (!(pass >= 0 && pass <= 100)) return notice(en, "درجة النجاح نسبة مئوية من 0 إلى 100.");
      const kind = $("#ex-kind").value === "pdf" ? "pdf" : "quiz";
      if (kind === "pdf") {
        if (pdfBusy) return notice(en, "استنى رفع الملف يخلص.");
        if (!pdfUrl) return notice(en, "ارفع ملف الامتحان (PDF) الأول.");
      }
      const noQuestions = locked;
      const chosen = noQuestions ? [] : draft.slice();
      if (!noQuestions && !chosen.length) return notice(en, kind === "pdf" ? "الورقة لسه ما اتحولتش لأسئلة. استنى الاستخراج يخلص أو اضغط «حوّل الورقة لأسئلة تاني»." : "أضف سؤالًا واحدًا على الأقل.");
      try {
        const id = editingE || F.doc(F.collection(db, "exams")).id, old = exams.find(x => x.id === editingE);
        const meta = { title: title.value.trim(), description: $("#ex-desc").value.trim(), grade: g, kind, ...(pdfUrl ? { pdfUrl, pdfName: pdfName || "" } : {}), startAt: F.Timestamp.fromDate(start), endAt: F.Timestamp.fromDate(end), durationMin: dur, attempts: att, passPercent: pass, shuffle: $("#ex-shuffle").checked, showResults: $("#ex-showres").checked, status: $("#ex-status").value, createdAt: old ? old.createdAt : F.serverTimestamp() };
        const batch = F.writeBatch(db);
        if (kind === "pdf") Object.assign(meta, { pdfUrl, pdfName: pdfName || "" });
        if (locked) { Object.assign(meta, { qCount: old.qCount, total: old.total }); batch.set(F.doc(db, "exams", id), meta); }
        else {
          meta.qCount = chosen.length; meta.total = chosen.reduce((s, q) => s + q.points, 0);
          batch.set(F.doc(db, "exams", id), meta);
          if (editingE) (await F.getDocs(F.collection(db, "exams", id, "items"))).forEach(d => batch.delete(d.ref));
          const keys = {};
          chosen.forEach((q, i) => {
            batch.set(F.doc(db, "exams", id, "items", q.id), { type: q.type, text: q.text, options: q.options || [], points: q.points, order: i });
            keys[q.id] = { type: q.type, points: q.points, correct: isAuto(q.type) ? q.correct : null, model: q.model || "" };
          });
          batch.set(F.doc(db, "examKeys", id), { keys });
        }
        await batch.commit();
        await logActivity(fb, editingE ? "تعديل امتحان" : "إنشاء امتحان", meta.title);
        // إشعار الطلبة أول ما الامتحان ينشر (مرة واحدة، مش مع كل تعديل)
        if (meta.status === "published" && !(old && old.status === "published")) {
          await h.notifyStudents(fb, { title: "امتحان جديد: " + meta.title, body: `${meta.qCount} سؤال - ${meta.durationMin} دقيقة - الصف: ${GRADES[meta.grade] || ""}`, target: meta.grade, kind: "exam", refId: id });
        }
        resetE(); notice(en, "تم حفظ الامتحان.", "success"); loadExams(); loadResExams && loadResExams();
      } catch (err) { notice(en, errMsg(err)); }
    };

    resetE();
    loadBank().then(loadExams).catch(e => notice(qn, errMsg(e)));
  }

  // ---------- النتائج والتصحيح ----------
  function resultsAdmin() {
    const sel = $("#rs-exam"), rn = $("#rsAdminNotice"), tbl = $("#rsTable"), sum = $("#rsSummary");
    let ctx = null;
    loadResExams = async () => {
      const snap = await F.getDocs(F.collection(db, "exams"));
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => msOf(b.startAt) - msOf(a.startAt));
      sel.innerHTML = ""; sel.append(el("option", { value: "" }, "اختر امتحانًا"));
      list.forEach(x => sel.append(el("option", { value: x.id }, `${x.title} - ${GRADES[x.grade] || ""}`)));
      ctx = { list };
    };
    loadResExams().catch(e => notice(rn, errMsg(e)));
    sel.onchange = () => loadAttempts(false);
    $("#rsRecalc").onclick = () => loadAttempts(true);

    // امتحان ورقة PDF: المحاولات بتتصحح يدوي بعد ما تتفتح إجابات الطالب على الورقة
    async function pdfAttempts(ex) {
      tbl.innerHTML = ""; sum.textContent = ""; notice(rn, "");
      try {
        const as = await F.getDocs(F.collection(db, "exams", ex.id, "attempts"));
        const atts = as.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.studentName || "").localeCompare(b.studentName || "", "ar") || a.n - b.n);
        if (!atts.length) { tbl.append(el("p", { className: "empty" }, "لا توجد محاولات بعد.")); return; }
        const gr = atts.filter(a => a.graded);
        sum.textContent = `عدد المحاولات: ${atts.length} | تم تصحيحها: ${gr.length} | متوسط النسبة: ${gr.length && ex.total ? Math.round(gr.reduce((s, a) => s + (a.score || 0), 0) / gr.length / ex.total * 100) + "%" : "—"}`;
        atts.forEach(a => {
          const done = a.status === "submitted" || finished(a, ex);
          const b = el("button", { type: "button", className: "btn ghost" }, done ? "مراجعة وتصحيح" : "لسه بيحل");
          b.disabled = !done; b.onclick = () => reviewPdf(ex, a);
          tbl.append(el("article", { className: "card" },
            el("h3", {}, `${a.studentName || "طالب"} - المحاولة ${a.n}`),
            el("p", {}, a.graded ? `${a.score} من ${a.total || ex.total || "—"} ${a.passed ? "ناجح" : "راسب"}` : done ? "تم التسليم، في انتظار التصحيح" : "جارية"),
            el("p", { className: "muted" }, `عدد الإجابات المكتوبة: ${pdfNotesOf(a).length}${a.submittedAt ? " | التسليم: " + fmt(a.submittedAt) : ""}`), b));
        });
      } catch (e) { notice(rn, errMsg(e)); }
    }

    function reviewPdf(ex, att) {
      const dlg = $("#rvDialog"), box = $("#rvBody"), note = $("#rvNotice");
      $("#rvTitle").textContent = `${att.studentName || "طالب"} - المحاولة ${att.n}`;
      box.innerHTML = ""; notice(note, "");
      const viewer = el("div", { className: "pdf-viewer" });
      box.append(el("p", { className: "muted" }, "إجابات الطالب ظاهرة في مكانها على الورقة."), viewer);
      const notes = pdfNotesOf(att);
      mountPdf(viewer, ex.pdfUrl, {}, {
        protect: false,
        keyboard: false,
        onPage: (page, n) => {
          const layer = el("div", { className: "pdf-notes" }); page.append(layer);
          notes.filter(x => x.page === n).forEach(x => {
            const nb = el("div", { className: "pdf-note" });
            nb.style.top = (x.y * 100) + "%";
            if (x.x > 0.45) nb.style.right = ((1 - x.x) * 100) + "%"; else nb.style.left = (x.x * 100) + "%";
            nb.append(el("div", { style: "white-space:pre-wrap;font-size:.9rem;line-height:1.5;padding:.15rem" }, x.text || "—"));
            layer.append(nb);
          });
        }
      });
      const total = ex.total || att.total || 0;
      const score = el("input", { type: "number", min: "0", step: "0.5", value: att.score != null ? String(att.score) : "", dir: "ltr", id: "rv-score" });
      box.append(el("div", { className: "field" }, el("label", { htmlFor: "rv-score" }, `الدرجة من ${total || "—"}`), score));
      $("#rvSave").onclick = async () => {
        const v = Number(score.value);
        if (score.value === "" || !(v >= 0)) return notice(note, "اكتب درجة صحيحة.");
        if (total && v > total) return notice(note, `الدرجة أكبر من ${total}.`);
        try {
          await F.updateDoc(F.doc(db, "exams", ex.id, "attempts", att.id), {
            score: v, total, graded: true, status: "submitted",
            passed: total > 0 ? (v / total) * 100 >= (ex.passPercent || 0) : false,
            gradedAt: F.serverTimestamp()
          });
          await logActivity(fb, "تصحيح محاولة PDF", `${att.studentName || ""} | ${ex.title}`);
          dlg.close(); await loadAttempts(false); notice(rn, "تم حفظ التصحيح.", "success");
        } catch (e) { notice(note, errMsg(e)); }
      };
      $("#rvClose").onclick = () => dlg.close();
      dlg.showModal();
    }

    async function loadAttempts(force) {
      tbl.innerHTML = ""; sum.textContent = ""; notice(rn, "");
      const ex = ctx && ctx.list.find(x => x.id === sel.value); if (!ex) return;
      if (ex.kind === "pdf" && !(ex.qCount > 0)) return pdfAttempts(ex);
      try {
        const [as, ks, is] = await Promise.all([F.getDocs(F.collection(db, "exams", ex.id, "attempts")), F.getDoc(F.doc(db, "examKeys", ex.id)), F.getDocs(F.collection(db, "exams", ex.id, "items"))]);
        const keys = ks.exists() ? ks.data().keys : {};
        const items = is.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.order - b.order);
        let atts = as.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.studentName || "").localeCompare(b.studentName || "", "ar") || a.n - b.n);
        // تصحيح تلقائي للمحاولات المنتهية غير المصححة
        for (const a of atts) {
          if (finished(a, ex) && (force || !a.autoGraded)) {
            const g = gradeAttempt(ex, keys, a, F.serverTimestamp());
            await F.updateDoc(F.doc(db, "exams", ex.id, "attempts", a.id), g);
            Object.assign(a, g, { gradedAt: null });
          }
        }
        await syncBoard(ex, atts);
        if (!atts.length) { tbl.append(el("p", { className: "empty" }, "لا توجد محاولات بعد.")); return; }
        const gr = atts.filter(a => a.graded);
        sum.textContent = `عدد المحاولات: ${atts.length} | تم تصحيحها: ${gr.length} | متوسط النسبة: ${gr.length ? Math.round(gr.reduce((s, a) => s + (a.total ? a.score / a.total * 100 : 0), 0) / gr.length) + "%" : "—"} | الناجحون: ${gr.filter(a => a.passed).length}`;
        atts.forEach(a => {
          const status = !finished(a, ex) ? "جارية" : a.graded ? `${a.score}/${a.total} ${a.passed ? "ناجح" : "راسب"}` : `بانتظار التصحيح اليدوي (${a.pending ?? "؟"})`;
          const b = el("button", { type: "button", className: "btn ghost" }, "مراجعة وتصحيح");
          b.disabled = !finished(a, ex); b.onclick = () => review(ex, items, keys, a);
          tbl.append(el("article", { className: "card" }, el("h3", {}, `${a.studentName || "طالب"} - المحاولة ${a.n}`), el("p", {}, status), el("p", { className: "muted" }, `مرات الخروج من الصفحة: ${a.leaves || 0}${a.submittedAt ? " | التسليم: " + fmt(a.submittedAt) : ""}`), b));
        });
      } catch (e) { notice(rn, errMsg(e)); }
    }

    // ملخص الترتيب: أفضل محاولة مصححة لكل طالب (يقرأه طلاب نفس الصف)
    async function syncBoard(ex, atts) {
      let showNames = false;
      try { const r = await F.getDoc(F.doc(db, "settings", "ranking")); showNames = r.exists() && !!r.data().showNames; } catch {}
      const best = {};
      atts.filter(a => a.graded && a.total > 0).forEach(a => { const p = a.score / a.total * 100; if (!best[a.uid] || p > best[a.uid].p) best[a.uid] = { p, a }; });
      for (const [uid, { p, a }] of Object.entries(best)) {
        await F.setDoc(F.doc(db, "leaderboard", `${ex.id}_${uid}`), { examId: ex.id, uid, grade: ex.grade, name: showNames ? (a.studentName || "") : "", score: a.score, total: a.total, percent: p, updatedAt: F.serverTimestamp() });
      }
    }

    function review(ex, items, keys, a) {
      const dlg = $("#rvDialog"), box = $("#rvBody"), note = $("#rvNotice"); notice(note, "");
      $("#rvTitle").textContent = `${a.studentName || "طالب"} - المحاولة ${a.n}`; box.innerHTML = "";
      const inputs = {}, fbs = {};
      items.forEach((q, i) => {
        const k = keys[q.id] || {}, ans = a.answers ? a.answers[q.id] : undefined;
        let shown = "لم يجب";
        if (ans !== undefined && ans !== "") shown = q.type === "mcq" ? (q.options[ans] ?? "؟") : q.type === "tf" ? (ans ? "صح" : "خطأ") : String(ans);
        let right = q.type === "mcq" ? q.options[k.correct] : q.type === "tf" ? (k.correct ? "صح" : "خطأ") : (k.model || "لا توجد إجابة نموذجية");
        const card = el("article", { className: "card" }, el("h3", {}, qLabel(q, i)), el("p", { className: "muted" }, `${QT[q.type]} - ${q.points} درجة`), el("p", { style: "white-space:pre-wrap" }, "إجابة الطالب: " + shown), el("p", { style: "white-space:pre-wrap" }, "الإجابة الصحيحة / النموذجية: " + right));
        if (isAuto(q.type) && k.correct !== null && k.correct !== undefined) card.append(el("p", { className: "muted" }, `الدرجة التلقائية: ${a.perQ && a.perQ[q.id] !== undefined ? a.perQ[q.id] : "—"}`));
        else {
          const cur = a.manual && a.manual[q.id] !== undefined ? a.manual[q.id] : "";
          const inp = el("input", { type: "number", min: 0, max: q.points, step: "0.5", value: cur, dir: "ltr", id: "rv_" + q.id, "aria-label": "درجة السؤال " + (i + 1) });
          const f = el("input", { type: "text", value: (a.feedback && a.feedback[q.id]) || "", id: "rvf_" + q.id, placeholder: "ملاحظة للطالب (اختياري)", "aria-label": "ملاحظة السؤال " + (i + 1) });
          inputs[q.id] = [inp, q.points]; fbs[q.id] = f;
          card.append(el("div", { className: "field" }, el("label", { htmlFor: "rv_" + q.id }, `الدرجة من ${q.points}`), inp), el("div", { className: "field" }, f));
        }
        box.append(card);
      });
      $("#rvSave").onclick = async () => {
        const manual = {}, feedback = {};
        for (const [qid, [inp, max]] of Object.entries(inputs)) {
          if (inp.value === "") continue;
          const v = Number(inp.value); if (!(v >= 0 && v <= max)) return notice(note, `الدرجة لازم تكون بين 0 و ${max}.`);
          manual[qid] = v; if (fbs[qid].value.trim()) feedback[qid] = fbs[qid].value.trim();
        }
        try {
          const upd = { ...a, manual, feedback }, g = gradeAttempt(ex, keys, upd, F.serverTimestamp());
          await F.updateDoc(F.doc(db, "exams", ex.id, "attempts", a.id), { manual, feedback, ...g });
          await logActivity(fb, "تصحيح محاولة", `${a.studentName || ""} | ${ex.title}`);
          dlg.close(); await loadAttempts(false); notice(rn, "تم حفظ التصحيح.", "success");
        } catch (e) { notice(note, errMsg(e)); }
      };
      $("#rvClose").onclick = () => dlg.close();
      dlg.showModal();
    }
  }
}
