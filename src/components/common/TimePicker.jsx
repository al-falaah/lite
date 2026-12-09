import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock } from 'lucide-react';
import { fromMinutes, parseTime, timeLabel, toMinutes } from '../../utils/time';

// Time picker in place of the browser's <input type="time">.
// value / onChange use 24-hour "HH:MM". A button shows "9:00 am"; it opens a
// list in `step`-minute steps, grouped morning / afternoon / evening, with a
// box to type a time ("930", "2pm", "14:30").
// suggestions: common times shown as one-tap chips, with "Other time…" for
// the full list.

const PARTS = [
  { label: 'Morning', from: 0 },
  { label: 'Afternoon', from: 12 * 60 },
  { label: 'Evening', from: 17 * 60 },
];
const partOf = (n) => [...PARTS].reverse().find((p) => n >= p.from);

const SIZES = {
  sm: 'rounded-md px-2.5 py-1.5 text-sm',
  md: 'rounded-md px-3 py-2 text-sm',
};

export default function TimePicker({ value, onChange, step = 30, from = 6 * 60, to = 23 * 60 + 30, ariaLabel = 'Time', size = 'sm', className = '', suggestions, placeholder = 'Time' }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  const menu = useRef(null);
  const list = useRef(null);
  const input = useRef(null);
  const scrolled = useRef(false); // opened at the chosen time already

  const times = useMemo(() => {
    const out = [];
    for (let n = from; n <= to; n += step) out.push(fromMinutes(n));
    const v = toMinutes(value);
    if (v != null && !out.includes(value)) { out.push(fromMinutes(v)); out.sort((a, b) => toMinutes(a) - toMinutes(b)); }
    return out;
  }, [from, to, step, value]);

  const typed = parseTime(text);
  // While typing, highlight the nearest time in the list.
  const near = useMemo(() => {
    const target = toMinutes(typed ?? value);
    if (target == null) return null;
    return times.reduce((best, t) => (Math.abs(toMinutes(t) - target) < Math.abs(toMinutes(best) - target) ? t : best), times[0]);
  }, [typed, value, times]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (ref.current?.contains(e.target) || menu.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Drawn on top of the page so windows cannot cut it off; flips upward
  // when there is more room above.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = (e) => {
      // Scrolling the list itself does not move the menu.
      if (e && menu.current?.contains(e.target)) return;
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 8;
      const above = r.top - 8;
      const up = below < 300 && above > below;
      setPos({
        left: Math.min(Math.max(8, r.left), window.innerWidth - 232),
        top: up ? undefined : r.bottom + 4,
        bottom: up ? window.innerHeight - r.top + 4 : undefined,
        listMax: Math.max(140, Math.min(260, (up ? above : below) - 100)),
      });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [open]);

  // Open scrolled to the chosen time once; after that, only typing moves the
  // list, so the user can scroll freely.
  useEffect(() => {
    if (!open || !near || !list.current) return;
    if (!typed && scrolled.current) return;
    list.current.querySelector(`[data-t="${near}"]`)?.scrollIntoView({ block: typed ? 'nearest' : 'center' });
    scrolled.current = true;
  }, [open, near, typed, pos]);

  const show = () => { setText(''); scrolled.current = false; setOpen(true); setTimeout(() => input.current?.focus(), 0); };
  const choose = (t) => { if (t) onChange(t); setOpen(false); };
  const jump = (p) => {
    const first = times.find((t) => toMinutes(t) >= p.from);
    if (first) list.current?.querySelector(`[data-t="${first}"]`)?.scrollIntoView({ block: 'start' });
  };

  const onKey = (e) => {
    if (e.key === 'Escape' || e.key === 'Tab') { setOpen(false); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const i = Math.max(0, times.indexOf(near ?? times[0]));
      const next = times[(i + (e.key === 'ArrowDown' ? 1 : -1) + times.length) % times.length];
      setText(timeLabel(next));
      return;
    }
    if (e.key === 'Enter') { e.preventDefault(); choose(typed || near); }
  };

  const trigger = suggestions ? (
    <button type="button" onClick={() => (open ? setOpen(false) : show())} aria-haspopup="listbox" aria-expanded={open} aria-label={ariaLabel}
      className={`inline-flex items-center gap-1.5 rounded-full border border-dashed px-3 py-1.5 text-xs ${value && !suggestions.includes(value) ? 'border-wine-700 bg-wine-700 font-medium text-white' : 'border-gray-300 text-gray-600 hover:border-gray-400'}`}>
      {value && !suggestions.includes(value) ? timeLabel(value) : 'Other time…'}
    </button>
  ) : (
    <button type="button" onClick={() => (open ? setOpen(false) : show())} aria-haspopup="listbox" aria-expanded={open} aria-label={ariaLabel}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap border bg-white tabular-nums hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-wine-600/40 ${open ? 'border-wine-600 ring-2 ring-wine-600/15' : 'border-gray-300'} ${SIZES[size] || SIZES.sm} ${className}`}>
      <Clock className="h-3.5 w-3.5 shrink-0 text-gray-400" />
      <span className={value ? 'text-gray-900' : 'text-gray-400'}>{value ? timeLabel(value) : placeholder}</span>
    </button>
  );

  let lastPart;
  return (
    <div ref={ref} className={suggestions ? `flex flex-wrap gap-1.5 ${className}` : 'relative inline-block'}>
      {suggestions?.map((t) => (
        <button key={t} type="button" onClick={() => onChange(t)}
          className={`rounded-full border px-3 py-1.5 text-xs tabular-nums ${t === value ? 'border-wine-700 bg-wine-700 font-medium text-white' : 'border-gray-300 text-gray-700 hover:border-gray-400'}`}>
          {timeLabel(t)}
        </button>
      ))}
      {trigger}
      {open && pos && createPortal(
        <div ref={menu} onKeyDown={onKey} style={{ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom, zIndex: 1000 }}
          className="w-56 rounded-lg border border-gray-200 bg-white text-sm shadow-lg">
          <div className="border-b border-gray-100 p-2">
            <input ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a time, e.g. 9:30 or 2pm"
              className={`w-full rounded-md border px-2.5 py-1.5 text-sm focus:outline-none ${text && !typed ? 'border-red-300' : 'border-gray-300 focus:border-wine-600'}`} />
            {typed && !times.includes(typed) && (
              <button type="button" onClick={() => choose(typed)} className="mt-1.5 w-full rounded-md bg-wine-50 px-2.5 py-1.5 text-left text-wine-800 hover:bg-wine-100">
                Use {timeLabel(typed)}
              </button>
            )}
          </div>
          <div className="flex gap-1 border-b border-gray-100 px-2 py-1.5 text-xs">
            {PARTS.filter((p) => times.some((t) => partOf(toMinutes(t)) === p)).map((p) => (
              <button key={p.label} type="button" onClick={() => jump(p)} className="rounded-full px-2.5 py-1 text-gray-600 hover:bg-gray-100">{p.label}</button>
            ))}
          </div>
          <ul ref={list} role="listbox" aria-label={ariaLabel} className="overflow-y-auto p-1" style={{ maxHeight: pos.listMax }}>
            {times.map((t) => {
              const part = partOf(toMinutes(t));
              const head = part !== lastPart;
              lastPart = part;
              const sel = t === value;
              const hi = t === near && !sel && text;
              return (
                <li key={t}>
                  {head && <p className="px-2 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-gray-400">{part.label}</p>}
                  <button type="button" data-t={t} role="option" aria-selected={sel} onClick={() => choose(t)}
                    className={`flex w-full items-center justify-between rounded-md px-3 py-1.5 text-left tabular-nums ${sel ? 'bg-wine-700 font-medium text-white' : hi ? 'bg-gray-100' : 'hover:bg-gray-100'}`}>
                    {timeLabel(t)}{sel && <span aria-hidden>✓</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>,
        document.body,
      )}
    </div>
  );
}
