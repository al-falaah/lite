import { supabase } from './supabase';

// Calls a referral edge function and throws with the server's message.
export async function callReferralFn(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let message = error.message;
    try {
      const j = await error.context?.json();
      if (j?.error) message = j.error;
    } catch { /* keep default message */ }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export const HOLD_DAYS = 30;
export const MIN_AGE = 18;

// True when the date of birth (YYYY-MM-DD) is at least MIN_AGE years ago.
// Missing date = false. Same rule as isAdult in supabase/functions/_shared/referral.ts.
export function isAdult(dob, now = new Date()) {
  if (!dob) return false;
  const [y, m, d] = String(dob).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return false;
  const cutoff = Date.UTC(now.getUTCFullYear() - MIN_AGE, now.getUTCMonth(), now.getUTCDate());
  return Date.UTC(y, m - 1, d) <= cutoff;
}

// Referral status from its row: pending (in hold), counted or reversed.
export function referralStatus(r, now = Date.now()) {
  if (r.reversed_at) return 'reversed';
  return new Date(r.qualifies_at).getTime() <= now ? 'counted' : 'pending';
}

// Totals for a referrer from their referrals and payouts.
export function referralTotals(referrals = [], payouts = []) {
  const now = Date.now();
  const counted = referrals.filter((r) => referralStatus(r, now) === 'counted').length;
  const pending = referrals.filter((r) => referralStatus(r, now) === 'pending').length;
  const live = payouts.filter((p) => !p.cancelled_at);
  const sum = (list) => list.reduce((s, p) => s + Number(p.amount || 0), 0);
  return {
    counted,
    pending,
    owed: sum(live.filter((p) => !p.paid_at)),
    paid: sum(live.filter((p) => p.paid_at)),
    toNext: 3 - (counted % 3),
  };
}

export const money = (n) => `$${Number(n || 0).toFixed(2)}`;
