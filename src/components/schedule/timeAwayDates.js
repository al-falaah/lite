// Date helpers for the leave and absence forms (components/schedule/TimeAway.jsx, student/StudentAbsence.jsx).
import { datedSchedules, isFinished } from '../../services/courseItems';
import { blocksFor, ymdLocal } from '../../services/timeAway';

const DAY = 86400000;
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7));
const fmtDay = (d) => d.toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' });

/** Day options from today for `days` days; weekdays (lowercase names) limits them to class days. */
export function dayOptions(days = 63, weekdays = null) {
  const t = today();
  const out = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(t, i);
    if (weekdays && !weekdays.has(d.toLocaleDateString('en-NZ', { weekday: 'long' }).toLowerCase())) continue;
    out.push({ value: ymdLocal(d), label: d.toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) });
  }
  return out;
}

/** Week options (Monday to Sunday) from this week; this week starts today. */
export function weekOptions(count = 12) {
  const t = today();
  return Array.from({ length: count }, (_, i) => {
    const m = addDays(mondayOf(t), 7 * i);
    return { value: ymdLocal(i === 0 ? t : m), label: i === 0 ? `This week (from ${fmtDay(t)})` : `Week of ${fmtDay(m)}` };
  });
}

/** Last day of `weeks` weeks starting in the week of `from` ('YYYY-MM-DD'). */
export function weeksEnd(from, weeks) {
  const [y, m, d] = from.split('-').map(Number);
  return ymdLocal(addDays(mondayOf(new Date(y, m - 1, d)), 7 * weeks - 1));
}

/**
 * Classes that a leave or absence from–to would move: those that now fall inside it, with their new dates.
 * rows: raw class_schedules rows (one program per student).
 */
export function movesFor(rows, from, to) {
  if (!rows?.length || !from || !to) return [];
  const before = datedSchedules(rows);
  const after = Object.fromEntries(datedSchedules(rows, new Date(), blocksFor(rows, from, to)).map((r) => [r.id, r]));
  const [lo, hi] = [new Date(`${from}T00:00`), new Date(new Date(`${to}T00:00`).getTime() + DAY)];
  return before
    .filter((r) => !isFinished(r) && r.start && r.start >= lo && r.start < hi && after[r.id]?.start)
    .map((r) => ({ ...r, to: after[r.id].start }))
    .sort((a, b) => a.start - b.start);
}

