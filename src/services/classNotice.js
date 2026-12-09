import { formatInTimeZone, toDate } from 'date-fns-tz';
import { toast } from 'sonner';
import { supabase } from './supabase';
import { DAY_NAMES, NZ } from './availability';

/**
 * The moment a class falls: the NZ week containing `ref`, on `dayName` at
 * `time` (NZ). With `future`, a time already past moves on a week.
 */
export function nzAt(ref, dayName, time, { future = false } = {}) {
  const d = DAY_NAMES.findIndex((n) => n.toLowerCase() === String(dayName).toLowerCase());
  if (d < 0 || !time) return null;
  const iso = formatInTimeZone(ref, NZ, 'i yyyy-MM-dd').split(' ');
  const monday = new Date(`${iso[1]}T12:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() - (Number(iso[0]) - 1) + d);
  const date = monday.toISOString().slice(0, 10);
  let at = toDate(`${date}T${String(time).slice(0, 5)}:00`, { timeZone: NZ });
  if (future && at < new Date()) at = new Date(at.getTime() + 7 * 86400000);
  return at;
}

/** Email the student(s) and teacher about a class change. Never throws. */
export async function sendClassNotice(payload) {
  try {
    const { data, error } = await supabase.functions.invoke('class-notice', {
      body: { ...payload, items: payload.items.filter((i) => i.at).map((i) => ({ ...i, at: i.at.toISOString(), was: i.was?.toISOString() })) },
    });
    if (error || data?.error) throw error || new Error(data.error);
    if (data?.failed?.length) toast.warning(`Email not sent to ${data.failed.join(', ')}`);
    else toast.success(`Email sent to ${data?.sent || 0} ${data?.sent === 1 ? 'person' : 'people'}`);
  } catch (e) {
    console.error(e);
    toast.error('The change is saved, but the email could not be sent');
  }
}
