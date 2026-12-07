import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { toast } from 'sonner';
import StaffShell from '../components/layout/StaffShell';
import { Segmented } from '../components/common/Picker';
import { supabase } from '../services/supabase';
import { PROGRAMS } from '../config/programs';
import DirectorPlanner from '../components/director/DirectorPlanner';
import PricingSettings from '../components/director/PricingSettings';
import ReferralLeaderboard from '../components/director/ReferralLeaderboard';

const TABS = ['overview', 'calendar', 'planner', 'referrals', 'settings'];
const PERIODS = [
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 365, label: 'Year' },
];
const CARD = 'rounded-lg border border-gray-200 bg-white';
const ymd = (d) => d.toISOString().slice(0, 10);

export default function DirectorDashboard() {
  const [params] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'overview';

  return (
    <StaffShell>
      <Helmet><title>Director | The FastTrack Madrasah</title></Helmet>
      {tab === 'overview' && <Overview />}
      {tab === 'calendar' && (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">Calendar</h1>
          <div className={`${CARD} mt-6 overflow-hidden`}>
            <iframe
              src="https://calendar.google.com/calendar/embed?height=600&wkst=1&ctz=Pacific%2FAuckland&src=ZDQ2NjdiMDUxMWI1ZDZiNTIzZmE4OGE2Y2RmZjc4MmFhYTllMTQyODlkYzc2M2QyZWE1N2U5NTRlODI4NWYwN0Bncm91cC5jYWxlbmRhci5nb29nbGUuY29t&src=ZW4ubmV3X3plYWxhbmQjaG9saWRheUBncm91cC52LmNhbGVuZGFyLmdvb2dsZS5jb20&color=%23f4511e&color=%230b8043"
              className="h-[640px] w-full border-0"
              title="School calendar"
            />
          </div>
        </>
      )}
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

async function fetchClasses(days) {
  const to = new Date(Date.now() - 86400000);
  const from = new Date(Date.now() - days * 86400000);
  const base = () => supabase.from('class_schedules').select('id', { count: 'exact', head: true })
    .gte('scheduled_date', ymd(from)).lte('scheduled_date', ymd(to));
  const [all, done] = await Promise.all([base(), base().eq('status', 'completed')]);
  return { total: all.count || 0, done: done.count || 0 };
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
    fetchClasses(days).then((c) => { if (live) setClasses(c); }).catch(() => { if (live) setClasses({ total: 0, done: 0 }); });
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
            <Kpi
              label="Classes held"
              value={classes ? (classes.total ? `${Math.round((classes.done / classes.total) * 100)}%` : '–') : '…'}
              sub={classes ? `${classes.done} of ${classes.total} marked done` : ''}
            />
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

  const input = 'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none focus:ring-2 focus:ring-wine-600/20';
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <section className={`${CARD} mt-6 p-5`}>
        <h2 className="font-medium">Invite staff</h2>
        <p className="mt-0.5 text-sm text-gray-500">They get an email to set a password. Change roles later under Staff and roles.</p>
        <form onSubmit={invite} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm"><span className="mb-1.5 block font-medium">Full name</span>
            <input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className={input} />
          </label>
          <label className="text-sm"><span className="mb-1.5 block font-medium">Email</span>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={input} />
          </label>
          <div className="text-sm">
            <span className="mb-1.5 block font-medium">Role</span>
            <Segmented value={form.role} onChange={(role) => setForm({ ...form, role })} options={ROLES} ariaLabel="Role" />
          </div>
          <div className="flex items-end justify-end">
            <button type="submit" disabled={busy} className="rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-50">
              {busy ? 'Sending…' : 'Send invitation'}
            </button>
          </div>
        </form>
      </section>
      <div className="mt-5"><PricingSettings /></div>
    </>
  );
}
