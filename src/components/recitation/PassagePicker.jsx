import { useEffect, useMemo, useState } from 'react';
import { SURAH_NAMES, AYAH_COUNTS } from '../../utils/quran';
import { LEVELS, MAX_LEVEL, fetchRange, passageLabel, suggestPassage } from '../../services/recitationPassages';
import PassageView from './PassageView';
import { Select } from '../common/Picker';

// Two looks: the staff portal (slate) and the student portal (Mashq vars).
const THEMES = {
  staff: {
    box: 'rounded-lg border border-slate-200 bg-white p-4',
    label: 'block text-xs font-medium text-slate-700 mb-1.5',
    input: 'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-wine-600 focus:outline-none',
    muted: 'text-xs text-slate-500',
    title: 'text-sm font-semibold text-slate-900',
    text: 'text-slate-900',
    primary: 'inline-flex items-center justify-center rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-50',
    secondary: 'inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50',
    link: 'text-sm font-medium text-wine-700 hover:underline',
  },
  mashq: {
    box: 'rounded-lg border border-[var(--mq-rule)] bg-[var(--mq-paper-sunk)] p-4',
    label: 'block mb-1.5 text-xs font-medium text-[var(--mq-ink-faint)]',
    input: 'w-full rounded-md border border-[var(--mq-rule-strong)] bg-[var(--mq-paper-raised)] px-3 py-2 text-sm text-[var(--mq-ink)] focus:border-[var(--mq-accent)] focus:outline-none',
    muted: 'text-xs text-[var(--mq-ink-faint)]',
    title: 'text-sm font-semibold text-[var(--mq-ink)]',
    text: 'text-[var(--mq-ink)]',
    primary: 'inline-flex items-center justify-center rounded-md bg-[var(--mq-accent)] px-4 py-2 text-sm font-semibold text-[var(--mq-on-accent)] hover:bg-[var(--mq-accent-deep)] disabled:opacity-50',
    secondary: 'inline-flex items-center justify-center rounded-md border border-[var(--mq-rule-strong)] px-3 py-2 text-sm font-medium text-[var(--mq-ink)] hover:bg-[var(--mq-paper-tint)]',
    link: 'text-sm font-medium text-[var(--mq-accent)] hover:underline',
  },
};

const levelFor = (words) => {
  let best = 1;
  for (const l of LEVELS) if (words >= l.words * 0.75) best = l.level;
  return Math.min(best, MAX_LEVEL);
};

/**
 * Choose a passage: a suggested next passage from the student's history, or
 * any sūrah and āyah range. Calls onPick({ sura, aya_from, aya_to, word_count,
 * level, label }, notes).
 */
export default function PassagePicker({ history = [], onPick, onCancel, theme = 'staff', busy = false, showNotes = false, submitLabel = 'Assign passage', replaceNote }) {
  const t = THEMES[theme];
  const [mode, setMode] = useState('suggested');
  const [suggestion, setSuggestion] = useState(null);
  const [suggestError, setSuggestError] = useState(false);
  const [sura, setSura] = useState(1);
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(7);
  const [words, setWords] = useState(null);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    let live = true;
    suggestPassage(history)
      .then((p) => { if (!live) return; setSuggestion(p); setSura(p.sura); setFrom(p.aya_from); setTo(p.aya_to); })
      .catch(() => { if (live) { setSuggestError(true); setMode('custom'); } });
    return () => { live = false; };
  }, [history]);

  const max = AYAH_COUNTS[sura] || 1;
  const fromN = Math.min(Math.max(Number(from) || 1, 1), max);
  const toN = Math.min(Math.max(Number(to) || fromN, fromN), max);

  useEffect(() => {
    if (mode !== 'custom') return undefined;
    let live = true;
    setWords(null);
    fetchRange(sura, fromN, toN).then((rows) => { if (live) setWords(rows.reduce((s, r) => s + r.words, 0)); }).catch(() => {});
    return () => { live = false; };
  }, [mode, sura, fromN, toN]);

  const custom = useMemo(() => (words == null ? null : {
    sura, aya_from: fromN, aya_to: toN, word_count: words, level: levelFor(words), label: passageLabel(sura, fromN, toN),
  }), [sura, fromN, toN, words]);

  const chosen = mode === 'suggested' ? suggestion : custom;

  return (
    <div className="space-y-4">
      {mode === 'suggested' ? (
        <div className={t.box}>
          {!suggestion ? (
            <div className="h-24 animate-pulse rounded bg-black/5" />
          ) : (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p className={t.title}>Suggested: {suggestion.label}</p>
                  <p className={t.muted}>Level {suggestion.level} of {MAX_LEVEL} · {suggestion.word_count} words · continues from the last passage</p>
                </div>
                <button type="button" className={t.link} onClick={() => setMode('custom')}>Choose another</button>
              </div>
              <div className={`mt-3 max-h-64 overflow-y-auto ${t.text}`}>
                <PassageView rec={suggestion} size="text-xl sm:text-2xl" />
              </div>
            </>
          )}
        </div>
      ) : (
        <div className={t.box}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className={t.title}>Choose a passage</p>
            {suggestion && <button type="button" className={t.link} onClick={() => { setMode('suggested'); setSura(suggestion.sura); setFrom(suggestion.aya_from); setTo(suggestion.aya_to); }}>Back to suggestion</button>}
          </div>
          {suggestError && <p className={`${t.muted} mt-1`}>Could not make a suggestion. Choose a passage below.</p>}
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_90px_90px]">
            <div>
              <label className={t.label} htmlFor="pp-sura">Sūrah</label>
              <Select id="pp-sura" className={t.input} value={sura} onChange={(e) => { const s = Number(e.target.value); setSura(s); setFrom(1); setTo(Math.min(AYAH_COUNTS[s], 5)); }}>
                {Array.from({ length: 114 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n}. {SURAH_NAMES[n]} ({AYAH_COUNTS[n]})</option>
                ))}
              </Select>
            </div>
            <div>
              <label className={t.label} htmlFor="pp-from">From āyah</label>
              <input id="pp-from" type="number" min={1} max={max} className={t.input} value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div>
              <label className={t.label} htmlFor="pp-to">To āyah</label>
              <input id="pp-to" type="number" min={1} max={max} className={t.input} value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          <p className={`${t.muted} mt-2`}>
            {custom ? `${custom.label} · ${custom.word_count} words · level ${custom.level}` : 'Loading…'}
          </p>
          {custom && (
            <div className={`mt-3 max-h-64 overflow-y-auto ${t.text}`}>
              <PassageView rec={custom} size="text-xl sm:text-2xl" />
            </div>
          )}
        </div>
      )}

      {showNotes && (
        <div>
          <label className={t.label} htmlFor="pp-notes">Note for the student (optional)</label>
          <input id="pp-notes" className={t.input} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Watch the madd lengths" />
        </div>
      )}

      {replaceNote && <p className={t.muted}>{replaceNote}</p>}

      <div className="flex justify-end gap-2">
        {onCancel && <button type="button" className={t.secondary} onClick={onCancel}>Cancel</button>}
        <button type="button" className={t.primary} disabled={!chosen || busy} onClick={() => onPick(chosen, notes.trim())}>
          {busy ? 'Saving…' : submitLabel}
        </button>
      </div>
    </div>
  );
}
