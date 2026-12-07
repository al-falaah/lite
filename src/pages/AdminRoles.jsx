import { useCallback, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import StaffShell from '../components/layout/StaffShell';
import { supabase, supabaseUrl } from '../services/supabase';
import { useAuth } from '../context/AuthContext';
import { Segmented, SelectMenu } from '../components/common/Picker';
import { PageHead, Toolbar, TableCard, Pill, Modal } from '../components/staff/ui';
import { BTN, BTN_2, BTN_DANGER, BTN_SM, CARD, SEARCH, THEAD, ago } from '../components/staff/styles';

// Director: everyone with an account, their role, and suspend / delete.
// Roles are profiles.role; is_admin follows the role.

const ROLES = [
  { value: 'director', label: 'Director', admin: true, can: 'Everything.' },
  { value: 'registrar', label: 'Registrar', admin: true, can: 'Applications, students, teachers, scheduling, certificates and the store.' },
  { value: 'academic_dean', label: 'Academic dean', admin: true, can: 'Courses, tests, lesson plans, results, blog and brand studio.' },
  { value: 'teacher', label: 'Teacher', admin: false, can: 'Their own students, recitations and lessons.' },
  { value: 'student', label: 'Student', admin: false, can: 'The student portal.' },
];
const STAFF = ['director', 'registrar', 'academic_dean', 'teacher'];

async function manage(action, userId) {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(`${supabaseUrl}/functions/v1/manage-user`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session?.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, userId }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || 'Something went wrong');
}

export default function AdminRoles() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState(null);
  const [signIns, setSignIns] = useState({});
  const [tab, setTab] = useState('staff');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(null);
  const [confirm, setConfirm] = useState(null); // { user, action }

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('profiles').select('id, email, role, full_name, is_admin, suspended_at').order('email');
    if (error) toast.error('Could not load accounts');
    setUsers(data || []);
    supabase.rpc('last_sign_ins').then(({ data: rows }) => {
      if (rows) setSignIns(Object.fromEntries(rows.map((r) => [r.user_id, r.last_sign_in_at])));
    });
  }, []);
  useEffect(() => { load(); }, [load]);

  const setRole = async (u, role) => {
    if (role === u.role) return;
    setBusy(u.id);
    const { error } = await supabase.from('profiles').update({ role, is_admin: !!ROLES.find((r) => r.value === role)?.admin }).eq('id', u.id);
    setBusy(null);
    if (error) { toast.error('Could not change the role'); return; }
    toast.success(`${u.full_name || u.email} is now ${ROLES.find((r) => r.value === role)?.label.toLowerCase()}`);
    load();
  };

  const run = async () => {
    const { user: u, action } = confirm;
    setConfirm(null);
    setBusy(u.id);
    try {
      await manage(action, u.id);
      toast.success({ delete: 'Account deleted', suspend: 'Account suspended', unsuspend: 'Account reactivated' }[action]);
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  };

  const all = users || [];
  const counts = {
    staff: all.filter((u) => STAFF.includes(u.role) && !u.suspended_at).length,
    students: all.filter((u) => (u.role || 'student') === 'student' && !u.suspended_at).length,
    suspended: all.filter((u) => u.suspended_at).length,
  };
  const t = q.trim().toLowerCase();
  const shown = all.filter((u) => {
    if (tab === 'staff' && (!STAFF.includes(u.role) || u.suspended_at)) return false;
    if (tab === 'students' && ((u.role || 'student') !== 'student' || u.suspended_at)) return false;
    if (tab === 'suspended' && !u.suspended_at) return false;
    return !t || u.full_name?.toLowerCase().includes(t) || u.email?.toLowerCase().includes(t);
  }).sort((a, b) => STAFF.indexOf(a.role) - STAFF.indexOf(b.role) || (a.full_name || a.email).localeCompare(b.full_name || b.email));

  return (
    <StaffShell>
      <Helmet><title>Staff and roles | The FastTrack Madrasah</title></Helmet>
      <PageHead title="Staff and roles" sub="A role change takes effect the next time the person loads a page.">
        <Link to="/director?tab=settings" className={BTN}>Invite staff</Link>
      </PageHead>

      <Toolbar>
        <Segmented size="sm" value={tab} onChange={setTab} ariaLabel="Show" options={[
          { value: 'staff', label: `Staff · ${counts.staff}` },
          { value: 'students', label: `Students · ${counts.students}` },
          { value: 'suspended', label: `Suspended · ${counts.suspended}` },
        ]} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className={`${SEARCH} ml-auto`} />
      </Toolbar>

      <TableCard loading={!users} empty={!shown.length} emptyText="No accounts.">
        <table className="w-full min-w-[720px] text-sm">
          <thead className={THEAD}>
            <tr><th className="px-5 py-2.5">Person</th><th className="px-3">Role</th><th className="px-3">Last signed in</th><th className="px-5" /></tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {shown.map((u) => {
              const self = u.id === me?.id;
              const director = u.role === 'director';
              return (
                <tr key={u.id}>
                  <td className="px-5 py-3">
                    <div className="font-medium">{u.full_name || '–'}</div>
                    <div className="text-xs text-gray-500">{u.email}</div>
                  </td>
                  <td className="px-3">
                    {self || u.suspended_at ? (
                      <span>{ROLES.find((r) => r.value === u.role)?.label || u.role}</span>
                    ) : (
                      <SelectMenu size="sm" className="w-40" disabled={busy === u.id} value={u.role || 'student'} onChange={(v) => setRole(u, v)}
                        options={ROLES.map((r) => ({ value: r.value, label: r.label }))} />
                    )}
                  </td>
                  <td className="px-3 text-gray-500">{signIns[u.id] ? ago(signIns[u.id]) : '–'}</td>
                  <td className="space-x-2 whitespace-nowrap px-5 text-right">
                    {self ? <span className="text-xs text-gray-400">You</span> : u.suspended_at ? (
                      <>
                        <Pill tone="red">Suspended {ago(u.suspended_at).toLowerCase()}</Pill>
                        <button className={BTN_SM} disabled={busy === u.id} onClick={() => setConfirm({ user: u, action: 'unsuspend' })}>Reactivate</button>
                      </>
                    ) : !director && (
                      <>
                        <button className={BTN_SM} disabled={busy === u.id} onClick={() => setConfirm({ user: u, action: 'suspend' })}>Suspend</button>
                        <button className={`${BTN_SM} border-red-200 text-red-700 hover:bg-red-50`} disabled={busy === u.id} onClick={() => setConfirm({ user: u, action: 'delete' })}>Delete</button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {ROLES.slice(0, 4).map((r) => (
          <div key={r.value} className={`${CARD} p-4 text-sm`}>
            <p className="font-medium">{r.label}</p>
            <p className="mt-1 text-gray-600">{r.can}</p>
          </div>
        ))}
      </div>

      {confirm && (
        <Modal
          title={{ delete: 'Delete account', suspend: 'Suspend account', unsuspend: 'Reactivate account' }[confirm.action]}
          onClose={() => setConfirm(null)}
          footer={(
            <>
              <button className={BTN_2} onClick={() => setConfirm(null)}>Cancel</button>
              <button className={confirm.action === 'delete' ? BTN_DANGER : BTN} onClick={run}>
                {{ delete: 'Delete', suspend: 'Suspend', unsuspend: 'Reactivate' }[confirm.action]}
              </button>
            </>
          )}
        >
          <p>
            {confirm.action === 'delete' && <>Delete <b>{confirm.user.full_name || confirm.user.email}</b> and their data? This cannot be undone.</>}
            {confirm.action === 'suspend' && <><b>{confirm.user.full_name || confirm.user.email}</b> will not be able to sign in until reactivated.</>}
            {confirm.action === 'unsuspend' && <><b>{confirm.user.full_name || confirm.user.email}</b> will be able to sign in again.</>}
          </p>
        </Modal>
      )}
    </StaffShell>
  );
}
