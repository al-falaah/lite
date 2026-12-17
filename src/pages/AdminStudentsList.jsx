import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { students, teachers, teacherAssignments, supabase, supabaseUrl, authHeaders } from '../services/supabase';
import { PROGRAMS, PROGRAM_IDS } from '../config/programs';
import { MARKETING_TEMPLATES, getTemplate, previewShell } from '../emails/marketingTemplates';
import { Segmented, SelectMenu } from '../components/common/Picker';
import { datedSchedules, overallWeek, isFinished } from '../services/courseItems';
import { PageHead, Toolbar, TableCard, Pill, SidePanel, Modal, Facts, Pager } from '../components/staff/ui';
import { BTN, BTN_2, BTN_SM, INPUT, LABEL, SEARCH, THEAD, ROW, ROW_ON, dateLong, money } from '../components/staff/styles';
import { timeAwayReady } from '../services/timeAway';

// Registrar: every student, with their programs, teacher, week and fees.
// Clicking a row opens a side panel to assign a teacher, choose a lesson plan,
// change enrolment status and resend emails. Ticked rows can be emailed.

const PAGE = 25;
const short = (p) => PROGRAMS[p]?.shortName || p;
const fn = async (path, body) => fetch(`${supabaseUrl}/functions/v1/${path}`, {
  method: 'POST',
  headers: await authHeaders(),
  body: JSON.stringify(body),
}).then(async (r) => {
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j;
});

const STUDENT_STATUS = {
  enrolled: ['Active', 'green'],
  pending_payment: ['Awaiting payment', 'gray'],
  graduated: ['Graduated', 'blue'],
  dropout: ['Withdrawn', 'red'],
};
const ENROLMENT_STATUS = {
  active: ['Active', 'green'],
  pending_payment: ['Awaiting payment', 'gray'],
  completed: ['Completed', 'blue'],
  withdrawn: ['Withdrawn', 'red'],
};

export default function AdminStudentsList() {
  const [all, setAll] = useState([]);
  const [enrolments, setEnrolments] = useState([]);
  const [assignments, setAssignments] = useState([]); // active rows with teacher
  const [teacherList, setTeacherList] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const [tab, setTab] = useState('active');
  const [program, setProgram] = useState('all');
  const [gender, setGender] = useState('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [ticked, setTicked] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [emailTo, setEmailTo] = useState(null); // array of student ids
  const [weeks, setWeeks] = useState({}); // `${student}:${program}` -> overall week

  const load = useCallback(async () => {
    setFailed(false);
    const [s, e, a, t, p] = await Promise.all([
      students.getAll(),
      supabase.from('enrollments').select('*').order('created_at', { ascending: false }),
      supabase.from('teacher_student_assignments').select('id, student_id, teacher_id, program, teacher:teachers(id, full_name, staff_id)').eq('status', 'assigned'),
      teachers.getAll(),
      supabase.from('lesson_plans').select('id, program, name, is_default').order('name'),
    ]);
    if (s.error) { setFailed(true); setLoading(false); return; }
    setAll(s.data || []);
    setEnrolments(e.data || []);
    setAssignments(a.data || []);
    setTeacherList((t.data || []).filter((x) => x.is_active !== false));
    setPlans(p.data || []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [tab, program, gender, q]);

  const byStudent = useMemo(() => {
    const m = {};
    enrolments.forEach((e) => { (m[e.student_id] ||= []).push(e); });
    return m;
  }, [enrolments]);
  const teacherOf = useMemo(() => {
    const m = {};
    assignments.forEach((a) => { m[`${a.student_id}:${a.program}`] = a; });
    return m;
  }, [assignments]);
  const noTeacher = useCallback((s) => s.status === 'enrolled'
    && (byStudent[s.id] || []).some((e) => e.status === 'active' && !teacherOf[`${s.id}:${e.program}`]), [byStudent, teacherOf]);

  const counts = useMemo(() => ({
    active: all.filter((s) => s.status === 'enrolled').length,
    pending: all.filter((s) => s.status === 'pending_payment').length,
    noTeacher: all.filter(noTeacher).length,
  }), [all, noTeacher]);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return all.filter((s) => {
      if (tab === 'active' && s.status !== 'enrolled') return false;
      if (tab === 'pending' && s.status !== 'pending_payment') return false;
      if (tab === 'noteacher' && !noTeacher(s)) return false;
      if (tab === 'graduated' && s.status !== 'graduated') return false;
      if (tab === 'withdrawn' && s.status !== 'dropout') return false;
      if (program !== 'all' && !(byStudent[s.id] || []).some((e) => e.program === program)) return false;
      if (gender !== 'all' && s.gender !== gender) return false;
      return !t || [s.full_name, s.email, s.student_id, s.phone].some((v) => v?.toLowerCase().includes(t));
    });
  }, [all, tab, program, gender, q, byStudent, noTeacher]);

  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const shown = list.slice((page - 1) * PAGE, page * PAGE);

  // Week each shown student is on: first unfinished class per program.
  const shownKey = shown.map((s) => s.id).join(',');
  useEffect(() => {
    const ids = shownKey ? shownKey.split(',') : [];
    const need = ids.filter((id) => all.find((s) => s.id === id)?.status === 'enrolled');
    if (!need.length) return undefined;
    let live = true;
    Promise.all(need.map((id) => supabase
      .from('class_schedules')
      .select('student_id, program, week_number, academic_year')
      .eq('student_id', id)
      .not('status', 'in', '(completed,cancelled)')
      .order('academic_year')
      .order('week_number')
      .limit(20)))
      .then((res) => {
        if (!live) return;
        const m = {};
        res.forEach(({ data }) => (data || []).forEach((r) => {
          const k = `${r.student_id}:${r.program}`;
          const w = overallWeek(r, r.program);
          if (m[k] == null || w < m[k]) m[k] = w;
        }));
        setWeeks((old) => ({ ...old, ...m }));
      });
    return () => { live = false; };
  }, [shownKey, all]);

  const open = all.find((s) => s.id === openId);
  const allTicked = shown.length > 0 && shown.every((s) => ticked.includes(s.id));
  const toggle = (id) => setTicked((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));
  const toggleAll = () => setTicked((t) => (allTicked ? t.filter((id) => !shown.some((s) => s.id === id)) : [...new Set([...t, ...shown.map((s) => s.id)])]));

  const TABS = [
    { value: 'active', label: 'Active' },
    { value: 'pending', label: `Awaiting payment${counts.pending ? ` · ${counts.pending}` : ''}` },
    { value: 'noteacher', label: `No teacher${counts.noTeacher ? ` · ${counts.noTeacher}` : ''}` },
    { value: 'graduated', label: 'Graduated' },
    { value: 'withdrawn', label: 'Withdrawn' },
    { value: 'all', label: 'All' },
  ];

  return (
    <div className={open ? 'lg:pr-[440px]' : ''}>
      <PageHead
        title="Students"
        sub={loading ? '' : `${counts.active} active · ${counts.pending} awaiting payment · ${counts.noTeacher} without a teacher`}
      >
        <button className={BTN_2} disabled={!ticked.length} onClick={() => setEmailTo(ticked)}>
          {ticked.length ? `Email ${ticked.length} selected` : 'Tick students to email'}
        </button>
      </PageHead>

      <Toolbar>
        <Segmented size="sm" value={tab} onChange={setTab} options={TABS} ariaLabel="Status" />
        <SelectMenu size="sm" value={program} onChange={setProgram} ariaLabel="Program" className="w-40"
          options={[{ value: 'all', label: 'All programs' }, ...Object.values(PROGRAMS).map((p) => ({ value: p.id, label: p.shortName }))]} />
        <SelectMenu size="sm" value={gender} onChange={setGender} ariaLabel="Gender" className="w-32"
          options={[{ value: 'all', label: 'Any gender' }, { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, ID or phone" className={`${SEARCH} ml-auto`} />
      </Toolbar>

      {failed ? (
        <p className="mt-6 text-sm text-red-700">Could not load students. <button onClick={load} className="underline">Try again</button></p>
      ) : (
        <TableCard loading={loading} empty={!list.length} emptyText="No students match."
          footer={<Pager page={page} pages={pages} total={list.length} shown={shown.length} onPage={setPage} />}>
          <table className="w-full min-w-[760px] text-sm">
            <thead className={THEAD}>
              <tr>
                <th className="w-10 py-2.5 pl-5"><input type="checkbox" checked={allTicked} onChange={toggleAll} aria-label="Tick all on this page" /></th>
                <th className="px-3 py-2.5">Student</th>
                <th className="px-3">Program</th>
                <th className="px-3">Teacher</th>
                <th className="px-3">Week</th>
                <th className="px-3">Fees</th>
                <th className="px-5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {shown.map((s) => {
                const ens = (byStudent[s.id] || []).filter((e) => e.status !== 'withdrawn');
                const due = ens.reduce((n, e) => n + Number(e.balance_remaining || 0), 0);
                const [label, tone] = noTeacher(s) ? ['No teacher', 'amber'] : STUDENT_STATUS[s.status] || [s.status, 'gray'];
                return (
                  <tr key={s.id} onClick={() => setOpenId(s.id)} className={openId === s.id ? ROW_ON : ROW}>
                    <td className="py-3 pl-5" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={ticked.includes(s.id)} onChange={() => toggle(s.id)} aria-label={`Tick ${s.full_name}`} />
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium">{s.full_name}</div>
                      <div className="text-xs text-gray-500">{s.student_id} · {s.email}</div>
                    </td>
                    <td className="px-3">{ens.map((e) => short(e.program)).join(' · ') || '–'}</td>
                    <td className="px-3">
                      {ens.length === 0 ? <span className="text-gray-400">–</span> : ens.map((e) => {
                        const a = teacherOf[`${s.id}:${e.program}`];
                        return <div key={e.id} className={a ? '' : e.status === 'active' ? 'text-red-700' : 'text-gray-400'}>{a ? a.teacher?.full_name : e.status === 'active' ? 'None' : '–'}</div>;
                      })}
                    </td>
                    <td className="whitespace-nowrap px-3 text-gray-600">
                      {ens.length === 0 ? '–' : ens.map((e) => {
                        const w = weeks[`${s.id}:${e.program}`];
                        const total = PROGRAMS[e.program]?.duration?.weeks;
                        return <div key={e.id}>{e.status !== 'active' ? '–' : w ? `Week ${w}${total ? ` of ${total}` : ''}` : <span className="text-gray-400">Not started</span>}</div>;
                      })}
                    </td>
                    <td className="px-3">{ens.length === 0 ? '–' : due > 0 ? `${money(due)} due` : <span className="text-green-700">Paid</span>}</td>
                    <td className="px-5 text-right"><Pill tone={tone}>{label}</Pill></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableCard>
      )}

      {open && (
        <StudentPanel
          key={open.id}
          student={open}
          enrolments={byStudent[open.id] || []}
          teacherOf={teacherOf}
          teacherList={teacherList}
          plans={plans}
          onClose={() => setOpenId(null)}
          onEmail={() => setEmailTo([open.id])}
          onChanged={load}
          setEnrolments={setEnrolments}
        />
      )}
      {emailTo && <EmailModal ids={emailTo} people={all} onClose={() => setEmailTo(null)} onSent={() => { setEmailTo(null); setTicked([]); }} />}
    </div>
  );
}

function StudentPanel({ student: s, enrolments, teacherOf, teacherList, plans, onClose, onEmail, onChanged, setEnrolments }) {
  const [busy, setBusy] = useState(false);
  const [schedule, setSchedule] = useState([]);

  useEffect(() => {
    Promise.all([supabase.from('class_schedules').select('*').eq('student_id', s.id), timeAwayReady()])
      .then(([{ data }]) => setSchedule(datedSchedules(data || [])));
  }, [s.id]);

  const run = async (fnc, ok) => {
    setBusy(true);
    try { await fnc(); if (ok) toast.success(ok); } catch (e) { console.error(e); toast.error(e.message || 'Something went wrong'); } finally { setBusy(false); }
  };

  const assign = (e, teacherId) => run(async () => {
    const cur = teacherOf[`${s.id}:${e.program}`];
    if (cur?.teacher_id === teacherId) return;
    if (cur) {
      const { error } = await teacherAssignments.remove(cur.id);
      if (error) throw new Error('Could not remove the old teacher');
    }
    const { error } = await teacherAssignments.assign(teacherId, s.id, e.program, cur ? 'Reassigned from another teacher' : null);
    if (error) throw new Error('Could not assign the teacher');
    await onChanged();
  }, 'Teacher assigned');

  const setPlan = (e, planId) => run(async () => {
    const { error } = await supabase.from('enrollments').update({ lesson_plan_id: planId }).eq('id', e.id);
    if (error) throw new Error('Could not change the lesson plan');
    setEnrolments((list) => list.map((x) => (x.id === e.id ? { ...x, lesson_plan_id: planId } : x)));
  }, 'Lesson plan changed');

  const setEnrolmentStatus = (e, status) => run(async () => {
    const { error } = await supabase.from('enrollments').update({ status }).eq('id', e.id);
    if (error) throw new Error('Could not change the status');
    await onChanged();
  }, 'Status changed');

  const setStudentStatus = (status) => run(async () => {
    const { error } = await students.update(s.id, { status });
    if (error) throw new Error('Could not change the status');
    await onChanged();
  }, 'Status changed');

  const resendApproval = () => run(async () => {
    let program = s.program;
    if (!program) {
      const { data } = await supabase.from('applications').select('program').eq('email', s.email).eq('status', 'approved')
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      program = data?.program || PROGRAM_IDS.ESSENTIALS;
    }
    await fn('send-payment-instructions', { applicantData: { full_name: s.full_name, email: s.email, program }, appUrl: window.location.origin });
  }, `Payment instructions sent to ${s.full_name}`);

  const resendWelcome = () => run(async () => {
    if (!s.auth_user_id) throw new Error('This student has no account yet, so there is no sign-in link to send.');
    const { recovery_link: inviteLink } = await fn('generate-student-recovery-link', { email: s.email });
    if (!inviteLink) throw new Error('No sign-in link returned');
    const active = enrolments.find((e) => e.status === 'active');
    await fn('send-welcome-email', {
      studentData: { full_name: s.full_name, email: s.email, student_id: s.student_id, program: active?.program || PROGRAM_IDS.ESSENTIALS },
      inviteLink,
      baseUrl: window.location.origin,
    });
  }, `Welcome email sent to ${s.full_name}`);

  const copy = (text) => navigator.clipboard.writeText(text).then(() => toast.success('Copied'));
  const [label] = STUDENT_STATUS[s.status] || [s.status];

  return (
    <SidePanel
      kicker={`${s.student_id || 'Student'} · ${label}`}
      title={s.full_name}
      onClose={onClose}
      footer={(
        <>
          {s.status !== 'enrolled' && <button className={BTN_2} disabled={busy} onClick={() => setStudentStatus('enrolled')}>Mark active</button>}
          {s.status !== 'graduated' && <button className={BTN_2} disabled={busy} onClick={() => setStudentStatus('graduated')}>Mark graduated</button>}
          {s.status !== 'dropout' && <button className={BTN_2} disabled={busy} onClick={() => { if (window.confirm(`Mark ${s.full_name} as withdrawn?`)) setStudentStatus('dropout'); }}>Mark withdrawn</button>}
        </>
      )}
    >
      <Facts rows={[
        ['Email', <button key="e" onClick={() => copy(s.email)} className="text-left hover:underline" title="Copy">{s.email}</button>],
        ['Phone', s.phone],
        ['Gender', s.gender && <span className="capitalize">{s.gender}</span>],
        [s.status === 'pending_payment' ? 'Applied' : 'Joined', dateLong(s.enrolled_date || s.created_at)],
      ]} />

      <div>
        <p className="mb-2 text-xs font-medium text-gray-500">Programs</p>
        {enrolments.length === 0 && <p className="text-gray-500">No programs yet.</p>}
        <div className="space-y-3">
          {enrolments.map((e) => {
            const a = teacherOf[`${s.id}:${e.program}`];
            const [eLabel, eTone] = ENROLMENT_STATUS[e.status] || [e.status, 'gray'];
            const rows = schedule.filter((r) => r.program === e.program);
            const pending = rows.filter((r) => !isFinished(r));
            const week = pending.length ? Math.min(...pending.map((r) => r.overall_week)) : null;
            const times = [...new Map(pending.filter((r) => r.overall_week === week).map((r) => [`${r.day_of_week} ${r.class_time}`, r])).values()]
              .sort((x, y) => (x.start || 0) - (y.start || 0))
              .map((r) => r.start ? r.start.toLocaleString('en-NZ', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : `${r.day_of_week} ${r.class_time || ''}`);
            const total = PROGRAMS[e.program]?.duration?.weeks;
            const progPlans = plans.filter((p) => p.program === e.program);
            const def = progPlans.find((p) => p.is_default);
            const cancelled = e.admin_notes?.includes('SUBSCRIPTION CANCELED');
            return (
              <div key={e.id} className="rounded-md border border-gray-200 p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{short(e.program)} · {PROGRAMS[e.program]?.name}</p>
                  <Pill tone={eTone}>{eLabel}</Pill>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
                  <div className="col-span-2">
                    <span className={LABEL}>Teacher</span>
                    <SelectMenu size="sm" disabled={busy} value={a?.teacher_id || ''} placeholder="Choose a teacher" className="w-full"
                      onChange={(v) => assign(e, v)}
                      options={teacherList.map((t) => ({ value: t.id, label: t.full_name }))} />
                  </div>
                  <div><span className={LABEL}>Progress</span>{e.status === 'active' ? (week ? `Week ${week}${total ? ` of ${total}` : ''}` : 'No timetable yet') : '–'}</div>
                  <div><span className={LABEL}>Classes</span>{times.length ? times.join(', ') : '–'}</div>
                  <div>
                    <span className={LABEL}>Fees</span>
                    {money(e.total_paid)} of {money(e.total_fees)} paid
                    {Number(e.balance_remaining) > 0 && <div className="text-amber-700">{money(e.balance_remaining)} due</div>}
                  </div>
                  <div><span className={LABEL}>Payment</span><span className="capitalize">{e.payment_type?.replace('_', ' ') || '–'}</span>{e.program_duration_months ? ` · ${e.program_duration_months} months` : ''}</div>
                  {e.expected_graduation_date && <div className="col-span-2"><span className={LABEL}>Expected to finish</span>{dateLong(e.expected_graduation_date)}</div>}
                  {progPlans.length > 0 && (
                    <div className="col-span-2">
                      <span className={LABEL}>Lesson plan</span>
                      <SelectMenu size="sm" disabled={busy} value={e.lesson_plan_id || ''} className="w-full" onChange={(v) => setPlan(e, v || null)}
                        options={[{ value: '', label: def ? `Default (${def.name})` : 'Default (every course)' }, ...progPlans.map((p) => ({ value: p.id, label: p.name }))]} />
                    </div>
                  )}
                </div>
                {e.admin_notes && (
                  <div className={`mt-3 rounded-md p-3 text-xs whitespace-pre-wrap ${cancelled ? 'bg-red-50 text-red-800' : 'bg-gray-50 text-gray-600'}`}>
                    {cancelled && <p className="mb-1 font-medium">Subscription cancelled. Needs follow-up.</p>}
                    {e.admin_notes}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2 border-t border-gray-100 pt-3">
                  {e.status !== 'active' && <button className={BTN_SM} disabled={busy} onClick={() => setEnrolmentStatus(e, 'active')}>Mark active</button>}
                  {e.status !== 'completed' && <button className={BTN_SM} disabled={busy} onClick={() => setEnrolmentStatus(e, 'completed')}>Mark completed</button>}
                  {e.status !== 'withdrawn' && <button className={BTN_SM} disabled={busy} onClick={() => { if (window.confirm(`Withdraw ${s.full_name} from ${short(e.program)}?`)) setEnrolmentStatus(e, 'withdrawn'); }}>Withdraw</button>}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-gray-500">Emails</p>
        <div className="flex flex-wrap gap-2">
          <button className={BTN_2} disabled={busy} onClick={onEmail}>Send email</button>
          {s.status === 'pending_payment'
            ? <button className={BTN_2} disabled={busy} onClick={resendApproval}>Resend payment instructions</button>
            : <button className={BTN_2} disabled={busy} onClick={resendWelcome}>Resend welcome</button>}
        </div>
      </div>
    </SidePanel>
  );
}

function EmailModal({ ids, people, onClose, onSent }) {
  const [tpl, setTpl] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [preview, setPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const first = people.find((p) => p.id === ids[0]);

  const pick = (key) => {
    setTpl(key);
    const t = key && getTemplate(key);
    setSubject(t ? t.subject : '');
    setBody(t ? t.body : '');
  };

  const fill = (text) => String(text || '')
    .replace(/{{\s*full_name\s*}}/g, first?.full_name || '')
    .replace(/{{\s*referral_code\s*}}/g, first?.referral_code || 'CODE');

  const send = async () => {
    setSending(true);
    try {
      const r = await fn('send-student-email', { studentIds: ids, subject, message: body, isHtml: !!tpl, adultsOnly: !!getTemplate(tpl)?.adultsOnly });
      toast.success(`Sent to ${r.sent} student${r.sent === 1 ? '' : 's'}.${r.skippedUnder18 ? ` ${r.skippedUnder18} under 18 (or no date of birth) skipped.` : ''}`);
      if (r.failed > 0) toast.warning(`${r.failed} failed to send`);
      onSent();
    } catch (e) {
      toast.error(e.message || 'Could not send');
    } finally {
      setSending(false);
    }
  };

  const ready = subject.trim() && body.trim();

  if (preview) {
    return (
      <Modal wide title="Preview" sub={`How ${first?.full_name || 'the student'} will see it`} onClose={() => setPreview(false)}
        footer={<button className={BTN_2} onClick={() => setPreview(false)}>Back</button>}>
        <p><span className="text-gray-500">Subject:</span> {fill(subject)}</p>
        {tpl
          ? <iframe title="Email preview" srcDoc={previewShell(fill(subject), fill(body))} className="h-[500px] w-full rounded border border-gray-200" />
          : <div className="whitespace-pre-wrap rounded border border-gray-200 p-4">{fill(body)}</div>}
      </Modal>
    );
  }

  return (
    <Modal wide title="Send email" sub={`To ${ids.length} student${ids.length === 1 ? '' : 's'}`} onClose={onClose}
      footer={(
        <>
          <button className={BTN_2} onClick={onClose} disabled={sending}>Cancel</button>
          <button className={BTN_2} onClick={() => setPreview(true)} disabled={sending || !ready}>Preview</button>
          <button className={BTN} onClick={send} disabled={sending || !ready}>{sending ? 'Sending…' : 'Send'}</button>
        </>
      )}>
      <div>
        <span className={LABEL}>Template</span>
        <SelectMenu value={tpl} onChange={pick} className="w-full"
          options={[{ value: '', label: 'Plain message' }, ...MARKETING_TEMPLATES.map((t) => ({ value: t.key, label: t.label }))]} />
        {tpl && <p className="mt-1.5 text-xs text-gray-500">{getTemplate(tpl)?.description} {'{{full_name}}'} and {'{{referral_code}}'} are filled in for each student.</p>}
      </div>
      <label className="block"><span className={LABEL}>Subject</span><input value={subject} onChange={(e) => setSubject(e.target.value)} className={INPUT} /></label>
      <label className="block">
        <span className={LABEL}>{tpl ? 'HTML' : 'Message'}</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={10} className={`${INPUT} ${tpl ? 'font-mono text-xs' : ''}`} />
        {!tpl && <p className="mt-1.5 text-xs text-gray-500">Sent with the school's email header and footer.</p>}
      </label>
    </Modal>
  );
}
