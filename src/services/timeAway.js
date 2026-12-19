// Leave and absences (owner, 2026-12-18): see supabase/migrations/20261231120000_time_away.sql.
//
// A calendar week is blocked for a student's program when the student's approved absence, or their
// teacher's leave, covers a day on which they have a class. datedSchedules skips blocked weeks, so the
// classes move one week later and nothing is skipped.
//
// The blocked weeks the signed-in user may see are loaded once per login and kept here; every page
// that dates classes waits for timeAwayReady() before calling datedSchedules.

import { supabase } from './supabase';

let blocked = new Set(); // `${student_id}|${program}|${YYYY-MM-DD of the Monday}`
let loadedFor = null;
let loading = null;

export const ymdLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const blockKey = (studentId, program, monday) => `${studentId}|${program}|${typeof monday === 'string' ? monday : ymdLocal(monday)}`;
export const isBlocked = (key, extra) => blocked.has(key) || !!extra?.has(key);

/** Resolves once the signed-in user's blocked weeks are loaded (empty if signed out or on error). */
export async function timeAwayReady() {
  const { data: { session } } = await supabase.auth.getSession();
  const uid = session?.user?.id || null;
  if (!uid) { blocked = new Set(); loadedFor = null; return; }
  if (loadedFor === uid && !loading) return;
  if (!loading) {
    loading = supabase.rpc('my_blocked_weeks').then(({ data, error }) => {
      blocked = new Set(error ? [] : (data || []).map((b) => blockKey(b.student_id, b.program, b.monday)));
      loadedFor = uid;
    }).catch(() => { blocked = new Set(); loadedFor = uid; }).finally(() => { loading = null; });
  }
  await loading;
}

/** Reload after a change (leave saved or removed, a request decided). */
export async function refreshTimeAway() {
  loadedFor = null;
  await timeAwayReady();
}

export async function listTimeAway() {
  const { data, error } = await supabase.rpc('list_time_away');
  if (error) throw error;
  return data || [];
}

const rpc = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  await refreshTimeAway();
  timeAwayChanged();
  return data;
};
/** Email the other side (teacher for a request, student for a decision or move, students for leave). Never throws. */
export function notifyChange(type, id) {
  if (!id) return;
  supabase.functions.invoke('class-change-notify', { body: { type, id } }).catch(() => {});
}

export const addLeave = async (starts, ends, note) => {
  const id = await rpc('add_leave', { p_starts: starts, p_ends: ends, p_note: note || null });
  notifyChange('leave', id);
  return id;
};
export const requestAbsence = async (starts, ends, note) => {
  const id = await rpc('request_absence', { p_starts: starts, p_ends: ends, p_note: note || null });
  notifyChange('absence', id);
  return id;
};
export const decideAbsence = async (id, approve) => {
  await rpc('decide_absence', { p_id: id, p_approve: approve });
  notifyChange('absence', id);
};
export const removeTimeAway = (id) => rpc('remove_time_away', { p_id: id });

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const mondayKey = (d) => {
  const m = new Date(d);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return ymdLocal(m);
};
const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

/**
 * The weeks a new leave or absence (from–to, 'YYYY-MM-DD') would block for these class rows: the same rule
 * as the database, for previews before saving.
 */
export function blocksFor(rows, from, to) {
  const out = new Set();
  const days = {};
  rows.forEach((r) => { if (r.day_of_week) (days[`${r.student_id}|${r.program}`] ||= new Set()).add(String(r.day_of_week).toLowerCase()); });
  for (let d = parseYmd(from); d <= parseYmd(to); d.setDate(d.getDate() + 1)) {
    const dow = WEEKDAYS[d.getDay()];
    Object.entries(days).forEach(([sp, set]) => { if (set.has(dow)) out.add(`${sp}|${mondayKey(d)}`); });
  }
  return out;
}

export const fmtRange = (from, to) => {
  const a = parseYmd(from), b = parseYmd(to);
  const day = { weekday: 'short', day: 'numeric', month: 'short' };
  if (from === to) return a.toLocaleDateString('en-NZ', day);
  return `${a.toLocaleDateString('en-NZ', { day: 'numeric', month: 'short' })} – ${b.toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: a.getFullYear() !== b.getFullYear() ? 'numeric' : undefined })}`;
};

// Sidebar badges (owner, 2026-12-18). Teacher: absence requests awaiting their decision.
// Student and staff: leave and decisions they have not yet seen; opening the page marks them seen.
// Seen entries are kept per user in localStorage as `${id}:${status}`, so a later decision shows again.
const CHANGED = 'timeaway-change';
const seenKey = (uid) => `timeaway-seen:${uid}`;
const readSeen = (uid) => { try { return new Set(JSON.parse(localStorage.getItem(seenKey(uid)) || '[]')); } catch { return new Set(); } };
const uidNow = async () => (await supabase.auth.getSession()).data.session?.user?.id || null;

/** Tell badges to recount (after a change, or after a page has been seen). */
export const timeAwayChanged = () => window.dispatchEvent(new Event(CHANGED));
export const onTimeAwayChange = (fn) => { window.addEventListener(CHANGED, fn); return () => window.removeEventListener(CHANGED, fn); };

// The entries that count as news, among those not yet over.
// Student: their teacher's leave and the decisions on their own requests. Staff: every leave and request not declined.
const news = (rows, kind) => {
  const today = ymdLocal(new Date());
  return rows.filter((r) => r.ends_on >= today
    && (kind === 'student' ? !(r.student_id && r.status === 'pending') : r.status !== 'declined'));
};

// Reschedule requests and moves (services/classChanges.js) count the same way, keyed `cc:${id}:${status}`.
const listChanges = async () => { const { data } = await supabase.rpc('list_class_changes'); return data || []; };
const changeNews = (rows, kind) => rows.filter((c) => (kind === 'student' ? c.status !== 'pending' : c.status !== 'declined'));

/** Badge count for 'teacher', 'student' or 'staff'. */
export async function timeAwayBadge(kind) {
  const uid = await uidNow();
  if (!uid) return 0;
  const [rows, changes] = await Promise.all([listTimeAway().catch(() => []), listChanges().catch(() => [])]);
  if (kind === 'teacher') {
    return rows.filter((r) => r.student_id && r.status === 'pending').length + changes.filter((c) => c.status === 'pending').length;
  }
  const seen = readSeen(uid);
  return news(rows, kind).filter((r) => !seen.has(`${r.id}:${r.status}`)).length
    + changeNews(changes, kind).filter((c) => !seen.has(`cc:${c.id}:${c.status}`)).length;
}

/** Mark the entries shown on the page as seen and update the badge. Pass time-away rows and/or class changes. */
export async function markTimeAwaySeen(rows, kind, changes = []) {
  const uid = await uidNow();
  if (!uid) return;
  const seen = readSeen(uid);
  news(rows || [], kind).forEach((r) => seen.add(`${r.id}:${r.status}`));
  changeNews(changes || [], kind).forEach((c) => seen.add(`cc:${c.id}:${c.status}`));
  try { localStorage.setItem(seenKey(uid), JSON.stringify([...seen].slice(-500))); } catch { /* storage full or blocked */ }
  timeAwayChanged();
}
