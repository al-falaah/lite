// Copyright and viewer stamps for lesson PDFs (pdf-lib, loaded on demand).
//
// stampCopyright: run once when an author uploads — a footer on every page and
//   the document's metadata say the file belongs to The FastTrack Madrasah.
// stampViewer: run in the student's browser each time they open or download —
//   adds their name and email, so a shared copy shows who it came from.

const ORG = 'The FastTrack Madrasah';

// The standard PDF fonts only cover Latin-1 (WinAnsi); drop anything else
// (e.g. an Arabic name) rather than fail to stamp.
function latin1(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function lib() {
  return import('pdf-lib');
}

export async function stampCopyright(bytes, { title } = {}) {
  const { PDFDocument, StandardFonts, rgb } = await lib();
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const year = new Date().getFullYear();
  const line = `© ${year} ${ORG}. All rights reserved. For enrolled students only. Do not copy or share.`;
  for (const page of pdf.getPages()) {
    const { width } = page.getSize();
    const size = Math.max(6, Math.min(9, width / 95));
    const w = font.widthOfTextAtSize(line, size);
    page.drawText(line, {
      x: Math.max(8, (width - w) / 2),
      y: 8,
      size,
      font,
      color: rgb(0.45, 0.45, 0.45),
      opacity: 0.85,
    });
  }
  if (title) pdf.setTitle(latin1(title) || ORG);
  pdf.setAuthor(ORG);
  pdf.setCreator(ORG);
  pdf.setProducer(ORG);
  pdf.setSubject(`© ${year} ${ORG}. All rights reserved.`);
  pdf.setKeywords(['copyright', ORG]);
  return pdf.save();
}

export async function stampViewer(bytes, { name, email }) {
  const { PDFDocument, StandardFonts, rgb, degrees } = await lib();
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const who = [latin1(name), latin1(email)].filter(Boolean).join(' · ') || 'Enrolled student';
  const date = new Date().toISOString().slice(0, 10);
  const top = `Licensed to ${who} · ${date} · ${ORG}`;
  for (const page of pdf.getPages()) {
    const { width, height } = page.getSize();
    const size = Math.max(6, Math.min(8, width / 110));
    const w = font.widthOfTextAtSize(top, size);
    page.drawText(top, {
      x: Math.max(8, width - w - 10),
      y: height - 12,
      size,
      font,
      color: rgb(0.5, 0.5, 0.5),
      opacity: 0.8,
    });
    // Faint diagonal mark across the middle of the page.
    const big = Math.min(width, height) / 18;
    const mark = latin1(email) || latin1(name) || ORG;
    const mw = font.widthOfTextAtSize(mark, big);
    const angle = Math.atan2(height, width);
    page.drawText(mark, {
      x: width / 2 - (mw / 2) * Math.cos(angle),
      y: height / 2 - (mw / 2) * Math.sin(angle),
      size: big,
      font,
      color: rgb(0.5, 0.5, 0.5),
      opacity: 0.08,
      rotate: degrees((angle * 180) / Math.PI),
    });
  }
  return pdf.save();
}

// Safe file name for a download: "Lesson title.pdf".
export function pdfFileName(name) {
  const base = String(name || 'lesson').replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'lesson';
  return `${base}.pdf`;
}
