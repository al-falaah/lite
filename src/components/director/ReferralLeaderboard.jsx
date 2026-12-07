import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../services/supabase';
import { callReferralFn, referralStatus, referralTotals, money } from '../../services/referrals';
import { REMOVAL_REASON_OPTIONS } from '../../content/referralTerms';
import { Segmented, SelectMenu } from '../common/Picker';
import { PageHead, Toolbar, TableCard, Pill, Modal, Kpi } from '../staff/ui';
import { BTN as BTN_P, BTN_2, BTN_SM, INPUT, LABEL, THEAD } from '../staff/styles';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const reasonLabel = (k) => REMOVAL_REASON_OPTIONS.find((o) => o.key === k)?.label || k;

// ── Warning flags (alerts only; nothing is removed automatically) ──
const BURST = { count: 5, days: 7 };
const normPhone = (v) => (v || '').replace(/\D/g, '').slice(-9);
const normEmail = (v) => {
  const [user = '', domain = ''] = (v || '').toLowerCase().trim().split('@');
  const base = user.split('+')[0];
  return `${['gmail.com', 'googlemail.com'].includes(domain) ? base.replace(/\./g, '') : base}@${domain}`;
};
const normBank = (v) => (v || '').replace(/\D/g, '');

// Why a referral looks like the referrer's own second account.
function referralFlags(r, memberById) {
  const a = r.referrer || {};
  const b = r.referred || {};
  const out = [];
  if (normPhone(a.phone) && normPhone(a.phone) === normPhone(b.phone)) out.push('Same phone as referrer');
  if (a.date_of_birth && a.date_of_birth === b.date_of_birth) out.push('Same date of birth as referrer');
  if (a.email && b.email && normEmail(a.email) === normEmail(b.email)) out.push('Same email as referrer (variant)');
  const bankA = normBank(memberById[r.referrer_student_id]?.bank_account_number);
  const bankB = normBank(memberById[r.referred_student_id]?.bank_account_number);
  if (bankA && bankA === bankB) out.push('Same bank account as referrer');
  return out;
}

// Referrers whose code got BURST.count or more uses within BURST.days.
function burstReferrers(referrals) {
  const byReferrer = {};
  for (const r of referrals) (byReferrer[r.referrer_student_id] ||= []).push(new Date(r.created_at).getTime());
  const window = BURST.days * 86400000;
  const flagged = new Set();
  for (const [id, times] of Object.entries(byReferrer)) {
    times.sort((x, y) => x - y);
    for (let i = 0, j = 0; j < times.length; j++) {
      while (times[j] - times[i] > window) i++;
      if (j - i + 1 >= BURST.count) { flagged.add(id); break; }
    }
  }
  return flagged;
}


function Flags({ items }) {
  if (!items.length) return null;
  return (
    <div className="mt-1 space-y-0.5">
      {items.map((f) => (
        <div key={f} className="flex items-center gap-1 text-xs text-amber-700"><AlertTriangle className="h-3 w-3 flex-none" /> {f}</div>
      ))}
    </div>
  );
}

const BTN_RED = `${BTN_SM} border-red-200 text-red-700 hover:bg-red-50`;

function copy(text, label = 'Copied') {
  navigator.clipboard.writeText(text);
  toast.success(label);
}

function Bank({ name, number }) {
  return (
    <>
      <div>{name}</div>
      <button onClick={() => copy(number, 'Account number copied')} className="inline-flex items-center gap-1 font-mono text-xs text-gray-600 hover:text-gray-900">{number} <Copy className="h-3 w-3" /></button>
    </>
  );
}

// One modal for every action that needs input.
function ActionModal({ action, onClose, onDone }) {
  const [reasonKey, setReasonKey] = useState('');
  const [text, setText] = useState('');
  const [forfeit, setForfeit] = useState(false);
  const [sendEmail, setSendEmail] = useState(true);
  const [busy, setBusy] = useState(false);

  const cfg = {
    remove: { title: `Remove ${action.name} from the program`, button: 'Remove', textLabel: 'Note to include in the email (optional)' },
    mark_paid: { title: `Mark ${money(action.amount)} paid to ${action.name}`, button: 'Mark paid', textLabel: 'Bank transfer reference' },
    cancel_payout: { title: `Cancel ${money(action.amount)} payout to ${action.name}`, button: 'Cancel payout', textLabel: 'Reason (kept on record)' },
    reverse_referral: { title: `Stop counting referral of ${action.name}`, button: 'Stop counting', textLabel: 'Reason, e.g. refund or chargeback' },
  }[action.type];

  const textRequired = action.type !== 'remove' || reasonKey === 'other';

  async function submit() {
    if (action.type === 'remove' && !reasonKey) { toast.error('Choose a reason'); return; }
    if (textRequired && !text.trim()) { toast.error('Fill in the note'); return; }
    setBusy(true);
    try {
      const body = { action: action.type };
      if (action.type === 'remove') Object.assign(body, { student_id: action.id, reason_key: reasonKey, note: text, forfeit_unpaid: forfeit, send_email: sendEmail });
      if (action.type === 'mark_paid') Object.assign(body, { payout_id: action.id, reference: text });
      if (action.type === 'cancel_payout') Object.assign(body, { payout_id: action.id, reason: text });
      if (action.type === 'reverse_referral') Object.assign(body, { referral_id: action.id, reason: text });
      const res = await callReferralFn('referral-admin', body);
      toast.success(action.type === 'remove' ? (res.emailed ? 'Removed and emailed' : 'Removed') : 'Saved');
      onDone();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={cfg.title} onClose={onClose}
      footer={<><button className={BTN_2} onClick={onClose}>Close</button><button className={BTN_P} disabled={busy} onClick={submit}>{busy ? 'Saving…' : cfg.button}</button></>}>
      {action.type === 'mark_paid' && action.bank && (
        <div className="rounded-md bg-gray-50 px-3 py-2">
          <div className="text-xs text-gray-500">Pay to</div>
          <Bank name={action.bank.name} number={action.bank.number} />
        </div>
      )}
      {action.type === 'remove' && (
        <div>
          <span className={LABEL}>Reason (included in the email)</span>
          <SelectMenu value={reasonKey} onChange={setReasonKey} placeholder="Choose" className="w-full"
            options={REMOVAL_REASON_OPTIONS.map((o) => ({ value: o.key, label: o.label }))} />
        </div>
      )}
      <label className="block">
        <span className={LABEL}>{action.type === 'remove' && reasonKey === 'other' ? 'Note (required, included in the email)' : cfg.textLabel}</span>
        <textarea rows={action.type === 'remove' ? 3 : 2} className={INPUT} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {action.type === 'remove' && (
        <div className="space-y-2 text-gray-700">
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-0.5" checked={forfeit} onChange={(e) => setForfeit(e.target.checked)} />
            <span>Forfeit unpaid payouts and delete bank details (breach or fraud)</span>
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-0.5" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
            <span>Email the student</span>
          </label>
          <p className="text-gray-500">Their Stripe code is switched off straight away.</p>
        </div>
      )}
    </Modal>
  );
}

export default function ReferralLeaderboard() {
  const [members, setMembers] = useState([]);
  const [referrals, setReferrals] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState('payouts');
  const [action, setAction] = useState(null);
  const [busyId, setBusyId] = useState(null);

  async function load() {
    const sync = await supabase.rpc('director_sync_referral_payouts');
    if (sync.error) console.error(sync.error);
    const [m, r, p] = await Promise.all([
      supabase.from('referral_members').select('*, students(full_name, email, referral_code)').order('accepted_at', { ascending: false }),
      supabase
        .from('referrals')
        .select('*, referrer:students!referrals_referrer_student_id_fkey(full_name, email, phone, date_of_birth), referred:students!referrals_referred_student_id_fkey(full_name, email, phone, date_of_birth)')
        .order('created_at', { ascending: false }),
      supabase.from('referral_payouts').select('*, students(full_name, email)').order('owed_at', { ascending: false }),
    ]);
    for (const res of [m, r, p]) if (res.error) console.error(res.error);
    setMembers(m.data || []);
    setReferrals(r.data || []);
    setPayouts(p.data || []);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  const memberById = useMemo(() => Object.fromEntries(members.map((m) => [m.student_id, m])), [members]);
  const bursts = useMemo(() => burstReferrers(referrals), [referrals]);
  const flagsFor = (r) => [
    ...referralFlags(r, memberById),
    ...(bursts.has(r.referrer_student_id) ? [`Referrer had ${BURST.count}+ uses in ${BURST.days} days: check where the code was posted`] : []),
  ];
  const flaggedCount = referrals.filter((r) => !r.reversed_at && flagsFor(r).length).length;

  async function quick(body, id, ok) {
    setBusyId(id);
    try {
      await callReferralFn('referral-admin', body);
      toast.success(ok);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  }

  const owed = payouts.filter((p) => !p.paid_at && !p.cancelled_at);
  const done = payouts.filter((p) => p.paid_at || p.cancelled_at);
  const pendingCount = referrals.filter((r) => referralStatus(r) === 'pending').length;
  const activeMembers = members.filter((m) => m.status === 'active').length;
  const owedSum = owed.reduce((s, p) => s + Number(p.amount), 0);
  const paidSum = payouts.filter((p) => p.paid_at).reduce((s, p) => s + Number(p.amount), 0);

  return (
    <>
      <PageHead title="Referrals" sub="Students earn $50 NZD for every 3 new students who enrol with their code.">
        <Link to="/referral-terms" target="_blank" className={BTN_2}>Program terms</Link>
      </PageHead>

      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Owed now" value={loading ? '…' : money(owedSum)} sub={`${owed.length} payout${owed.length === 1 ? '' : 's'}`} tone={owed.length ? 'text-amber-700' : undefined} />
        <Kpi label="Paid to date" value={loading ? '…' : money(paidSum)} sub="NZD" />
        <Kpi label="In 30-day hold" value={loading ? '…' : pendingCount} sub="referrals not yet counted" />
        <Kpi label="Members" value={loading ? '…' : activeMembers} sub="with an active code" />
      </div>

      <Toolbar>
        <Segmented size="sm" value={view} onChange={setView} ariaLabel="View" options={[
          { value: 'payouts', label: `Payouts owed${owed.length ? ` · ${owed.length}` : ''}` },
          { value: 'referrals', label: `Referrals · ${referrals.length}${flaggedCount ? ` · ${flaggedCount} flagged` : ''}` },
          { value: 'members', label: `Members · ${members.length}` },
          { value: 'history', label: 'Payout history' },
        ]} />
      </Toolbar>

      {view === 'payouts' && (
        <TableCard loading={loading} empty={!owed.length} emptyText="No payouts owed.">
          <table className="w-full min-w-[720px] text-sm">
            <thead className={THEAD}><tr><th className="px-5 py-2.5">Student</th><th className="px-3">Amount</th><th className="px-3">Owed since</th><th className="px-3">Pay to</th><th className="px-5" /></tr></thead>
            <tbody className="divide-y divide-gray-100">
              {owed.map((p) => {
                const m = memberById[p.referrer_student_id];
                const bank = m?.bank_account_number ? { name: m.bank_account_name, number: m.bank_account_number } : null;
                return (
                  <tr key={p.id} className="align-top">
                    <td className="px-5 py-3">
                      <div className="font-medium">{p.students?.full_name || '–'}</div>
                      <div className="text-xs text-gray-500">{p.students?.email}</div>
                      {m?.status === 'removed' && <Pill tone="red" className="mt-1">Removed</Pill>}
                    </td>
                    <td className="px-3 py-3">{money(p.amount)} {p.currency}<div className="text-xs text-gray-500">{p.milestone_count} referrals</div></td>
                    <td className="px-3 py-3 text-gray-500">{fmt(p.owed_at)}</td>
                    <td className="px-3 py-3">{bank ? <Bank {...bank} /> : <span className="text-amber-700">No bank details</span>}</td>
                    <td className="space-x-2 whitespace-nowrap px-5 py-3 text-right">
                      <button className={BTN_SM} onClick={() => setAction({ type: 'mark_paid', id: p.id, name: p.students?.full_name, amount: p.amount, bank })}>Mark paid</button>
                      <button className={BTN_RED} onClick={() => setAction({ type: 'cancel_payout', id: p.id, name: p.students?.full_name, amount: p.amount })}>Cancel</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableCard>
      )}

      {view === 'history' && (
        <TableCard loading={loading} empty={!done.length} emptyText="No payouts paid or cancelled yet.">
          <table className="w-full min-w-[620px] text-sm">
            <thead className={THEAD}><tr><th className="px-5 py-2.5">Student</th><th className="px-3">Amount</th><th className="px-3">Status</th><th className="px-5">Reference or reason</th></tr></thead>
            <tbody className="divide-y divide-gray-100">
              {done.map((p) => (
                <tr key={p.id}>
                  <td className="px-5 py-3 font-medium">{p.students?.full_name || '–'}</td>
                  <td className="px-3">{money(p.amount)} {p.currency}</td>
                  <td className="px-3">{p.paid_at ? <Pill tone="green">Paid {fmt(p.paid_at)}</Pill> : <Pill tone="red">Cancelled {fmt(p.cancelled_at)}</Pill>}</td>
                  <td className="px-5 text-xs text-gray-600">{p.payment_reference || p.cancelled_reason || '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      )}

      {view === 'referrals' && (
        <TableCard loading={loading} empty={!referrals.length} emptyText="No referrals yet."
          footer={<p className="border-t border-gray-100 px-5 py-3 text-xs text-gray-500">Stop counting a referral if the payment was refunded, disputed or charged back. An unpaid payout that depends on it is withdrawn; a paid one stays paid and the next payout comes 3 referrals later.</p>}>
          <table className="w-full min-w-[760px] text-sm">
            <thead className={THEAD}><tr><th className="px-5 py-2.5">New student</th><th className="px-3">Referred by</th><th className="px-3">Program</th><th className="px-3">Paid</th><th className="px-3">Status</th><th className="px-5" /></tr></thead>
            <tbody className="divide-y divide-gray-100">
              {referrals.map((r) => {
                const st = referralStatus(r);
                return (
                  <tr key={r.id} className="align-top">
                    <td className="px-5 py-3">
                      <div className="font-medium">{r.referred?.full_name || '–'}</div>
                      <div className="text-xs text-gray-500">{r.referred?.email}</div>
                      <Flags items={flagsFor(r)} />
                    </td>
                    <td className="px-3 py-3"><div>{r.referrer?.full_name || '–'}</div><div className="font-mono text-xs text-gray-500">{r.referral_code}</div></td>
                    <td className="px-3 py-3">{r.program?.toUpperCase()}</td>
                    <td className="px-3 py-3 text-gray-500">{fmt(r.created_at)}</td>
                    <td className="px-3 py-3">
                      {st === 'counted' && <Pill tone="green">Counted</Pill>}
                      {st === 'pending' && <Pill tone="amber">Counts {fmt(r.qualifies_at)}</Pill>}
                      {st === 'reversed' && <><Pill tone="red">Not counted</Pill><div className="mt-1 text-xs text-gray-500">{r.reversed_reason}</div></>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      {st === 'reversed'
                        ? <button disabled={busyId === r.id} className={BTN_SM} onClick={() => quick({ action: 'restore_referral', referral_id: r.id }, r.id, 'Referral counted again')}>Count again</button>
                        : <button className={BTN_RED} onClick={() => setAction({ type: 'reverse_referral', id: r.id, name: r.referred?.full_name })}>Stop counting</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableCard>
      )}

      {view === 'members' && (
        <TableCard loading={loading} empty={!members.length} emptyText="No one has joined yet.">
          <table className="w-full min-w-[820px] text-sm">
            <thead className={THEAD}><tr><th className="px-5 py-2.5">Member</th><th className="px-3">Code</th><th className="px-3">Bank account</th><th className="px-3">Referrals</th><th className="px-3">Owed / paid</th><th className="px-5" /></tr></thead>
            <tbody className="divide-y divide-gray-100">
              {members.map((m) => {
                const t = referralTotals(
                  referrals.filter((r) => r.referrer_student_id === m.student_id),
                  payouts.filter((p) => p.referrer_student_id === m.student_id),
                );
                return (
                  <tr key={m.student_id} className="align-top">
                    <td className="px-5 py-3">
                      <div className="font-medium">{m.students?.full_name || '–'}</div>
                      <div className="text-xs text-gray-500">{m.students?.email}</div>
                      <div className="text-xs text-gray-500">Joined {fmt(m.accepted_at)} · terms {m.terms_version}</div>
                      <Flags items={bursts.has(m.student_id) ? [`${BURST.count}+ uses in ${BURST.days} days`] : []} />
                      {m.status === 'removed' && <div className="mt-1 text-xs text-red-700">Removed {fmt(m.removed_at)}: {reasonLabel(m.removed_reason_key)}{m.forfeited_unpaid ? ' (forfeited)' : ''}</div>}
                    </td>
                    <td className="px-3 py-3">
                      <button onClick={() => copy(m.students?.referral_code || '')} className="inline-flex items-center gap-1 rounded bg-gray-100 px-2 py-1 font-mono text-xs hover:bg-gray-200">{m.students?.referral_code} <Copy className="h-3 w-3" /></button>
                    </td>
                    <td className="px-3 py-3">{m.bank_account_number ? <Bank name={m.bank_account_name} number={m.bank_account_number} /> : <span className="text-gray-400">–</span>}</td>
                    <td className="px-3 py-3">{t.counted} counted<div className="text-xs text-gray-500">{t.pending} in hold</div></td>
                    <td className="px-3 py-3">{money(t.owed)}<div className="text-xs text-gray-500">{money(t.paid)} paid</div></td>
                    <td className="space-x-2 whitespace-nowrap px-5 py-3 text-right">
                      {m.status === 'active' ? (
                        <button className={BTN_RED} onClick={() => setAction({ type: 'remove', id: m.student_id, name: m.students?.full_name })}>Remove</button>
                      ) : (
                        <>
                          <button disabled={busyId === m.student_id} className={BTN_SM} onClick={() => quick({ action: 'reinstate', student_id: m.student_id }, m.student_id, 'Reinstated')}>Reinstate</button>
                          {m.bank_account_number && (
                            <button disabled={busyId === m.student_id} className={BTN_SM}
                              onClick={() => { if (window.confirm('Delete this member’s bank details? Do this once all payouts owed have been sent.')) quick({ action: 'clear_bank', student_id: m.student_id }, m.student_id, 'Bank details deleted'); }}>
                              Delete bank details
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableCard>
      )}

      {action && <ActionModal action={action} onClose={() => setAction(null)} onDone={() => { setAction(null); load(); }} />}
    </>
  );
}
