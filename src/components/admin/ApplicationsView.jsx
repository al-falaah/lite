import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { X } from 'lucide-react';
import { applications, supabase, supabaseUrl, authHeaders } from '../../services/supabase';
import { useAuth } from '../../context/AuthContext';
import { Segmented } from '../common/Picker';
import { PROGRAMS } from '../../config/programs';
import { slotsLabel } from '../../services/availability';

// Registrar: applications table with the selected application in a side panel.
// Approving creates the student record and emails payment instructions
// (create-student-from-application); rejecting needs a reason.
// Approved but unpaid: the office can send payment reminders, then mark the
// application incomplete, which closes the payment link.

const FILTERS = [
  { value: 'pending', label: 'To review' },
  { value: 'awaiting', label: 'Awaiting payment' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'incomplete', label: 'Incomplete' },
  { value: 'all', label: 'All' },
];
const STATUS = {
  pending: 'bg-amber-50 text-amber-800',
  approved: 'bg-green-50 text-green-800',
  rejected: 'bg-red-50 text-red-700',
  incomplete: 'bg-gray-100 text-gray-600',
};
const DAY = 86400000;
const daysSince = (s) => (s ? Math.floor((Date.now() - new Date(s)) / DAY) : null);
const shortDate = (s) => new Date(s).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short' });

// Payment state for each application. New applicants have a pending_payment
// student record until they pay. A current student asking for another
// program (student_id set) has paid once they have an active enrolment in it.
async function withPayment(rows) {
  const fresh = rows.filter((a) => a.status === 'approved' && !a.student_id).map((a) => a.id);
  const currentIds = [...new Set(rows.filter((a) => a.student_id).map((a) => a.student_id))];
  const [{ data: byApp }, { data: studs }, { data: enrols }] = await Promise.all([
    fresh.length ? supabase.from('students').select('application_id, status').in('application_id', fresh) : { data: [] },
    currentIds.length ? supabase.from('students').select('id, student_id').in('id', currentIds) : { data: [] },
    currentIds.length ? supabase.from('enrollments').select('student_id, program, status').in('student_id', currentIds) : { data: [] },
  ]);
  const statusOf = Object.fromEntries((byApp || []).map((s) => [s.application_id, s.status]));
  const numberOf = Object.fromEntries((studs || []).map((s) => [s.id, s.student_id]));
  return rows.map((a) => {
    if (!a.student_id) return { ...a, studentStatus: statusOf[a.id] || null };
    const active = (enrols || []).filter((e) => e.student_id === a.student_id && e.status === 'active').map((e) => e.program);
    return {
      ...a,
      current: { number: numberOf[a.student_id] || null, programs: active },
      studentStatus: a.status === 'approved' ? (active.includes(a.program) ? 'enrolled' : 'pending_payment') : null,
    };
  });
}

const short = (p) => PROGRAMS[p]?.shortName || p;

const received = (s) => {
  const d = new Date(s);
  const days = Math.floor((Date.now() - d) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', ...(days > 300 ? { year: 'numeric' } : {}) });
};
const age = (dob) => {
  if (!dob) return null;
  const b = new Date(dob);
  const t = new Date();
  let a = t.getFullYear() - b.getFullYear();
  if (t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) a -= 1;
  return a;
};
const slot = (s) => {
  let v = s;
  if (typeof s === 'string') { try { v = JSON.parse(s); } catch { return s; } }
  if (v && typeof v === 'object') return [v.slot, v.user_time && `${v.user_time} theirs`, v.nz_time && `${v.nz_time} NZ`].filter(Boolean).join(' · ');
  return String(v);
};

export default function ApplicationsView() {
  const { user } = useAuth();
  const [filter, setFilter] = useState('pending');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState(null);
  const [pendingCount, setPendingCount] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const status = filter === 'all' ? null : filter === 'awaiting' ? 'approved' : filter;
    const { data, error } = await applications.getAll(status);
    if (error) { toast.error('Could not load applications'); console.error(error); }
    let list = await withPayment(data || []);
    if (filter === 'awaiting') list = list.filter((a) => a.studentStatus === 'pending_payment');
    setRows(list);
    if (filter === 'pending') setPendingCount((data || []).length);
    setLoading(false);
  }, [filter]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (pendingCount !== null) return;
    applications.getAll('pending').then(({ data }) => setPendingCount((data || []).length));
  }, [pendingCount]);

  const list = rows.filter((a) => {
    const t = q.trim().toLowerCase();
    return !t || a.full_name?.toLowerCase().includes(t) || a.email?.toLowerCase().includes(t);
  });

  const reviewed = () => { setSelected(null); setPendingCount(null); load(); };

  return (
    <div className={selected ? 'lg:pr-[440px]' : ''}>
      <h1 className="text-2xl font-semibold tracking-tight">Applications</h1>
      <p className="mt-1 text-sm text-gray-500">{pendingCount === null ? '' : `${pendingCount} waiting for review`}</p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className="w-full max-w-xs rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-wine-600 focus:outline-none" />
        <Segmented size="sm" value={filter} onChange={(v) => { setFilter(v); setSelected(null); }} options={FILTERS} ariaLabel="Status" />
      </div>

      <div className="mt-4 overflow-x-auto rounded-lg border border-gray-200 bg-white">
        {loading ? (
          <p className="px-5 py-8 text-sm text-gray-500">Loading…</p>
        ) : list.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-gray-500">No applications.</p>
        ) : (
          <table className="w-full min-w-[560px] text-sm">
            <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs font-medium text-gray-500">
              <tr>
                <th className="px-5 py-2.5">Applicant</th>
                <th className="px-3">Program</th>
                {filter === 'all' && <th className="px-3">Status</th>}
                {filter === 'awaiting' && <th className="px-3">Waiting</th>}
                <th className="px-3">Time zone</th>
                <th className="px-5 text-right">Received</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {list.map((a) => (
                <tr key={a.id} onClick={() => setSelected(a)} className={`cursor-pointer ${selected?.id === a.id ? 'bg-wine-50/60' : 'hover:bg-gray-50'}`}>
                  <td className="px-5 py-3">
                    <div className="font-medium">{a.full_name}{a.student_id && <span className="ml-2 text-xs font-normal text-gray-500">current student</span>}</div>
                    <div className="text-xs text-gray-500">{a.email}</div>
                  </td>
                  <td className="px-3">{short(a.program)}</td>
                  {filter === 'all' && (
                    <td className="px-3"><span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${STATUS[a.status] || 'bg-gray-100 text-gray-700'}`}>{a.status}</span></td>
                  )}
                  {filter === 'awaiting' && (
                    <td className="px-3 text-gray-600">
                      {daysSince(a.reviewed_at) ?? '–'} days
                      {a.payment_reminders > 0 && <span className="ml-1.5 text-xs text-gray-500">· {a.payment_reminders} reminder{a.payment_reminders > 1 ? 's' : ''}</span>}
                    </td>
                  )}
                  <td className="px-3 text-gray-600">{a.timezone || '–'}</td>
                  <td className="px-5 text-right text-gray-500">{received(a.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {selected && <Panel app={selected} userId={user?.id} onClose={() => setSelected(null)} onDone={reviewed} />}
    </div>
  );
}

function Panel({ app, userId, onClose, onDone }) {
  const [mode, setMode] = useState(null); // null | 'approve' | 'reject' | 'incomplete'
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setMode(null); setNotes(''); }, [app.id]);

  const submit = async () => {
    if (mode === 'reject' && !notes.trim()) { toast.error('Give a reason'); return; }
    setBusy(true);
    try {
      const status = mode === 'approve' ? 'approved' : 'rejected';
      const updates = { status, reviewed_by: userId, reviewed_at: new Date().toISOString(), admin_notes: notes || null };
      if (status === 'rejected') updates.rejection_reason = notes;
      const { error } = await applications.update(app.id, updates);
      if (error) throw error;
      if (status === 'approved') {
        const res = await fetch(`${supabaseUrl}/functions/v1/create-student-from-application`, {
          method: 'POST',
          headers: await authHeaders(),
          body: JSON.stringify({ applicationId: app.id }),
        });
        const result = await res.json().catch(() => ({}));
        if (res.ok) toast.success('Approved. Payment instructions sent.');
        else toast.warning(`Approved, but the student record failed: ${result.error || res.status}`);
      } else {
        toast.success('Application rejected');
      }
      onDone();
    } catch (e) {
      console.error(e);
      toast.error('Could not update the application');
    } finally {
      setBusy(false);
    }
  };

  const awaiting = app.status === 'approved' && app.studentStatus === 'pending_payment';

  const remind = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${supabaseUrl}/functions/v1/send-payment-instructions`, {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          applicantData: { full_name: app.full_name, email: app.email, program: app.program },
          appUrl: window.location.origin, reminder: true, applicationId: app.id,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || `Request failed (${res.status})`);
      toast.success(`Reminder sent to ${app.email}`);
      onDone();
    } catch (e) {
      toast.error(e.message || 'Could not send the reminder');
    } finally {
      setBusy(false);
    }
  };

  const markIncomplete = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('mark_application_incomplete', { p_application: app.id });
    setBusy(false);
    if (error) { toast.error(error.message || 'Could not close the application'); return; }
    toast.success('Application marked incomplete. The payment link no longer works.');
    onDone();
  };

  const yn = (v) => (v ? 'Yes' : 'No');
  const HEARD = { ad: 'Facebook / WhatsApp ad', whatsapp: 'WhatsApp group', facebook: 'Facebook', instagram: 'Instagram', friends: 'Friends / family', masjid: 'Masjid / Islamic centre', search: 'Google search' };
  const heard = (v) => {
    if (!v) return null;
    const [base, via] = v.split(' · via ');
    return `${HEARD[base] || base}${via ? ` (link: ${via})` : ''}`;
  };
  const rows = [
    ...(app.current ? [
      ['Student', `Current student${app.current.number ? ` · ID ${app.current.number}` : ''}`],
      ['Enrolled in', app.current.programs.length ? app.current.programs.map(short).join(', ') : 'Nothing active'],
    ] : []),
    ['Email', app.email],
    ['Phone', app.phone],
    ['Gender', app.gender],
    ['Age', age(app.date_of_birth) != null ? `${age(app.date_of_birth)} (${new Date(app.date_of_birth).toLocaleDateString('en-NZ')})` : null],
    ['Time zone', app.timezone],
    ['Heard about us', heard(app.referral_source)],
    ["Reads Qur'an", app.can_read_quran == null ? null : yn(app.can_read_quran)],
    ['Tajwīd level', app.can_read_quran ? app.tajweed_level : null],
    ['Studied Arabic', app.has_studied_arabic == null ? null : yn(app.has_studied_arabic)],
    ['Arabic level', app.has_studied_arabic ? app.arabic_level : null],
    ['Days', app.preferred_days?.length ? app.preferred_days.join(', ') : null],
  ].filter(([, v]) => v);

  return (
    <div className="fixed inset-0 z-40 lg:inset-y-0 lg:left-auto lg:right-0 lg:w-[440px]">
      <div className="absolute inset-0 bg-gray-900/40 lg:hidden" onClick={onClose} />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-[440px] flex-col border-l border-gray-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-6 py-5">
          <div className="min-w-0">
            <p className="text-xs font-medium text-gray-500">{app.student_id ? 'Request for another program' : 'Application'} · {short(app.program)} · <span className="capitalize">{app.status}</span></p>
            <h2 className="mt-0.5 truncate text-lg font-semibold">{app.full_name}</h2>
          </div>
          <button onClick={onClose} aria-label="Close" className="-mr-1.5 rounded p-1.5 text-gray-400 hover:text-gray-700"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-sm">
          <dl className="grid grid-cols-3 gap-y-2.5">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-gray-500">{k}</dt>
                <dd className="col-span-2 break-words">{v}</dd>
              </div>
            ))}
          </dl>
          {app.preferred_slots?.length > 0 ? (
            <div>
              <p className="mb-1.5 font-medium">Preferred times</p>
              <p className="text-gray-700">{slotsLabel(app.preferred_slots, { max: 28 })}</p>
              <p className="text-xs text-gray-500">In {app.timezone || 'Pacific/Auckland'} time</p>
            </div>
          ) : app.preferred_times?.length > 0 && (
            <div>
              <p className="mb-1.5 font-medium">Preferred times</p>
              <ul className="space-y-1 text-gray-700">{app.preferred_times.map((t, i) => <li key={i}>{slot(t)}</li>)}</ul>
            </div>
          )}
          {app.availability_notes && <Block title="Availability notes" text={app.availability_notes} />}
          {app.motivation && <Block title="Why they want to join" text={app.motivation} />}
          {app.admin_notes && <Block title="Office notes" text={app.admin_notes} />}
          {app.rejection_reason && app.status === 'rejected' && <Block title="Reason for rejection" text={app.rejection_reason} />}
          {awaiting && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
              <p className="font-medium">Approved{app.reviewed_at ? ` ${shortDate(app.reviewed_at)}` : ''}, not paid yet</p>
              <p className="mt-0.5 text-xs">
                {app.payment_reminders ? `${app.payment_reminders} reminder${app.payment_reminders > 1 ? 's' : ''} sent, last on ${shortDate(app.last_reminded_at)}.` : 'No reminders sent.'}
              </p>
            </div>
          )}
          {app.status === 'approved' && app.studentStatus && app.studentStatus !== 'pending_payment' && (
            <p className="text-xs text-gray-500">Paid · student record is {app.studentStatus.replace('_', ' ')}.</p>
          )}
          {app.status === 'incomplete' && (
            <p className="rounded-md bg-gray-50 px-4 py-3 text-gray-600">Closed as incomplete{app.incomplete_at ? ` on ${shortDate(app.incomplete_at)}` : ''}. The payment link no longer works; they need to apply again.</p>
          )}
          {mode === 'incomplete' && (
            <p className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-red-800">
              This closes the application and removes the unpaid student record. The payment link stops working, and {app.full_name.split(' ')[0]} would need to apply again.
            </p>
          )}

          {(mode === 'approve' || mode === 'reject') && (
            <label className="block">
              <span className="mb-1.5 block font-medium">{mode === 'approve' ? 'Notes (optional)' : 'Reason for rejecting'}</span>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} autoFocus className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none focus:ring-2 focus:ring-wine-600/20" />
            </label>
          )}
        </div>

        {awaiting && (
          <div className="flex flex-wrap gap-2 border-t border-gray-200 bg-gray-50 px-6 py-4">
            {mode === 'incomplete' ? (
              <>
                <button onClick={markIncomplete} disabled={busy} className="rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50">{busy ? 'Working…' : 'Confirm: mark incomplete'}</button>
                <button onClick={() => setMode(null)} disabled={busy} className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium">Back</button>
              </>
            ) : (
              <>
                <button onClick={remind} disabled={busy} className="rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-50">{busy ? 'Sending…' : 'Send payment reminder'}</button>
                <button onClick={() => setMode('incomplete')} disabled={busy} className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50">Mark incomplete</button>
              </>
            )}
          </div>
        )}

        {app.status === 'pending' && (
          <div className="flex flex-wrap gap-2 border-t border-gray-200 bg-gray-50 px-6 py-4">
            {mode ? (
              <>
                <button onClick={submit} disabled={busy} className={`rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50 ${mode === 'approve' ? 'bg-wine-700 hover:bg-wine-800' : 'bg-red-700 hover:bg-red-800'}`}>
                  {busy ? 'Working…' : mode === 'approve' ? 'Confirm approval' : 'Confirm rejection'}
                </button>
                <button onClick={() => setMode(null)} disabled={busy} className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium">Back</button>
              </>
            ) : (
              <>
                <button onClick={() => setMode('approve')} className="rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800">Approve and send payment link</button>
                <button onClick={() => setMode('reject')} className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50">Reject</button>
              </>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}

function Block({ title, text }) {
  return (
    <div>
      <p className="mb-1.5 font-medium">{title}</p>
      <p className="whitespace-pre-wrap text-gray-700">{text}</p>
    </div>
  );
}
