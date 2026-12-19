// Leave and absences (owner, 2026-12-18; mockup docs/mockups/time-away-mockup.html).
// Teachers record leave for themselves; students request an absence and their teacher decides.
// Classes in that time move one week later (services/timeAway.js); nothing is skipped.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '../../services/supabase';
import { addLeave, decideAbsence, fmtRange, listTimeAway, markTimeAwaySeen, removeTimeAway, timeAwayReady, ymdLocal } from '../../services/timeAway';
import { PageHead } from '../staff/ui';
import { ChangesOverview } from './ClassChanges';
import { movesFor } from './timeAwayDates';
import DateRangeCalendar from '../common/DateRangeCalendar';
import { BTN, BTN_2, BTN_SM, CARD, INPUT, LABEL, TONES } from '../staff/styles';
import { LIVE, useLive } from '../../services/live';

const fmtDay = (d) => d.toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtClass = (d) => `${fmtDay(d)}, ${d.toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' })}`;
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

// Class rows of a teacher's students, each in the program the teacher teaches them.
async function loadTeacherRows(teacherId) {
  const { data: asg } = await supabase.from('teacher_student_assignments')
    .select('student_id, program, student:students(full_name)').eq('teacher_id', teacherId).eq('status', 'assigned');
  const list = asg || [];
  await timeAwayReady();
  const reads = await Promise.all(list.map((a) => supabase.from('class_schedules')
    .select('id, student_id, program, class_time, class_type, day_of_week, week_number, academic_year, status, completed_at')
    .eq('student_id', a.student_id).eq('program', a.program)));
  const names = Object.fromEntries(list.map((a) => [a.student_id, a.student?.full_name || 'Student']));
  return { rows: reads.flatMap((r) => r.data || []), names };
}

const classLabel = (r) => `Week ${r.week_number} ${r.class_type === 'main' ? 'main' : r.class_type === 'short' ? 'short' : 'make-up'} class`;

function Moves({ moves, names, title, empty }) {
  return (
    <div className="mt-4 border-t border-gray-100 pt-3">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{title}</p>
      {moves.length === 0 ? <p className="mt-2 text-sm text-gray-500">{empty}</p> : (
        <ul className="mt-1 divide-y divide-gray-100">
          {moves.map((m) => (
            <li key={m.id} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-1.5 text-sm">
              <span className="text-gray-900">{names ? `${names[m.student_id]} · ` : ''}{classLabel(m)}</span>
              <span className="text-gray-600"><s className="text-gray-400">{fmtDay(m.start)}</s> → {fmtClass(m.to)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Teacher portal, Calendar tab: record leave, and the leave coming up. */
export function TeacherLeave({ teacher }) {
  const [range, setRange] = useState({ from: '', to: '' });
  const [note, setNote] = useState('');
  const [data, setData] = useState(null); // { rows, names }
  const [leave, setLeave] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [d, l] = await Promise.all([loadTeacherRows(teacher.id), listTimeAway().catch(() => [])]);
    setData(d);
    setLeave(l.filter((r) => r.teacher_id === teacher.id && r.ends_on >= ymdLocal(today())));
  }, [teacher.id]);
  useEffect(() => { load().catch(() => setData({ rows: [], names: {} })); }, [load]);
  useLive(LIVE.requests, () => load().catch(() => {}));

  const { from, to } = range;
  const moves = useMemo(() => (data && from ? movesFor(data.rows, from, to) : []), [data, from, to]);

  const save = async () => {
    setBusy(true);
    try {
      await addLeave(from, to, note.trim());
      toast.success('Leave recorded. Your students’ classes have moved.');
      setRange({ from: '', to: '' }); setNote('');
      await load();
    } catch (e) {
      toast.error(e.message || 'Could not record leave');
    } finally { setBusy(false); }
  };
  const remove = async (id) => {
    try { await removeTimeAway(id); toast.success('Leave removed. The classes are back on their original dates.'); await load(); }
    catch (e) { toast.error(e.message || 'Could not remove leave'); }
  };

  return (
    <section className={`${CARD} p-5`}>
      <h2 className="font-medium">Leave</h2>
      <p className="mt-1 text-sm text-gray-500">Classes during your leave move one week later for each affected student. No lessons are skipped.</p>

      <div className="mt-4">
        <span className={LABEL}>Dates</span>
        <DateRangeCalendar value={range} onChange={setRange} min={ymdLocal(today())} maxDays={63} />
      </div>
      <label className="mt-4 block">
        <span className={LABEL}>Note to your students (optional)</span>
        <input className={INPUT} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="For example: travelling overseas" />
      </label>

      {from && (data ? (
        <>
          <Moves moves={moves} names={data.names} title="Classes that will move" empty="None of your students has a class during this time." />
          {moves.length > 0 && <p className="mt-2 text-xs text-gray-500">Each student&apos;s later classes also move one week. Students will see the new dates and your note.</p>}
        </>
      ) : <p className="mt-4 text-sm text-gray-500">Loading your classes…</p>)}

      <div className="mt-4 flex justify-end">
        <button className={BTN} disabled={!from || busy} onClick={save}>{busy ? 'Saving…' : 'Record leave'}</button>
      </div>

      {leave.length > 0 && (
        <div className="mt-5 border-t border-gray-100 pt-4">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Upcoming leave</p>
          <ul className="mt-1 divide-y divide-gray-100">
            {leave.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>{fmtRange(l.starts_on, l.ends_on)}{l.note ? <span className="text-gray-500"> · {l.note}</span> : null}</span>
                <button className={BTN_SM} onClick={() => remove(l.id)}>Remove</button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-gray-500">Removing leave returns the classes to their original dates.</p>
        </div>
      )}
    </section>
  );
}

/** Teacher portal, Home and Leave and absences: requests waiting for a decision. With showEmpty, says when there are none. */
export function AbsenceRequests({ teacher, onDecided, onCount, className = '', showEmpty = false }) {
  const [reqs, setReqs] = useState(null);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    const list = (await listTimeAway().catch(() => [])).filter((r) => r.student_id && r.status === 'pending');
    setReqs(list);
    onCount?.(list.length);
    if (list.length) setData(await loadTeacherRows(teacher.id));
  }, [teacher.id, onCount]);
  useEffect(() => { load(); }, [load]);
  useLive(LIVE.requests, load);

  const decide = async (r, approve) => {
    setBusy(r.id);
    try {
      await decideAbsence(r.id, approve);
      toast.success(approve ? 'Absence approved. The classes have moved.' : 'Absence request declined.');
      await load();
      onDecided?.();
    } catch (e) {
      toast.error(e.message || 'Could not save the decision');
    } finally { setBusy(''); }
  };

  if (!reqs?.length) {
    if (!showEmpty || !reqs) return null;
    return (
      <section className={`${CARD} p-5 ${className}`}>
        <h2 className="font-medium">Absence requests</h2>
        <p className="mt-1 text-sm text-gray-500">No requests are awaiting your decision.</p>
      </section>
    );
  }
  return (
    <section className={`${CARD} p-5 ${className}`}>
      <h2 className="font-medium">Absence requests</h2>
      <ul className="mt-1 divide-y divide-gray-100">
        {reqs.map((r) => {
          const rows = (data?.rows || []).filter((x) => x.student_id === r.student_id);
          const moves = movesFor(rows, r.starts_on, r.ends_on);
          return (
            <li key={r.id} className="py-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-gray-900">{r.student_name}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONES.amber}`}>Awaiting your decision</span>
              </div>
              <p className="mt-1 text-sm text-gray-600">{fmtRange(r.starts_on, r.ends_on)}{r.note ? ` · “${r.note}”` : ''}</p>
              {data && <Moves moves={moves} title="If approved, these classes move" empty="The student has no class during this time." />}
              {moves.length > 0 && <p className="mt-2 text-xs text-gray-500">The student&apos;s later classes also move one week.</p>}
              <div className="mt-3 flex justify-end gap-2">
                <button className={BTN_2} disabled={!!busy} onClick={() => decide(r, false)}>Decline</button>
                <button className={BTN} disabled={!!busy} onClick={() => decide(r, true)}>Approve</button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Staff: the Leave and absences page. */
export function TimeAwayPage() {
  return (
    <>
      <PageHead title="Class changes" sub="Reschedules, teacher leave and student absences." />
      <div className="mt-6 space-y-5"><ChangesOverview /><TimeAwayOverview /></div>
    </>
  );
}

/** Staff: every leave and absence, read-only. */
export function TimeAwayOverview() {
  const [list, setList] = useState(null);
  const load = useCallback(() => listTimeAway().then((l) => { setList(l); markTimeAwaySeen(l, 'staff'); }).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);
  useLive(LIVE.requests, load);
  const shown = (list || []).filter((r) => r.status !== 'declined' && r.ends_on >= ymdLocal(today()));
  return (
    <section className={`${CARD} p-5`}>
      <h2 className="font-medium">Leave and absences</h2>
      <p className="mt-1 text-sm text-gray-500">Teachers record their own leave. Students request absences, and their teacher approves or declines them.</p>
      {list === null ? <p className="mt-3 text-sm text-gray-500">Loading…</p> : shown.length === 0 ? <p className="mt-3 text-sm text-gray-500">None upcoming.</p> : (
        <ul className="mt-2 divide-y divide-gray-100">
          {shown.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>
                <span className="font-medium text-gray-900">{r.teacher_name || r.student_name}</span>
                <span className="text-gray-500"> · {r.teacher_id ? 'Teacher leave' : 'Student absence'} · {fmtRange(r.starts_on, r.ends_on)}{r.note ? ` · ${r.note}` : ''}</span>
              </span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.status === 'approved' ? TONES.green : TONES.amber}`}>{r.status === 'approved' ? 'Approved' : 'Awaiting teacher'}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
