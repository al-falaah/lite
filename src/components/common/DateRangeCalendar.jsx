import { useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

// Month calendar for picking one day or a range of days (leave and absence forms, owner 2026-12-18).
// First click picks a day; a second click on a later day makes it a range; a third click starts again.
// Dates are 'YYYY-MM-DD' strings in local time.

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const long = (s, opts) => parse(s).toLocaleDateString('en-NZ', opts);

/**
 * value: { from, to } ('' when nothing is picked). onChange receives the new { from, to }.
 * min / max: first and last dates that can be picked. maxDays: longest range, counting both ends.
 * marked(dateString): true to show a dot under that day (for example, the student's class days).
 */
export default function DateRangeCalendar({ value, onChange, min, max, maxDays = 62, marked, legend }) {
  const { from, to } = value;
  const [month, setMonth] = useState(() => (from || min).slice(0, 7));
  const [hover, setHover] = useState('');
  const grid = useRef(null);

  const cells = useMemo(() => {
    const first = parse(`${month}-01`);
    const lead = (first.getDay() + 6) % 7;
    const start = ymd(new Date(first.getFullYear(), first.getMonth(), 1 - lead));
    const len = Math.ceil((lead + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7) * 7;
    return Array.from({ length: len }, (_, i) => addDays(start, i));
  }, [month]);

  // A day can end the range if it is on or after `from` and within maxDays of it.
  const picking = from && from === to;
  const canEnd = (d) => picking && d > from && daysBetween(from, d) < maxDays;
  const off = (d) => d < min || (max && d > max);

  const pick = (d) => {
    if (off(d)) return;
    if (canEnd(d)) onChange({ from, to: d });
    else onChange({ from: d, to: d });
  };

  const shown = picking && hover && canEnd(hover) ? hover : to;
  const inRange = (d) => from && shown && d >= from && d <= shown;

  const monthDate = parse(`${month}-01`);
  const step = (n) => setMonth(ymd(new Date(monthDate.getFullYear(), monthDate.getMonth() + n, 1)).slice(0, 7));
  const canBack = `${month}-01` > min;
  const canNext = !max || ymd(new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 1)) <= max;

  // Arrow keys move between days; the focused day follows into the next or previous month.
  const onKey = (e, d) => {
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (!(e.key in moves)) return;
    e.preventDefault();
    const next = addDays(d, moves[e.key]);
    if (off(next)) return;
    if (next.slice(0, 7) !== month) setMonth(next.slice(0, 7));
    requestAnimationFrame(() => grid.current?.querySelector(`[data-day="${next}"]`)?.focus());
  };

  const focusDay = from && from.slice(0, 7) === month ? from : cells.find((d) => !off(d) && d.slice(0, 7) === month);

  let summary = 'Select a day, or a first and last day.';
  if (from && to && from === to) summary = `${long(from, { weekday: 'long', day: 'numeric', month: 'long' })}. To make it longer, select the last day.`;
  else if (from && to) summary = `${long(from, { weekday: 'short', day: 'numeric', month: 'short' })} to ${long(to, { weekday: 'short', day: 'numeric', month: 'short' })} (${daysBetween(from, to) + 1} days)`;

  return (
    <div className="rounded-md border border-gray-200 bg-white p-3 sm:max-w-sm">
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => step(-1)} disabled={!canBack} aria-label="Previous month"
          className="rounded p-1.5 text-gray-600 hover:bg-gray-100 disabled:opacity-30 focus:outline-none focus-visible:ring-2 focus-visible:ring-wine-600/40">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-sm font-medium text-gray-900" aria-live="polite">{monthDate.toLocaleDateString('en-NZ', { month: 'long', year: 'numeric' })}</span>
        <button type="button" onClick={() => step(1)} disabled={!canNext} aria-label="Next month"
          className="rounded p-1.5 text-gray-600 hover:bg-gray-100 disabled:opacity-30 focus:outline-none focus-visible:ring-2 focus-visible:ring-wine-600/40">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-2 grid grid-cols-7 text-center text-[11px] font-medium uppercase tracking-wide text-gray-400">
        {WEEKDAYS.map((w) => <span key={w} className="py-1">{w}</span>)}
      </div>
      <div ref={grid} role="grid" aria-label="Dates" className="grid grid-cols-7" onMouseLeave={() => setHover('')}>
        {cells.map((d) => {
          const out = d.slice(0, 7) !== month;
          const dis = off(d);
          const ends = d === from || d === shown;
          const mid = inRange(d) && !ends;
          const dot = marked?.(d);
          return (
            <div key={d} role="gridcell" className={`py-0.5 ${mid ? 'bg-wine-50' : ''} ${inRange(d) && d === from && shown !== from ? 'rounded-l-full bg-wine-50' : ''} ${inRange(d) && d === shown && shown !== from ? 'rounded-r-full bg-wine-50' : ''}`}>
              <button type="button" data-day={d} disabled={dis}
                tabIndex={d === focusDay ? 0 : -1}
                onClick={() => pick(d)} onMouseEnter={() => setHover(d)} onKeyDown={(e) => onKey(e, d)}
                aria-pressed={inRange(d)}
                aria-label={`${long(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${dot && legend ? `, ${legend}` : ''}`}
                className={`relative mx-auto flex h-9 w-9 items-center justify-center rounded-full text-sm tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-wine-600/40 ${
                  ends ? 'bg-wine-700 font-medium text-white'
                    : dis ? 'text-gray-300'
                      : mid ? 'text-wine-900 hover:bg-wine-100'
                        : out ? 'text-gray-400 hover:bg-gray-100' : 'text-gray-900 hover:bg-gray-100'}`}>
                {parse(d).getDate()}
                {dot && <span className={`absolute bottom-1 h-1 w-1 rounded-full ${ends ? 'bg-white' : dis ? 'bg-gray-300' : 'bg-wine-600'}`} />}
              </button>
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex items-start justify-between gap-3 border-t border-gray-100 pt-2 text-xs">
        <span className="text-gray-600">{summary}</span>
        {from && <button type="button" onClick={() => onChange({ from: '', to: '' })} className="shrink-0 font-medium text-wine-700 hover:underline">Clear</button>}
      </div>
      {legend && <p className="mt-1 flex items-center gap-1.5 text-xs text-gray-500"><span className="h-1 w-1 rounded-full bg-wine-600" />{legend}</p>}
    </div>
  );
}
