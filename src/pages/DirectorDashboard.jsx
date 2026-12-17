import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { toast } from 'sonner';
import StaffShell from '../components/layout/StaffShell';
import CalendarPage from '../components/schedule/CalendarPage';
import { PageHead } from '../components/staff/ui';
import { BTN, INPUT, LABEL } from '../components/staff/styles';
import { Segmented } from '../components/common/Picker';
import { supabase } from '../services/supabase';
import { PROGRAMS } from '../config/programs';
import DirectorPlanner from '../components/director/DirectorPlanner';
import PricingSettings from '../components/director/PricingSettings';
import ReferralLeaderboard from '../components/director/ReferralLeaderboard';
import { isActiveTeacher } from '../features/makharij/access';

const TABS = ['overview', 'calendar', 'planner', 'referrals', 'settings'];
const PERIODS = [
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 365, label: 'Year' },
];
const CARD = 'rounded-lg border border-gray-200 bg-white';

export default function DirectorDashboard() {
  const [params] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'overview';

  return (
    <StaffShell>
      <Helmet><title>Director | The FastTrack Madrasah</title></Helmet>
      {tab === 'overview' && <Overview />}
      {tab === 'calendar' && <CalendarPage />}
      {tab === 'planner' && <DirectorPlanner />}
      {tab === 'referrals' && <ReferralLeaderboard />}
      {tab === 'settings' && <SettingsTab />}
    </StaffShell>
  );
}

async function fetchOverview() {
  const today = new Date();
  const [enr, apps, studs, assign, orders] = await Promise.all([
    supabase.from('enrollments').select('student_id, program, status, created_at').limit(5000),
    supabase.from('applications').select('id, created_at, status, program').limit(5000),
    supabase.from('students').select('id, status, application_id').limit(5000),
    supabase.from('teacher_student_assignments').select('student_id, teacher_id, program').eq('status', 'assigned').limit(5000),
    supabase.from('store_orders').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
  ]);
  const err = [enr, apps, studs, assign].find((r) => r.error);
  if (err) throw err.error;
  return {
    today,
    enrollments: enr.data || [],
    applications: apps.data || [],
    students: studs.data || [],
    assignments: assign.data || [],
    pendingOrders: orders.count || 0,
  };
}

// Class rows carry no calendar date, so count classes marked done in the period.
async function fetchClasses(days) {
  const from = new Date(Date.now() - days * 86400000).toISOString();
  const { count } = await supabase.from('class_schedules').select('id', { count: 'exact', head: true })
    .eq('status', 'completed').gte('completed_at', from);
  return { done: count || 0 };
}

// Link to the Makhārij Explorer, only for directors who are also active teachers
// (the explorer is a teaching tool: enrolled students and active teachers; owner, 2026-12-17).
function ExplorerLink() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let live = true;
    supabase.auth.getSession()
      .then(({ data: { session } }) => (session?.user ? isActiveTeacher(session.user) : false))
      .then((ok) => { if (live) setShow(ok); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  if (!show) return null;
  return (
    <Link to="/student/makharij" className={`mt-6 flex items-center gap-4 ${CARD} p-4 hover:bg-gray-50`}>
      <span className="w-10 flex-none text-center font-arabic text-3xl leading-none text-wine-700" aria-hidden="true">ض</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-sm font-medium text-gray-900">Makhārij Explorer <span className="rounded-full bg-wine-700 px-2 py-0.5 text-[11px] font-semibold leading-none text-white">New</span></span>
        <span className="block text-sm text-gray-500">See where each letter comes from, drawn from at-Tajwīd al-Muṣawwar.</span>
      </span>
      <span className="flex-none text-gray-300" aria-hidden="true">›</span>
    </Link>
  );
}

function Overview() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [classes, setClasses] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetchOverview().then(setData).catch((e) => {
      console.error('Overview failed:', e);
      setFailed(true);
      toast.error('Could not load the overview');
    });
  }, []);
  useEffect(() => {
    let live = true;
    setClasses(null);
    fetchClasses(days).then((c) => { if (live) setClasses(c); }).catch(() => { if (live) setClasses({ done: 0 }); });
    return () => { live = false; };
  }, [days]);

  const m = useMemo(() => {
    if (!data) return null;
    const since = Date.now() - days * 86400000;
    const inPeriod = (r) => new Date(r.created_at).getTime() >= since;
    const active = data.enrollments.filter((e) => e.status === 'active');
    const activeIds = new Set(active.map((e) => e.student_id));
    const newActive = new Set(active.filter(inPeriod).map((e) => e.student_id)).size;
    const assigned = new Set(data.assignments.map((a) => a.student_id));

    const periodApps = data.applications.filter(inPeriod);
    const approved = periodApps.filter((a) => a.status === 'approved');
    const approvedIds = new Set(approved.map((a) => a.id));
    const fromApps = data.students.filter((s) => s.application_id && approvedIds.has(s.application_id));
    const paid = fromApps.filter((s) => s.status && s.status !== 'pending_payment');
    const withTeacher = paid.filter((s) => assigned.has(s.id));

    const programs = Object.keys(PROGRAMS).map((p) => ({
      id: p,
      name: `${PROGRAMS[p].shortName} · ${PROGRAMS[p].name}`,
      students: new Set(active.filter((e) => e.program === p).map((e) => e.student_id)).size,
      teachers: new Set(data.assignments.filter((a) => a.program === p).map((a) => a.teacher_id)).size,
      applications: periodApps.filter((a) => a.program === p).length,
      graduated: data.enrollments.filter((e) => e.program === p && e.status === 'completed').length,
    }));

    return {
      activeStudents: activeIds.size,
      newActive,
      newApps: periodApps.length,
      pendingApps: data.applications.filter((a) => a.status === 'pending').length,
      awaitingPayment: data.students.filter((s) => s.status === 'pending_payment').length,
      noTeacher: data.students.filter((s) => s.status === 'enrolled' && !assigned.has(s.id)).length,
      funnel: [
        { label: 'Received', n: periodApps.length, tone: 'bg-gray-300' },
        { label: 'Approved', n: approved.length, tone: 'bg-wine-200' },
        { label: 'Paid', n: paid.length, tone: 'bg-wine-600' },
        { label: 'Has a teacher', n: withTeacher.length, tone: 'bg-wine-800' },
      ],
      programs,
    };
  }, [data, days]);

  const periodLabel = days === 365 ? 'this year' : `${days} days`;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>
          <p className="mt-1 text-sm text-gray-500">{new Date().toLocaleDateString('en-NZ', { month: 'long', year: 'numeric' })}</p>
        </div>
        <Segmented size="sm" value={days} onChange={setDays} options={PERIODS} ariaLabel="Period" />
      </div>

      <ExplorerLink />

      {failed ? (
        <p className="mt-6 text-sm text-red-700">Could not load the overview. Refresh to try again.</p>
      ) : !m ? (
        <p className="mt-6 text-sm text-gray-500">Loading…</p>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Kpi label="Active students" value={m.activeStudents} sub={`+${m.newActive} in ${periodLabel}`} tone={m.newActive ? 'text-green-700' : 'text-gray-500'} />
            <Kpi label="New applications" value={m.newApps} sub={`${m.pendingApps} waiting for review`} />
            <Kpi label="Awaiting payment" value={m.awaitingPayment} sub="approved, not yet paid" />
            <Kpi label="Classes taught" value={classes ? classes.done : '…'} sub={`marked done in ${periodLabel}`} />
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-3">
            <section className={`${CARD} p-5 lg:col-span-2`}>
              <h2 className="font-medium">Applications to enrolment <span className="font-normal text-gray-500">· {periodLabel}</span></h2>
              <div className="mt-4 space-y-3 text-sm">
                {m.funnel.map((f) => (
                  <div key={f.label} className="flex items-center gap-3">
                    <span className="w-28 flex-none text-gray-600">{f.label}</span>
                    <div className="h-6 flex-1 rounded bg-gray-100">
                      <div className={`h-6 rounded ${f.tone}`} style={{ width: `${m.funnel[0].n ? Math.max(2, (f.n / m.funnel[0].n) * 100) : 0}%` }} />
                    </div>
                    <span className="w-10 text-right tabular-nums">{f.n}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className={CARD}>
              <h2 className="border-b border-gray-100 px-5 py-3.5 font-medium">Needs you</h2>
              <ul className="divide-y divide-gray-100 text-sm">
                <NeedRow to="/admin?tab=applications" label="Applications to review" n={m.pendingApps} />
                <NeedRow to="/admin?tab=students" label="Enrolled students without a teacher" n={m.noTeacher} urgent />
                <NeedRow to="/admin?tab=students" label="Approved, awaiting payment" n={m.awaitingPayment} />
                <NeedRow to="/store/admin?tab=orders" label="Store orders to send" n={data.pendingOrders} />
              </ul>
            </section>
          </div>

          <section className={`${CARD} mt-5 overflow-x-auto`}>
            <h2 className="border-b border-gray-100 px-5 py-3.5 font-medium">Programs</h2>
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs font-medium text-gray-500">
                <tr>
                  <th className="px-5 py-2.5">Program</th>
                  <th className="px-3">Active students</th>
                  <th className="px-3">Teachers</th>
                  <th className="px-3">Applications ({periodLabel})</th>
                  <th className="px-5 text-right">Graduated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {m.programs.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3 font-medium">{p.name}</td>
                    <td className="px-3 tabular-nums">{p.students}</td>
                    <td className="px-3 tabular-nums">{p.teachers}</td>
                    <td className="px-3 tabular-nums">{p.applications}</td>
                    <td className="px-5 text-right tabular-nums">{p.graduated || '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </>
  );
}

function Kpi({ label, value, sub, tone = 'text-gray-500' }) {
  return (
    <div className={`${CARD} p-4`}>
      <p className="text-sm text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      <p className={`text-xs ${tone}`}>{sub}</p>
    </div>
  );
}

function NeedRow({ to, label, n, urgent }) {
  return (
    <li>
      <Link to={to} className="flex justify-between gap-3 px-5 py-3 hover:bg-gray-50">
        <span>{label}</span>
        <b className={`font-semibold tabular-nums ${n && urgent ? 'text-red-700' : n ? '' : 'text-gray-400'}`}>{n}</b>
      </Link>
    </li>
  );
}

const ROLES = [
  { value: 'registrar', label: 'Registrar' },
  { value: 'academic_dean', label: 'Academic dean' },
];

function SettingsTab() {
  const blank = { full_name: '', email: '', role: 'registrar' };
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);

  const invite = async (e) => {
    e.preventDefault();
    if (!form.full_name.trim() || !form.email.trim()) { toast.error('Enter a name and email'); return; }
    setBusy(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-admin-auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify(form),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Could not send the invitation');
      toast.success(`Invitation sent to ${form.email}`);
      setForm(blank);
    } catch (err) {
      toast.error(err.message || 'Could not send the invitation');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead title="Settings" />
      <div className="mt-6"><PricingSettings /></div>
      <section className={`${CARD} mt-5 p-5`}>
        <h2 className="font-medium">Invite staff</h2>
        <p className="mt-0.5 text-sm text-gray-500">They get an email to set a password. Change roles later under Staff and roles.</p>
        <form onSubmit={invite} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
          <label className="block"><span className={LABEL}>Full name</span>
            <input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className={INPUT} />
          </label>
          <label className="block"><span className={LABEL}>Email</span>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={INPUT} />
          </label>
          <div>
            <span className={LABEL}>Role</span>
            <Segmented size="sm" value={form.role} onChange={(role) => setForm({ ...form, role })} options={ROLES} ariaLabel="Role" />
          </div>
          <button type="submit" disabled={busy} className={BTN}>{busy ? 'Sending…' : 'Send invitation'}</button>
        </form>
      </section>
    </>
  );
}
