// @ts-nocheck — Deno edge function
// Director actions for the referral program.
//   remove           { student_id, reason_key, note?, forfeit_unpaid? }  emails the student
//   reinstate        { student_id }
//   clear_bank       { student_id }
//   reverse_referral { referral_id, reason }
//   restore_referral { referral_id }
//   mark_paid        { payout_id, reference }
//   cancel_payout    { payout_id, reason }
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Stripe from 'https://esm.sh/stripe@14.21.0'
import { sendEmail } from '../_shared/email.ts'
import { a, esc, p, renderEmail, signoff } from '../_shared/layout.ts'
import { REMOVAL_REASONS, ensurePromotionCode, deactivatePromotionCode, corsHeaders, json } from '../_shared/referral.ts'

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
  apiVersion: '2023-10-16',
  httpClient: Stripe.createFetchHttpClient(),
})

function removalEmail(name: string, reasonKey: string, note: string, forfeit: boolean) {
  const reason = REMOVAL_REASONS[reasonKey] || ''
  const body = [
    p(`As-salāmu ʿalaykum ${esc(name)},`),
    p('We have removed you from the referral program. Your referral code no longer works.'),
    reason ? p(`<strong>Reason:</strong> ${esc(reason)}`) : '',
    note ? p(esc(note).replace(/\n/g, '<br>')) : '',
    forfeit
      ? p('Under the referral terms, payouts that have not been sent will not be paid, and we have deleted your bank details.')
      : p('Payouts already owed to you will still be sent to the bank account you gave us.'),
    p('This does not affect your enrolment or classes.'),
    p(`If you think this is a mistake, reply within 14 days or write to ${a('admin@tftmadrasah.nz', 'mailto:admin@tftmadrasah.nz')}.`),
    signoff(),
  ].join('')
  return renderEmail({ preheader: 'Your referral code no longer works.', heading: 'Referral program membership ended', body })
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return json({ error: 'Not signed in' }, 401)

    const url = Deno.env.get('SUPABASE_URL') ?? ''
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: authHeader } },
    })
    const { data: { user }, error: userErr } = await caller.auth.getUser()
    if (userErr || !user) return json({ error: 'Not signed in' }, 401)

    const { data: profile } = await admin.from('profiles').select('role').eq('id', user.id).single()
    if (profile?.role !== 'director') return json({ error: 'Directors only' }, 403)

    const body = await req.json()
    const now = new Date().toISOString()

    switch (body.action) {
      case 'remove': {
        const { student_id, reason_key, note = '', forfeit_unpaid = false } = body
        if (!student_id || !(reason_key in REMOVAL_REASONS)) return json({ error: 'Choose a reason' }, 400)
        if (reason_key === 'other' && !String(note).trim()) return json({ error: 'Add a note for "Other"' }, 400)

        const { data: student } = await admin.from('students').select('id, full_name, email, referral_code').eq('id', student_id).single()
        if (!student) return json({ error: 'Student not found' }, 404)

        if (student.referral_code) await deactivatePromotionCode(stripe, student.referral_code)

        const update: Record<string, unknown> = {
          status: 'removed',
          removed_at: now,
          removed_by: user.id,
          removed_reason_key: reason_key,
          removed_note: String(note).trim() || null,
          forfeited_unpaid: !!forfeit_unpaid,
          updated_at: now,
        }
        if (forfeit_unpaid) {
          update.bank_account_name = null
          update.bank_account_number = null
        }
        const { error } = await admin.from('referral_members').update(update).eq('student_id', student_id)
        if (error) throw error

        if (forfeit_unpaid) {
          await admin
            .from('referral_payouts')
            .update({ cancelled_at: now, cancelled_by: user.id, cancelled_reason: 'Forfeited on removal from the program' })
            .eq('referrer_student_id', student_id)
            .is('paid_at', null)
            .is('cancelled_at', null)
        }

        let emailed = false
        if (body.send_email !== false && student.email) {
          const res = await sendEmail({
            to: student.email,
            subject: 'Your referral program membership',
            html: removalEmail(student.full_name || 'there', reason_key, String(note).trim(), !!forfeit_unpaid),
          })
          emailed = res.success
        }
        return json({ ok: true, emailed })
      }

      case 'reinstate': {
        const { data: student } = await admin.from('students').select('id, referral_code').eq('id', body.student_id).single()
        if (!student?.referral_code) return json({ error: 'Student not found' }, 404)
        await ensurePromotionCode(stripe, student.referral_code, student.id)
        const { error } = await admin.from('referral_members').update({
          status: 'active',
          removed_at: null,
          removed_by: null,
          removed_reason_key: null,
          removed_note: null,
          forfeited_unpaid: false,
          updated_at: now,
        }).eq('student_id', student.id)
        if (error) throw error
        await admin.rpc('sync_referral_payouts', { p_student: student.id })
        return json({ ok: true })
      }

      case 'clear_bank': {
        const { error } = await admin.from('referral_members')
          .update({ bank_account_name: null, bank_account_number: null, updated_at: now })
          .eq('student_id', body.student_id)
        if (error) throw error
        return json({ ok: true })
      }

      case 'reverse_referral':
      case 'restore_referral': {
        const reverse = body.action === 'reverse_referral'
        if (reverse && !String(body.reason || '').trim()) return json({ error: 'Add a reason' }, 400)
        const { data: ref, error } = await admin.from('referrals')
          .update(reverse
            ? { reversed_at: now, reversed_by: user.id, reversed_reason: String(body.reason).trim() }
            : { reversed_at: null, reversed_by: null, reversed_reason: null })
          .eq('id', body.referral_id)
          .select('referrer_student_id')
          .single()
        if (error) throw error
        await admin.rpc('sync_referral_payouts', { p_student: ref.referrer_student_id })
        return json({ ok: true })
      }

      case 'mark_paid': {
        const reference = String(body.reference || '').trim()
        if (!reference) return json({ error: 'Add the bank transfer reference' }, 400)
        const { error } = await admin.from('referral_payouts')
          .update({ paid_at: now, paid_by: user.id, payment_reference: reference })
          .eq('id', body.payout_id)
          .is('paid_at', null)
          .is('cancelled_at', null)
        if (error) throw error
        return json({ ok: true })
      }

      case 'cancel_payout': {
        const reason = String(body.reason || '').trim()
        if (!reason) return json({ error: 'Add a reason' }, 400)
        const { error } = await admin.from('referral_payouts')
          .update({ cancelled_at: now, cancelled_by: user.id, cancelled_reason: reason })
          .eq('id', body.payout_id)
          .is('paid_at', null)
        if (error) throw error
        return json({ ok: true })
      }

      default:
        return json({ error: 'Unknown action' }, 400)
    }
  } catch (err) {
    console.error('referral-admin error:', err?.message || err)
    return json({ error: err?.message || 'Something went wrong' }, 500)
  }
})
