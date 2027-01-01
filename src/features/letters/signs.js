// The letters and signs of Letter Match, and the week each one is taught in QARI.
export const LETTERS = [
  [1, 'أبتثدذ'], [2, 'جحخرز'], [3, 'سشصضطظ'], [4, 'عغفقك'], [5, 'لمنهوي'],
].flatMap(([week, s]) => [...s].map((c) => ({ c, week })));
// How each letter sounds with fatḥah, spelled as on the QARI slides.
export const SAY = {
  أ: 'ʾa', ب: 'ba', ت: 'ta', ث: 'tha', ج: 'ja', ح: 'ḥa', خ: 'kha', د: 'da', ذ: 'dha', ر: 'ra', ز: 'za', س: 'sa', ش: 'sha', ص: 'ṣa', ض: 'ḍa', ط: 'ṭa', ظ: 'ẓa', ع: 'ʿa', غ: 'gha', ف: 'fa', ق: 'qa', ك: 'ka', ل: 'la', م: 'ma', ن: 'na', ه: 'ha', و: 'wa', ي: 'ya',
};
export const ALIKE = ['بتثني', 'جحخ', 'دذرز', 'سشصض', 'صضطظ', 'عغحخ', 'فقو', 'كل', 'هحم', 'أع'];
export const NO_JOIN = new Set([...'أدذرزو']);

export const FATHA = '\u064E', DAMMA = '\u064F', KASRA = '\u0650', SHADDAH = '\u0651', SUKUN = '\u06E1', MADDAH = '\u0653';
// id, week taught, prompt, how to write it on a letter, and the signs easily confused with it
export const SIGNS = [
  { id: 'a', week: 1, name: '“a”', make: (c) => c + FATHA, near: ['aa', 'an', 'i', 'u'] },
  { id: 'i', week: 7, name: '“i”', make: (c) => c + KASRA, near: ['ee', 'in', 'a', 'u'] },
  { id: 'u', week: 8, name: '“u”', make: (c) => c + DAMMA, near: ['oo', 'un', 'a', 'i'] },
  { id: 'aa', week: 10, name: 'long “aa”', make: (c) => `${c}${FATHA}ا`, near: ['a', 'an', 'aw'] },
  { id: 'ee', week: 11, name: 'long “ee”', make: (c) => `${c}${KASRA}ي`, near: ['i', 'ay', 'aa'] },
  { id: 'oo', week: 12, name: 'long “oo”', make: (c) => `${c}${DAMMA}و`, near: ['u', 'aw', 'aa'] },
  { id: 'none', week: 15, name: 'no vowel on the last letter', make: (c) => `أ${FATHA}${c}${SUKUN}`, near: ['double'], closed: true },
  { id: 'aw', week: 18, name: '“aw”', make: (c) => `${c}${FATHA}و${SUKUN}`, near: ['oo', 'ay', 'aa'] },
  { id: 'ay', week: 18, name: '“ay”', make: (c) => `${c}${FATHA}ي${SUKUN}`, near: ['ee', 'aw', 'aa'] },
  { id: 'an', week: 19, name: '“an”', make: (c) => `${c}\u064Bا`, near: ['aa', 'in', 'un', 'a'] },
  { id: 'in', week: 20, name: '“in”', make: (c) => `${c}\u064D`, near: ['i', 'an', 'un'] },
  { id: 'un', week: 20, name: '“un”', make: (c) => `${c}\u064C`, near: ['u', 'an', 'in'] },
  { id: 'double', week: 21, name: 'a doubled letter', make: (c) => `أ${FATHA}${c}${SHADDAH}${FATHA}`, near: ['none'], closed: true },
];
export const sign = (id) => SIGNS.find((s) => s.id === id);
// Once the long vowels are known, the first three are called short.
export const signName = (s, week) => (week >= 10 && 'aiu'.includes(s.id) ? `short ${s.name}` : s.name);

/** What a missed item is called for the student and teacher. Letters are their own name. */
export function practiseLabel(tag) {
  if (LETTERS.some((l) => l.c === tag)) return tag;
  const s = sign(tag);
  if (s) return s.name;
  return {
    words: 'whole words', lam: 'ٱلْ', hum: 'نّ and مّ', wavy: 'the wavy line', stop: 'stopping', pause: 'pause signs',
    n: 'ن with no vowel', m: 'م with no vowel',
  }[tag] || null;
}

export const fmtTime = (s) => (s < 60 ? `${s} seconds` : `${Math.floor(s / 60)} min ${s % 60} s`);
