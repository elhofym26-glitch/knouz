// استخراج الأسئلة من ورقة امتحان PDF (نص الورقة) — بيشتغل في المتصفح من غير سيرفر.
// بيستخدم pdf.js من CDN لقراءة طبقة النص، وبعدها يفكك السطور لأسئلة مرقّمة.
const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/";

function linesFromItems(items) {
  const rows = [];
  for (const it of items) {
    const s = (it.str || "").replace(/\u00a0/g, " ");
    if (!s.trim()) continue;
    const x = it.transform[4], y = it.transform[5];
    let row = rows.find(r => Math.abs(r.y - y) < 3.5);
    if (!row) { row = { y, parts: [] }; rows.push(row); }
    row.parts.push({ x, s, w: it.width || 0 });
  }
  return rows.sort((a, b) => b.y - a.y).map(r => {
    const parts = r.parts.sort((a, b) => b.x - a.x);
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

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const normDigits = s => s.replace(/[٠-٩]/g, d => String(AR_DIGITS.indexOf(d)));

export function parseQuestions(pages) {
  const out = [];
  let cur = null;
  const push = () => { if (cur && cur.text.length >= 3) out.push(cur); cur = null; };
  for (const lines of pages) {
    for (const raw of lines) {
      const line = normDigits(raw).normalize("NFKC").replace(/[.·…_]{3,}/g, " ").replace(/\s+/g, " ").trim();
      if (!line) continue;
      if (/^[\s.·…_\-–—]+$/.test(line)) continue;
      const m = line.match(/^[-–]?\s*(\d{1,3})\s*[-–.)]\s*(.*)$/) || line.match(/^(\d{1,3})\s*[-–.)]?\s*(.+)$/);
      if (m && m[2] && m[2].trim().length > 1) {
        push();
        let rest = m[2].trim(), options = [];
        const op = rest.match(/\(([^()]{3,})\)\s*$/);
        if (op) {
          const parts = op[1].split(/[–\-—]| أو /).map(s => s.trim()).filter(Boolean);
          if (parts.length >= 2 && parts.length <= 6) { options = parts; rest = rest.slice(0, op.index).trim(); }
        }
        cur = { n: Number(m[1]), text: rest.replace(/[:.،]\s*$/, "").trim(), type: options.length ? "mcq" : "essay", options };
        continue;
      }
    }
  }
  push();
  return out;
}

// بيرجع { questions, pagesTotal, pagesWithText }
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
  const questions = parseQuestions(pages).map((q, i) => ({ ...q, n: i + 1 }));
  return { questions, pagesTotal: doc.numPages, pagesWithText: doc.numPages - imagePages.length, imagePages };
}
