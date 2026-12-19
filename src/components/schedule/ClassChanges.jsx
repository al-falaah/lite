// Reschedule requests and moves (owner, 2026-12-20; mockup docs/mockups/reschedule-mockup.html).
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '../../services/supabase';
import { timeAwayReady, markTimeAwaySeen } from '../../services/timeAway';
import { classChangeOptions, classMinutes, decideClassChange, inHours, listClassChanges, oneFree, weeklyFree, withdrawClassChange } from '../../services/classChanges';
import { DAY_NAMES } from '../../services/availability';
import { timeLabel } from '../../utils/time';
import { SelectMenu } from '../common/Picker';
import { PROGRAMS } from '../../config/programs';
import RescheduleForm from './RescheduleForm';
import { BTN, BTN_2, CARD, TONES } from '../staff/styles';
import { LIVE, useLive } from '../../services/live';

const fmtAt = (s) => { const d = new Date(s); return `${d.toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' })}`; };
const hhmm = (t) => String(t || '').slice(0, 5);
const weekly = (day, time) => `${day}s, ${timeLabel(hhmm(time))}`;
const typeName = (t) => (t === 'main' ? 'main' : t === 'short' ? 'short' : 'make-up');
const mondayOf = (d) => { const m = new Date(d); m.setHours(0, 0, 0, 0); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return m; };

/** "Week 12 main class: Tue 22 Dec, 6:00 pm → Thu 24 Dec, 7:00 pm" */
export function ChangeText({ c }) {
  if (c.kind === 'one') {
    return <>Week {c.week} {typeName(c.class_type)} class: {c.old_at && <><s className="text-gray-400">{fmtAt(c.old_at)}</s> → </>}<b className="font-medium">{fmtAt(c.new_at)}</b></>;
  }
  return <>{c.class_type === 'main' ? 'Main' : 'Short'} class from week {c.week}: {c.old_day && <><s className="text-gray-400">{weekly(c.old_day, c.old_time)}</s> → </>}<b className="font-medium">{weekly(c.new_day, c.new_time)}</b></>;
}

// Within the teacher's hours, and any clash, for a pending request.
function useCheck(c) {
  const [check, setCheck] = useState(null);
  useEffect(() => {
    let live = true;
    const start = c.kind === 'one' ? mondayOf(new Date(c.new_at)) : mondayOf(new Date());
    const end = new Date(start); end.setDate(end.getDate() + 8);
    classChangeOptions(c.student_id, c.program, start, end).then((o) => {
      if (!live) return;
      const minutes = classMinutes(c.program, c.class_type);
      const [h, m] = hhmm(c.new_time).split(':').map(Number);
      const tm = h * 60 + m;
      if (c.kind === 'one') {
        const d = new Date(c.new_at); const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
        const r = oneFree(o, day, minutes, c.schedule_id);
        setCheck({ hours: inHours(o, (day.getDay() + 6) % 7, tm, minutes), clash: r.clashAt(tm), hoursSet: !!o.hours });
      } else {
        const di = DAY_NAMES.indexOf(c.new_day);
        const r = weeklyFree(o, di, minutes, c.class_type);
        setCheck({ hours: inHours(o, di, tm, minutes), clash: r.clashAt(tm), hoursSet: !!o.hours });
      }
    }).catch(() => {});
    return () => { live = false; };
  }, [c]);
  return check;
}

function RequestItem({ c, busy, onDecide }) {
  const check = useCheck(c);
  const clash = !!check?.clash;
  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-gray-900">{c.student_name}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONES.amber}`}>Reschedule · {c.kind === 'one' ? 'one class' : 'regular time'}</span>
      </div>
      <p className="mt-1 text-sm text-gray-600"><ChangeText c={c} />{c.note ? ` · “${c.note}”` : ''}</p>
      {check && (
        <p className={`mt-1 text-xs ${clash || !check.hours ? 'text-amber-700' : 'text-green-700'}`}>
          {[
            check.hoursSet && (check.hours ? '✓ Within your hours' : '⚠ Outside your weekly hours'),
            clash ? `⚠ Clashes with ${check.clash.mine ? 'another of this student’s classes' : 'another of your classes'}` : '✓ No clash with your other classes',
          ].filter(Boolean).join(' · ')}
        </p>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <button className={BTN_2} disabled={busy} onClick={() => onDecide(c, false)}>Decline</button>
        <button className={BTN} disabled={busy} onClick={() => onDecide(c, true)}>{clash || (check && !check.hours) ? 'Approve anyway' : 'Approve'}</button>
      </div>
    </li>
  );
}

/** Teacher: reschedule requests waiting for a decision. Renders nothing when there are none; onCount reports how many. */
export function ChangeRequests({ onCount, onDecided, className = '' }) {
  const [reqs, setReqs] = useState([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const list = (await listClassChanges().catch(() => [])).filter((c) => c.status === 'pending').sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    setReqs(list);
    onCount?.(list.length);
  }, [onCount]);
  useEffect(() => { load(); }, [load]);
  useLive(LIVE.requests, load);

  const decide = async (c, approve) => {
    setBusy(true);
    try {
      await decideClassChange(c.id, approve);
      toast.success(approve ? 'Approved. The class has moved and the student has been notified.' : 'Request declined. The student has been notified.');
      await load();
      onDecided?.();
    } catch (e) {
      toast.error(e.message || 'Could not save the decision');
    } finally { setBusy(false); }
  };

  if (!reqs.length) return null;
  return (
    <section className={`${CARD} p-5 ${className}`}>
      <h2 className="font-medium">Reschedule requests</h2>
      <ul className="mt-1 divide-y divide-gray-100">
        {reqs.map((c) => <RequestItem key={c.id} c={c} busy={busy} onDecide={decide} />)}
      </ul>
    </section>
  );
}

/** Teacher: move one of their students' classes directly. */
export function TeacherMoveClass({ teacher }) {
  const [list, setList] = useState([]);
  const [pick, setPick] = useState('');
  const [rows, setRows] = useState(null);
  const [recent, setRecent] = useState([]);

  const loadRecent = useCallback(() => listClassChanges().then((l) => setRecent(l.filter((c) => c.requested_by === 'teacher').slice(0, 5))).catch(() => {}), []);
  useEffect(() => {
    supabase.from('teacher_student_assignments').select('student_id, program, student:students(full_name)')
      .eq('teacher_id', teacher.id).eq('status', 'assigned')
      .then(({ data }) => setList((data || []).sort((a, b) => (a.student?.full_name || '').localeCompare(b.student?.full_name || ''))));
    loadRecent();
  }, [teacher.id, loadRecent]);

  const [studentId, program] = pick ? pick.split('|') : [];
  const loadRows = useCallback(async () => {
    if (!studentId) { setRows(null); return; }
    setRows(null);
    await timeAwayReady();
    const { data } = await supabase.from('class_schedules')
      .select('id, student_id, program, class_time, class_type, day_of_week, week_number, academic_year, status, completed_at')
      .eq('student_id', studentId).eq('program', program);
    setRows(data || []);
  }, [studentId, program]);
  useEffect(() => { loadRows(); }, [loadRows]);
  useLive(LIVE.classes, () => { loadRecent(); loadRows(); });

  return (
    <section className={`${CARD} p-5`}>
      <h2 className="font-medium">Move a class</h2>
      <p className="mt-1 text-sm text-gray-500">The change applies at once. The student is notified by email and sees the new time in their portal.</p>
      <div className="mt-4">
        <span className="mb-1.5 block text-xs font-medium text-gray-600">Student</span>
        <SelectMenu ariaLabel="Student" value={pick} onChange={setPick} className="w-full" placeholder={list.length ? 'Select a student' : 'No students assigned'}
          options={list.map((a) => ({ value: `${a.student_id}|${a.program}`, label: `${a.student?.full_name || 'Student'} · ${PROGRAMS[a.program]?.shortName || a.program}` }))} />
      </div>
      {studentId && (rows ? (
        <div className="mt-4"><RescheduleForm key={pick} mode="move" studentId={studentId} program={program} rows={rows} onDone={() => { loadRows(); loadRecent(); }} /></div>
      ) : <p className="mt-4 text-sm text-gray-500">Loading classes…</p>)}
      {recent.length > 0 && (
        <div className="mt-5 border-t border-gray-100 pt-4">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Recently moved</p>
          <ul className="mt-1 divide-y divide-gray-100">
            {recent.map((c) => <li key={c.id} className="py-2 text-sm text-gray-700"><span className="text-gray-900">{c.student_name}</span> · <ChangeText c={c} /></li>)}
          </ul>
        </div>
      )}
    </section>
  );
}

const STATUS = {
  pending: { text: 'Awaiting your teacher', tone: 'bg-amber-50 text-amber-800' },
  approved: { text: 'Approved', tone: 'bg-green-50 text-green-800' },
  declined: { text: 'Declined', tone: 'bg-gray-100 text-gray-700' },
};

/** Student: their reschedule requests and moves by the teacher. */
export function MyClassChanges({ refreshKey }) {
  const [list, setList] = useState([]);
  const load = useCallback(() => listClassChanges().then((l) => { setList(l); markTimeAwaySeen([], 'student', l); }).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load, refreshKey]);
  useLive(LIVE.requests, load);
  const withdraw = async (id) => {
    try { await withdrawClassChange(id); toast.success('Request withdrawn.'); await load(); }
    catch (e) { toast.error(e.message || 'Could not withdraw the request'); }
  };
  if (!list.length) return null;
  return (
    <ul className="mt-5 divide-y divide-gray-100 border-t border-gray-100">
      {list.map((c) => {
        const s = c.requested_by === 'teacher' ? { text: 'Moved by your teacher', tone: 'bg-gray-100 text-gray-700' } : STATUS[c.status];
        return (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
            <span className="text-gray-800"><ChangeText c={c} />{c.requested_by === 'teacher' && c.note ? <span className="text-gray-500"> · {c.note}</span> : null}</span>
            <span className="flex items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.tone}`}>{s.text}</span>
              {c.status === 'pending' && <button onClick={() => withdraw(c.id)} className="text-xs font-medium text-wine-700 hover:underline">Withdraw</button>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Staff: recent and upcoming reschedules, read-only. */
export function ChangesOverview() {
  const [list, setList] = useState(null);
  const load = useCallback(() => listClassChanges().then((l) => { setList(l); markTimeAwaySeen([], 'staff', l); }).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);
  useLive(LIVE.requests, load);
  const shown = (list || []).filter((c) => c.status !== 'declined');
  return (
    <section className={`${CARD} p-5`}>
      <h2 className="font-medium">Reschedules</h2>
      <p className="mt-1 text-sm text-gray-500">Requested by students and decided by their teacher, or moved by the teacher. Last 30 days and upcoming.</p>
      {list === null ? <p className="mt-3 text-sm text-gray-500">Loading…</p> : shown.length === 0 ? <p className="mt-3 text-sm text-gray-500">None.</p> : (
        <ul className="mt-2 divide-y divide-gray-100">
          {shown.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span><span className="font-medium text-gray-900">{c.student_name}</span><span className="text-gray-600"> · <ChangeText c={c} /></span></span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${c.status === 'approved' ? TONES.green : TONES.amber}`}>
                {c.status === 'pending' ? 'Awaiting teacher' : c.requested_by === 'teacher' ? 'Moved by teacher' : 'Approved'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
