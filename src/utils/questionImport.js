// Read quiz / test questions from an uploaded file.
//
// Word (.docx), PDF and text files use the numbered layout:
//   1. Question text
//   A. option        (a) / A) / أ. / - / • also work)
//   B. option *      (* marks the answer, or an "Answer: B" line)
//   Explanation: …   (optional; Difficulty: and Section: lines too)
// Excel / CSV: one question per row with columns question, A–F, answer,
// explanation, difficulty, section (and optionally type).
//
// Every format ends in the same shape:
//   { text, type: 'mcq'|'true_false'|'short_answer', options: [string],
//     correct: 'A'… or answer text, explanation, difficulty, section }

export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const AR_LETTERS = { 'أ': 'A', 'ا': 'A', 'ب': 'B', 'ج': 'C', 'د': 'D', 'ه': 'E', 'هـ': 'E', 'و': 'F' };
const DIFFICULTIES = ['easy', 'medium', 'hard'];

export const blankImported = () => ({ text: '', type: 'mcq', options: ['', '', '', ''], correct: '', explanation: '', difficulty: 'medium', section: '' });

// ---------------------------------------------------------------------------
// File → text lines or rows

export async function readQuestionFile(file) {
  const name = file.name.toLowerCase();
  if (/\.(xlsx|xls|ods)$/.test(name)) return fromRows(await readSheet(await file.arrayBuffer(), 'array'));
  if (name.endsWith('.csv')) return fromRows(await readSheet(await file.text(), 'string'));
  if (name.endsWith('.docx')) return fromLines(await docxLines(await file.arrayBuffer()));
  if (name.endsWith('.pdf')) return fromLines(await pdfLines(await file.arrayBuffer()));
  if (/\.(txt|md|text)$/.test(name) || file.type.startsWith('text/')) return fromLines((await file.text()).split(/\r?\n/));
  throw new Error('Use a Word, PDF, Excel, CSV or text file.');
}

async function readSheet(data, type) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(data, { type });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
}

// Word: paragraphs from word/document.xml. Auto-numbered paragraphs get their
// marker back ("1." for decimal lists, "A." for lettered lists) so the text
// parser sees the same layout as a typed list.
async function docxLines(buf) {
  const { unzipSync, strFromU8 } = await import('fflate');
  const files = unzipSync(new Uint8Array(buf), { filter: (f) => f.name === 'word/document.xml' || f.name === 'word/numbering.xml' });
  if (!files['word/document.xml']) throw new Error('This Word file could not be read.');
  const parse = (f) => new DOMParser().parseFromString(strFromU8(files[f]), 'application/xml');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const attr = (el, a) => el?.getAttributeNS(W, a) ?? el?.getAttribute(`w:${a}`);

  // numId + level → list format (decimal, upperLetter, bullet, …)
  const fmt = {};
  if (files['word/numbering.xml']) {
    const nx = parse('word/numbering.xml');
    const abstract = {};
    [...nx.getElementsByTagNameNS(W, 'abstractNum')].forEach((a) => {
      abstract[attr(a, 'abstractNumId')] = Object.fromEntries([...a.getElementsByTagNameNS(W, 'lvl')]
        .map((l) => [attr(l, 'ilvl'), attr(l.getElementsByTagNameNS(W, 'numFmt')[0], 'val')]));
    });
    [...nx.getElementsByTagNameNS(W, 'num')].forEach((n) => {
      fmt[attr(n, 'numId')] = abstract[attr(n.getElementsByTagNameNS(W, 'abstractNumId')[0], 'val')] || {};
    });
  }

  const doc = parse('word/document.xml');
  const counters = {};
  const letterLists = new Set();
  const lines = [];
  [...doc.getElementsByTagNameNS(W, 'p')].forEach((p) => {
    let text = '';
    p.querySelectorAll('*').forEach((n) => {
      if (n.localName === 't') text += n.textContent;
      else if (n.localName === 'tab') text += ' ';
      else if (n.localName === 'br') text += '\n';
    });
    const numPr = p.getElementsByTagNameNS(W, 'numPr')[0];
    if (numPr && text.trim()) {
      const id = attr(numPr.getElementsByTagNameNS(W, 'numId')[0], 'val');
      const lvl = attr(numPr.getElementsByTagNameNS(W, 'ilvl')[0], 'val') || '0';
      const f = fmt[id]?.[lvl] || 'decimal';
      const key = `${id}:${lvl}`;
      // A new question restarts the lettered (option) lists.
      if (/decimal/.test(f)) Object.keys(counters).forEach((k) => { if (k !== key && letterLists.has(k)) delete counters[k]; });
      if (/letter/i.test(f)) letterLists.add(key);
      counters[key] = (counters[key] || 0) + 1;
      const n = counters[key];
      if (/letter/i.test(f)) text = `${LETTERS[(n - 1) % 6]}. ${text}`;
      else if (/decimal/.test(f)) text = `${n}. ${text}`;
      else text = `- ${text}`;
    }
    text.split('\n').forEach((l) => lines.push(l));
  });
  return lines;
}

// PDF: text items joined into lines by their vertical position.
async function pdfLines(buf) {
  const lib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (!lib.GlobalWorkerOptions.workerPort) {
    const { default: PdfWorker } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker');
    lib.GlobalWorkerOptions.workerPort = new PdfWorker();
  }
  const pdf = await lib.getDocument({ data: new Uint8Array(buf) }).promise;
  const lines = [];
  for (let i = 1; i <= pdf.numPages; i += 1) {
    const page = await pdf.getPage(i);
    const { items } = await page.getTextContent();
    let line = '';
    let y = null;
    items.forEach((it) => {
      const iy = Math.round(it.transform[5]);
      if (y !== null && Math.abs(iy - y) > 2) { lines.push(line); line = ''; }
      line += it.str;
      y = iy;
      if (it.hasEOL) { lines.push(line); line = ''; y = null; }
    });
    if (line) lines.push(line);
    lines.push('');
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Text layout → questions

const Q_START = /^\s*(?:q(?:uestion)?\s*)?([0-9٠-٩]+)\s*[.)\-:]\s*(.*)$/i;
const OPT = /^\s*[([]?([A-Fa-f]|أ|ا|ب|ج|د|هـ|ه|و)\s*[.)\]\-:]\s*(\S.*)$/;
const BULLET = /^\s*[-•▪◦]\s+(.*)$/;
const KEY = /^\s*(answer|correct(?:\s+answer)?|ans|الإجابة|الجواب|explanation|reason|الشرح|التعليل|difficulty|level|section|topic)\s*[:：-]\s*(.*)$/i;
const MARK = /\s*(\*|✓|✔|\(correct\))\s*$/i;
const LEAD_MARK = /^\s*\*\s*/;

function keyName(k) {
  const s = k.toLowerCase();
  if (/^(answer|correct|ans|الإجابة|الجواب)/.test(s)) return 'answer';
  if (/^(explanation|reason|الشرح|التعليل)/.test(s)) return 'explanation';
  if (/^(difficulty|level)/.test(s)) return 'difficulty';
  return 'section';
}

export function fromLines(lines) {
  const blocks = [];
  let cur = null;
  const numbered = lines.some((l) => Q_START.test(l));

  lines.forEach((raw) => {
    const line = raw.replace(/\u00a0/g, ' ').trimEnd();
    if (!line.trim()) {
      // Without numbering, a blank line ends a question.
      if (!numbered && cur) { blocks.push(cur); cur = null; }
      return;
    }
    const q = numbered && line.match(Q_START);
    // "1." inside an options list is an option only when lettered; a numbered
    // line always starts a new question.
    if (q) { if (cur) blocks.push(cur); cur = { text: q[2], opts: [], marks: [], keys: {}, last: 'text' }; return; }
    if (!cur) { if (numbered) return; cur = { text: '', opts: [], marks: [], keys: {}, last: 'text' }; }

    const k = line.match(KEY);
    if (k) { const n = keyName(k[1]); cur.keys[n] = k[2].trim(); cur.last = n; return; }
    // "* B. option" and "B. option *" both mark the answer.
    const starred = LEAD_MARK.test(line);
    const bare = line.replace(LEAD_MARK, '');
    const o = (cur.text || cur.opts.length) && (bare.match(OPT) || bare.match(BULLET));
    if (o) {
      let t = (o.length === 3 ? o[2] : o[1]).trim();
      let marked = starred;
      if (MARK.test(t)) { t = t.replace(MARK, ''); marked = true; }
      cur.opts.push(t);
      cur.marks.push(marked);
      cur.last = 'opt';
      return;
    }
    // Continuation of whatever came before.
    if (cur.last === 'text' || !cur.text) cur.text = cur.text ? `${cur.text}\n${line.trim()}` : line.trim();
    else if (cur.last === 'opt') cur.opts[cur.opts.length - 1] += ` ${line.trim()}`;
    else if (cur.last === 'explanation') cur.keys.explanation += `\n${line.trim()}`;
  });
  if (cur) blocks.push(cur);

  return blocks.filter((b) => b.text || b.opts.length).map((b) => build({
    text: b.text.trim(),
    options: b.opts,
    marked: b.marks.findIndex(Boolean),
    answer: b.keys.answer,
    explanation: b.keys.explanation,
    difficulty: b.keys.difficulty,
    section: b.keys.section,
  }));
}

// ---------------------------------------------------------------------------
// Spreadsheet rows → questions

const col = (row, ...names) => {
  const keys = Object.keys(row);
  for (const n of names) {
    const k = keys.find((x) => x.trim().toLowerCase().replace(/[\s_]+/g, ' ') === n);
    if (k && String(row[k]).trim()) return String(row[k]).trim();
  }
  return '';
};

export function fromRows(rows) {
  return rows.map((r) => {
    const options = LETTERS.map((L, i) => col(r, L.toLowerCase(), `option ${L.toLowerCase()}`, `option ${i + 1}`, `choice ${L.toLowerCase()}`)).filter(Boolean);
    return build({
      text: col(r, 'question', 'question text', 'q'),
      options,
      answer: col(r, 'answer', 'correct', 'correct answer'),
      explanation: col(r, 'explanation', 'reason'),
      difficulty: col(r, 'difficulty', 'level'),
      section: col(r, 'section', 'section tag', 'topic'),
      type: col(r, 'type', 'question type'),
    });
  }).filter((q) => q.text || q.options.length);
}

// ---------------------------------------------------------------------------

const isTrue = (s) => /^(true|t|yes|صح|صحيح)$/i.test(String(s).trim());
const isFalse = (s) => /^(false|f|no|خطأ|خطا)$/i.test(String(s).trim());

function build({ text, options, marked = -1, answer = '', explanation = '', difficulty = '', section = '', type = '' }) {
  const a = String(answer || '').trim();
  const d = String(difficulty).toLowerCase().trim();
  const out = { text: text || '', options: options.map((o) => o.trim()), correct: '', explanation: (explanation || '').trim(), difficulty: DIFFICULTIES.includes(d) ? d : 'medium', section: (section || '').trim() };
  const t = String(type).toLowerCase();

  const tfOptions = options.length === 2 && isTrue(options[0]) && isFalse(options[1]);
  if (/true|tf/.test(t) || tfOptions || (!options.length && (isTrue(a) || isFalse(a)))) {
    out.type = 'true_false';
    out.options = ['True', 'False'];
    if (marked >= 0) out.correct = LETTERS[marked];
    else if (isTrue(a) || /^a$/i.test(a)) out.correct = 'A';
    else if (isFalse(a) || /^b$/i.test(a)) out.correct = 'B';
    return out;
  }
  if (/short/.test(t) || (!options.length && a)) {
    out.type = 'short_answer';
    out.options = [];
    out.correct = a;
    return out;
  }
  out.type = 'mcq';
  if (marked >= 0) out.correct = LETTERS[marked];
  else if (a) {
    const letter = a.replace(/[.)]$/, '').trim();
    const L = AR_LETTERS[letter] || letter.toUpperCase();
    if (LETTERS.includes(L)) out.correct = L;
    else {
      const i = options.findIndex((o) => o.trim().toLowerCase() === a.toLowerCase());
      if (i >= 0) out.correct = LETTERS[i];
    }
  }
  return out;
}

/** Problems that stop a question being saved. `types` = the types the target allows. */
export function questionIssues(q, types = ['mcq', 'true_false', 'short_answer']) {
  const out = [];
  if (!q.text.trim()) out.push('No question text');
  if (!types.includes(q.type)) out.push(q.type === 'short_answer' ? 'Short-answer questions need options here' : 'This question type is not allowed here');
  if (q.type === 'mcq') {
    const n = q.options.filter((o) => o.trim()).length;
    if (n < 2) out.push(n ? 'Only one option found · needs at least two' : 'No options found');
    if (q.options.some((o, i) => !o.trim() && i < n)) out.push('An option is empty');
    if (!q.correct) out.push('No answer marked');
    else if (LETTERS.indexOf(q.correct) >= q.options.length) out.push(`Answer ${q.correct} is not one of the options`);
  }
  if (q.type === 'true_false' && !['A', 'B'].includes(q.correct)) out.push('No answer marked');
  if (q.type === 'short_answer' && !q.correct.trim()) out.push('No answer given');
  return out;
}

export async function downloadTemplate(fileName = 'questions-template.xlsx') {
  const XLSX = await import('xlsx');
  const rows = [
    ['question', 'A', 'B', 'C', 'D', 'answer', 'explanation', 'difficulty', 'section'],
    ['Which of these is definite?', 'كِتَابٌ', 'الْكِتَابُ', 'قَلَمٌ', '', 'B', 'It has al-.', 'easy', ''],
    ['ما علامة النكرة؟', 'التنوين', 'أل', '', '', 'A', '', 'medium', ''],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Questions');
  XLSX.writeFile(wb, fileName);
}
