import { useState } from 'react';
import { Check } from 'lucide-react';
import LetterGame from './LetterGame';
import { Mixed } from './parts';
import { LEVELS, MILESTONES, clampLevel } from './engine';

// Results stay on this device: {last, best: {level: {right,total,seconds}}, missed: {tag: times}}
const KEY = 'letter-match';
const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY)) || {};
    return { last: v.last || null, best: v.best || {}, missed: v.missed || {} };
  } catch { return { last: null, best: {}, missed: {} }; }
};
/** Earlier misses fade by half each game, so a letter that is now known drops away. */
const fade = (old, now) => {
  const out = {};
  new Set([...Object.keys(old), ...Object.keys(now)]).forEach((t) => { const n = Math.floor((old[t] || 0) / 2) + (now[t] || 0); if (n) out[t] = n; });
  return out;
};
const isBetter = (a, b) => !b || a.right > b.right || (a.right === b.right && a.seconds < b.seconds);

export default function LetterMatchBody({ onLevel }) {
  const [saved, setSaved] = useState(read);
  const [level, setLevel] = useState(null);
  const [open, setOpen] = useState(() => MILESTONES.findIndex((m) => clampLevel(saved.last || 1) <= m.to));

  const store = (v) => { setSaved(v); try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private window */ } };
  const choose = (n) => { setLevel(n); onLevel?.(!!n); if (n) store({ ...saved, last: n }); window.scrollTo(0, 0); };

  if (level) {
    return (
      <div>
        <p className="mb-5 text-sm text-gray-600">Level {level} · <span className="font-medium text-gray-900"><Mixed>{LEVELS[level - 1].title}</Mixed></span></p>
        <LetterGame key={level} level={level} missed={saved.missed} best={saved.best[level]}
          onDone={(r) => {
            const { missed, ...score } = r;
            store({ ...saved, missed: fade(saved.missed, missed), best: isBetter(score, saved.best[level]) ? { ...saved.best, [level]: score } : saved.best });
          }}>
          <button type="button" onClick={() => choose(null)} className="inline-flex min-h-[44px] items-center rounded-lg border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-700 hover:bg-gray-50">All levels</button>
        </LetterGame>
      </div>
    );
  }

  return (
    <div>
      <p className="text-gray-700">Each level uses only what has been taught so far, from the first letters to whole words. The levels follow the weeks of our QARI course. New to Arabic? Begin at level 1.</p>
      <div className="mt-6 divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-200 bg-white">
        {MILESTONES.map((m, i) => (
          <section key={m.name}>
            <h2>
              <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}
                className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 text-left hover:bg-gray-50">
                <span className="font-semibold text-gray-900">{m.name}</span><span className="text-sm text-gray-500">Levels {m.from} to {m.to}</span>
              </button>
            </h2>
            {open === i && (
              <ul className="border-t border-gray-100 py-1">
                {LEVELS.slice(m.from - 1, m.to).map((l) => {
                  const b = saved.best[l.week];
                  return (
                    <li key={l.week}>
                      <button type="button" onClick={() => choose(l.week)} className="flex min-h-[48px] w-full items-center gap-3 px-4 py-1.5 text-left hover:bg-gray-50">
                        <span className="w-7 shrink-0 text-sm tabular-nums text-gray-500">{l.week}</span>
                        <span className="min-w-0 flex-1 text-gray-900"><Mixed>{l.title}</Mixed></span>
                        {b && <span className={`inline-flex shrink-0 items-center gap-1 text-sm ${b.right === b.total ? 'text-green-700' : 'text-gray-600'}`}>{b.right === b.total && <Check className="h-4 w-4" />}{b.right} of {b.total}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ))}
      </div>
      <p className="mt-4 text-sm text-gray-500">The game trains the eye. Learn the sound of each letter with a teacher. Your results stay on this device.</p>
    </div>
  );
}
