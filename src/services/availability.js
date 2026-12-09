import { formatInTimeZone, toDate } from 'date-fns-tz';

// Preferred times, teacher hours and class times on one scale: minutes of a
// New Zealand week (0 = Monday 00:00 NZ), in half-hour cells.
//
// Student preferred times are 'day:band' keys in the student's own time zone
// (students.preferred_slots). Older records only have preferred_days and
// preferred_times (New Zealand bands); those count as every chosen day x
// every chosen band, in New Zealand time.

export const NZ = 'Pacific/Auckland';
export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const BANDS = [
  { id: 'morning', label: 'Morning', start: 6, end: 12, range: '6 am – 12 pm' },
  { id: 'afternoon', label: 'Afternoon', start: 12, end: 17, range: '12 – 5 pm' },
  { id: 'evening', label: 'Evening', start: 17, end: 21, range: '5 – 9 pm' },
  { id: 'night', label: 'Night', start: 21, end: 24, range: '9 pm – 12 am' },
];
export const CELL = 30; // minutes
const WEEK = 7 * 1440;

const bandOf = (s) => {
  let v = s;
  if (typeof s === 'string') { try { v = JSON.parse(s); } catch { v = s; } }
  const name = (typeof v === 'object' && v ? v.slot : v) || '';
  return BANDS.find((b) => b.label.toLowerCase() === String(name).toLowerCase())?.id || null;
};

/** Preferred times of a student (optionally an enrolment with its own). */
export function prefsOf(student, enrolment) {
  if (student?.preferred_slots?.length) {
    return { slots: student.preferred_slots, tz: student.timezone || NZ, notes: student.availability_notes || '' };
  }
  const src = enrolment?.preferred_days?.length ? enrolment : student || {};
  const days = (src.preferred_days || []).map((d) => DAY_NAMES.findIndex((n) => n.toLowerCase() === String(d).toLowerCase())).filter((i) => i >= 0);
  const bands = [...new Set((src.preferred_times || []).map(bandOf).filter(Boolean))];
  return {
    slots: days.flatMap((d) => bands.map((b) => `${DAY_KEYS[d]}:${b}`)),
    tz: NZ,
    notes: src.availability_notes || student?.availability_notes || '',
    legacy: true,
  };
}

/** preferred_days / preferred_times kept for older screens. */
export function legacyFields(slots) {
  const days = DAY_KEYS.map((k, i) => (slots.some((s) => s.startsWith(`${k}:`)) ? DAY_NAMES[i] : null)).filter(Boolean);
  const times = BANDS.filter((b) => slots.some((s) => s.endsWith(`:${b.id}`))).map((b) => b.label);
  return { preferred_days: days, preferred_times: times };
}

/** "Sat morning · Sun morning · Tue evening" */
export function slotsLabel(slots, { max = 6 } = {}) {
  const sorted = [...slots].sort((a, b) => DAY_KEYS.indexOf(a.split(':')[0]) - DAY_KEYS.indexOf(b.split(':')[0])
    || BANDS.findIndex((x) => x.id === a.split(':')[1]) - BANDS.findIndex((x) => x.id === b.split(':')[1]));
  const text = sorted.map((s) => {
    const [d, b] = s.split(':');
    return `${DAY_SHORT[DAY_KEYS.indexOf(d)]} ${b}`;
  });
  return text.length > max ? `${text.slice(0, max).join(' · ')} +${text.length - max}` : text.join(' · ');
}

// Minutes to add to a time on local weekday d (in tz) to get NZ time, for
// the coming week. Taken at midday so it is right outside DST changeovers.
const shiftCache = new Map();
function shiftFor(tz, d) {
  if (!tz || tz === NZ) return 0;
  const key = `${tz}|${d}`;
  if (shiftCache.has(key)) return shiftCache.get(key);
  const now = new Date();
  const ahead = (d - ((now.getDay() + 6) % 7) + 7) % 7 || 7;
  const day = new Date(now.getTime() + ahead * 86400000);
  const iso = formatInTimeZone(day, tz, 'yyyy-MM-dd');
  const instant = toDate(`${iso}T12:00:00`, { timeZone: tz });
  const [nzDay, hh, mm] = formatInTimeZone(instant, NZ, 'i H m').split(' ').map(Number);
  let diff = ((nzDay - 1) * 1440 + hh * 60 + mm) - (d * 1440 + 720);
  if (diff > WEEK / 2) diff -= WEEK;
  if (diff < -WEEK / 2) diff += WEEK;
  shiftCache.set(key, diff);
  return diff;
}

const wrap = (m) => ((m % WEEK) + WEEK) % WEEK;

/** Add a local range (day, from, to minutes) in tz to a set of NZ cells. */
function addRange(set, tz, d, from, to) {
  const shift = shiftFor(tz, d);
  for (let m = from; m < to; m += CELL) set.add(Math.floor(wrap(d * 1440 + m + shift) / CELL));
}

/** NZ cells a student prefers. */
export function prefCells({ slots, tz }) {
  const set = new Set();
  (slots || []).forEach((s) => {
    const [dk, bk] = s.split(':');
    const d = DAY_KEYS.indexOf(dk);
    const b = BANDS.find((x) => x.id === bk);
    if (d >= 0 && b) addRange(set, tz, d, b.start * 60, b.end * 60);
  });
  return set;
}

const mins = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };

/** NZ cells a teacher is available (teacher_availability rows in tz). */
export function availCells(rows, tz) {
  const set = new Set();
  (rows || []).forEach((r) => addRange(set, tz, r.day, mins(r.start_time), mins(r.end_time)));
  return set;
}

/** Minute of the NZ week for a class row (weekday name + time). */
export const classMinute = (dayName, time) => {
  const d = DAY_NAMES.findIndex((n) => n.toLowerCase() === String(dayName).toLowerCase());
  return d < 0 || !time ? null : d * 1440 + mins(time);
};

export const cellsOf = (start, minutes) => Array.from({ length: Math.ceil(minutes / CELL) }, (_, i) => Math.floor(wrap(start + i * CELL) / CELL));
export const allIn = (set, start, minutes) => cellsOf(start, minutes).every((c) => set.has(c));
export const anyIn = (set, start, minutes) => cellsOf(start, minutes).some((c) => set.has(c));

/** "Sat 10:00" from a minute of the week. */
export function minuteLabel(m, { long = false } = {}) {
  const d = Math.floor(wrap(m) / 1440);
  const t = wrap(m) % 1440;
  const hh = Math.floor(t / 60);
  const mm = String(t % 60).padStart(2, '0');
  return `${(long ? DAY_NAMES : DAY_SHORT)[d]} ${hh}:${mm}`;
}

/** A NZ minute of the week shown in another time zone: "Fri 10:00 pm". */
export function inZone(m, tz) {
  if (!tz || tz === NZ) return null;
  const d = Math.floor(wrap(m) / 1440);
  const t = wrap(m) % 1440;
  const now = new Date();
  const ahead = (d - ((now.getDay() + 6) % 7) + 7) % 7 || 7;
  const iso = formatInTimeZone(new Date(now.getTime() + ahead * 86400000), NZ, 'yyyy-MM-dd');
  const instant = toDate(`${iso}T${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}:00`, { timeZone: NZ });
  return formatInTimeZone(instant, tz, 'EEE h:mm a');
}

/** Time zone names for a picker, with the given ones first. */
export function zoneOptions(first = []) {
  let all = [];
  try { all = Intl.supportedValuesOf('timeZone'); } catch { all = [NZ]; }
  const top = [...new Set([...first.filter(Boolean), NZ])];
  return [...top, ...all.filter((z) => !top.includes(z))].map((z) => ({ value: z, label: z.replace(/_/g, ' ') }));
}
