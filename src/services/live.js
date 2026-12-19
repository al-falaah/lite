// Live updates (owner, 2026-12-20): the database sends a private broadcast, {table}, to everyone a change
// concerns (supabase/migrations/20270103120000_live_updates.sql). Pages listen with useLive and reload.
// One channel per signed-in user, plus the staff channel (only staff are allowed to join it).
import { useEffect, useRef } from 'react';
import { supabase } from './supabase';
import { timeAwayChanged } from './timeAway';

const listeners = new Set(); // { tables: Set, fn }
let channels = [];
let uid = null;
let started = false;
let hiddenAt = 0;
const AWAY_MS = 20000;

// Reload at midnight, so "today" moves on when a page stays open.
function atMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
  setTimeout(() => { emit(null); atMidnight(); }, next - now);
}

// table null = reload everything (back to the page, reconnected, or a new day).
function emit(table) {
  listeners.forEach((l) => { if (!table || !l.tables || l.tables.has(table)) l.fn(table); });
  // Badges for requests and leave already listen for this event.
  if (!table || table === 'class_changes' || table === 'time_away') timeAwayChanged();
}

async function join(session) {
  const next = session?.user?.id || null;
  if (next === uid) return;
  channels.forEach((c) => supabase.removeChannel(c));
  channels = [];
  uid = next;
  if (!uid) return;
  await supabase.realtime.setAuth(session.access_token);
  // Only staff may join the staff topic (row security on realtime.messages).
  const { data: me } = await supabase.from('profiles').select('is_admin').eq('id', uid).maybeSingle();
  if (uid !== next) return; // signed out or switched meanwhile
  channels = [`live:${uid}`, ...(me?.is_admin ? ['live:staff'] : [])].map((topic) => {
    let lost = false;
    return supabase
      .channel(topic, { config: { private: true } })
      .on('broadcast', { event: 'change' }, ({ payload }) => emit(payload?.table))
      .subscribe((status) => {
        // Changes made while the connection was down were missed: reload once it is back.
        if (status === 'SUBSCRIBED' && lost) { lost = false; emit(null); }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') lost = true;
      });
  });
}

function start() {
  if (started) return;
  started = true;
  supabase.auth.getSession().then(({ data }) => join(data.session));
  supabase.auth.onAuthStateChange((_e, session) => { join(session); });
  // Back to the page (tab or installed app) after a while: reload what it shows.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > AWAY_MS) emit(null);
    hiddenAt = 0;
  });
  atMidnight();
}

/** Calls fn after any of the tables changes (debounced, so a burst of changes reloads once). */
export function onLive(tables, fn, wait = 400) {
  start();
  let t = null;
  const l = { tables: tables ? new Set(tables) : null, fn: (table) => { clearTimeout(t); t = setTimeout(() => fn(table), wait); } };
  listeners.add(l);
  return () => { clearTimeout(t); listeners.delete(l); };
}

/** Hook form of onLive; fn may change between renders. */
export function useLive(tables, fn, enabled = true) {
  const ref = useRef(fn);
  ref.current = fn;
  const key = (tables || []).join(',');
  useEffect(() => {
    if (!enabled) return undefined;
    return onLive(key ? key.split(',') : null, (table) => ref.current(table));
  }, [key, enabled]);
}

// Tables by subject, for the pages that listen.
export const LIVE = {
  classes: ['class_schedules', 'class_changes', 'time_away', 'teacher_student_assignments'],
  requests: ['class_changes', 'time_away'],
  tests: ['test_attempts', 'oral_test_attempts', 'student_program_results', 'certificates'],
  feedback: ['week_feedback'],
  office: ['applications', 'store_orders', 'enrollments', 'certificates', 'class_schedules', 'test_attempts', 'student_program_results', 'teacher_student_assignments'],
};
