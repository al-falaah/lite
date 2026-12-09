import { useEffect, useRef, useState } from 'react';

// Date typed as DD / MM / YYYY, in place of the browser's date input.
// Each part moves on to the next by itself; on phones the number keypad
// opens. value / onChange use "YYYY-MM-DD", or '' while incomplete or wrong.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const daysIn = (y, m) => new Date(y, m, 0).getDate();
const pad = (n) => String(n).padStart(2, '0');

const split = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
  return m ? { d: m[3], m: m[2], y: m[1] } : { d: '', m: '', y: '' };
};

function check({ d, m, y }, { minYear, maxDate }) {
  if (!d || !m || y.length < 4) return { value: '', error: '' };
  const day = Number(d); const month = Number(m); const year = Number(y);
  if (month < 1 || month > 12) return { value: '', error: 'The month must be 1 to 12.' };
  if (day < 1) return { value: '', error: 'The day must be 1 or more.' };
  if (day > daysIn(year, month)) return { value: '', error: `${MONTHS[month - 1]} ${year} has ${daysIn(year, month)} days.` };
  if (year < minYear) return { value: '', error: `The year must be ${minYear} or later.` };
  const date = new Date(year, month - 1, day);
  if (maxDate && date > maxDate) return { value: '', error: 'This date is in the future.' };
  return { value: `${year}-${pad(month)}-${pad(day)}`, error: '', date };
}

const ageOn = (date) => {
  const t = new Date();
  let a = t.getFullYear() - date.getFullYear();
  if (t.getMonth() < date.getMonth() || (t.getMonth() === date.getMonth() && t.getDate() < date.getDate())) a -= 1;
  return a;
};

export default function DateField({ label, name, value, onChange, required = false, showAge = false, minYear = new Date().getFullYear() - 100, maxDate = new Date() }) {
  const [parts, setParts] = useState(() => split(value));
  const [focused, setFocused] = useState(false);
  const refs = { d: useRef(null), m: useRef(null), y: useRef(null) };
  const result = check(parts, { minYear, maxDate });

  // Follow a value set from outside (e.g. a saved draft).
  useEffect(() => {
    if (value && value !== result.value) setParts(split(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const update = (next) => {
    setParts(next);
    const r = check(next, { minYear, maxDate });
    if (r.value !== value) onChange(r.value);
  };

  const ORDER = ['d', 'm', 'y'];
  const LEN = { d: 2, m: 2, y: 4 };
  const move = (k, dir) => refs[ORDER[ORDER.indexOf(k) + dir]]?.current?.focus();

  const onType = (k) => (e) => {
    const raw = e.target.value;
    // "/", "-", "." or space moves on (and pads a single digit: 3/ → 03).
    if (/[/\-. ]$/.test(raw) && k !== 'y') {
      const digits = raw.replace(/\D/g, '');
      if (digits) { update({ ...parts, [k]: pad(digits) }); move(k, 1); }
      return;
    }
    const digits = raw.replace(/\D/g, '').slice(0, LEN[k]);
    // A first digit that cannot start a two-digit day (4-9) or month (2-9) is complete on its own.
    const single = digits.length === 1 && ((k === 'd' && Number(digits) > 3) || (k === 'm' && Number(digits) > 1));
    const next = single ? pad(digits) : digits;
    update({ ...parts, [k]: next });
    if (next.length === LEN[k]) move(k, 1);
  };

  const onKey = (k) => (e) => {
    if (e.key === 'Backspace' && !parts[k]) { e.preventDefault(); move(k, -1); }
    if (e.key === 'ArrowLeft' && e.target.selectionStart === 0) move(k, -1);
    if (e.key === 'ArrowRight' && e.target.selectionStart === e.target.value.length) move(k, 1);
  };

  const box = `flex items-center gap-1 rounded-lg border bg-white px-3 py-2 tabular-nums ${
    result.error && !focused ? 'border-red-400' : focused ? 'border-wine-600 ring-2 ring-wine-500/20' : 'border-gray-300'}`;
  const part = 'bg-transparent p-0 text-center placeholder:text-gray-400 focus:outline-none';

  return (
    <div className="mb-4">
      {label && (
        <label htmlFor={`${name}-d`} className="mb-1 block text-sm font-medium text-gray-700">
          {label}{required && <span className="ml-1 text-red-500">*</span>}
        </label>
      )}
      <div className={box} onClick={(e) => { if (e.target === e.currentTarget) refs[parts.d ? (parts.m ? 'y' : 'm') : 'd'].current?.focus(); }}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
        <input ref={refs.d} id={`${name}-d`} value={parts.d} onChange={onType('d')} onKeyDown={onKey('d')} inputMode="numeric" autoComplete="bday-day" placeholder="DD" aria-label="Day" className={`${part} w-7`} />
        <span className="text-gray-400">/</span>
        <input ref={refs.m} value={parts.m} onChange={onType('m')} onKeyDown={onKey('m')} inputMode="numeric" autoComplete="bday-month" placeholder="MM" aria-label="Month" className={`${part} w-7`} />
        <span className="text-gray-400">/</span>
        <input ref={refs.y} value={parts.y} onChange={onType('y')} onKeyDown={onKey('y')} inputMode="numeric" autoComplete="bday-year" placeholder="YYYY" aria-label="Year" className={`${part} w-12`} />
      </div>
      {result.error && !focused ? (
        <p className="mt-1 text-xs text-red-700">{result.error}</p>
      ) : result.date ? (
        <p className="mt-1 text-xs text-gray-600">
          {result.date.getDate()} {MONTHS[result.date.getMonth()]} {result.date.getFullYear()}{showAge ? ` · age ${ageOn(result.date)}` : ''}
        </p>
      ) : (
        <p className="mt-1 text-xs text-gray-500">Type the numbers. It moves to the next part by itself.</p>
      )}
    </div>
  );
}
