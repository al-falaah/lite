// Marking rules for the milestone reading tests. Same rules as _live_test_rubric in
// supabase/migrations/20270106120000_live_reading_tests.sql, which gives the mark that counts.
// A mark is kept as { "section.row.word": ["letter" | "sign" | "pause"] }.

export const KINDS = [
  { id: 'letter', label: 'Letter', hint: 'A wrong letter or vowel' },
  { id: 'sign', label: 'Sign', hint: 'A sign missed: holding, humming, sukūn or shaddah' },
  { id: 'pause', label: 'Pause', hint: 'A stop or start in the wrong place' },
];

/** The lines of a part; for the surah part, those of the surah chosen. */
export function rowsOf(section, surah) {
  if (section.kind !== 'surah') return section.rows || [];
  return section.rows || (section.options || []).find((o) => o.id === surah)?.rows || [];
}

export function scoreParts(sections, marks = {}, checks = {}, surah = null) {
  const list = Object.entries(marks).flatMap(([key, kinds]) => {
    const [s, r, w] = key.split('.');
    return kinds.map((kind) => ({ s, r, w, kind }));
  });
  const distinct = (xs, f) => new Set(xs.map(f)).size;
  return sections.map((s) => {
    const m = list.filter((x) => x.s === (s.kind === 'minus' ? 'verses' : s.id));
    const rows = rowsOf(s, surah);
    let max = s.max;
    let lost = m.length;
    if (s.kind === 'each') { max = rows.flat().length; lost = distinct(m, (x) => `${x.r}.${x.w}`); }
    if (s.kind === 'phrase') {
      max = 2 * rows.length;
      lost = distinct(m.filter((x) => x.kind !== 'pause'), (x) => x.r) + distinct(m.filter((x) => x.kind === 'pause'), (x) => x.r);
    }
    if (s.kind === 'verse2') { max = 2 * rows.length; lost = rows.reduce((n, _, r) => n + Math.min(2, m.filter((x) => +x.r === r).length), 0); }
    if (s.kind === 'verse1') { max = rows.length; lost = distinct(m.filter((x) => x.kind === 'letter'), (x) => x.r); }
    if (s.kind === 'minus') lost = m.filter((x) => x.kind === s.mistake).length;
    if (s.kind === 'checks') { max = s.checks.length; lost = (checks[s.id] || []).filter((c) => c === false).length; }
    return { id: s.id, title: s.title, score: Math.max(0, max - lost), max };
  });
}

/** How each part is marked, for the teacher. */
export const RULE = {
  each: 'One mark each',
  phrase: 'Two marks each: one for the words, one for joining them and stopping',
  verse2: 'Two marks each: one is taken away for each mistake',
  verse1: 'One mark each, lost for a wrong letter or vowel',
  surah: 'Five marks: one is taken away for each mistake',
  minus: 'Five marks: one is taken away for each one marked in the verses',
  checks: 'One mark each. Tap to take a mark away',
};
