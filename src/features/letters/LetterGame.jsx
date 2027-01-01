import { useEffect, useRef, useState } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import { QUESTIONS, nextQuestion, planGame } from './engine';
import Letter from './Letter';
import { Mixed, PractiseList } from './parts';
import { fmtTime, SAY } from './signs';

const PRIMARY = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-wine-700 px-5 text-sm font-semibold text-white hover:bg-wine-800';
const SECONDARY = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-700 hover:bg-gray-50';
/**
 * One game of 12 questions. missed: {tag: times} from earlier games, so those come
 * back more often. best: {right, total, seconds}. onDone({right, total, seconds, missed})
 * is called once per finished game.
 */
export default function LetterGame({ level, missed, best, onDone, children }) {
  const [game, setGame] = useState(null); // { plan, i, q, right, ms, missed, bestBefore }
  const [over, setOver] = useState(null);
  const seen = useRef(new Set());
  const top = useRef(null);

  const start = () => {
    seen.current = new Set();
    const plan = planGame(level);
    setOver(null);
    setGame({ plan, i: 0, right: 0, ms: 0, missed: {}, bestBefore: best || null, q: nextQuestion(plan[0], level, missed || {}, seen.current) });
  };

  const answered = (ok, ms) => {
    const g = game;
    const now = {
      ...g, right: g.right + (ok ? 1 : 0), ms: g.ms + ms,
      missed: ok ? g.missed : { ...g.missed, [g.q.tag]: (g.missed[g.q.tag] || 0) + 1 },
    };
    if (g.i + 1 < QUESTIONS) {
      const all = { ...missed };
      Object.entries(now.missed).forEach(([t, n]) => { all[t] = (all[t] || 0) + n * 2; });
      setGame({ ...now, i: g.i + 1, q: nextQuestion(g.plan[g.i + 1], level, all, seen.current) });
      return;
    }
    const result = { right: now.right, total: QUESTIONS, seconds: Math.max(1, Math.round(now.ms / 1000)), missed: now.missed };
    setGame(null);
    setOver({ ...result, bestBefore: g.bestBefore });
    onDone?.(result);
  };

  useEffect(() => { if (over) top.current?.focus(); }, [over]);

  if (game) {
    return (
      <div>
        <div className="mb-5 flex items-center gap-4 text-sm text-gray-600">
          <span className="shrink-0 tabular-nums">{game.i + 1} of {QUESTIONS}</span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200"><div className="h-full bg-wine-700 transition-all motion-reduce:transition-none" style={{ width: `${(game.i / QUESTIONS) * 100}%` }} /></div>
          <button type="button" onClick={() => setGame(null)} className="shrink-0 rounded px-1.5 py-1 font-medium hover:text-gray-900">Stop</button>
        </div>
        <Question key={game.i} q={game.q} onNext={answered} />
      </div>
    );
  }

  if (over) {
    const b = over.bestBefore;
    const better = b && (over.right > b.right || (over.right === b.right && over.seconds < b.seconds));
    return (
      <div>
        <h2 ref={top} tabIndex={-1} className="text-3xl font-semibold text-gray-900 outline-none">{over.right} of {over.total}</h2>
        <p className="mt-1 text-gray-600">
          In {fmtTime(over.seconds)}.{' '}
          {!b ? 'This is your first result at this level.' : better ? 'This is your new best.' : `Your best is ${b.right} of ${b.total} in ${fmtTime(b.seconds)}.`}
        </p>
        {Object.keys(over.missed).length > 0 && (
          <p className="mt-4 text-gray-900">Practise: <PractiseList missed={over.missed} />. These will come up more often.</p>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={start} className={PRIMARY}><RotateCcw className="h-4 w-4" /> Play again</button>
          {children}
        </div>
      </div>
    );
  }

  return (
    <div>
      <p className="text-gray-700">{QUESTIONS} questions, about two minutes. Be right first, then quick.</p>
      {best && <p className="mt-2 text-gray-700">Your best: {best.right} of {best.total} in {fmtTime(best.seconds)}.</p>}
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" onClick={start} className={PRIMARY}>Play</button>
        {children}
      </div>
    </div>
  );
}

function Question({ q, onNext }) {
  const [hidden, setHidden] = useState(!q.flash); // the word to remember has gone
  const [tapped, setTapped] = useState([]);
  const [done, setDone] = useState(null); // { ok, ms }
  const from = useRef(0);
  const next = useRef(null);
  const sent = useRef(false);
  const tiles = q.kind === 'grid' ? q.tiles : q.options;

  useEffect(() => {
    if (!hidden) {
      const t = setTimeout(() => setHidden(true), q.ms);
      return () => clearTimeout(t);
    }
    from.current = performance.now();
    return undefined;
  }, [hidden, q.ms]);

  const go = () => {
    if (!done || sent.current) return;
    sent.current = true;
    onNext(done.ok, done.ms);
  };
  // A right answer moves on by itself; after a wrong one the student looks first.
  useEffect(() => {
    if (!done) return undefined;
    if (!done.ok) { next.current?.focus(); return undefined; }
    const t = setTimeout(go, 650);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  const tap = (i) => {
    if (done || !hidden || tapped.includes(i)) return;
    const list = [...tapped, i];
    setTapped(list);
    const wrong = list.some((x) => !tiles[x].ok);
    const end = q.kind === 'pick' || tiles.every((t, x) => !t.ok || list.includes(x));
    if (end) setDone({ ok: !wrong, ms: performance.now() - from.current });
  };

  useEffect(() => {
    if (q.kind !== 'pick') return undefined;
    const onKey = (e) => { if (/^[1-4]$/.test(e.key) && tiles[e.key - 1] && !e.ctrlKey && !e.metaKey && !e.altKey) tap(Number(e.key) - 1); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const look = (t, i) => {
    const on = tapped.includes(i);
    if (on && !t.ok) return 'border-red-600 bg-red-50 text-red-900';
    if ((on || done) && t.ok) return 'border-green-700 bg-green-50 text-green-900';
    return done ? 'border-gray-200 bg-white text-gray-500' : 'border-gray-300 bg-white text-gray-900 hover:border-gray-500';
  };
  const mark = (t, i) => ((tapped.includes(i) || done) && t.ok ? <Check className="h-4 w-4 shrink-0" aria-label="Right" />
    : tapped.includes(i) ? <X className="h-4 w-4 shrink-0" aria-label="Wrong" /> : null);

  return (
    <div>
      <h2 className="mb-4 flex min-h-[3.5rem] flex-wrap items-center gap-x-3 text-xl font-semibold text-gray-900">
        <span>{!hidden ? 'Look at this word' : <Mixed>{q.ask}</Mixed>}{hidden && q.name ? ` ${q.name}` : ''}</span>
        {hidden && q.show && <bdi dir="rtl" lang="ar" className={`font-quran leading-[1.5] text-wine-700 ${q.tag === 'pause' ? 'text-6xl' : 'text-4xl'}`}><Letter>{q.show}</Letter></bdi>}
        {hidden && SAY[q.show] && <span className="font-normal text-gray-600">({SAY[q.show]})</span>}
      </h2>

      {!hidden ? (
        <p dir="rtl" lang="ar" className="flex min-h-[15rem] items-center justify-center rounded-xl border border-gray-200 bg-white font-quran text-6xl leading-[2] text-gray-900">{q.flash}</p>
      ) : (
        <>
          {q.word && (
            <div className="mb-4 rounded-xl border border-gray-200 bg-white px-4 py-3 text-center">
              <p dir="rtl" lang="ar" className="!text-center font-quran text-4xl leading-[2] text-gray-900">{q.word}</p>
              {q.ref && <p className="text-xs text-gray-500">{q.ref}</p>}
            </div>
          )}
          {q.kind === 'grid' ? (
            <div dir="rtl" className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
              {tiles.map((t, i) => (
                <button key={i} type="button" onClick={() => tap(i)} aria-pressed={tapped.includes(i)} lang="ar"
                  className={`relative min-h-[84px] rounded-xl border font-quran text-4xl leading-[1.9] ${look(t, i)}`}>
                  <Letter>{t.t}</Letter><span className="absolute right-1.5 top-1.5">{mark(t, i)}</span>
                </button>
              ))}
            </div>
          ) : (
            <div dir={q.arabic ? 'rtl' : 'ltr'} className={`grid gap-2.5 ${q.arabic ? 'grid-cols-2' : 'sm:grid-cols-2'}`}>
              {tiles.map((t, i) => (
                <button key={i} type="button" onClick={() => tap(i)} aria-pressed={tapped.includes(i)} lang={q.arabic ? 'ar' : undefined}
                  className={`relative rounded-xl border ${q.arabic ? 'min-h-[104px] px-2 font-quran text-4xl leading-[2]' : 'flex min-h-[56px] items-center justify-between gap-3 px-4 text-left font-medium'} ${look(t, i)}`}>
                  {q.arabic ? <Letter>{t.t}</Letter> : <span><Mixed>{t.t}</Mixed></span>}<span className={q.arabic ? 'absolute right-2 top-2' : ''}>{mark(t, i)}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      <div className="mt-5 flex min-h-[44px] items-center justify-between gap-4" role="status">
        {done && <p className={`font-medium ${done.ok ? 'text-green-800' : 'text-red-800'}`}>{done.ok ? 'Correct' : 'Look at the answers in green.'}</p>}
        {done && !done.ok && <button ref={next} type="button" onClick={go} className={PRIMARY}>Next</button>}
      </div>
    </div>
  );
}
