// @ts-nocheck — Deno edge function
// Student joins the referral program, or updates payout bank details.
//   { action: 'join', accept_terms: true, terms_version, bank_account_name, bank_account_number }
//   { action: 'update_bank', bank_account_name, bank_account_number }
// Joining activates the student's Stripe promotion code (no use limit,
// first-time customers only).
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Stripe from 'https://esm.sh/stripe@14.21.0'
import { TERMS_VERSION, isAdult, ensurePromotionCode, normaliseNzAccount, corsHeaders, json } from '../_shared/referral.ts'

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
  apiVersion: '2023-10-16',
  httpClient: Stripe.createFetchHttpClient(),
})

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

    const body = await req.json()
    const action = body.action
    if (!['join', 'update_bank'].includes(action)) return json({ error: 'Unknown action' }, 400)

    const { data: student } = await admin
      .from('students')
      .select('id, full_name, referral_code, date_of_birth')
      .eq('auth_user_id', user.id)
      .maybeSingle()
    if (!student) return json({ error: 'No student record for this account' }, 403)
    if (!isAdult(student.date_of_birth)) return json({ error: 'The referral program is open to students aged 18 and over' }, 403)

    const accountName = String(body.bank_account_name || '').trim()
    const accountNumber = normaliseNzAccount(body.bank_account_number)
    if (accountName.length < 2 || accountName.length > 120) {
      return json({ error: 'Enter the name on the bank account' }, 400)
    }
    if (!accountNumber) {
      return json({ error: 'Enter a NZ bank account number: 15 or 16 digits, e.g. 12-3456-7890123-00' }, 400)
    }

    const { data: member } = await admin
      .from('referral_members')
      .select('status')
      .eq('student_id', student.id)
      .maybeSingle()

    if (member?.status === 'removed') {
      return json({ error: 'Your referral membership has ended. Email admin@tftmadrasah.nz if you have a question.' }, 403)
    }

    if (action === 'update_bank') {
      if (!member) return json({ error: 'Join the program first' }, 400)
      const { error } = await admin
        .from('referral_members')
        .update({ bank_account_name: accountName, bank_account_number: accountNumber, updated_at: new Date().toISOString() })
        .eq('student_id', student.id)
      if (error) throw error
      return json({ ok: true })
    }

    // join
    if (body.accept_terms !== true || body.terms_version !== TERMS_VERSION) {
      return json({ error: 'Accept the current terms to join' }, 400)
    }

    const { data: activeEnrolment } = await admin
      .from('enrollments')
      .select('id')
      .eq('student_id', student.id)
      .eq('status', 'active')
      .limit(1)
    if (!activeEnrolment?.length) {
      return json({ error: 'The referral program is open to students with an active enrolment' }, 403)
    }
    if (!student.referral_code) return json({ error: 'No referral code on your record. Email admin@tftmadrasah.nz.' }, 500)

    await ensurePromotionCode(stripe, student.referral_code, student.id)

    const now = new Date().toISOString()
    const { error: upErr } = await admin.from('referral_members').upsert({
      student_id: student.id,
      status: 'active',
      terms_version: TERMS_VERSION,
      accepted_at: now,
      bank_account_name: accountName,
      bank_account_number: accountNumber,
      updated_at: now,
    })
    if (upErr) throw upErr

    return json({ ok: true, referral_code: student.referral_code })
  } catch (err) {
    console.error('referral-join error:', err?.message || err)
    return json({ error: 'Something went wrong. Try again, or email admin@tftmadrasah.nz.' }, 500)
  }
})
