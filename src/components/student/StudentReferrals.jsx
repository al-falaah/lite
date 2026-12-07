import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Check } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../services/supabase';
import { callReferralFn, referralStatus, referralTotals, money } from '../../services/referrals';
import { REFERRAL_TERMS_SUMMARY, REFERRAL_TERMS_VERSION } from '../../content/referralTerms';
import * as M from '../../design/mashq';
import { Sheet, SpecLabel, SpecRow } from './mashq/Sheet';

const fmtDate = (d) => new Date(d).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' });

function BankFields({ name, number, setName, setNumber }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <label className={M.LABEL} htmlFor="ref-acct-name">Name on account</label>
        <input id="ref-acct-name" className={M.INPUT} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </div>
      <div>
        <label className={M.LABEL} htmlFor="ref-acct-no">NZ account number</label>
        <input id="ref-acct-no" className={M.INPUT} value={number} onChange={(e) => setNumber(e.target.value)} placeholder="12-3456-7890123-00" inputMode="numeric" />
      </div>
    </div>
  );
}

export default function StudentReferrals() {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [agree, setAgree] = useState(false);
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingBank, setEditingBank] = useState(false);
  const [copied, setCopied] = useState(false);

  async function load() {
    const { data: summary, error } = await supabase.rpc('my_referral_summary');
    if (error) console.error(error);
    setLoadError(!!error);
    setData(summary || null);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  async function join(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await callReferralFn('referral-join', {
        action: 'join',
        accept_terms: agree,
        terms_version: REFERRAL_TERMS_VERSION,
        bank_account_name: name,
        bank_account_number: number,
      });
      toast.success('You have joined the referral program');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveBank(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await callReferralFn('referral-join', { action: 'update_bank', bank_account_name: name, bank_account_number: number });
      toast.success('Bank details saved');
      setEditingBank(false);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  function copyCode() {
    navigator.clipboard.writeText(data.referral_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  if (loading) return <p className="text-sm text-[var(--mq-ink-faint)]">Loading…</p>;
  if (loadError) return <p className="text-sm text-[var(--mq-ink-faint)]">The referral program is not open yet. Check back soon.</p>;
  if (!data) return <p className="text-sm text-[var(--mq-ink-faint)]">We could not find a student record for this account. Email admin@tftmadrasah.nz.</p>;

  const member = data.member;

  // Removed
  if (member?.status === 'removed') {
    return (
      <Sheet>
        <h2 className={M.HEADING}>Referral program</h2>
        <p className={`${M.BODY} mt-2 text-sm`}>
          Your membership ended on {fmtDate(member.removed_at)} and your code no longer works. We emailed you the reason.
          Questions: <a className="underline" href="mailto:admin@tftmadrasah.nz">admin@tftmadrasah.nz</a>.
        </p>
      </Sheet>
    );
  }

  // Not joined
  if (!member) {
    return (
      <Sheet>
        <h2 className={M.HEADING}>Join the referral program</h2>
        <ul className={`${M.BODY} mt-3 list-disc space-y-1.5 pl-5 text-sm`}>
          {REFERRAL_TERMS_SUMMARY.map((s) => <li key={s}>{s}</li>)}
        </ul>
        <form onSubmit={join} className="mt-6 space-y-5">
          <div>
            <SpecLabel>Payout account</SpecLabel>
            <p className="mt-1 mb-3 text-sm text-[var(--mq-ink-faint)]">Payouts are paid only to this account. For a student under 18, give a parent or guardian’s account.</p>
            <BankFields name={name} number={number} setName={setName} setNumber={setNumber} />
          </div>
          <label className="flex items-start gap-3 text-sm text-[var(--mq-ink-soft)]">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--mq-accent)]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>
              I have read and accept the{' '}
              <Link to="/referral-terms" target="_blank" className="underline text-[var(--mq-ink)]">referral program terms</Link>
              {' '}(version {REFERRAL_TERMS_VERSION}).
            </span>
          </label>
          <button type="submit" className={M.BTN_PRIMARY} disabled={!agree || saving || !name.trim() || !number.trim()}>
            {saving ? 'Joining…' : 'Join'}
          </button>
        </form>
      </Sheet>
    );
  }

  // Member
  const t = referralTotals(data.referrals, data.payouts);
  return (
    <div className="space-y-5">
      <Sheet>
        <SpecLabel>Your code</SpecLabel>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className={`${M.FONT_MONO} text-xl sm:text-2xl font-semibold text-[var(--mq-ink)]`}>{data.referral_code}</span>
          <button type="button" onClick={copyCode} className={M.BTN_SECONDARY}>
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <p className={`${M.BODY} mt-3 text-sm`}>
          New students get 25% off their first payment. You get $50 NZD for every 3 who enrol.{' '}
          <Link to="/referral-terms" target="_blank" className="underline">Terms</Link>
        </p>
      </Sheet>

      <div className="grid gap-5 md:grid-cols-2">
        <Sheet>
          <h2 className={M.HEADING}>Payouts</h2>
          <div className="mt-3">
            <SpecRow label="Owed to you">{money(t.owed)}</SpecRow>
            <SpecRow label="Paid to you">{money(t.paid)}</SpecRow>
            <SpecRow label="Referrals counted">{t.counted}</SpecRow>
            <SpecRow label="Pending (30-day hold)">{t.pending}</SpecRow>
            <SpecRow label="Next $50">{t.toNext} more counted</SpecRow>
          </div>
          {data.payouts.length > 0 && (
            <ul className="mt-4 space-y-1.5 text-sm">
              {data.payouts.map((p) => (
                <li key={p.id} className="flex justify-between gap-3 text-[var(--mq-ink-soft)]">
                  <span>{money(p.amount)} for {p.milestone_count} referrals</span>
                  <span className="text-[var(--mq-ink-faint)]">
                    {p.cancelled_at ? 'Not payable' : p.paid_at ? `Paid ${fmtDate(p.paid_at)}` : `Owed since ${fmtDate(p.owed_at)}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Sheet>

        <Sheet>
          <h2 className={M.HEADING}>Payout account</h2>
          {editingBank ? (
            <form onSubmit={saveBank} className="mt-4 space-y-4">
              <BankFields name={name} number={number} setName={setName} setNumber={setNumber} />
              <div className="flex gap-2">
                <button type="submit" className={M.BTN_PRIMARY} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
                <button type="button" className={M.BTN_SECONDARY} onClick={() => setEditingBank(false)}>Cancel</button>
              </div>
            </form>
          ) : (
            <>
              <div className="mt-3">
                <SpecRow label="Name">{member.bank_account_name || '—'}</SpecRow>
                <SpecRow label="Account">{member.bank_account_number ? `••••${member.bank_account_number.slice(-6)}` : '—'}</SpecRow>
              </div>
              <button
                type="button"
                className={`${M.BTN_SECONDARY} mt-4`}
                onClick={() => { setName(member.bank_account_name || ''); setNumber(member.bank_account_number || ''); setEditingBank(true); }}
              >
                Change
              </button>
            </>
          )}
        </Sheet>
      </div>

      <Sheet>
        <h2 className={M.HEADING}>Your referrals</h2>
        {data.referrals.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--mq-ink-faint)]">None yet. A referral appears here when a new student pays with your code.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--mq-rule-soft)]">
            {data.referrals.map((r) => {
              const st = referralStatus(r);
              return (
                <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-sm">
                  <span className="text-[var(--mq-ink)]">{r.first_name || 'New student'} <span className="text-[var(--mq-ink-faint)]">· {r.program?.toUpperCase()} · {fmtDate(r.created_at)}</span></span>
                  <span className={st === 'counted' ? 'text-[var(--mq-accent)]' : 'text-[var(--mq-ink-faint)]'}>
                    {st === 'counted' ? 'Counted' : st === 'reversed' ? 'Not counted' : `Counts on ${fmtDate(r.qualifies_at)}`}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Sheet>
    </div>
  );
}
