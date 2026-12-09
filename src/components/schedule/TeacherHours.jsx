import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Plus, X } from 'lucide-react';
import { supabase } from '../../services/supabase';
import { DAY_NAMES, zoneOptions } from '../../services/availability';
import { SelectMenu } from '../common/Picker';
import TimePicker from '../common/TimePicker';
import { toMinutes } from '../../utils/time';
import { BTN, BTN_SM, CARD, LABEL } from '../staff/styles';

// A teacher's weekly hours, in their own time zone. asAdmin: an admin is
// editing another teacher (time zone saved on the teachers row directly).
// "3 h", "1 h 30 min"
const span = (a, b) => {
  const n = (toMinutes(b) ?? 0) - (toMinutes(a) ?? 0);
  if (n <= 0) return '';
  const h = Math.floor(n / 60);
  const m = n % 60;
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ');
};
const hhmm = (t) => String(t || '').slice(0, 5);

export default function TeacherHours({ teacher, asAdmin = false, onSaved }) {
  const [tz, setTz] = useState(teacher.timezone || 'Pacific/Auckland');
  const [ranges, setRanges] = useState(null);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const zones = useMemo(() => zoneOptions([tz]), [tz]);

  useEffect(() => {
    let live = true;
    supabase.from('teacher_availability').select('day, start_time, end_time').eq('teacher_id', teacher.id).order('day').order('start_time')
      .then(({ data, error }) => {
        if (!live) return;
        if (error) toast.error('Could not load your hours');
        const list = (data || []).map((r) => ({ day: r.day, start: hhmm(r.start_time), end: hhmm(r.end_time) }));
        setRanges(list);
        setSaved(JSON.stringify(list) + (teacher.timezone || 'Pacific/Auckland'));
      });
    return () => { live = false; };
  }, [teacher.id, teacher.timezone]);

  const changed = ranges && JSON.stringify(ranges) + tz !== saved;
  const set = (i, k, v) => setRanges((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const add = (day) => setRanges((rs) => {
    const last = rs.filter((r) => r.day === day).at(-1);
    const start = last ? last.end : '09:00';
    const h = Math.min(Number(start.slice(0, 2)) + 3, 23);
    return [...rs, { day, start, end: `${String(h).padStart(2, '0')}:${start.slice(3)}` }];
  });
  const copyToWeekdays = (day) => setRanges((rs) => [
    ...rs.filter((r) => r.day > 4 || r.day === day),
    ...[0, 1, 2, 3, 4].filter((d) => d !== day).flatMap((d) => rs.filter((r) => r.day === day).map((r) => ({ ...r, day: d }))),
  ].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start)));

  const save = async () => {
    const bad = ranges.find((r) => !r.start || !r.end || r.end <= r.start);
    if (bad) { toast.error(`${DAY_NAMES[bad.day]}: the end time must be after the start time`); return; }
    setBusy(true);
    try {
      if (tz !== (teacher.timezone || 'Pacific/Auckland')) {
        const { error } = asAdmin
          ? await supabase.from('teachers').update({ timezone: tz }).eq('id', teacher.id)
          : await supabase.rpc('set_my_timezone', { p_timezone: tz });
        if (error) throw error;
      }
      const del = await supabase.from('teacher_availability').delete().eq('teacher_id', teacher.id);
      if (del.error) throw del.error;
      if (ranges.length) {
        const { error } = await supabase.from('teacher_availability')
          .insert(ranges.map((r) => ({ teacher_id: teacher.id, day: r.day, start_time: r.start, end_time: r.end })));
        if (error) throw error;
      }
      setSaved(JSON.stringify(ranges) + tz);
      toast.success('Hours saved');
      onSaved?.({ timezone: tz });
    } catch (e) {
      console.error(e);
      toast.error('Could not save the hours');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`${CARD} p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">Weekly hours</h2>
          <p className="mt-0.5 text-xs text-gray-500">When {asAdmin ? 'they' : 'you'} can teach. New students are placed in these hours.</p>
        </div>
        <div className="w-64">
          <span className={LABEL}>Time zone</span>
          <SelectMenu size="sm" value={tz} onChange={setTz} options={zones} className="w-full" />
        </div>
      </div>

      {ranges === null ? <p className="mt-4 text-sm text-gray-500">Loading…</p> : (
        <ul className="mt-4 divide-y divide-gray-100 rounded-md border border-gray-200">
          {DAY_NAMES.map((name, day) => {
            const mine = ranges.map((r, i) => ({ ...r, i })).filter((r) => r.day === day);
            return (
              <li key={name} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 text-sm">
                <span className="w-24 font-medium">{name}</span>
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  {mine.length === 0 && <span className="text-gray-400">Not available</span>}
                  {mine.map((r) => (
                    <span key={r.i} className="inline-flex items-center gap-1 rounded-md bg-gray-50 py-0.5 pl-1 pr-0.5">
                      <TimePicker from={0} value={r.start} onChange={(v) => set(r.i, 'start', v)} ariaLabel={`${name} from`} />
                      <span className="text-gray-400">–</span>
                      <TimePicker from={0} value={r.end} onChange={(v) => set(r.i, 'end', v)} ariaLabel={`${name} to`} />
                      {span(r.start, r.end) && <span className="px-1 text-xs text-gray-500">{span(r.start, r.end)}</span>}
                      <button onClick={() => setRanges((rs) => rs.filter((_, j) => j !== r.i))} className="rounded p-1 text-gray-400 hover:text-red-700" aria-label="Remove"><X className="h-3.5 w-3.5" /></button>
                    </span>
                  ))}
                </div>
                <span className="flex gap-1.5">
                  <button className={BTN_SM} onClick={() => add(day)}><Plus className="h-3.5 w-3.5" />Add</button>
                  {day < 5 && mine.length > 0 && <button className={BTN_SM} onClick={() => copyToWeekdays(day)} title="Use these hours Monday to Friday">Copy to weekdays</button>}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 flex justify-end">
        <button className={BTN} disabled={busy || !changed} onClick={save}>{busy ? 'Saving…' : 'Save hours'}</button>
      </div>
    </div>
  );
}
