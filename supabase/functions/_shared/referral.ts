// @ts-nocheck — Deno edge function helpers
// Shared referral program helpers: terms version, Stripe promotion codes,
// removal reasons. Keep TERMS_VERSION and the reason keys in sync with
// src/content/referralTerms.js.

export const TERMS_VERSION = '2026-12-07'
// 25% off, duration once, no redemption limit. Replaces REFERRAL_25_OFF,
// which had a 100-use limit that Stripe does not allow changing.
export const MIN_AGE = 18

/** True when the date of birth (YYYY-MM-DD) is at least MIN_AGE years ago. Missing date = false. */
export function isAdult(dob: string | null | undefined, now = new Date()): boolean {
  if (!dob) return false
  const [y, m, d] = String(dob).slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return false
  const cutoff = new Date(Date.UTC(now.getUTCFullYear() - MIN_AGE, now.getUTCMonth(), now.getUTCDate()))
  return Date.UTC(y, m - 1, d) <= cutoff.getTime()
}

export const REFERRAL_COUPON = 'REFERRAL_25_FIRST'

// Text used in the removal email. Keys match the director's reason picker.
export const REMOVAL_REASONS: Record<string, string> = {
  self_referral: 'Your code was used for your own enrolment or for a second account of yours.',
  public_posting: 'Your code was posted on coupon or deal sites, in paid ads, or sent as unsolicited messages.',
  misrepresentation: 'The madrasah, its programs or its prices were described inaccurately when your code was shared.',
  chargeback: 'A payment made with your code was disputed or charged back.',
  false_details: 'The details you gave us were false or belonged to someone else.',
  breach: 'The referral program terms were not followed.',
  other: '',
}

/** Active promotion codes in Stripe with this exact code string. */
async function activeCodes(stripe, code: string) {
  const res = await stripe.promotionCodes.list({ code, active: true, limit: 10 })
  return res.data || []
}

/**
 * Make sure exactly one active, uncapped, first-time-only promotion code exists
 * for this referral code. Older codes (e.g. the 10-use ones) are deactivated
 * and replaced, since Stripe does not allow editing limits on a code.
 */
export async function ensurePromotionCode(stripe, code: string, studentId: string) {
  const existing = await activeCodes(stripe, code)
  const good = existing.find((pc) =>
    pc.max_redemptions == null &&
    pc.restrictions?.first_time_transaction === true &&
    (typeof pc.coupon === 'string' ? pc.coupon : pc.coupon?.id) === REFERRAL_COUPON
  )
  for (const pc of existing) {
    if (pc.id !== good?.id) await stripe.promotionCodes.update(pc.id, { active: false })
  }
  if (good) return good.id
  const created = await stripe.promotionCodes.create({
    coupon: REFERRAL_COUPON,
    code,
    restrictions: { first_time_transaction: true },
    metadata: { student_id: studentId, program: 'referral_v2' },
  })
  return created.id
}

/** Deactivate every active promotion code with this code string. */
export async function deactivatePromotionCode(stripe, code: string) {
  const existing = await activeCodes(stripe, code)
  for (const pc of existing) await stripe.promotionCodes.update(pc.id, { active: false })
  return existing.length
}

/** NZ bank account: 2-4-7-2/3 digits (bank, branch, account, suffix). */
export function normaliseNzAccount(input: string): string | null {
  const digits = String(input || '').replace(/[^0-9]/g, '')
  if (digits.length !== 15 && digits.length !== 16) return null
  return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6, 13)}-${digits.slice(13)}`
}

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
  })
}
