// PowerPoint moves the space after an Arabic word inside an English sentence to
// the word's other side ("the small سwithout"). An invisible left-to-right mark
// after the Arabic keeps the space in place. Works on the bytes of a .pptx;
// right-to-left paragraphs are left alone, and no visible text changes.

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

/** { bytes, slides }: the corrected deck and the numbers of the slides changed. */
export function fixArabicSpacing(bytes) {
  const files = unzipSync(bytes);
  const slides = [];
  Object.keys(files).forEach((name) => {
    const n = /^ppt\/slides\/slide(\d+)\.xml$/.exec(name)?.[1];
    if (!n) return;
    const xml = strFromU8(files[name]);
    const fixed = xml.replace(/<a:p>.*?<\/a:p>/gs, fixParagraph);
    if (fixed !== xml) { files[name] = strToU8(fixed); slides.push(+n); }
  });
  return { bytes: slides.length ? zipSync(files) : bytes, slides: slides.sort((a, b) => a - b) };
}
