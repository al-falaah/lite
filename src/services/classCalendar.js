import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from './supabase';

// Class calendar data: dated classes from the class_events RPC and the
// signed-in user's calendar subscription link.

export const joinUrl = (l) => (l && !/^https?:\/\//i.test(l) ? `https://${l}` : l);

export function mondayOf(d) {
  const m = new Date(d);
  m.setHours(0, 0, 0, 0);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

/** Dated classes between two dates, grouped by teacher and start time. */
export async function loadClassBlocks(from, to) {
  const { data, error } = await supabase.rpc('class_events', { p_from: from.toISOString(), p_to: to.toISOString() });
  if (error) throw error;
  const groups = new Map();
  (data || []).forEach((r) => {
    const key = `${r.teacher_id || r.student_id}|${r.starts_at}|${r.class_type === 'main' ? 'main' : 'other'}`;
    const g = groups.get(key) || { key, start: new Date(r.starts_at), minutes: r.minutes, rows: [] };
    g.minutes = Math.max(g.minutes, r.minutes);
    g.rows.push(r);
    groups.set(key, g);
  });
  return [...groups.values()].map((g) => {
    const first = g.rows[0];
    return {
      ...g,
      end: new Date(g.start.getTime() + g.minutes * 60000),
      type: first.class_type,
      programs: [...new Set(g.rows.map((r) => r.program))],
      teacher: first.teacher_name,
      teacherId: first.teacher_id,
      link: g.rows.find((r) => r.meeting_link)?.meeting_link || null,
      done: g.rows.every((r) => r.status === 'completed'),
      cancelled: g.rows.every((r) => r.status === 'cancelled'),
    };
  }).sort((a, b) => a.start - b.start);
}

/** Private calendar subscription link for the signed-in user. */
export function useCalendarFeed() {
  const [token, setToken] = useState(null);
  const get = useCallback(async (reset = false) => {
    const { data, error } = await supabase.rpc('my_calendar_token', { p_reset: reset });
    if (error) { toast.error('Could not get your calendar link'); return; }
    setToken(data);
    if (reset) toast.success('New link made. The old one no longer works.');
  }, []);
  const url = token ? `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/calendar-feed?t=${token}` : '';
  const webcal = url.replace(/^https?:/, 'webcal:');
  return {
    get,
    url,
    webcal,
    google: url ? `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}` : '',
  };
}
