import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, X, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../services/supabase';
import { callReferralFn, referralStatus, referralTotals, money } from '../../services/referrals';
import { REMOVAL_REASON_OPTIONS } from '../../content/referralTerms';
import { Select } from '../common/Picker';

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

const CARD = 'bg-white rounded-lg border border-gray-200';
const TH = 'px-4 py-2 font-medium';
const TD = 'px-4 py-2 align-top';
const BTN = 'px-3 py-1 text-xs rounded border border-gray-300 hover:bg-gray-50 disabled:opacity-50';
const BTN_DANGER = 'px-3 py-1 text-xs rounded border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50';
const BTN_PRIMARY = 'px-3 py-1.5 text-sm rounded bg-wine-700 text-white hover:bg-wine-800 disabled:opacity-50';
const INPUT = 'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none';

function copy(text, label = 'Copied') {
  navigator.clipboard.writeText(text);
  toast.success(label);
}

function Status({ children, tone = 'gray' }) {
  const tones = {
    gray: 'bg-gray-100 text-gray-700',
    green: 'bg-green-50 text-green-800',
    amber: 'bg-amber-50 text-amber-800',
    red: 'bg-red-50 text-red-700',
  };
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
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

  async function submit(e) {
    e.preventDefault();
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

  const textRequired = action.type !== 'remove' || reasonKey === 'other';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={onClose}>
      <form onSubmit={submit} onMouseDown={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <h3 className="text-base font-semibold text-gray-900">{cfg.title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-700"><X className="h-5 w-5" /></button>
        </div>

        {action.type === 'mark_paid' && action.bank && (
          <div className="mt-4 rounded-md bg-gray-50 px-3 py-2 text-sm">
            <div className="text-gray-500">Pay to</div>
            <div className="font-medium text-gray-900">{action.bank.name}</div>
            <button type="button" onClick={() => copy(action.bank.number, 'Account number copied')} className="inline-flex items-center gap-1 font-mono text-gray-900">
              {action.bank.number} <Copy className="h-3 w-3" />
            </button>
          </div>
        )}

        {action.type === 'remove' && (
          <div className="mt-4 space-y-3">
            <label className="block text-sm font-medium text-gray-700">Reason (included in the email)</label>
            <Select required className={INPUT} value={reasonKey} onChange={(e) => setReasonKey(e.target.value)}>
              <option value="">Choose…</option>
              {REMOVAL_REASON_OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </Select>
          </div>
        )}

        <label className="mt-4 block text-sm font-medium text-gray-700">{action.type === 'remove' && reasonKey === 'other' ? 'Note (required, included in the email)' : cfg.textLabel}</label>
        <textarea required={textRequired} rows={action.type === 'remove' ? 3 : 2} className={`${INPUT} mt-1`} value={text} onChange={(e) => setText(e.target.value)} />

        {action.type === 'remove' && (
          <div className="mt-4 space-y-2 text-sm text-gray-700">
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

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm rounded border border-gray-300 hover:bg-gray-50">Close</button>
          <button type="submit" disabled={busy} className={BTN_PRIMARY}>{busy ? 'Saving…' : cfg.button}</button>
        </div>
      </form>
    </div>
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

  if (loading) return <div className="text-gray-500 py-8 text-center">Loading referrals…</div>;

  const owed = payouts.filter((p) => !p.paid_at && !p.cancelled_at);
  const done = payouts.filter((p) => p.paid_at || p.cancelled_at);
  const pendingCount = referrals.filter((r) => referralStatus(r) === 'pending').length;
  const activeMembers = members.filter((m) => m.status === 'active').length;

  const tabs = [
    ['payouts', `Payouts owed (${owed.length})`],
    ['referrals', `Referrals (${referrals.length})${flaggedCount ? ` · ${flaggedCount} flagged` : ''}`],
    ['members', `Members (${members.length})`],
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          ['Active members', activeMembers],
          ['Referrals in 30-day hold', pendingCount],
          ['Owed now', `${money(owed.reduce((s, p) => s + Number(p.amount), 0))} NZD`],
          ['Paid to date', `${money(payouts.filter((p) => p.paid_at).reduce((s, p) => s + Number(p.amount), 0))} NZD`],
        ].map(([label, value]) => (
          <div key={label} className={`${CARD} p-4`}>
            <div className="text-gray-500 text-sm">{label}</div>
            <div className="mt-1 text-2xl font-semibold text-gray-900">{value}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-md border border-gray-300 overflow-hidden text-sm">
          {tabs.map(([id, label], i) => (
            <button key={id} onClick={() => setView(id)} className={`px-3 py-1.5 ${i ? 'border-l border-gray-300' : ''} ${view === id ? 'bg-gray-900 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}>
              {label}
            </button>
          ))}
        </div>
        <Link to="/referral-terms" target="_blank" className="text-sm text-wine-700 hover:underline">Program terms</Link>
      </div>

      {view === 'payouts' && (
        <>
          <div className={`${CARD} overflow-x-auto`}>
            {owed.length === 0 ? (
              <div className="px-4 py-8 text-center text-gray-500 text-sm">No payouts owed.</div>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-gray-600 text-left">
                  <tr><th className={TH}>Student</th><th className={TH}>Amount</th><th className={TH}>Owed since</th><th className={TH}>Pay to</th><th className={`${TH} text-right`}>Action</th></tr>
                </thead>
                <tbody>
                  {owed.map((p) => {
                    const m = memberById[p.referrer_student_id];
                    const bank = m?.bank_account_number ? { name: m.bank_account_name, number: m.bank_account_number } : null;
                    return (
                      <tr key={p.id} className="border-t border-gray-100">
                        <td className={TD}>
                          <div className="font-medium text-gray-900">{p.students?.full_name || '—'}</div>
                          <div className="text-gray-500 text-xs">{p.students?.email}</div>
                          {m?.status === 'removed' && <Status tone="red">Removed</Status>}
                        </td>
                        <td className={TD}>{money(p.amount)} {p.currency}<div className="text-xs text-gray-500">{p.milestone_count} referrals</div></td>
                        <td className={`${TD} text-gray-500`}>{fmt(p.owed_at)}</td>
                        <td className={TD}>
                          {bank ? (
                            <>
                              <div className="text-gray-900">{bank.name}</div>
                              <button onClick={() => copy(bank.number, 'Account number copied')} className="inline-flex items-center gap-1 font-mono text-xs text-gray-700">{bank.number} <Copy className="h-3 w-3" /></button>
                            </>
                          ) : <span className="text-amber-700">No bank details</span>}
                        </td>
                        <td className={`${TD} text-right whitespace-nowrap space-x-2`}>
                          <button className={BTN} onClick={() => setAction({ type: 'mark_paid', id: p.id, name: p.students?.full_name, amount: p.amount, bank })}>Mark paid</button>
                          <button className={BTN_DANGER} onClick={() => setAction({ type: 'cancel_payout', id: p.id, name: p.students?.full_name, amount: p.amount })}>Cancel</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {done.length > 0 && (
            <div className={`${CARD} overflow-x-auto`}>
              <h3 className="px-4 py-3 border-b border-gray-200 font-semibold text-gray-900">History</h3>
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-gray-600 text-left">
                  <tr><th className={TH}>Student</th><th className={TH}>Amount</th><th className={TH}>Status</th><th className={TH}>Reference / reason</th></tr>
                </thead>
                <tbody>
                  {done.map((p) => (
                    <tr key={p.id} className="border-t border-gray-100">
                      <td className={`${TD} font-medium text-gray-900`}>{p.students?.full_name || '—'}</td>
                      <td className={TD}>{money(p.amount)} {p.currency}</td>
                      <td className={TD}>{p.paid_at ? <Status tone="green">Paid {fmt(p.paid_at)}</Status> : <Status tone="red">Cancelled {fmt(p.cancelled_at)}</Status>}</td>
                      <td className={`${TD} text-xs text-gray-600`}>{p.payment_reference || p.cancelled_reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {view === 'referrals' && (
        <div className={`${CARD} overflow-x-auto`}>
          {referrals.length === 0 ? (
            <div className="px-4 py-8 text-center text-gray-500 text-sm">No referrals yet.</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-600 text-left">
                <tr><th className={TH}>New student</th><th className={TH}>Referred by</th><th className={TH}>Program</th><th className={TH}>Paid</th><th className={TH}>Status</th><th className={`${TH} text-right`}>Action</th></tr>
              </thead>
              <tbody>
                {referrals.map((r) => {
                  const st = referralStatus(r);
                  return (
                    <tr key={r.id} className="border-t border-gray-100">
                      <td className={TD}>
                        <div className="font-medium text-gray-900">{r.referred?.full_name || '—'}</div>
                        <div className="text-gray-500 text-xs">{r.referred?.email}</div>
                        <Flags items={flagsFor(r)} />
                      </td>
                      <td className={TD}>
                        <div className="text-gray-900">{r.referrer?.full_name || '—'}</div>
                        <div className="font-mono text-xs text-gray-500">{r.referral_code}</div>
                      </td>
                      <td className={TD}>{r.program?.toUpperCase()}</td>
                      <td className={`${TD} text-gray-500`}>{fmt(r.created_at)}</td>
                      <td className={TD}>
                        {st === 'counted' && <Status tone="green">Counted</Status>}
                        {st === 'pending' && <Status tone="amber">Counts {fmt(r.qualifies_at)}</Status>}
                        {st === 'reversed' && <><Status tone="red">Not counted</Status><div className="mt-1 text-xs text-gray-500">{r.reversed_reason}</div></>}
                      </td>
                      <td className={`${TD} text-right whitespace-nowrap`}>
                        {st === 'reversed' ? (
                          <button disabled={busyId === r.id} className={BTN} onClick={() => quick({ action: 'restore_referral', referral_id: r.id }, r.id, 'Referral counted again')}>Count again</button>
                        ) : (
                          <button className={BTN_DANGER} onClick={() => setAction({ type: 'reverse_referral', id: r.id, name: r.referred?.full_name })}>Stop counting</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="px-4 py-3 border-t border-gray-100 text-xs text-gray-500">
            Stop counting a referral if the payment was refunded, disputed or charged back. An unpaid payout that depends on it is withdrawn automatically; a paid one stays paid and the next payout comes 3 referrals later.
          </p>
        </div>
      )}

      {view === 'members' && (
        <div className={`${CARD} overflow-x-auto`}>
          {members.length === 0 ? (
            <div className="px-4 py-8 text-center text-gray-500 text-sm">No one has joined yet.</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-600 text-left">
                <tr><th className={TH}>Member</th><th className={TH}>Code</th><th className={TH}>Bank account</th><th className={TH}>Referrals</th><th className={TH}>Owed / paid</th><th className={`${TH} text-right`}>Action</th></tr>
              </thead>
              <tbody>
                {members.map((m) => {
                  const t = referralTotals(
                    referrals.filter((r) => r.referrer_student_id === m.student_id),
                    payouts.filter((p) => p.referrer_student_id === m.student_id),
                  );
                  return (
                    <tr key={m.student_id} className="border-t border-gray-100">
                      <td className={TD}>
                        <div className="font-medium text-gray-900">{m.students?.full_name || '—'}</div>
                        <div className="text-gray-500 text-xs">{m.students?.email}</div>
                        <div className="text-gray-500 text-xs">Joined {fmt(m.accepted_at)} · terms {m.terms_version}</div>
                        <Flags items={bursts.has(m.student_id) ? [`${BURST.count}+ uses in ${BURST.days} days`] : []} />
                        {m.status === 'removed' && (
                          <div className="mt-1 text-xs text-red-700">Removed {fmt(m.removed_at)}: {reasonLabel(m.removed_reason_key)}{m.forfeited_unpaid ? ' (forfeited)' : ''}</div>
                        )}
                      </td>
                      <td className={TD}>
                        <button onClick={() => copy(m.students?.referral_code || '')} className="inline-flex items-center gap-1 font-mono text-xs bg-gray-100 hover:bg-gray-200 px-2 py-1 rounded">
                          {m.students?.referral_code} <Copy className="h-3 w-3" />
                        </button>
                      </td>
                      <td className={TD}>
                        {m.bank_account_number ? (
                          <>
                            <div className="text-gray-900">{m.bank_account_name}</div>
                            <button onClick={() => copy(m.bank_account_number, 'Account number copied')} className="inline-flex items-center gap-1 font-mono text-xs text-gray-700">{m.bank_account_number} <Copy className="h-3 w-3" /></button>
                          </>
                        ) : <span className="text-gray-400">—</span>}
                      </td>
                      <td className={TD}>{t.counted} counted<div className="text-xs text-gray-500">{t.pending} in hold</div></td>
                      <td className={TD}>{money(t.owed)}<div className="text-xs text-gray-500">{money(t.paid)} paid</div></td>
                      <td className={`${TD} text-right whitespace-nowrap space-x-2`}>
                        {m.status === 'active' ? (
                          <button className={BTN_DANGER} onClick={() => setAction({ type: 'remove', id: m.student_id, name: m.students?.full_name })}>Remove</button>
                        ) : (
                          <>
                            <button disabled={busyId === m.student_id} className={BTN} onClick={() => quick({ action: 'reinstate', student_id: m.student_id }, m.student_id, 'Reinstated')}>Reinstate</button>
                            {m.bank_account_number && (
                              <button
                                disabled={busyId === m.student_id}
                                className={BTN}
                                onClick={() => { if (window.confirm('Delete this member’s bank details? Do this once all payouts owed have been sent.')) quick({ action: 'clear_bank', student_id: m.student_id }, m.student_id, 'Bank details deleted'); }}
                              >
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
          )}
        </div>
      )}

      {action && <ActionModal action={action} onClose={() => setAction(null)} onDone={() => { setAction(null); load(); }} />}
    </div>
  );
}
