// استخراج الأسئلة من ورقة امتحان PDF — بيشتغل في المتصفح.
//  ١) من طبقة النص في الـ PDF (سريع ومجاني، بيشتغل في المتصفح من غير سيرفر).
//  ٢) بالذكاء الاصطناعي (Gemini) من خلال سيرفر صغير شايل المفتاح — للصفحات اللي صور (سكانر) أو الورق المزنوق.
// المدرس بيراجع الأسئلة بعد كده ويعلّم الإجابة الصح وينشر.
const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/";
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const normDigits = s => String(s || "").replace(/[٠-٩]/g, d => String(AR_DIGITS.indexOf(d)));
const SEPARATOR = "–—-";

function linesFromItems(items) {
  const rows = [];
  for (const it of items) {
    const s = normDigits(it.str).replace(/\u00a0/g, " ");
    if (!s.trim()) continue;
    const x = it.transform[4], y = it.transform[5];
    let row = rows.find(r => Math.abs(r.y - y) < 3.5);
    if (!row) { row = { y, parts: [] }; rows.push(row); }
    row.parts.push({ x, s, w: it.width || 0 });
  }
  return rows.sort((a, b) => b.y - a.y).map(r => {
    const parts = r.parts.sort((a, b) => b.x - a.x);   // من اليمين للشمال
    let out = "", prev = null;
    for (const p of parts) {
      if (prev) {
        const gap = prev.x - (p.x + (p.w || 0));
        if (gap > 0.9 && !/\s$/.test(out) && !/^\s/.test(p.s)) out += " ";
      }
      out += p.s; prev = p;
    }
    return out.replace(/\s+/g, " ").trim();
  });
}

// سطر فيه رقم سؤال؟ (الرقم في أول السطر أو في آخره، عربي أو إنجليزي)
function questionNumber(line) {
  const t = line.trim();
  let m = t.match(/^[-–—]?\s*(\d{1,3})\s*[-–—.)]\s*(.+)$/);
  if (m) return { n: Number(m[1]), rest: m[2] };
  m = t.match(/^(.+?)\s*[-–—.)]\s*(\d{1,3})$/);
  if (m) return { n: Number(m[2]), rest: m[1] };
  return null;
}

// اختيارات بين قوسين في آخر السطر: ( أ – ب – ج – د )
function optionsInLine(rest) {
  const m = rest.match(/\(([^()]{3,200})\)\s*$/);
  if (!m) return null;
  const parts = m[1].split(new RegExp("[" + SEPARATOR + "]|\\s+أو\\s+"))
    .map(s => s.trim().replace(/^[\s.·…]+|[\s.·…]+$/g, ""))
    .filter(s => s && s.length <= 80);
  if (parts.length < 2 || parts.length > 6) return null;
  return { options: parts, head: rest.slice(0, m.index).trim() };
}

// عناوين الأقسام في ورق الامتحانات مش أسئلة ولا تكملة لسؤال
const SECTION_RE = /^(\(\s*[أ-ي0-9]{1,3}\s*\)|\[|نص الاستماع|نص شعري|نص نثري|نص قراءة|القواعد النحوية|النحو|الصرف|البلاغة|الأدب|التعبير|القراءة|القصة|المطالعة|أسئلة|السؤال)/;
const isSectionHeader = line => SECTION_RE.test(String(line || "").trim());

const clean = s => String(s || "")
  .replace(/[.·…_]{3,}/g, " ")
  .replace(/\s+/g, " ")
  .replace(/[:.،]\s*$/, "")
  .trim();

export function parseQuestions(pages) {
  const out = [];
  let cur = null;
  const push = () => { if (cur && cur.text.length >= 3) out.push(cur); cur = null; };
  for (const lines of pages) {
    for (const raw of lines) {
      const line = clean(normDigits(raw).normalize("NFKC"));
      if (!line || line.length < 2) continue;
      const qn = questionNumber(line);
      if (qn && qn.n >= 1 && qn.n <= 200 && qn.rest.trim().length > 1) {
        push();
        let rest = clean(qn.rest), options = [];
        const op = optionsInLine(rest);
        if (op) { options = op.options; rest = clean(op.head); }
        cur = { n: qn.n, text: rest, type: options.length ? "mcq" : "essay", options };
        continue;
      }
      if (!cur) continue;
      // خيارات مركبة تحت السؤال: سطر بيبدأ برقم 1..6 وبعده نص قصير
      const stack = line.match(/^(\d{1,2})\s*[-–—.)]?\s+(.{1,90})$/);
      if (stack && Number(stack[1]) === cur.options.length + 1 && Number(stack[1]) <= 6 && cur.type === "mcq") {
        cur.options.push(clean(stack[2]));
        continue;
      }
      // سطر خيارات لوحده بدون رقم
      const op2 = optionsInLine(line);
      if (op2 && !cur.options.length && cur.text.length > 3) { cur.options = op2.options; cur.type = "mcq"; continue; }
      // سطر تكملة للسؤال (بس مش عنوان قسم ولا قطعة نص)
      if (isSectionHeader(line)) continue;
      if (/[؟?!.:]$/.test(cur.text)) continue;
      if (line.length > 60) continue;
      if (cur.text.length < 400 && line.length > 2) cur.text = clean(cur.text + " " + line);
    }
  }
  push();
  return out.map((q, i) => {
    let type = q.type;
    if (q.options.length === 2 && /^(صح|خطأ|صواب|خطا)$/.test(q.options[0].replace(/\s/g, "")) && /^(صح|خطأ|صواب|خطا)$/.test(q.options[1].replace(/\s/g, ""))) type = "tf";
    return {
      n: i + 1, text: q.text, type,
      options: type === "tf" ? [] : q.options,
      correct: type === "tf" ? true : null,
      points: type === "essay" ? 2 : 1
    };
  });
}

// بيرجع { questions, pagesTotal, pagesWithText, imagePages, needsAi }
export async function extractQuestions(file, onProgress) {
  const pdfjs = await import(PDFJS + "pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.mjs";
  const buf = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data: buf, useSystemFonts: true }).promise;
  const pages = [];
  const imagePages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    const lines = linesFromItems(tc.items);
    if (!lines.some(l => l.replace(/\s/g, "").length > 2)) imagePages.push(p);
    pages.push(lines);
    if (onProgress) onProgress(Math.round((p / doc.numPages) * 100));
  }
  const questions = parseQuestions(pages);
  return {
    questions,
    pagesTotal: doc.numPages,
    pagesWithText: doc.numPages - imagePages.length,
    imagePages,
    needsAi: imagePages.length > 0 || questions.length === 0
  };
}

// صور الصفحات (JPEG) للسيرفر
export async function pageJpegs(file, opts = {}) {
  const pdfjs = await import(PDFJS + "pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.mjs";
  const buf = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data: buf, useSystemFonts: true }).promise;
  const maxW = opts.maxWidth || 1400, quality = opts.quality || 0.72;
  const limit = Math.min(doc.numPages, opts.maxPages || 20);
  const out = [];
  for (let p = 1; p <= limit; p++) {
    const page = await doc.getPage(p);
    const vp0 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(2.2, maxW / vp0.width) });
    const cv = document.createElement("canvas");
    cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    await page.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise;
    out.push({ n: p, image: cv.toDataURL("image/jpeg", quality) });
    if (opts.onProgress) opts.onProgress(Math.round((p / limit) * 100));
  }
  return out;
}

// استخراج بالذكاء الاصطناعي من خلال السيرفر (المفتاح هناك، مش هنا)
export async function extractWithAi(file, opts = {}) {
  const url = String(opts.url || "").replace(/\/$/, "");
  if (!url) throw new Error("مفيش رابط سيرفر الاستخراج.");
  const pages = await pageJpegs(file, { onProgress: opts.onProgress });
  const res = await fetch(url + "/extract", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(opts.token ? { Authorization: "Bearer " + opts.token } : {}) },
    body: JSON.stringify({ pages, title: opts.title || "" })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data || !Array.isArray(data.questions)) {
    throw new Error((data && data.error) || ("خطأ من السيرفر (" + res.status + ")"));
  }
  return {
    questions: data.questions.map((q, i) => ({
      n: i + 1,
      text: String(q.text || "").trim(),
      type: q.kind === "mcq" || q.kind === "tf" ? q.kind : "essay",
      options: (q.options || []).slice(0, 6),
      correct: q.kind === "tf" ? true : null,
      points: Number(q.points) > 0 ? Number(q.points) : (q.kind === "essay" ? 2 : 1)
    })).filter(q => q.text),
    pagesTotal: pages.length,
    pagesWithText: 0,
    imagePages: [],
    needsAi: false,
    source: "ai"
  };
}
