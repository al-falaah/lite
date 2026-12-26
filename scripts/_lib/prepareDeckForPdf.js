// Changes made to a copy of a deck (.pptx bytes) before it is exported to PDF.
//
// PowerPoint moves the space after an Arabic word inside an English sentence to
// the word's other side ("the small سwithout"). An invisible left-to-right mark
// after the Arabic keeps the space in place. Right-to-left paragraphs are left
// alone, and no visible text changes.

import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';

const AR = '[\\u0600-\\u06ff\\u0750-\\u077f\\u08a0-\\u08ff\\ufb50-\\ufdff\\ufe70-\\ufefe]';
const LRM = '\u200e';
const ENDS_ARABIC = new RegExp(`${AR}$`);
const SPACE_THEN_OTHER = new RegExp(`^\\s+(?!${AR})\\S`);
const WITHIN = new RegExp(`(${AR})(\\s+[A-Za-z])`, 'g');

export function fixParagraph(p) {
  if (/<a:pPr[^>]*\brtl="1"/.test(p)) return p;
  let before = '';
  return p.replace(/(<a:t>)([^<]*)(<\/a:t>)/g, (_, open, text, close) => {
    const lead = ENDS_ARABIC.test(before) && SPACE_THEN_OTHER.test(text) ? LRM : '';
    before = text;
    return open + lead + text.replace(WITHIN, `$1${LRM}$2`) + close;
  });
}

// A PDF shows every shape at once. Shapes that have left the slide by the end of
// its animation would print over what replaced them, so hide them.
export function hideExited(xml) {
  const last = {};
  for (const [, kind, id] of xml.matchAll(/presetClass="(\w+)".*?spid="(\d+)"/gs)) {
    if (kind === 'entr' || kind === 'exit') last[id] = kind;
  }
  return xml.replace(/<p:cNvPr id="(\d+)"(?![^>]*\bhidden=)/g, (tag, id) => (last[id] === 'exit' ? `${tag} hidden="1"` : tag));
}

/** { bytes, spaced, ended }: the deck ready to export, and the slides changed by each step. */
export function prepareDeckForPdf(bytes) {
  const files = unzipSync(bytes);
  const spaced = [];
  const ended = [];
  Object.keys(files).forEach((name) => {
    const n = /^ppt\/slides\/slide(\d+)\.xml$/.exec(name)?.[1];
    if (!n) return;
    const xml = strFromU8(files[name]);
    const fixed = xml.replace(/<a:p>.*?<\/a:p>/gs, fixParagraph);
    const final = hideExited(fixed);
    if (fixed !== xml) spaced.push(+n);
    if (final !== fixed) ended.push(+n);
    if (final !== xml) files[name] = strToU8(final);
  });
  const sort = (a) => a.sort((x, y) => x - y);
  return { bytes: spaced.length || ended.length ? zipSync(files) : bytes, spaced: sort(spaced), ended: sort(ended) };
}
