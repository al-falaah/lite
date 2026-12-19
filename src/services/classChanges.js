// Rescheduling (owner, 2026-12-20): see supabase/migrations/20270101120000_class_changes.sql.
// A student asks to move one class within its week, or their regular time from a week on; their teacher
// approves or declines. Teachers can move a class directly. Approved changes are written to class_schedules.
import { supabase } from './supabase';
import { notifyChange, timeAwayChanged } from './timeAway';

export { notifyChange };
import { availCells, allIn, classMinute, CELL } from './availability';

const rpc = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  timeAwayChanged(); // recount the Class changes badges
  return data;
};

export async function listClassChanges() {
  const { data, error } = await supabase.rpc('list_class_changes');
  if (error) throw error;
  return data || [];
}

// change: { program, kind: 'one' | 'regular', scheduleId, classType, fromYear, fromWeek, day, date ('YYYY-MM-DD'), time ('HH:MM'), note }
const args = (c) => ({
  p_program: c.program, p_kind: c.kind, p_schedule: c.scheduleId || null, p_class_type: c.classType || null,
  p_from_year: c.fromYear ?? null, p_from_week: c.fromWeek ?? null, p_day: c.day || null,
  p_date: c.date || null, p_time: c.time || null, p_note: c.note || null,
});

export async function requestClassChange(c) {
  const id = await rpc('request_class_change', args(c));
  notifyChange('change', id);
  return id;
}
export async function moveClass(studentId, c) {
  const id = await rpc('move_class', { p_student: studentId, ...args(c) });
  notifyChange('change', id);
  return id;
}
export async function decideClassChange(id, approve) {
  await rpc('decide_class_change', { p_id: id, p_approve: approve });
  notifyChange('change', id);
}
export const withdrawClassChange = (id) => rpc('withdraw_class_change', { p_id: id });

/** Teacher hours, the teacher's classes from–to, and regular class times, for suggesting free times. */
export async function classChangeOptions(studentId, program, from, to) {
  const { data, error } = await supabase.rpc('class_change_options', {
    p_student: studentId, p_program: program, p_from: from.toISOString(), p_to: to.toISOString(),
  });
  if (error) throw error;
  const rows = data || [];
  const hours = rows.filter((r) => r.row_kind === 'hours');
  return {
    hours: hours.length ? availCells(hours, hours[0].tz) : null, // NZ half-hour cells, or null when no hours are set
    classes: rows.filter((r) => r.row_kind === 'class').map((r) => ({ id: r.schedule_id, start: new Date(r.starts_at), minutes: r.minutes, mine: r.mine })),
    weekly: rows.filter((r) => r.row_kind === 'weekly').map((r) => ({ minute: classMinute(r.day_name, r.start_time), minutes: r.minutes, mine: r.mine, classType: r.class_type })),
  };
}

export const classMinutes = (program, type) => (type === 'main' ? (program === 'essentials' ? 120 : 60) : type === 'short' ? 30 : 60);

const WEEK = 7 * 1440;
const overlaps = (a, am, b, bm) => a < b + bm && b < a + am;
const overlapsWeekly = (a, am, b, bm) => [-WEEK, 0, WEEK].some((k) => overlaps(a, am, b + k, bm));
const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const FROM = 6 * 60;
const TO = 22 * 60;

/** Within the teacher's hours (true when none are set). dayIdx 0 = Monday, minute of the day. */
export const inHours = (opts, dayIdx, m, minutes) => !opts?.hours || allIn(opts.hours, dayIdx * 1440 + m, minutes);
/** Does the teacher have any hours that day? */
export const hasHours = (opts, dayIdx) => !opts?.hours || Array.from({ length: 48 }, (_, i) => i).some((i) => opts.hours.has((dayIdx * 1440 + i * CELL) / CELL));

/** One class on `date` (a local Date at midnight): free start times ('HH:MM') and the clash at a given time. */
export function oneFree(opts, date, minutes, movingId, studentId = null) {
  const dayIdx = (date.getDay() + 6) % 7;
  const busy = (opts?.classes || []).filter((c) => c.id !== movingId);
  const clashAt = (m) => {
    const start = new Date(date); start.setHours(0, m, 0, 0);
    return busy.find((c) => overlaps(start.getTime(), minutes * 60000, c.start.getTime(), c.minutes * 60000)) || null;
  };
  const free = [];
  for (let m = FROM; m + minutes <= TO + 60; m += CELL) {
    const start = new Date(date); start.setHours(0, m, 0, 0);
    if (start <= new Date()) continue;
    if (inHours(opts, dayIdx, m, minutes) && !clashAt(m)) free.push(hm(m));
  }
  return { free, clashAt, studentId };
}

/** Regular time on weekday dayIdx: free start times, and the clash at a given minute of the day. */
export function weeklyFree(opts, dayIdx, minutes, classType) {
  const busy = (opts?.weekly || []).filter((w) => w.minute != null && !(w.mine && w.classType === classType));
  const clashAt = (m) => busy.find((w) => overlapsWeekly(dayIdx * 1440 + m, minutes, w.minute, w.minutes)) || null;
  const free = [];
  for (let m = FROM; m + minutes <= TO + 60; m += CELL) if (inHours(opts, dayIdx, m, minutes) && !clashAt(m)) free.push(hm(m));
  return { free, clashAt };
}
