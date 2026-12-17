import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { teachers, supabase, supabaseUrl, authHeaders } from '../services/supabase';
import { PROGRAMS } from '../config/programs';
import { Segmented } from '../components/common/Picker';
import { datedSchedules, isFinished } from '../services/courseItems';
import { PageHead, Toolbar, TableCard, Pill, SidePanel, Modal, Facts } from '../components/staff/ui';
import { ClassLinkCard } from '../components/schedule/ClassCalendar';
import TeacherHours from '../components/schedule/TeacherHours';
import { BTN, BTN_2, INPUT, LABEL, THEAD, ROW, ROW_ON, ago } from '../components/staff/styles';
import { timeAwayReady } from '../services/timeAway';

// Registrar: teachers with their students and this week's classes.
// A teacher's row opens a side panel with their students and details.

const DAY = 86400000;
const short = (p) => PROGRAMS[p]?.shortName || p;
const EMPTY = { full_name: '', email: '', phone: '', gender: 'male', country_of_residence: '' };

function mondayOf(d) {
  const m = new Date(d);
  m.setHours(0, 0, 0, 0);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

// Per teacher: classes this week (and how many are done) and classes in the
// last five weeks that were never marked done.
async function classStats(assignments) {
  const ids = [...new Set(assignments.map((a) => a.student_id))];
  await timeAwayReady(); // leave and absences move classes (services/timeAway.js)
  const reads = await Promise.all(ids.map((id) => supabase
    .from('class_schedules')
    .select('student_id, program, class_time, day_of_week, week_number, academic_year, status, completed_at')
    .eq('student_id', id)));
  const now = new Date();
  const mon = mondayOf(now);
  const sun = new Date(mon.getTime() + 7 * DAY);
  const rows = ids.flatMap((id, i) => datedSchedules(reads[i].data || [], now));
  const teacherOf = Object.fromEntries(assignments.map((a) => [`${a.student_id}:${a.program}`, a.teacher_id]));
  const out = {};
  rows.forEach((r) => {
    const t = teacherOf[`${r.student_id}:${r.program}`];
    if (!t || !r.start) return;
    const s = (out[t] ||= { week: 0, done: 0, unmarked: 0 });
    if (r.start >= mon && r.start < sun) { s.week += 1; if (r.status === 'completed') s.done += 1; }
    if (!isFinished(r) && r.start < new Date(now - DAY) && now - r.start < 35 * DAY) s.unmarked += 1;
  });
  return out;
}

export default function AdminTeachersList() {
  const [list, setList] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [stats, setStats] = useState(null);
  const [signIns, setSignIns] = useState({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('active');
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null); // { mode: 'add' | 'edit', data, id }

  const load = useCallback(async () => {
    const [t, a] = await Promise.all([
      teachers.getAll(),
      supabase.from('teacher_student_assignments')
        .select('id, teacher_id, student_id, program, student:students(id, full_name, student_id, status)')
        .eq('status', 'assigned'),
    ]);
    if (t.error) toast.error('Could not load teachers');
    setList(t.data || []);
    const rows = (a.data || []).filter((x) => x.student && x.student.status !== 'dropout');
    setAssignments(rows);
    setLoading(false);
    classStats(rows).then(setStats).catch(() => setStats({}));
    supabase.rpc('last_sign_ins').then(({ data }) => {
      if (data) setSignIns(Object.fromEntries(data.map((r) => [r.user_id, r.last_sign_in_at])));
    });
  }, []);
  useEffect(() => { load(); }, [load]);

  const byTeacher = useMemo(() => {
    const m = {};
    assignments.forEach((a) => { (m[a.teacher_id] ||= []).push(a); });
    return m;
  }, [assignments]);

  const shown = list.filter((t) => (filter === 'active' ? t.is_active !== false : filter === 'inactive' ? t.is_active === false : true));
  const active = list.filter((t) => t.is_active !== false);
  const open = list.find((t) => t.id === openId);

  return (
    <div className={open ? 'lg:pr-[440px]' : ''}>
      <PageHead
        title="Teachers"
        sub={loading ? '' : `${active.length} active · ${active.filter((t) => t.gender === 'male').length} male, ${active.filter((t) => t.gender === 'female').length} female`}
      >
        <button className={BTN} onClick={() => setForm({ mode: 'add', data: EMPTY })}>Add teacher</button>
      </PageHead>

      <Toolbar>
        <Segmented size="sm" value={filter} onChange={setFilter} ariaLabel="Show"
          options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'all', label: 'All' }]} />
      </Toolbar>

      <TableCard loading={loading} empty={!shown.length} emptyText="No teachers.">
        <table className="w-full min-w-[760px] text-sm">
          <thead className={THEAD}>
            <tr>
              <th className="px-5 py-2.5">Teacher</th>
              <th className="px-3">Programs</th>
              <th className="px-3">Students</th>
              <th className="px-3">Classes this week</th>
              <th className="px-3">Unmarked</th>
              <th className="px-3">Signed in</th>
              <th className="px-5 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {shown.map((t) => {
              const mine = byTeacher[t.id] || [];
              const s = stats?.[t.id];
              return (
                <tr key={t.id} onClick={() => setOpenId(t.id)} className={openId === t.id ? ROW_ON : ROW}>
                  <td className="px-5 py-3">
                    <div className="font-medium">{t.full_name}</div>
                    <div className="text-xs capitalize text-gray-500">{[t.gender, t.country_of_residence].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td className="px-3">{[...new Set(mine.map((a) => short(a.program)))].join(', ') || '–'}</td>
                  <td className="px-3 tabular-nums">{mine.length}</td>
                  <td className="px-3 tabular-nums">{!stats ? '…' : s?.week ? `${s.done} of ${s.week} done` : '–'}</td>
                  <td className={`px-3 tabular-nums ${s?.unmarked ? 'text-amber-700' : ''}`}>{!stats ? '…' : s?.unmarked || 0}</td>
                  <td className="px-3 text-gray-500">{t.auth_user_id && signIns[t.auth_user_id] ? ago(signIns[t.auth_user_id]) : '–'}</td>
                  <td className="px-5 text-right">{t.is_active === false ? <Pill>Inactive</Pill> : <Pill tone="green">Active</Pill>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>

      {open && (
        <TeacherPanel
          teacher={open}
          students={byTeacher[open.id] || []}
          stats={stats?.[open.id]}
          onClose={() => setOpenId(null)}
          onEdit={() => setForm({ mode: 'edit', id: open.id, data: { ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, open[k] || EMPTY[k]])) } })}
          onChanged={load}
          onDeleted={() => { setOpenId(null); load(); }}
        />
      )}
      {form && <TeacherForm form={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); load(); }} />}
    </div>
  );
}

function TeacherPanel({ teacher: t, students, stats, onClose, onEdit, onChanged, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const [hours, setHours] = useState(false);

  const setActive = async (on) => {
    setBusy(true);
    const { error } = await teachers.update(t.id, { is_active: on });
    setBusy(false);
    if (error) { toast.error('Could not update'); return; }
    toast.success(on ? 'Marked active' : 'Marked inactive');
    onChanged();
  };

  const remove = async () => {
    if (!window.confirm(`Delete ${t.full_name}? Their student assignments are removed too.`)) return;
    setBusy(true);
    const { error } = await teachers.delete(t.id);
    setBusy(false);
    if (error) { toast.error('Could not delete'); return; }
    toast.success('Teacher deleted');
    onDeleted();
  };

  return (
    <SidePanel
      kicker={`Teacher${t.staff_id ? ` · Staff ID ${t.staff_id}` : ''}`}
      title={t.full_name}
      onClose={onClose}
      footer={(
        <>
          <button className={BTN_2} onClick={onEdit} disabled={busy}>Edit details</button>
          <button className={BTN_2} onClick={() => setActive(t.is_active === false)} disabled={busy}>{t.is_active === false ? 'Mark active' : 'Mark inactive'}</button>
          <button className={`${BTN_2} ml-auto text-red-700`} onClick={remove} disabled={busy}>Delete</button>
        </>
      )}
    >
      <Facts rows={[
        ['Email', t.email],
        ['Phone', t.phone],
        ['Gender', t.gender && <span className="capitalize">{t.gender}</span>],
        ['Country', t.country_of_residence],
      ]} />

      <ClassLinkCard compact teacherId={t.id} value={t.meeting_link} onSaved={onChanged} />
      <button className={BTN_2} onClick={() => setHours(true)}>Weekly hours{t.timezone && t.timezone !== 'Pacific/Auckland' ? ` · ${t.timezone}` : ''}</button>
      {hours && (
        <Modal wide title={`${t.full_name}: weekly hours`} onClose={() => setHours(false)}>
          <TeacherHours teacher={t} asAdmin onSaved={onChanged} />
        </Modal>
      )}

      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-md bg-gray-50 p-3"><p className="text-xs text-gray-500">Students</p><p className="text-lg font-semibold tabular-nums">{students.length}</p></div>
        <div className="rounded-md bg-gray-50 p-3"><p className="text-xs text-gray-500">This week</p><p className="text-lg font-semibold tabular-nums">{stats?.week ? `${stats.done}/${stats.week}` : '–'}</p></div>
        <div className="rounded-md bg-gray-50 p-3"><p className="text-xs text-gray-500">Unmarked</p><p className={`text-lg font-semibold tabular-nums ${stats?.unmarked ? 'text-amber-700' : ''}`}>{stats?.unmarked || 0}</p></div>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-gray-500">Students</p>
        {students.length === 0 ? <p className="text-gray-500">No students assigned. Assign them from the student's page.</p> : (
          <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
            {[...students].sort((a, b) => a.student.full_name.localeCompare(b.student.full_name)).map((a) => (
              <li key={a.id} className="flex justify-between gap-3 px-3 py-2">
                <span>{a.student.full_name}</span>
                <span className="text-gray-500">{short(a.program)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SidePanel>
  );
}

function TeacherForm({ form, onClose, onSaved }) {
  const [d, setD] = useState(form.data);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setD((x) => ({ ...x, [k]: e.target.value }));
  const adding = form.mode === 'add';

  const save = async () => {
    if (!d.full_name || !d.email || !d.phone || !d.country_of_residence) { toast.error('Fill in every field'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) { toast.error('Enter a valid email'); return; }
    setBusy(true);
    try {
      if (!adding) {
        const { error } = await teachers.update(form.id, d);
        if (error) throw new Error('Could not save');
        toast.success('Saved');
        onSaved();
        return;
      }
      let staffId;
      let exists = true;
      while (exists) {
        staffId = String(Math.floor(10000 + Math.random() * 90000));
        exists = !!(await teachers.getByStaffId(staffId)).data;
      }
      const call = async (path, body) => fetch(`${supabaseUrl}/functions/v1/${path}`, {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify(body),
      }).then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }));

      const auth = await call('create-teacher-auth', { email: d.email, full_name: d.full_name, staff_id: staffId });
      if (!auth.ok || auth.body.error) {
        throw new Error(auth.body.error?.includes('already registered') ? 'A teacher with this email already exists' : `Could not create the account: ${auth.body.error || 'unknown error'}`);
      }
      const { error } = await teachers.create({ ...d, staff_id: staffId, auth_user_id: auth.body.auth_user_id, is_active: true });
      if (error) throw new Error('Could not save the teacher');
      const mail = await call('send-teacher-welcome-email', {
        teacherData: { full_name: d.full_name, email: d.email, staff_id: staffId },
        inviteLink: auth.body.invite_link,
        baseUrl: window.location.origin,
      }).catch(() => ({ ok: false }));
      if (mail.ok && !mail.body?.error) toast.success('Teacher added. Invite email sent.');
      else toast.warning('Teacher added, but the invite email failed to send');
      onSaved();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={adding ? 'Add teacher' : 'Edit teacher'}
      sub={adding ? 'They get an email with a link to set a password.' : null}
      onClose={onClose}
      footer={(
        <>
          <button className={BTN_2} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={BTN} onClick={save} disabled={busy}>{busy ? 'Saving…' : adding ? 'Add and send invite' : 'Save'}</button>
        </>
      )}
    >
      <label className="block"><span className={LABEL}>Full name</span><input className={INPUT} value={d.full_name} onChange={set('full_name')} /></label>
      <label className="block"><span className={LABEL}>Email</span><input className={INPUT} type="email" value={d.email} onChange={set('email')} /></label>
      <label className="block"><span className={LABEL}>Phone</span><input className={INPUT} value={d.phone} onChange={set('phone')} placeholder="+64 21 234 5678" /></label>
      <div className="grid grid-cols-2 gap-3">
        <div><span className={LABEL}>Gender</span><Segmented size="sm" value={d.gender} onChange={(v) => setD((x) => ({ ...x, gender: v }))} options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} /></div>
        <label className="block"><span className={LABEL}>Country</span><input className={INPUT} value={d.country_of_residence} onChange={set('country_of_residence')} placeholder="New Zealand" /></label>
      </div>
    </Modal>
  );
}

