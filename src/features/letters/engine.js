// Letter Match: builds the questions for a level. One level for each QARI week;
// a level only uses letters, signs and words taught by that week.
// Word lists come from the lesson plan (qari/v3/game_data.py writes levels.json).
import DATA from './levels.json';
import { ALIKE, DAMMA, FATHA, KASRA, LETTERS, MADDAH, NO_JOIN, SIGNS, SUKUN, sign, signName } from './signs';

export const QUESTIONS = 12;
export const LEVELS = DATA.levels.map(({ w, t }) => ({ week: w, title: t }));
export const MILESTONES = [
  { name: 'Recognition', from: 1, to: 9 },
  { name: 'Pronunciation', from: 10, to: 22 },
  { name: 'Connection', from: 23, to: 30 },
  { name: 'Flow', from: 31, to: 39 },
  { name: 'Confidence', from: 40, to: 48 },
  { name: 'Fluency', from: 49, to: 52 },
];
export const clampLevel = (n) => Math.min(LEVELS.length, Math.max(1, Math.round(Number(n)) || 1));

const STOPS = { off: 'Leave the last vowel off', h: 'Say ه at the end', aa: 'Say a long “aa”' };
const ACTIONS = {
  'n-clear': [32, 'Say a clear “n”'], 'n-in': [32, 'Go straight in, no hum'], 'n-hum': [32, 'Go straight in and hum'],
  'n-glide': [32, 'Glide in with a hum'], 'n-m': [33, 'Say “m” with a hum'], 'n-light': [33, 'Hum lightly'],
  'm-clear': [34, 'Say a clear “m”'], 'm-in': [34, 'Go straight in and hum'], 'm-lips': [34, 'Close the lips lightly and hum'],
};
const PAUSES = ['Stop', 'Stopping is better', 'Stop or go on', 'Going on is better', 'Do not stop', 'Stop at one of the two'];

const rnd = (n) => Math.floor(Math.random() * n);
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = rnd(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const some = (a, n) => shuffle(a).slice(0, n);

/** New this week counts more, and so does anything missed. */
function weighted(list, weightOf) {
  const w = list.map(weightOf);
  let r = Math.random() * w.reduce((x, y) => x + y, 0);
  for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) return list[i]; }
  return list[list.length - 1];
}
const weightFor = (week, missed) => (x) => (x.week === week ? 3 : 1) + 2 * Math.min(5, missed[x.id || x.c] || 0);

const taught = (list, week) => list.filter((x) => x.week <= week);
const form = (c) => {
  const f = NO_JOIN.has(c) ? [c, `ـ${c}`] : [c, `${c}ـ`, `ـ${c}ـ`, `ـ${c}`];
  return f[rnd(f.length)];
};
/** Letters as the student sees them: marks off, and the dotless final ى and hamza forms kept apart. */
const bare = (w) => w.replace(/[^\u0621-\u064A\u0671]/g, '');
const wordsTo = (week, from = 1) => DATA.levels.slice(from - 1, week).flatMap((l) => l.words.map(([t, stop]) => ({ t, stop, week: l.w })));
const joinedTo = (week) => DATA.levels.slice(0, week).flatMap((l) => l.joined.map((t) => ({ t, week: l.w })));
const uniq = (list) => [...new Map(list.map((x) => [x.t, x])).values()];

const pick = (q, right, wrong) => {
  const options = shuffle([{ t: right, ok: true }, ...wrong.map((t) => ({ t, ok: false }))]);
  return { kind: 'pick', arabic: true, ...q, options };
};
const ofWords = (words, test, avoid, tag, ask, note) => {
  const yes = words.filter((x) => test(x.t));
  const no = words.filter((x) => !test(x.t) && !avoid(x.t));
  if (!yes.length || no.length < 3) return null;
  const top = Math.max(...yes.map((x) => x.week));
  return pick({ tag, ask, note }, weighted(yes, (x) => (x.week === top ? 3 : 1)).t, some(no, 3).map((x) => x.t));
};

const MAKE = {
  // Tap every ب: one letter in all its shapes among its lookalikes.
  grid(week, missed) {
    const pool = taught(LETTERS, week);
    const target = weighted(pool, weightFor(week, missed));
    const near = pool.filter((l) => l !== target && ALIKE.some((g) => g.includes(l.c) && g.includes(target.c)));
    const far = pool.filter((l) => l !== target && !near.includes(l));
    const n = 3 + rnd(3);
    const others = Array.from({ length: 12 - n }, (_, i) => {
      const from = near.length && (i % 3 || !far.length) ? near : far;
      return { t: form(from[rnd(from.length)].c), ok: false };
    });
    const shapes = NO_JOIN.has(target.c) ? [target.c, `ـ${target.c}`] : [target.c, `${target.c}ـ`, `ـ${target.c}ـ`, `ـ${target.c}`];
    const yes = Array.from({ length: n }, (_, i) => ({ t: shapes[i % shapes.length], ok: true }));
    return { kind: 'grid', tag: target.c, ask: 'Tap every', show: target.c, tiles: shuffle([...yes, ...others]) };
  },
  // Tap every “i”: one sign on different letters.
  signs(week, missed) {
    const pool = taught(SIGNS, week).filter((s) => !s.closed);
    if (pool.length < 2) return null;
    const target = weighted(pool, weightFor(week, missed));
    const near = target.near.map(sign).filter((s) => s.week <= week && !s.closed);
    const letters = taught(LETTERS, week).filter((l) => l.c !== 'أ').map((l) => l.c);
    const n = 3 + rnd(3);
    const ls = shuffle(letters);
    const tiles = Array.from({ length: 12 }, (_, i) => ({
      t: (i < n ? target : near[i % near.length]).make(ls[i]), ok: i < n,
    }));
    return { kind: 'grid', tag: target.id, ask: 'Tap every', name: signName(target, week), tiles: shuffle(tiles) };
  },
  sign(week, missed) {
    const pool = taught(SIGNS, week);
    const target = weighted(pool, weightFor(week, missed));
    const c = some(taught(LETTERS, week).filter((l) => !'أوي'.includes(l.c)), 1)[0].c;
    // Closed syllables are compared with the same syllable carrying a vowel.
    const wrong = target.closed
      ? [FATHA, KASRA, DAMMA].map((v) => `أ${FATHA}${c}${v}`).slice(0, target.near.some((id) => sign(id).week <= week) ? 2 : 3)
        .concat(target.near.map(sign).filter((s) => s.week <= week).map((s) => s.make(c)))
      : some([...new Set([...target.near, 'a', 'i', 'u'])].filter((id) => id !== target.id).map(sign).filter((s) => s.week <= week && !s.closed), 3).map((s) => s.make(c));
    if (wrong.length < 2) return null;
    return pick({ tag: target.id, ask: target.closed ? `Which one has ${target.name}?` : `Which one says ${signName(target, week)}?` }, target.make(c), wrong);
  },
  // Which word has ص in it?
  inWord(week, missed) {
    const words = uniq([...wordsTo(week), ...joinedTo(Math.min(week, 9))]);
    const pool = taught(LETTERS, week);
    for (let i = 0; i < 12; i++) {
      const l = weighted(pool, weightFor(week, missed));
      const avoid = l.c === 'ي' ? /[يىئ]/ : l.c === 'أ' ? /[ءأإؤئآ]/ : l.c === 'و' ? /[وؤ]/ : new RegExp(l.c);
      const q = ofWords(words, (t) => bare(t).includes(l.c), (t) => avoid.test(bare(t)), l.c, 'Which word has');
      if (q) return { ...q, show: l.c };
    }
    return null;
  },
  // Look at a word, then find it among words that look like it.
  flash(week) {
    const from = week >= 37 ? week : Math.max(1, week - 4);
    let own = uniq(wordsTo(week, week === 52 ? 37 : from));
    if (own.length < 8) own = uniq(wordsTo(week, Math.max(1, week - 8)));
    const all = uniq([...own, ...wordsTo(week)]);
    const target = weighted(own, (x) => (x.week === week ? 2 : 1));
    const a = bare(target.t);
    const close = all.filter((x) => x.t !== target.t).map((x) => {
      const b = bare(x.t);
      const shared = [...new Set(a)].filter((c) => b.includes(c)).length;
      return { t: x.t, s: shared * 2 - Math.abs(a.length - b.length) + (a[0] === b[0] ? 1 : 0) + Math.random() };
    }).sort((x, y) => y.s - x.s).slice(0, 3).map((x) => x.t);
    if (close.length < 3) return null;
    return pick({ tag: 'words', ask: 'Find the word you saw', flash: target.t, ms: week < 23 ? 2200 : week < 40 ? 1700 : 1200 }, target.t, close);
  },
  lam(week) {
    const words = wordsTo(week, 25).filter((x) => /^ٱل/.test(x.t) && !x.t.startsWith('ٱلل'));
    const w = words[rnd(words.length)];
    if (!w) return null;
    return { kind: 'pick', tag: 'lam', ask: 'What do you do with the ل?', word: w.t,
      options: [{ t: 'Say the “l”', ok: w.t[2] === SUKUN }, { t: 'Skip the “l”', ok: w.t[2] !== SUKUN }] };
  },
  hum(week) {
    return ofWords(uniq(wordsTo(Math.min(week, 31), 15)), (t) => /[نم]\u0651/.test(t),
      (t) => /[نم](?![\u064B-\u0653\u0670\u06E1])|\u06E2/.test(t), 'hum', 'Which word has a hum to hold?');
  },
  wavy(week) {
    return ofWords(uniq(wordsTo(week, 10)).filter((x) => bare(x.t).length > 2), (t) => t.includes(MADDAH), () => false, 'wavy', 'Which word do you hold for longer?');
  },
  stop(week) {
    const words = wordsTo(Math.min(week, 24), 7).filter((x) => x.stop);
    const kind = ['off', 'h', 'aa'][rnd(3)];
    const list = words.filter((x) => x.stop === kind);
    return { kind: 'pick', tag: 'stop', ask: 'You stop on this word. What do you do?', word: list[rnd(list.length)].t,
      options: Object.entries(STOPS).map(([id, t]) => ({ t, ok: id === kind })) };
  },
  meet(week) {
    const ids = Object.keys(ACTIONS).filter((k) => ACTIONS[k][0] <= week);
    const id = weighted(ids, (k) => (ACTIONS[k][0] === week ? 3 : 1));
    const list = DATA.pairs[id];
    const same = ids.filter((k) => k !== id && k[0] === id[0]);
    return { kind: 'pick', tag: id[0], ask: 'What do you do where the two words meet?', word: list[rnd(list.length)],
      options: shuffle([id, ...some(same, 3)]).map((k) => ({ t: ACTIONS[k][1], ok: k === id })) };
  },
  pause() {
    const i = rnd(DATA.pause.length);
    const [mark, text, ref] = DATA.pause[i];
    return { kind: 'pick', tag: 'pause', ask: 'What does this sign tell you?', show: mark, word: text, ref,
      options: shuffle([i, ...some([0, 1, 2, 3, 4, 5].filter((x) => x !== i), 3)]).map((k) => ({ t: PAUSES[k], ok: k === i })) };
  },
};

// How many of each question a level has; always 12.
const MIX = [
  [4, { grid: 7, inWord: 5 }],
  [6, { grid: 6, inWord: 4, flash: 2 }],
  [9, { signs: 4, sign: 2, grid: 2, inWord: 1, flash: 3 }],
  [24, { signs: 3, sign: 4, grid: 1, flash: 4 }],
  [26, { lam: 4, flash: 5, sign: 3 }],
  [28, { hum: 3, lam: 3, flash: 6 }],
  [30, { stop: 5, flash: 4, hum: 2, lam: 1 }],
  [31, { wavy: 4, flash: 5, stop: 2, hum: 1 }],
  [34, { meet: 7, flash: 4, wavy: 1 }],
  [35, { pause: 5, meet: 3, flash: 4 }],
  [36, { meet: 4, pause: 3, flash: 4, stop: 1 }],
  [52, { flash: 7, meet: 3, pause: 1, stop: 1 }],
];

/** The order of question types for one game. */
export function planGame(level) {
  const mix = MIX.find(([to]) => level <= to)[1];
  return shuffle(Object.entries(mix).flatMap(([k, n]) => Array(n).fill(k)));
}

/** One question. missed: {tag: times}; seen: Set of questions already asked in this game. */
export function nextQuestion(type, level, missed, seen) {
  let q = null;
  for (let i = 0; i < 12; i++) {
    const made = MAKE[type](level, missed);
    if (!made) continue;
    q = made;
    const key = [q.tag, q.flash || q.word || q.options?.find((o) => o.ok)?.t || ''].join('|');
    if (!seen.has(key)) { seen.add(key); break; }
  }
  return q || MAKE.flash(level, missed) || MAKE.grid(level, missed);
}
