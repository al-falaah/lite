import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { supabase, teachers } from '../../services/supabase';
import { PROGRAMS } from '../../config/programs';
import { Segmented, SelectMenu } from '../common/Picker';
import { datedSchedules, isFinished, weeksPerYear } from '../../services/courseItems';
import { nzAt, sendClassNotice } from '../../services/classNotice';
import NoticeFields from '../schedule/NoticeFields';
import TimePicker from '../common/TimePicker';
import { createTimetable } from '../../services/timetable';
import PlacementBoard from '../schedule/PlacementBoard';
import { slotsLabel } from '../../services/availability';
import { PageHead, TableCard, Pill, Modal } from '../staff/ui';
import { BTN, BTN_2, BTN_DANGER, BTN_SM, CARD, INPUT, LABEL, SEARCH, THEAD } from '../staff/styles';
import { timeAwayReady } from '../../services/timeAway';

// Registrar: weekly class times per student and program.
// Left: enrolled students, those without a timetable first. Right: the
// student's availability, then either a form to create the timetable or the
// current week's classes with tools to move a class, change the weekly times
// or add a makeup class. Below: every class this week.

const DAY = 86400000;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAY_OPTIONS = DAYS.map((d) => ({ value: d, label: d }));
const short = (p) => PROGRAMS[p]?.shortName || p;
const hhmm = (t) => (t ? String(t).slice(0, 5) : '');
const time12 = (t) => {
  if (!t) return '';
  const [h, m] = String(t).split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'pm' : 'am'}`;
};
const when = (d) => d.toLocaleString('en-NZ', { weekday: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const slot = (s) => {
  let v = s;
  if (typeof s === 'string') { try { v = JSON.parse(s); } catch { return s; } }
  if (v && typeof v === 'object') return [v.slot, v.user_time && `${v.user_time} theirs`, v.nz_time && `${v.nz_time} NZ`].filter(Boolean).join(' · ');
  return String(v);
};
function mondayOf(d) {
  const m = new Date(d);
  m.setHours(0, 0, 0, 0);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}
const TYPE = { main: 'main', short: 'short', makeup: 'makeup' };
// Times already used in this timetable, offered as one-tap choices.
const usedTimes = (rows) => {
  const t = [...new Set((rows || []).map((r) => hhmm(r.class_time)).filter(Boolean))].sort().slice(0, 6);
  return t.length ? t : undefined;
};

export default function ClassScheduler() {
  const [people, setPeople] = useState([]); // enrolled students with enrollments
  const [hasTable, setHasTable] = useState(new Set()); // `${student}:${program}`
  const [assigned, setAssigned] = useState({}); // `${student}:${program}` -> assignment
  const [teacherList, setTeacherList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState('place');
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(null); // student id
  const [week, setWeek] = useState(null); // this week's classes for everyone

  const load = useCallback(async () => {
    const [s, first, a, t] = await Promise.all([
      supabase.from('students')
        .select('id, full_name, email, student_id, status, gender, timezone, preferred_slots, preferred_days, preferred_times, availability_notes, enrollments(id, program, status, created_at, preferred_days, preferred_times, timezone, availability_notes)')
        .eq('status', 'enrolled').order('full_name'),
      // One row per timetable: the first main class.
      supabase.from('class_schedules').select('student_id, program').eq('academic_year', 1).eq('week_number', 1).eq('class_type', 'main'),
      supabase.from('teacher_student_assignments').select('id, student_id, teacher_id, program, teacher:teachers(full_name)').eq('status', 'assigned'),
      teachers.getAll(),
    ]);
    if (s.error) toast.error('Could not load students');
    setPeople((s.data || []).map((p) => ({ ...p, enrollments: (p.enrollments || []).filter((e) => e.status === 'active') })).filter((p) => p.enrollments.length));
    setHasTable(new Set((first.data || []).map((r) => `${r.student_id}:${r.program}`)));
    setAssigned(Object.fromEntries((a.data || []).map((r) => [`${r.student_id}:${r.program}`, r])));
    setTeacherList((t.data || []).filter((x) => x.is_active !== false));
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const needs = useCallback((p) => p.enrollments.some((e) => !hasTable.has(`${p.id}:${e.program}`)), [hasTable]);
  const needCount = people.filter(needs).length;
  const waitingCount = people.reduce((n, p) => n + p.enrollments.filter((e) => !hasTable.has(`${p.id}:${e.program}`)).length, 0);
  const list = people.filter((p) => (tab === 'needs' ? needs(p) : true))
    .filter((p) => { const t = q.trim().toLowerCase(); return !t || p.full_name?.toLowerCase().includes(t) || p.email?.toLowerCase().includes(t); });

  useEffect(() => {
    if (!loading && !sel && list.length) setSel(list[0].id);
  }, [loading, sel, list]);

  // Every class this week, from one read per student with a timetable.
  const loadWeek = useCallback(async () => {
    const ids = [...new Set([...hasTable].map((k) => k.split(':')[0]))].filter((id) => people.some((p) => p.id === id));
    await timeAwayReady(); // leave and absences move classes (services/timeAway.js)
    const reads = await Promise.all(ids.map((id) => supabase.from('class_schedules')
      .select('id, student_id, program, class_time, class_type, day_of_week, week_number, academic_year, status, completed_at')
      .eq('student_id', id)));
    const now = new Date();
    const mon = mondayOf(now);
    const sun = new Date(mon.getTime() + 7 * DAY);
    const rows = reads.flatMap((r) => datedSchedules(r.data || [], now)).filter((r) => r.start && r.start >= mon && r.start < sun);
    setWeek(rows.sort((x, y) => x.start - y.start));
  }, [hasTable, people]);
  useEffect(() => { if (!loading) loadWeek(); }, [loading, loadWeek]);

  const nameOf = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p.full_name])), [people]);
  const current = people.find((p) => p.id === sel);
  const refresh = async () => { await load(); };

  const mon = mondayOf(new Date());
  const sunLabel = new Date(mon.getTime() + 6 * DAY);

  return (
    <>
      <PageHead title="Scheduling" sub="Place new students with a teacher and weekly class times. Teachers and students see them in their portals and calendars.">
        <Segmented size="sm" value={view} onChange={setView} ariaLabel="View"
          options={[{ value: 'place', label: `Place students · ${waitingCount}` }, { value: 'manage', label: 'Timetables' }]} />
      </PageHead>

      {view === 'place' ? (loading ? <p className="mt-6 text-sm text-gray-500">Loading…</p> : (
        <PlacementBoard people={people} hasTable={hasTable} assigned={assigned} teacherList={teacherList}
          onPlaced={async () => { await refresh(); loadWeek(); }} onReschedule={() => setView('manage')} />
      )) : (
      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        <div className={`${CARD} self-start overflow-hidden`}>
          <div className="space-y-2 border-b border-gray-100 p-3">
            <Segmented size="sm" value={tab} onChange={setTab} className="w-full [&>button]:flex-1" ariaLabel="Students"
              options={[{ value: 'needs', label: `Needs a timetable · ${needCount}` }, { value: 'all', label: `All · ${people.length}` }]} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className={`${SEARCH} max-w-none`} />
          </div>
          {loading ? <p className="px-4 py-6 text-sm text-gray-500">Loading…</p> : list.length === 0 ? (
            <p className="px-4 py-6 text-sm text-gray-500">{tab === 'needs' ? 'Every student has a timetable.' : 'No students.'}</p>
          ) : (
            <ul className="max-h-[560px] divide-y divide-gray-100 overflow-y-auto text-sm">
              {list.map((p) => {
                const avail = p.enrollments[0]?.preferred_days?.length ? p.enrollments[0] : p;
                return (
                  <li key={p.id}>
                    <button onClick={() => setSel(p.id)} className={`block w-full px-4 py-3 text-left ${sel === p.id ? 'bg-wine-50/60' : 'hover:bg-gray-50'}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{p.full_name}</span>
                        {needs(p) && tab === 'all' && <Pill tone="amber">No timetable</Pill>}
                      </div>
                      <div className="text-xs text-gray-500">
                        {p.enrollments.map((e) => short(e.program)).join(', ')}
                        {avail.preferred_days?.length ? ` · prefers ${avail.preferred_days.map((d) => d.slice(0, 3)).join(', ')}` : ''}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="space-y-5 lg:col-span-2">
          {current ? (
            <StudentTimetable
              key={current.id}
              student={current}
              hasTable={hasTable}
              assigned={assigned}
              teacherList={teacherList}
              onChanged={async () => { await refresh(); loadWeek(); }}
            />
          ) : !loading && <div className={`${CARD} p-6 text-sm text-gray-500`}>Choose a student.</div>}

          <TableCard className="" loading={week === null} empty={week?.length === 0} emptyText="No classes this week.">
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3">
              <h2 className="font-medium">This week</h2>
              <span className="text-xs text-gray-500">
                {mon.toLocaleDateString('en-NZ', { day: 'numeric', month: 'short' })}–{sunLabel.toLocaleDateString('en-NZ', { day: 'numeric', month: 'short' })} · {week?.length || 0} classes
              </span>
            </div>
            <table className="w-full min-w-[560px] text-sm">
              <thead className={THEAD}>
                <tr><th className="px-5 py-2.5">When</th><th className="px-3">Student</th><th className="px-3">Teacher</th><th className="px-3">Class</th><th className="px-5 text-right">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(week || []).map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-2.5">{when(r.start)}</td>
                    <td className="px-3">{nameOf[r.student_id] || '–'}</td>
                    <td className="px-3 text-gray-600">{assigned[`${r.student_id}:${r.program}`]?.teacher?.full_name || <span className="text-red-700">None</span>}</td>
                    <td className="px-3 text-gray-600">{short(r.program)} · Week {r.overall_week} {TYPE[r.class_type] || r.class_type}</td>
                    <td className="px-5 text-right">{r.status === 'completed' ? <Pill tone="green">Done</Pill> : r.status === 'cancelled' ? <Pill tone="red">Cancelled</Pill> : r.start < new Date() ? <Pill tone="amber">Not marked</Pill> : <Pill>Upcoming</Pill>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>
        </div>
      </div>
      )}
    </>
  );
}

function StudentTimetable({ student: p, hasTable, assigned, teacherList, onChanged }) {
  const [program, setProgram] = useState(p.enrollments[0].program);
  const [rows, setRows] = useState(null);
  const [modal, setModal] = useState(null); // { kind: 'move' | 'cancel' | 'weekly' | 'makeup' | 'reset', row? }
  const key = `${p.id}:${program}`;
  const exists = hasTable.has(key);
  const enrolment = p.enrollments.find((e) => e.program === program);
  const avail = enrolment?.preferred_days?.length ? enrolment : p;

  const loadRows = useCallback(async () => {
    const [{ data }] = await Promise.all([supabase.from('class_schedules').select('*').eq('student_id', p.id).eq('program', program), timeAwayReady()]);
    setRows(datedSchedules(data || []));
  }, [p.id, program]);
  useEffect(() => { setRows(null); loadRows(); }, [loadRows]);

  const pending = (rows || []).filter((r) => !isFinished(r));
  const weekNo = pending.length ? Math.min(...pending.map((r) => r.overall_week)) : null;
  const thisWeek = (rows || []).filter((r) => r.overall_week === weekNo).sort((x, y) => (x.start || 0) - (y.start || 0));
  const total = PROGRAMS[program]?.duration?.weeks;
  const done = (rows || []).filter((r) => r.status === 'completed' && r.class_type !== 'makeup').length;
  const regular = (rows || []).filter((r) => r.class_type !== 'makeup').length;

  const markDone = async (r) => {
    const { error } = await supabase.from('class_schedules').update({ status: 'completed', completed_at: new Date().toISOString() }).eq('id', r.id);
    if (error) { toast.error('Could not mark it done'); return; }
    toast.success('Marked done');
    loadRows();
    onChanged();
  };

  const after = async () => { setModal(null); await loadRows(); onChanged(); };

  const restore = async (r) => {
    const { error } = await supabase.from('class_schedules').update({ status: 'scheduled', completed_at: null }).eq('id', r.id);
    if (error) { toast.error('Could not restore the class'); return; }
    toast.success('Class restored. No email was sent.');
    after();
  };

  return (
    <div className={`${CARD} p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">{p.full_name}</h2>
          <p className="text-xs text-gray-500">
            {PROGRAMS[program]?.name} · {avail.timezone || p.timezone || 'Pacific/Auckland'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {p.enrollments.length > 1 && (
            <Segmented size="sm" value={program} onChange={setProgram} ariaLabel="Program"
              options={p.enrollments.map((e) => ({ value: e.program, label: short(e.program) }))} />
          )}
          {!exists && <Pill tone="amber">No timetable</Pill>}
        </div>
      </div>

      {(avail.preferred_days?.length > 0 || avail.preferred_times?.length > 0 || avail.availability_notes) && (
        <div className="mt-4 space-y-1 rounded-md bg-gray-50 p-3 text-xs text-gray-600">
          {p.preferred_slots?.length > 0 ? (
            <p><span className="font-medium text-gray-900">Prefers:</span> {slotsLabel(p.preferred_slots, { max: 28 })} ({p.timezone || 'Pacific/Auckland'} time)</p>
          ) : (
            <>
              {avail.preferred_days?.length > 0 && <p><span className="font-medium text-gray-900">Days:</span> {avail.preferred_days.join(', ')}</p>}
              {avail.preferred_times?.length > 0 && <p><span className="font-medium text-gray-900">Times:</span> {avail.preferred_times.map(slot).join('; ')}</p>}
            </>
          )}
          {avail.availability_notes && <p><span className="font-medium text-gray-900">Notes:</span> {avail.availability_notes}</p>}
        </div>
      )}

      {rows === null ? <p className="mt-4 text-sm text-gray-500">Loading…</p> : !exists && !rows.length ? (
        <CreateForm student={p} program={program} assignment={assigned[key]} teacherList={teacherList} onDone={after} />
      ) : (
        <>
          <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
            <div><span className={LABEL}>Teacher</span>{assigned[key]?.teacher?.full_name || <span className="text-red-700">None</span>}</div>
            <div><span className={LABEL}>Progress</span>{weekNo ? `Week ${weekNo}${total ? ` of ${total}` : ''}` : 'Finished'} · {done}/{regular} classes</div>
            <div><span className={LABEL}>Meeting link</span>{thisWeek.find((r) => r.meeting_link)?.meeting_link
              ? <a href={thisWeek.find((r) => r.meeting_link).meeting_link} target="_blank" rel="noreferrer" className="text-wine-700 hover:underline">Open</a> : '–'}</div>
          </div>

          <div className="mt-5 overflow-hidden rounded-md border border-gray-200">
            <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 px-4 py-2 text-xs font-medium text-gray-500">
              <span>{weekNo ? `Week ${weekNo}` : 'All classes done'}</span>
            </div>
            {thisWeek.length === 0 ? <p className="px-4 py-4 text-sm text-gray-500">No classes this week.</p> : (
              <ul className="divide-y divide-gray-100 text-sm">
                {thisWeek.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                    <span className="w-16 capitalize text-gray-500">{r.class_type}</span>
                    <span className="flex-1">{r.start ? when(r.start) : `${r.day_of_week} ${time12(r.class_time)}`}</span>
                    {r.status === 'completed' ? <Pill tone="green">Done</Pill> : r.status === 'cancelled' ? (
                      <>
                        <Pill tone="red">Cancelled</Pill>
                        <button className={BTN_SM} onClick={() => restore(r)}>Restore</button>
                      </>
                    ) : (
                      <>
                        <button className={BTN_SM} onClick={() => setModal({ kind: 'move', row: r })}>Move</button>
                        <button className={BTN_SM} onClick={() => setModal({ kind: 'cancel', row: r })}>Cancel</button>
                        <button className={BTN_SM} onClick={() => markDone(r)}>Mark done</button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button className={BTN_2} disabled={!pending.length} onClick={() => setModal({ kind: 'weekly' })}>Change weekly times</button>
            <button className={BTN_2} disabled={!weekNo} onClick={() => setModal({ kind: 'makeup' })}>Add makeup class</button>
            <button className={`${BTN_2} ml-auto text-red-700 hover:bg-red-50`} onClick={() => setModal({ kind: 'reset' })}>Reset</button>
          </div>
        </>
      )}

      {modal?.kind === 'move' && <MoveModal row={modal.row} pending={pending} student={p} program={program} onClose={() => setModal(null)} onDone={after} />}
      {modal?.kind === 'cancel' && <CancelModal row={modal.row} student={p} program={program} onClose={() => setModal(null)} onDone={after} />}
      {modal?.kind === 'weekly' && <WeeklyModal pending={pending} student={p} program={program} onClose={() => setModal(null)} onDone={after} />}
      {modal?.kind === 'reset' && <ResetModal student={p} program={program} rows={rows || []} weekNo={weekNo} onClose={() => setModal(null)} onDone={after} />}
      {modal?.kind === 'makeup' && <MakeupModal student={p} program={program} week={thisWeek[0]} onClose={() => setModal(null)} onDone={after} />}
    </div>
  );
}

function CreateForm({ student, program, assignment, teacherList, onDone }) {
  const linkOf = (id) => teacherList.find((t) => t.id === id)?.meeting_link || '';
  const [f, setF] = useState({ teacher: assignment?.teacher_id || '', link: linkOf(assignment?.teacher_id), mainDay: '', mainTime: '', shortDay: '', shortTime: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  // A new teacher brings their class link, unless the link was typed in by hand.
  const setTeacher = (id) => setF((x) => ({ ...x, teacher: id, link: !x.link || x.link === linkOf(x.teacher) ? linkOf(id) : x.link }));
  const years = PROGRAMS[program]?.duration?.years || 1;
  const perYear = weeksPerYear(program);
  const isLong = (PROGRAMS[program]?.schedule?.session1?.duration || '2').includes('2');

  const create = async () => {
    if (!f.mainDay || !f.mainTime || !f.shortDay || !f.shortTime) { toast.error('Choose days and times for both classes'); return; }
    setBusy(true);
    try {
      const { count, assignError } = await createTimetable({
        studentId: student.id, program, teacherId: f.teacher, link: f.link, assignment,
        main: { day: f.mainDay, time: f.mainTime }, short: { day: f.shortDay, time: f.shortTime },
      });
      if (assignError) toast.warning('Timetable created, but the teacher could not be assigned');
      toast.success(`Timetable created: ${count} classes`);
      onDone();
    } catch (e) {
      console.error(e);
      toast.error(e.message || 'Could not create the timetable');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <span className={LABEL}>Teacher</span>
          <SelectMenu size="sm" value={f.teacher} onChange={setTeacher} placeholder="Choose a teacher" className="w-full"
            options={teacherList.map((t) => ({ value: t.id, label: t.full_name }))} />
        </div>
        <label className="block"><span className={LABEL}>Class link{f.link && f.link === linkOf(f.teacher) ? " · the teacher's link" : ''}</span><input className={INPUT} value={f.link} onChange={set('link')} placeholder="https://zoom.us/j/..." /></label>
        <div>
          <span className={LABEL}>Main class ({isLong ? '2 hrs' : '1 hr'})</span>
          <div className="flex gap-2">
            <SelectMenu size="sm" value={f.mainDay} onChange={set('mainDay')} placeholder="Day" options={DAY_OPTIONS} className="flex-1" />
            <TimePicker step={15} value={f.mainTime} onChange={set('mainTime')} ariaLabel="Main class time" size="md" />
          </div>
        </div>
        <div>
          <span className={LABEL}>Short class (30 min)</span>
          <div className="flex gap-2">
            <SelectMenu size="sm" value={f.shortDay} onChange={set('shortDay')} placeholder="Day" options={DAY_OPTIONS} className="flex-1" />
            <TimePicker step={15} value={f.shortTime} onChange={set('shortTime')} ariaLabel="Short class time" size="md" />
          </div>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
        <p className="text-xs text-gray-500">Creates {years * perYear} weeks of classes. Week 1 falls in the current week.</p>
        <button className={BTN} disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create timetable'}</button>
      </div>
    </div>
  );
}

// Days as buttons, so every choice is visible at once.
function DayPicker({ value, onChange }) {
  return (
    <Segmented size="sm" value={value} onChange={onChange} ariaLabel="Day" className="w-full [&>button]:flex-1"
      options={DAYS.map((d) => ({ value: d, label: d.slice(0, 3) }))} />
  );
}

const minutesOf = (type, program) => (type === 'main' ? (program === 'essentials' ? 120 : 60) : 30);
const NOTICE = { send: true, note: '' };
const notify = (notice, payload) => (notice.send ? sendClassNotice({ ...payload, note: notice.note }) : null);

// Move one class, or this class and every later one of the same kind
// (like "this event" / "this and following events" in a calendar app).
function MoveModal({ row, pending, student, program, onClose, onDone }) {
  const [day, setDay] = useState(row.day_of_week || '');
  const [time, setTime] = useState(hhmm(row.class_time));
  const [link, setLink] = useState(row.meeting_link || '');
  const [scope, setScope] = useState('one');
  const [notice, setNotice] = useState(NOTICE);
  const [busy, setBusy] = useState(false);
  const following = row.class_type === 'makeup' ? [row]
    : pending.filter((r) => r.class_type === row.class_type && r.overall_week >= row.overall_week);
  const save = async () => {
    setBusy(true);
    const ids = scope === 'one' ? [row.id] : following.map((r) => r.id);
    const { error } = await supabase.from('class_schedules').update({ day_of_week: day, class_time: time, meeting_link: link || null }).in('id', ids);
    setBusy(false);
    if (error) { toast.error('Could not move the class'); return; }
    toast.success(ids.length > 1 ? `${ids.length} classes moved` : 'Class moved');
    const series = ids.length > 1;
    notify(notice, {
      kind: series ? 'weekly' : 'moved', studentIds: [student.id], program, link,
      items: [{
        label: series ? `${TYPE[row.class_type]} class, from week ${row.overall_week}` : `Week ${row.overall_week} ${TYPE[row.class_type]} class`,
        at: nzAt(row.start || new Date(), day, time), was: row.start || null, minutes: minutesOf(row.class_type, program), weekly: series,
      }],
    });
    onDone();
  };
  return (
    <Modal title={`Move week ${row.overall_week} ${row.class_type} class`} sub={`Now ${row.day_of_week} ${time12(row.class_time)}${row.start ? ` · ${when(row.start)}` : ''}`} onClose={onClose}
      footer={<><button className={BTN_2} onClick={onClose}>Cancel</button><button className={BTN} disabled={busy || !day || !time} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <div>
        <span className={LABEL}>Day</span>
        <DayPicker value={day} onChange={setDay} />
      </div>
      <div><span className={LABEL}>Time (NZ)</span><TimePicker step={15} value={time} onChange={setTime} ariaLabel="Time (NZ)" suggestions={usedTimes(pending)} /></div>
      {following.length > 1 && (
        <div>
          <span className={LABEL}>Apply to</span>
          <div className="space-y-1.5">
            {[['one', 'This class only'], ['following', `This and following ${row.class_type} classes (${following.length}, weeks ${row.overall_week}–${Math.max(...following.map((r) => r.overall_week))})`]].map(([v, label]) => (
              <label key={v} className={`flex cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2 ${scope === v ? 'border-wine-700 bg-wine-50/60' : 'border-gray-200 hover:bg-gray-50'}`}>
                <input type="radio" name="scope" checked={scope === v} onChange={() => setScope(v)} className="accent-wine-700" />
                {label}
              </label>
            ))}
          </div>
        </div>
      )}
      <label className="block"><span className={LABEL}>Class link</span><input className={INPUT} value={link} onChange={(e) => setLink(e.target.value)} /></label>
      <NoticeFields value={notice} onChange={setNotice} />
    </Modal>
  );
}

function WeeklyModal({ pending, student, program, onClose, onDone }) {
  const pick = (type) => pending.filter((r) => r.class_type === type).sort((a, b) => a.overall_week - b.overall_week)[0];
  const m = pick('main');
  const s = pick('short');
  const [f, setF] = useState({
    mainDay: m?.day_of_week || '', mainTime: hhmm(m?.class_time),
    shortDay: s?.day_of_week || '', shortTime: hhmm(s?.class_time),
    link: (m || s)?.meeting_link || '',
  });
  const [notice, setNotice] = useState(NOTICE);
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const save = async () => {
    setBusy(true);
    try {
      const ids = (type) => pending.filter((r) => r.class_type === type).map((r) => r.id);
      const jobs = [];
      if (ids('main').length) jobs.push(supabase.from('class_schedules').update({ day_of_week: f.mainDay, class_time: f.mainTime, meeting_link: f.link || null }).in('id', ids('main')));
      if (ids('short').length) jobs.push(supabase.from('class_schedules').update({ day_of_week: f.shortDay, class_time: f.shortTime, meeting_link: f.link || null }).in('id', ids('short')));
      const res = await Promise.all(jobs);
      if (res.some((r) => r.error)) throw new Error();
      toast.success('Weekly times changed');
      notify(notice, {
        kind: 'weekly', studentIds: [student.id], program, link: f.link,
        items: [
          m && { label: 'Main class', at: nzAt(m.start || new Date(), f.mainDay, f.mainTime), was: m.start || null, minutes: minutesOf('main', program), weekly: true },
          s && { label: 'Short class', at: nzAt(s.start || new Date(), f.shortDay, f.shortTime), was: s.start || null, minutes: 30, weekly: true },
        ].filter(Boolean),
      });
      onDone();
    } catch {
      toast.error('Could not change the times');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Change weekly times" sub={`Every class not yet done (${pending.length}). To move from a later week, use Move on that class.`} onClose={onClose}
      footer={<><button className={BTN_2} onClick={onClose}>Cancel</button><button className={BTN} disabled={busy} onClick={save}>Save</button></>}>
      {m && (
        <div><span className={LABEL}>Main class</span>
          <div className="space-y-2"><DayPicker value={f.mainDay} onChange={set('mainDay')} /><TimePicker step={15} value={f.mainTime} onChange={set('mainTime')} ariaLabel="Main class time" suggestions={usedTimes(pending)} /></div>
        </div>
      )}
      {s && (
        <div><span className={LABEL}>Short class</span>
          <div className="space-y-2"><DayPicker value={f.shortDay} onChange={set('shortDay')} /><TimePicker step={15} value={f.shortTime} onChange={set('shortTime')} ariaLabel="Short class time" suggestions={usedTimes(pending)} /></div>
        </div>
      )}
      <label className="block"><span className={LABEL}>Class link</span><input className={INPUT} value={f.link} onChange={set('link')} /></label>
      <NoticeFields value={notice} onChange={setNotice} />
    </Modal>
  );
}

function MakeupModal({ student, program, week, onClose, onDone }) {
  const [day, setDay] = useState('');
  const [time, setTime] = useState('');
  const [notice, setNotice] = useState(NOTICE);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from('class_schedules').insert({
      student_id: student.id, program, academic_year: week.academic_year, week_number: week.week_number,
      class_type: 'makeup', day_of_week: day, class_time: time, meeting_link: week.meeting_link || null, status: 'scheduled',
    });
    setBusy(false);
    if (error) { toast.error('Could not add the class'); return; }
    toast.success('Makeup class added');
    notify(notice, {
      kind: 'makeup', studentIds: [student.id], program, link: week.meeting_link,
      items: [{ label: `Makeup class, week ${week.overall_week}`, at: nzAt(week.start || new Date(), day, time), minutes: 30 }],
    });
    onDone();
  };
  return (
    <Modal title="Add makeup class" sub={`30 minutes, in week ${week.overall_week}.`} onClose={onClose}
      footer={<><button className={BTN_2} onClick={onClose}>Cancel</button><button className={BTN} disabled={busy || !day || !time} onClick={save}>Add</button></>}>
      <DayPicker value={day} onChange={setDay} />
      <div><span className={LABEL}>Time (NZ)</span><TimePicker step={15} value={time} onChange={setTime} ariaLabel="Time (NZ)" size="md" /></div>
      <NoticeFields value={notice} onChange={setNotice} />
    </Modal>
  );
}

// Cancel one class. It stays on the calendar at its time, marked cancelled,
// and no longer holds the program week back.
// Delete every class in this student's timetable for the program, so a new
// one can be set up from week 1. Needs the student's first name typed in.
function ResetModal({ student, program, rows, weekNo, onClose, onDone }) {
  const [mode, setMode] = useState('week'); // week | all
  const lastWeek = weekNo || Math.max(1, ...rows.map((r) => r.overall_week || 1));
  const [from, setFrom] = useState(Math.max(1, lastWeek - 1));
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const first = student.full_name.trim().split(/\s+/)[0];
  const ok = typed.trim().toLowerCase() === first.toLowerCase();
  const all = mode === 'all';
  const regular = rows.filter((r) => r.class_type !== 'makeup');
  const affected = all ? regular : regular.filter((r) => r.overall_week >= from);
  const done = affected.filter((r) => isFinished(r)).length;
  const milestones = PROGRAMS[program]?.milestones || [];
  const keep = all ? 0 : milestones.filter((m) => m.weekEnd < from).length;
  const lostTests = milestones.slice(keep).map((m) => m.name);

  const reset = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc('reset_student_progress', {
      p_student: student.id, p_program: program, p_from_week: all ? 1 : from, p_keep_milestones: keep, p_timetable: all,
    });
    if (error) { setBusy(false); toast.error(error.message || 'Could not reset'); return; }
    const audio = data?.audio || [];
    if (audio.length) await supabase.storage.from('recitations').remove(audio);
    setBusy(false);
    toast.success(all ? `${first} is reset. Set up a new timetable.` : `${first} starts again from week ${from}.`);
    onDone();
  };

  const weekOptions = Array.from({ length: lastWeek }, (_, i) => ({ value: i + 1, label: `Week ${i + 1}` }));
  return (
    <Modal title="Reset" sub={`${student.full_name} · ${PROGRAMS[program]?.name || program}`} onClose={onClose}
      footer={<><button className={BTN_2} onClick={onClose}>Cancel</button><button className={BTN_DANGER} disabled={!ok || busy} onClick={reset}>{busy ? 'Resetting…' : all ? 'Reset everything' : `Reset to week ${from}`}</button></>}>
      <Segmented value={mode} onChange={setMode} ariaLabel="What to reset"
        options={[{ value: 'week', label: 'From a week' }, { value: 'all', label: 'Everything' }]} />
      {!all && (
        <label className="block">
          <span className={LABEL}>Start again from</span>
          <SelectMenu value={from} onChange={setFrom} options={weekOptions} ariaLabel="Week" />
        </label>
      )}
      <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-red-900">
        <p className="font-medium">This cannot be undone.</p>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
          {all ? (
            <>
              <li>All {rows.length} classes in the timetable are deleted. Set up a new timetable afterwards.</li>
              <li>All progress in this program is deleted: lessons read, quizzes and drills, milestone tests and the final exam, recitations and their audio, results and any certificate.</li>
              <li>{first} will be as if newly enrolled.</li>
            </>
          ) : (
            <>
              <li>Week {from} onward goes back to not done ({done} class{done === 1 ? '' : 'es'} marked done now). Class times stay the same; week {from} becomes this week.</li>
              <li>Lessons, quizzes and recitations from week {from} onward are deleted, with their audio.</li>
              {lostTests.length > 0 && <li>Milestone tests deleted: {lostTests.join(', ')}; and the final exam. Earlier milestone scores are kept.</li>}
              <li>Any certificate for this program is withdrawn.</li>
            </>
          )}
          <li>No email is sent.</li>
        </ul>
      </div>
      <label className="block">
        <span className={LABEL}>Type <b className="text-gray-900">{first}</b> to confirm</span>
        <input className={INPUT} value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
      </label>
    </Modal>
  );
}

function CancelModal({ row, student, program, onClose, onDone }) {
  const [notice, setNotice] = useState(NOTICE);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from('class_schedules')
      .update({ status: 'cancelled', completed_at: (row.start || new Date()).toISOString() }).eq('id', row.id);
    setBusy(false);
    if (error) { toast.error('Could not cancel the class'); return; }
    toast.success('Class cancelled');
    notify(notice, {
      kind: 'cancelled', studentIds: [student.id], program,
      items: [{ label: `Week ${row.overall_week} ${TYPE[row.class_type]} class`, at: row.start || nzAt(new Date(), row.day_of_week, row.class_time), minutes: minutesOf(row.class_type, program) }],
    });
    onDone();
  };
  return (
    <Modal title={`Cancel week ${row.overall_week} ${row.class_type} class`} sub={row.start ? when(row.start) : `${row.day_of_week} ${time12(row.class_time)}`} onClose={onClose}
      footer={<><button className={BTN_2} onClick={onClose}>Keep the class</button><button className={BTN} disabled={busy} onClick={save}>{busy ? 'Cancelling…' : 'Cancel class'}</button></>}>
      <p className="text-gray-600">Only this class is cancelled. It counts as finished, so the week can move on. Add a makeup class if it should be taught another time.</p>
      <NoticeFields value={notice} onChange={setNotice} />
    </Modal>
  );
}
