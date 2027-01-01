// قسم المنشورات: المدرس ينشر صور + نص، والطلاب يتصفحوا ويعملوا لايك ويكتبوا تعليقات.
// البيانات: posts/{id} + posts/{id}/comments/{cid} + posts/{id}/likes/{uid}
// (مجموعات جديدة — محتاجة بلوك الـrules المرفق، وباقي المنصة زي ما هي.)

import { uploadToCloudinary, uploadReady, uploadErrText, UPLOAD } from "./extras.js";

const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };
const safeUrl = u => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : ""; } catch { return ""; } };
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const mb = n => { const b = Number(n) || 0; return b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + " كيلو" : (Math.round(b / (1024 * 1024) * 10) / 10) + " ميجا"; };
const MAX_IMAGES = 5;

function imgUrl(u, w) {
  const s = safeUrl(u || "").split("?")[0];
  if (!s) return "";
  return s.indexOf("/image/upload/") > -1 ? s.replace("/image/upload/", "/image/upload/w_" + (w || 900) + ",q_auto,f_auto/") : s;
}
function when(ts) {
  if (!ts || !ts.toDate) return "";
  const d = ts.toDate(), now = Date.now(), diff = Math.floor((now - d.getTime()) / 1000);
  if (diff < 60) return "الآن";
  if (diff < 3600) return "قبل " + Math.floor(diff / 60) + " دقيقة";
  if (diff < 86400) return "قبل " + Math.floor(diff / 3600) + " ساعة";
  if (diff < 86400 * 7) return "قبل " + Math.floor(diff / 86400) + " يوم";
  return d.toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" });
}
const PAGE = 8;

/* ================= الطالب ================= */
export function initStudentPosts(fb, user, data, h) {
  const { F, db } = fb, { $, notice, errMsg } = h;
  const list = $("#postList");
  if (!list) return;
  let posts = [], cursor = null, done = false, busy = false;

  async function counts(pid) {
    let likes = 0, comments = 0, mine = false;
    try { likes = (await F.getCountFromServer(F.query(F.collection(db, "posts", pid, "likes")))).data().count; } catch (e) {}
    try { comments = (await F.getCountFromServer(F.query(F.collection(db, "posts", pid, "comments")))).data().count; } catch (e) {}
    try { const s = await F.getDoc(F.doc(db, "posts", pid, "likes", user.uid)); mine = s.exists(); } catch (e) {}
    return { likes, comments, mine };
  }

  // الطالب يشوف بس المنشور اللي لصفه أو اللي لكل الصفوف — والمنشور القديم اللي مالهوش صف يبقى لكل الصفوف
  const forMe = p => { const g = p.grade; return !g || g === "all" || g === data.grade; };

  async function load(more) {
    if (busy) return;
    busy = true;
    try {
      let first = !more;
      // لو الصفحة كلها منشورات لصفوف تانية، بنكمل نجيب اللي بعدها بدل ما القايمة تطلع فاضية
      for (let pass = 0; pass < 5; pass++) {
        const q = first || !cursor
          ? F.query(F.collection(db, "posts"), F.orderBy("createdAt", "desc"), F.limit(PAGE))
          : F.query(F.collection(db, "posts"), F.orderBy("createdAt", "desc"), F.startAfter(cursor), F.limit(PAGE));
        const snap = await F.getDocs(q);
        const rows = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
        if (rows.length < PAGE) done = true;
        if (rows.length) cursor = snap.docs[snap.docs.length - 1];
        posts = first ? rows : posts.concat(rows);
        first = false;
        if (done || posts.filter(forMe).length >= 4) break;
      }
      render();
    } catch (e) {
      list.innerHTML = "";
      list.append(el("p", { className: "notice error" }, errMsg(e)));
    } finally { busy = false; }
  }

  function render() {
    list.innerHTML = "";
    const mine = posts.filter(forMe);
    if (!mine.length) { list.append(el("p", { className: "empty" }, "لا توجد منشورات حتى الآن.")); return; }
    mine.forEach(p => list.append(card(p)));
    if (!done) {
      const more = el("button", { type: "button", className: "btn ghost" }, "شوف منشورات أقدم");
      more.onclick = () => load(true);
      list.append(el("div", { className: "row-actions" }, more));
    }
  }

  function card(p) {
    const imgs = Array.isArray(p.images) ? p.images.filter(Boolean) : [];
    const box = el("div", { className: "post-images n" + Math.min(imgs.length, 3) });
    imgs.slice(0, MAX_IMAGES).forEach((u, i) => {
      const a = el("a", { href: imgUrl(u, 1400), target: "_blank", rel: "noopener noreferrer", className: "post-img" });
      a.append(el("img", { src: imgUrl(u, 900), alt: "صورة " + (i + 1), loading: "lazy", decoding: "async" }));
      box.append(a);
    });

    const likeBtn = el("button", { type: "button", className: "post-act" }, "♥ إعجاب");
    const cmtBtn = el("button", { type: "button", className: "post-act" }, "التعليقات");
    const cwrap = el("div", { className: "post-comments" });
    cwrap.hidden = true;

    const art = el("article", { className: "card post-card" },
      el("header", { className: "post-head" },
        el("span", { className: "post-ava" }, "ك"),
        el("div", {}, el("strong", {}, "كنوز اللغة العربية"), el("div", { className: "muted post-time" }, when(p.createdAt)))),
      p.text ? el("p", { className: "post-text" }, p.text) : "",
      imgs.length ? box : "",
      el("div", { className: "post-actions" }, likeBtn, cmtBtn),
      cwrap);

    const setLike = (n, on) => { likeBtn.textContent = "♥ إعجاب" + (n ? " · " + n : ""); likeBtn.classList.toggle("is-on", on); };
    const setCmt = n => { cmtBtn.textContent = "التعليقات" + (n ? " · " + n : ""); };

    likeBtn.onclick = async () => {
      likeBtn.disabled = true;
      const on = likeBtn.classList.contains("is-on");
      try {
        if (on) await F.deleteDoc(F.doc(db, "posts", p.id, "likes", user.uid));
        else await F.setDoc(F.doc(db, "posts", p.id, "likes", user.uid), { at: F.serverTimestamp() });
        const c = await counts(p.id);
        setLike(c.likes, c.mine);
      } catch (e) { notice($("#postNotice"), errMsg(e)); }
      likeBtn.disabled = false;
    };

    let loaded = false;
    cmtBtn.onclick = async () => {
      cwrap.hidden = !cwrap.hidden;
      if (!cwrap.hidden && !loaded) { loaded = true; await loadComments(p, cwrap, user, fb, h, setCmt, data.fullName || ""); }
    };

    counts(p.id).then(c => { setLike(c.likes, c.mine); setCmt(c.comments); }).catch(() => {});
    return art;
  }

  load(false);
  return { reload: () => { cursor = null; done = false; load(false); } };
}

async function loadComments(p, wrap, user, fb, h, setCmt, name) {
  const { F, db } = fb, { errMsg } = h;
  wrap.innerHTML = "";
  const holder = el("div", { className: "post-clist" }, el("p", { className: "muted" }, "جاري التحميل..."));
  const form = el("form", { className: "post-cform" });
  const input = el("input", { type: "text", maxLength: 600, placeholder: "اكتب تعليق..." });
  const send = el("button", { type: "submit", className: "btn" }, "إرسال");
  form.append(input, send);
  wrap.append(holder, form);

  async function draw() {
    holder.innerHTML = "";
    try {
      const snap = await F.getDocs(F.query(F.collection(db, "posts", p.id, "comments"), F.orderBy("createdAt", "asc"), F.limit(100)));
      const rows = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
      if (setCmt) setCmt(rows.length);
      if (!rows.length) { holder.append(el("p", { className: "muted" }, "مفيش تعليقات — كن أول واحد يعلّق.")); return; }
      rows.forEach(c => holder.append(el("div", { className: "post-comment" },
        el("div", { className: "post-comment-head" },
          el("strong", {}, c.studentName || "طالب"),
          el("span", { className: "muted post-time" }, when(c.createdAt))),
        el("p", {}, c.text || ""))));
    } catch (e) { holder.innerHTML = ""; holder.append(el("p", { className: "notice error" }, errMsg(e))); }
  }

  form.onsubmit = async e => {
    e.preventDefault();
    const text = (input.value || "").trim();
    if (!text) return;
    send.disabled = true; send.textContent = "بيتبعت...";
    try {
      await F.addDoc(F.collection(db, "posts", p.id, "comments"), {
        uid: user.uid,
        studentName: name || "",
        text: text,
        createdAt: F.serverTimestamp()
      });
      input.value = "";
      await draw();
    } catch (err) { holder.append(el("p", { className: "notice error" }, errMsg(err))); }
    send.disabled = false; send.textContent = "إرسال";
  };
  draw();
}

/* ================= المدرس ================= */
export function initAdminPosts(fb, adm, h) {
  const { F, db } = fb, { $, notice, errMsg, logActivity, notifyStudents, GRADES } = h;
  const can = p => adm.role === "owner" || !!(adm.perms && adm.perms[p]);
  const allowed = can("notifs") || can("content");
  const panel = $("#postPanel"), noPerm = $("#postNoPerm");
  if (!allowed) { if (noPerm) noPerm.hidden = false; return; }
  if (panel) panel.hidden = false;

  const form = $("#postForm"), textIn = $("#po-text"), fileIn = $("#po-files"), preview = $("#po-preview"),
        prog = $("#po-progress"), bar = $("#po-bar"), note = $("#poNotice"), go = $("#poGo"), list = $("#poList");
  let files = [];

  function drawThumbs() {
    preview.innerHTML = "";
    files.forEach((f, i) => {
      const d = el("div", { className: "po-thumb" });
      const im = el("img", { alt: "صورة " + (i + 1) });
      im.src = URL.createObjectURL(f);
      d.append(im);
      const x = el("button", { type: "button", className: "po-thumb-x", "aria-label": "شيل الصورة" }, "×");
      x.onclick = () => { files.splice(i, 1); drawThumbs(); };
      d.append(x);
      preview.append(d);
    });
  }
  if (fileIn) fileIn.onchange = () => {
    const picked = Array.from(fileIn.files || []);
    if (picked.length > MAX_IMAGES) notice(note, "أقصى عدد صور " + MAX_IMAGES + " — هينزل أول " + MAX_IMAGES + " بس.");
    files = picked.slice(0, MAX_IMAGES);
    drawThumbs();
  };

  form.onsubmit = async e => {
    e.preventDefault();
    notice(note, "");
    if (go.disabled) return;
    const text = (textIn.value || "").trim();
    if (!text && !files.length) return notice(note, "اكتب حاجة أو اختار صورة.");
    if (files.length && !uploadReady()) return notice(note, uploadErrText(new Error("not-configured")));

    go.disabled = true; go.textContent = "بيترفع...";
    try {
      const urls = [];
      for (let i = 0; i < files.length; i++) {
        prog.hidden = false;
        bar.style.width = "0%";
        const out = await uploadToCloudinary(files[i], p => {
          const part = Math.round(((i + p / 100) / files.length) * 100);
          bar.style.width = part + "%";
          go.textContent = "بيترفع " + (i + 1) + " من " + files.length + "...";
        });
        urls.push(out.secure_url);
      }
      const grade = ($("#po-grade") && $("#po-grade").value) || "all";
      await F.addDoc(F.collection(db, "posts"), {
        text: text,
        images: urls,
        grade: grade,
        createdAt: F.serverTimestamp(),
        createdBy: fb.auth.currentUser.uid
      });
      await logActivity(fb, "نشر منشور", text.slice(0, 40) || (urls.length + " صورة"));
      try {
        await notifyStudents(fb, { title: "منشور جديد", body: text.slice(0, 80) || "صور جديدة على المنصة", target: grade, kind: "post" });
      } catch (e) {}
      form.reset(); files = []; preview.innerHTML = ""; prog.hidden = true; bar.style.width = "0%";
      if ($("#po-grade")) $("#po-grade").value = "all";
      notice(note, "تم النشر.", "success");
      load();
    } catch (err) {
      const m = String((err && err.message) || "");
      notice(note, (m === "not-configured" || m.indexOf("too-big") === 0 || m.indexOf("upload-failed") === 0) ? uploadErrText(err) : errMsg(err));
    }
    go.disabled = false; go.textContent = "انشر";
  };

  async function load() {
    list.innerHTML = "";
    try {
      const snap = await F.getDocs(F.query(F.collection(db, "posts"), F.orderBy("createdAt", "desc"), F.limit(30)));
      const rows = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
      if (!rows.length) { list.append(el("p", { className: "empty" }, "لا توجد منشورات بعد.")); return; }
      rows.forEach(p => list.append(adminCard(p)));
    } catch (e) {
      notice(note, e && e.code === "permission-denied"
        ? "مش قادر أقرأ المنشورات. اتأكد إنك ضفت قواعد قسم المنشورات في Firebase الأول."
        : errMsg(e));
    }
  }

  function adminCard(p) {
    const imgs = Array.isArray(p.images) ? p.images.filter(Boolean) : [];
    const box = el("div", { className: "post-images n" + Math.min(imgs.length, 3) });
    imgs.forEach((u, i) => {
      const a = el("a", { href: imgUrl(u, 1400), target: "_blank", rel: "noopener noreferrer", className: "post-img" });
      a.append(el("img", { src: imgUrl(u, 700), alt: "صورة " + (i + 1), loading: "lazy" }));
      box.append(a);
    });
    const del = el("button", { type: "button", className: "btn ghost danger" }, "حذف المنشور");
    const show = el("button", { type: "button", className: "btn ghost" }, "التعليقات");
    const cwrap = el("div", { className: "post-comments" });
    cwrap.hidden = true;

    del.onclick = async () => {
      if (!confirm("حذف المنشور وكل تعليقاته؟")) return;
      try {
        const cs = await F.getDocs(F.query(F.collection(db, "posts", p.id, "comments"), F.limit(200)));
        for (const c of cs.docs) { try { await F.deleteDoc(c.ref); } catch (e) {} }
        await F.deleteDoc(F.doc(db, "posts", p.id));
        await logActivity(fb, "حذف منشور", (p.text || "").slice(0, 40));
        load();
      } catch (e) { notice(note, errMsg(e)); }
    };

    show.onclick = async () => {
      cwrap.hidden = !cwrap.hidden;
      if (cwrap.hidden) return;
      cwrap.innerHTML = "";
      const holder = el("div", { className: "post-clist" }, el("p", { className: "muted" }, "جاري التحميل..."));
      cwrap.append(holder);
      try {
        const snap = await F.getDocs(F.query(F.collection(db, "posts", p.id, "comments"), F.orderBy("createdAt", "asc"), F.limit(100)));
        holder.innerHTML = "";
        if (snap.empty) { holder.append(el("p", { className: "muted" }, "مفيش تعليقات.")); return; }
        snap.docs.forEach(d => {
          const c = d.data();
          const x = el("button", { type: "button", className: "post-cdel", "aria-label": "حذف التعليق" }, "×");
          x.onclick = async () => {
            if (!confirm("حذف التعليق؟")) return;
            try { await F.deleteDoc(d.ref); x.closest(".post-comment").remove(); } catch (e) { notice(note, errMsg(e)); }
          };
          holder.append(el("div", { className: "post-comment" },
            el("div", { className: "post-comment-head" },
              el("strong", {}, c.studentName || "طالب"),
              el("span", { className: "muted post-time" }, when(c.createdAt)),
              x),
            el("p", {}, c.text || "")));
        });
      } catch (e) { holder.innerHTML = ""; holder.append(el("p", { className: "notice error" }, errMsg(e))); }
    };

    return el("article", { className: "card post-card" },
      el("header", { className: "post-head" },
        el("span", { className: "post-ava" }, "ك"),
        el("div", {}, el("strong", {}, "كنوز اللغة العربية"), el("div", { className: "muted post-time" }, when(p.createdAt)))),
      el("div", {}, el("span", { className: "badge" }, (!p.grade || p.grade === "all") ? "كل الصفوف" : (GRADES[p.grade] || ""))),
      p.text ? el("p", { className: "post-text" }, p.text) : "",
      imgs.length ? box : "",
      el("div", { className: "row-actions" }, show, del),
      cwrap);
  }

  load();
  return { reload: load };
}
