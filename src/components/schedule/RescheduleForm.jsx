// Reschedule a class (owner, 2026-12-20; mockup docs/mockups/reschedule-mockup.html).
// mode 'request': a student asks their teacher. mode 'move': the teacher moves it at once.
// One class moves within its own week (Monday to Sunday); the regular time changes from a chosen week on.
// Free times come from the teacher's weekly hours and classes; times are NZ, as in the rest of the portal.
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Segmented, SelectMenu } from '../common/Picker';
import TimePicker from '../common/TimePicker';
import { datedSchedules, isFinished } from '../../services/courseItems';
import { ymdLocal } from '../../services/timeAway';
import { DAY_NAMES } from '../../services/availability';
import { classChangeOptions, classMinutes, hasHours, inHours, moveClass, oneFree, requestClassChange, weeklyFree } from '../../services/classChanges';
import { timeLabel, toMinutes } from '../../utils/time';

const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const mondayOf = (d) => addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -((d.getDay() + 6) % 7));
const fmtDay = (d) => d.toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtAt = (d) => `${fmtDay(d)}, ${d.toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' })}`;
const typeName = (t) => (t === 'main' ? 'main' : t === 'short' ? 'short' : 'make-up');
const hhmm = (t) => String(t || '').slice(0, 5);
const LABEL = 'mb-1.5 block text-xs font-medium text-gray-600';
const MAX_CHIPS = 10;

// classId: open with this class already chosen (Change on a class in the timetable or calendar).
export default function RescheduleForm({ mode = 'request', studentId, program, rows, onDone, phone = false, classId: preset = '' }) {
  const [kind, setKind] = useState('one');
  const [classId, setClassId] = useState(preset);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [type, setType] = useState('main');
  const [from, setFrom] = useState('');
  const [day, setDay] = useState(null); // 0 = Monday
  const [note, setNote] = useState('');
  const [opts, setOpts] = useState(null);
  const [busy, setBusy] = useState(false);

  const dated = useMemo(() => datedSchedules((rows || []).filter((r) => r.program === program)), [rows, program]);
  const today = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }, []);

  // One class: unfinished classes whose week has not ended, the next eight.
  // A preset class further ahead is added to the list.
  const upcoming = useMemo(() => {
    const open = dated.filter((r) => !isFinished(r) && r.start && addDays(mondayOf(r.start), 7) > new Date()).sort((a, b) => a.start - b.start);
    const list = open.slice(0, 8);
    const extra = preset && !list.some((r) => r.id === preset) && open.find((r) => r.id === preset);
    return extra ? [...list, extra] : list;
  }, [dated, preset]);
  const cls = upcoming.find((r) => r.id === classId) || null;
  const weekStart = cls ? mondayOf(cls.start) : null;
  const minutes = classMinutes(program, kind === 'one' ? cls?.class_type : type);

  // Regular time: the next unfinished class of the type gives the current time; weeks to start from.
  const ofType = useMemo(() => dated.filter((r) => r.class_type === type && !isFinished(r) && r.start && r.start > new Date())
    .sort((a, b) => a.start - b.start), [dated, type]);
  const current = (t) => dated.filter((r) => r.class_type === t && !isFinished(r)).sort((a, b) => (a.start || 0) - (b.start || 0))[0];
  const weeks = ofType.slice(0, 12).map((r) => ({ value: `${r.academic_year}-${r.week_number}`, label: `Week ${r.overall_week} · week of ${fmtDay(mondayOf(r.start))}` }));

  // Options: the selected class's week, or the coming week for regular times.
  useEffect(() => {
    let live = true;
    const start = kind === 'one' ? weekStart : mondayOf(new Date());
    if (!start || !studentId) { setOpts(null); return undefined; }
    classChangeOptions(studentId, program, start, addDays(start, 8)).then((o) => { if (live) setOpts(o); }).catch(() => { if (live) setOpts({ hours: null, classes: [], weekly: [] }); });
    return () => { live = false; };
  }, [kind, weekStart?.getTime(), studentId, program]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickClass = (id) => { setClassId(id); setDate(''); setTime(''); };
  const pickDate = (d) => { setDate(d); setTime(''); };

  // Free times and the warning for the chosen time.
  const dateObj = date ? new Date(`${date}T00:00`) : null;
  const one = cls && dateObj ? oneFree(opts, dateObj, minutes, cls.id) : null;
  const reg = kind === 'regular' && day != null ? weeklyFree(opts, day, minutes, type) : null;
  // Suggestions only when the teacher has set weekly hours; otherwise any time can be picked.
  const free = opts?.hours ? ((kind === 'one' ? one?.free : reg?.free) || []) : [];
  const tm = toMinutes(time);
  const dayIdx = kind === 'one' ? (dateObj ? (dateObj.getDay() + 6) % 7 : null) : day;
  let warn = '';
  if (time && tm != null && dayIdx != null && opts) {
    const clash = kind === 'one' ? one?.clashAt(tm) : reg?.clashAt(tm);
    if (!inHours(opts, dayIdx, tm, minutes)) warn = mode === 'move' ? 'This is outside your weekly hours.' : 'This is outside your teacher’s weekly hours.';
    if (clash) warn = mode === 'move' ? `This clashes with ${clash.mine ? 'another of this student’s classes' : 'another class of yours'}.` : `Your teacher has ${clash.mine ? 'your other class' : 'another class'} at this time.`;
  }
  const newAt = kind === 'one' && dateObj && tm != null ? new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate(), 0, tm) : null;
  const past = newAt && newAt <= new Date();

  const [fy, fw] = from ? from.split('-').map(Number) : [];
  const cur = current(type);
  const ready = kind === 'one' ? !!(cls && date && time && !past) : !!(from && day != null && time);
  let summary = null;
  if (kind === 'one' && cls && newAt) {
    summary = <>Week {cls.overall_week} {typeName(cls.class_type)} class: <s className="text-wine-400">{fmtAt(cls.start)}</s> → <b>{fmtAt(newAt)}</b></>;
  } else if (kind === 'regular' && from && day != null && time) {
    const wk = ofType.find((r) => `${r.academic_year}-${r.week_number}` === from);
    summary = <>From week {wk?.overall_week}, the {type} class moves{cur ? <> from <s className="text-wine-400">{cur.day_of_week}s, {timeLabel(hhmm(cur.class_time))}</s></> : null} to <b>{DAY_NAMES[day]}s, {timeLabel(time)}</b>.</>;
  }

  const submit = async () => {
    setBusy(true);
    const change = kind === 'one'
      ? { program, kind, scheduleId: cls.id, date, time, note: note.trim() }
      : { program, kind, classType: type, fromYear: fy, fromWeek: fw, day: DAY_NAMES[day], time, note: note.trim() };
    try {
      if (mode === 'move') { await moveClass(studentId, change); toast.success('Class moved. The student has been notified.'); }
      else { await requestClassChange(change); toast.success('Your request has been sent to your teacher.'); }
      setClassId(''); setDate(''); setTime(''); setFrom(''); setDay(null); setNote('');
      onDone?.();
    } catch (e) {
      toast.error(e.message || 'Could not save the change');
    } finally { setBusy(false); }
  };

  const chip = (on, dis) => `rounded-lg border py-1.5 text-center text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-wine-600/40 ${
    on ? 'border-wine-700 bg-wine-700 text-white' : dis ? 'border-gray-100 bg-gray-50 text-gray-300' : 'border-gray-200 bg-white text-gray-900 hover:border-gray-300'}`;

  return (
    <div>
      <div>
        <span className={LABEL}>{mode === 'move' ? 'What to change' : 'What would you like to change?'}</span>
        <Segmented ariaLabel="What to change" value={kind} onChange={(v) => { setKind(v); setTime(''); }}
          options={[{ value: 'one', label: 'One class' }, { value: 'regular', label: mode === 'move' ? 'Regular time' : 'My regular time' }]} />
      </div>

      {kind === 'one' ? (
        <>
          <div className="mt-4">
            <span className={LABEL}>Class</span>
            <SelectMenu ariaLabel="Class" value={classId} onChange={pickClass} className="w-full"
              placeholder={upcoming.length ? 'Select a class' : 'No upcoming classes'}
              options={upcoming.map((r) => ({ value: r.id, label: `Week ${r.overall_week} ${typeName(r.class_type)} class · ${fmtAt(r.start)}` }))} />
          </div>
          {cls && (
            <div className="mt-4">
              <span className={LABEL}>New day (same week)</span>
              <div className="grid grid-cols-7 gap-1.5" role="radiogroup" aria-label="New day">
                {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((d, i) => {
                  const v = ymdLocal(d);
                  const dis = d < today || (opts && !hasHours(opts, i));
                  const isCur = ymdLocal(cls.start) === v;
                  return (
                    <button key={v} type="button" role="radio" aria-checked={date === v} disabled={dis} onClick={() => pickDate(v)}
                      aria-label={d.toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long' })}
                      className={`${chip(date === v, dis)} ${isCur && date !== v ? 'border-dashed border-wine-300' : ''}`}>
                      {d.toLocaleDateString('en-NZ', { weekday: phone ? 'narrow' : 'short' })}
                      <span className={`block text-[11px] ${date === v ? 'text-wine-100' : 'text-gray-500'} ${dis ? '!text-gray-300' : ''}`}>{d.getDate()}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-xs text-gray-500">Dashed: the class’s current day.{opts?.hours ? ` Greyed-out days have passed or ${mode === 'move' ? 'are outside your hours' : 'your teacher has no hours'}.` : ''}</p>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="mt-4">
            <span className={LABEL}>Which class</span>
            <Segmented ariaLabel="Which class" value={type} onChange={(v) => { setType(v); setFrom(''); setTime(''); }} className="flex-wrap"
              options={['main', 'short'].map((t) => { const c = current(t); return { value: t, label: `${t === 'main' ? 'Main' : 'Short'} class${c?.day_of_week ? ` · ${c.day_of_week}s, ${timeLabel(hhmm(c.class_time))}` : ''}` }; })} />
          </div>
          <div className="mt-4">
            <span className={LABEL}>Starting from</span>
            <SelectMenu ariaLabel="Starting week" value={from} onChange={setFrom} className="w-full" options={weeks}
              placeholder={weeks.length ? 'Select a week' : 'No classes left to change'} />
          </div>
          <div className="mt-4">
            <span className={LABEL}>New day</span>
            <div className="grid grid-cols-7 gap-1.5" role="radiogroup" aria-label="New day">
              {DAY_NAMES.map((n, i) => {
                const dis = opts && !hasHours(opts, i);
                return (
                  <button key={n} type="button" role="radio" aria-checked={day === i} aria-label={n} disabled={dis}
                    onClick={() => { setDay(i); setTime(''); }} className={chip(day === i, dis)}>
                    {n.slice(0, phone ? 1 : 3)}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {(kind === 'one' ? date : day != null) && (
        <div className="mt-4">
          <span className={LABEL}>New time</span>
          {opts?.hours && (
            <p className="mb-1.5 text-xs text-gray-500">
              {free.length
                ? `${mode === 'move' ? 'You are' : 'Your teacher is'} free ${kind === 'one' ? `on ${dateObj.toLocaleDateString('en-NZ', { weekday: 'long' })}` : `on ${DAY_NAMES[day]}s`} at:`
                : `No free times found that day. ${mode === 'move' ? '' : 'You can still choose a time and ask.'}`}
            </p>
          )}
          <TimePicker value={time} onChange={setTime} ariaLabel="New time" suggestions={free.length ? free.slice(0, MAX_CHIPS) : undefined} />
          {warn && <p className="mt-2 text-xs text-amber-700">{warn}</p>}
          {past && <p className="mt-2 text-xs text-amber-700">This time has already passed.</p>}
        </div>
      )}

      <label className="mt-4 block">
        <span className={LABEL}>{mode === 'move' ? 'Note to the student (optional)' : 'Reason (shared with your teacher)'}</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200}
          placeholder={mode === 'move' ? 'For example: I have a meeting on Tuesday' : 'For example: a school event on Tuesday'}
          className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-wine-600/20" />
      </label>

      {summary && <p className="mt-4 rounded-md bg-wine-50 px-3 py-2.5 text-sm text-wine-900">{summary}</p>}

      <div className="mt-4 flex justify-end">
        <button type="button" disabled={!ready || busy} onClick={submit}
          className={`${phone ? 'w-full' : ''} rounded-md bg-wine-700 px-4 py-2 text-sm font-semibold text-white hover:bg-wine-800 disabled:opacity-50`}>
          {busy ? 'Saving…' : mode === 'move' ? 'Move class' : 'Send request to my teacher'}
        </button>
      </div>
    </div>
  );
}
