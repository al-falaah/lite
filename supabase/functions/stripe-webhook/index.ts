// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Stripe from 'https://esm.sh/stripe@14.21.0'
import { getProgram, PROGRAM_IDS } from '../_shared/programs.ts'

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
  apiVersion: '2023-10-16',
})

// Checkout sessions created before this time were not recorded in
// stripe_checkouts (they expire after 24 hours).
const LEGACY_CHECKOUT_CUTOFF = Date.UTC(2026, 11, 10, 0, 0)

serve(async (req) => {
  const signature = req.headers.get('stripe-signature')

  if (!signature) {
    return new Response('No signature', { status: 400 })
  }

  try {
    const body = await req.text()
    const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET')

    // Verify the Stripe signature. Without the secret, refuse everything:
    // an unsigned body could claim any payment.
    if (!webhookSecret) {
      console.error('STRIPE_WEBHOOK_SECRET is not set; refusing webhook')
      return new Response('Webhook secret not configured', { status: 500 })
    }
    const event = await stripe.webhooks.constructEventAsync(body, signature, webhookSecret)

    console.log('Webhook event:', event.type, event.id)

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Idempotency guard: Stripe may redeliver the same event (automatic retries,
    // or manual replays from the Stripe Dashboard). Inserting into stripe_events
    // with event.id as the PK lets us dedupe — a unique_violation (23505) on the
    // insert means we've already handled this event, so we short-circuit.
    const { error: idempErr } = await supabaseClient
      .from('stripe_events')
      .insert({ event_id: event.id, event_type: event.type, payload: event })
    if (idempErr) {
      if (idempErr.code === '23505') {
        console.log('Event already processed, skipping:', event.id)
        return new Response(JSON.stringify({ received: true, duplicate: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      console.error('Failed to record stripe event, continuing anyway:', idempErr)
      // Continue processing — better to double-process than miss an event entirely.
      // If this error persists it should be investigated.
    }

    // Handle successful payment
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object

      // Only checkouts made by create-stripe-checkout count. A session made any
      // other way (e.g. an old or unknown function, with any amount or student)
      // is acknowledged and ignored. Sessions from before this check went live
      // were not recorded, so they are still accepted.
      const { data: recorded } = await supabaseClient
        .from('stripe_checkouts')
        .select('student_id, program, plan_type')
        .eq('session_id', session.id)
        .maybeSingle()
      const legacy = !recorded && session.created * 1000 < LEGACY_CHECKOUT_CUTOFF
      if (!recorded && !legacy) {
        console.error('Ignoring checkout session not made by create-stripe-checkout:', session.id)
        return new Response(JSON.stringify({ received: true, ignored: 'unknown checkout session' }), { status: 200 })
      }
      if (session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') {
        console.log(`Checkout ${session.id} not paid yet (${session.payment_status}); waiting`)
        return new Response(JSON.stringify({ received: true }), { status: 200 })
      }

      const studentId = recorded?.student_id ?? session.metadata.student_id
      const planType = recorded?.plan_type ?? session.metadata.plan_type
      const program = recorded?.program ?? session.metadata.program ?? PROGRAM_IDS.ESSENTIALS

      console.log(`Payment successful for student ${studentId}, plan: ${planType}, program: ${program}`)

      // Get program config from centralized configuration
      const programConfig = getProgram(program)
      if (!programConfig) {
        console.error('Invalid program:', program)
        return new Response(`Invalid program: ${program}`, { status: 400 })
      }

      // Get student details
      const { data: student, error: studentError } = await supabaseClient
        .from('students')
        .select('*')
        .eq('id', studentId)
        .single()

      if (studentError || !student) {
        console.error('Student not found:', studentId)
        return new Response('Student not found', { status: 404 })
      }

      // Track if this is a new student to send welcome email
      const isNewStudent = student.status === 'pending_payment'

      // If student is pending_payment, generate student ID, password and update status
      if (isNewStudent) {
        // If student already has a student_id (e.g. from a previous partial flow), reuse it
        let generatedStudentId = student.student_id
        if (!generatedStudentId) {
          // Generate random 6-digit numeric student ID using database function
          const { data: idResult, error: idError } = await supabaseClient
            .rpc('generate_random_student_id')

          if (idError || !idResult) {
            console.error('Failed to generate unique student ID:', idError)
            throw new Error('Failed to generate unique student ID')
          }

          generatedStudentId = idResult
        }
        console.log(`Using student ID: ${generatedStudentId}`)

        // Call create-student-auth edge function to create auth user and generate invite link
        console.log('Creating Supabase Auth user via edge function...')
        const supabaseUrl = Deno.env.get('SUPABASE_URL')
        const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

        const authResponse = await fetch(`${supabaseUrl}/functions/v1/create-student-auth`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${serviceRoleKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: student.email,
            full_name: student.full_name,
            student_id: generatedStudentId,
          }),
        })

        const authResult = await authResponse.json()

        if (!authResponse.ok || authResult.error) {
          console.error('Failed to create student auth:', authResult.error)
          throw new Error(authResult.error || 'Failed to create authentication user')
        }

        console.log('✅ Supabase Auth user created:', authResult.auth_user_id)
        const authData = { user: { id: authResult.auth_user_id } }
        const inviteLink = authResult.invite_link

        // Update student record with student_id, auth_user_id, and status
        console.log('Updating student record...', { studentId, generatedStudentId, authUserId: authData.user.id })
        const { error: updateError } = await supabaseClient
          .from('students')
          .update({
            student_id: generatedStudentId,
            auth_user_id: authData.user.id,
            status: 'enrolled',
            stripe_customer_id: session.customer || null,
          })
          .eq('id', studentId)

        if (updateError) {
          console.error('ERROR: Failed to update student:', updateError)
          console.error('Update error details:', JSON.stringify(updateError, null, 2))
          return new Response(JSON.stringify({ error: 'Failed to update student status' }), { status: 500 })
        } else {
          console.log('✅ Student enrolled successfully:', studentId, 'with ID:', generatedStudentId)
          // Update the student object with the new credentials
          student.student_id = generatedStudentId
          student.invite_link = inviteLink
          student.status = 'enrolled'
        }
      }

      // Find the application for this student and program
      const { data: application } = await supabaseClient
        .from('applications')
        .select('id')
        .eq('email', student.email)
        .eq('program', program)
        .eq('status', 'approved')
        .single()

      const applicationId = application?.id || null

      // Create enrollment for this program - using live DB pricing
      const { data: livePricing } = await supabaseClient
        .from('program_pricing')
        .select('*')
        .eq('program_id', program)
        .single()

      let totalFees: number
      let paymentAmount: number
      const duration = programConfig.duration.months

      if (livePricing) {
        const durationMonths = Math.max(1, Math.round(livePricing.total_weeks / 4.33))
        const durationYears = Math.max(1, Math.round(livePricing.total_weeks / 52))
        if (livePricing.pricing_type === 'one-time') {
          totalFees = livePricing.current_price
          paymentAmount = livePricing.current_price
        } else if (planType === 'monthly') {
          totalFees = livePricing.current_price_monthly * durationMonths
          paymentAmount = livePricing.current_price_monthly
        } else {
          totalFees = livePricing.current_price_annual * durationYears
          paymentAmount = livePricing.current_price_annual
        }
      } else {
        // Fallback to static config
        if (programConfig.pricing.type === 'one-time') {
          totalFees = programConfig.pricing.oneTime || 0
          paymentAmount = programConfig.pricing.oneTime || 0
        } else if (planType === 'monthly') {
          totalFees = (programConfig.pricing.monthly || 0) * programConfig.duration.months
          paymentAmount = programConfig.pricing.monthly || 0
        } else {
          totalFees = (programConfig.pricing.annual || 0) * programConfig.duration.years
          paymentAmount = programConfig.pricing.annual || 0
        }
      }

      // Never two active enrolments in one program: if there is one already
      // (e.g. two checkouts paid), record this payment against it.
      const { data: existingEnrollment } = await supabaseClient
        .from('enrollments')
        .select('*')
        .eq('student_id', studentId)
        .eq('program', program)
        .eq('status', 'active')
        .limit(1)
        .maybeSingle()
      if (existingEnrollment) {
        console.error(`Student ${studentId} already has an active ${program} enrolment (${existingEnrollment.id}); recording session ${session.id} against it. Check for a double payment.`)
      }

      const { data: enrollmentData, error: enrollmentError } = existingEnrollment
        ? { data: existingEnrollment, error: null }
        : await supabaseClient
        .from('enrollments')
        .insert({
          student_id: studentId,
          program: program,
          payment_type: planType,
          total_fees: totalFees,
          total_paid: 0,
          balance_remaining: totalFees,
          program_duration_months: duration,
          status: 'active',
          application_id: applicationId,
          timezone: 'Pacific/Auckland'
        })
        .select()
        .single()

      if (enrollmentError) {
        console.error('Error creating enrollment:', enrollmentError)
        return new Response('Error creating enrollment', { status: 500 })
      }

      const enrollment = enrollmentData.id
      console.log('Enrollment created:', enrollment)

      // Update enrollment with Stripe subscription ID
      if (session.subscription) {
        const { error: subError } = await supabaseClient
          .from('enrollments')
          .update({ stripe_subscription_id: session.subscription })
          .eq('id', enrollment)

        if (subError) {
          console.error('Error updating enrollment subscription:', subError)
        }
      }

      // Determine payment amount (already computed above from DB pricing)
      const amount = paymentAmount

      // Create payment record linked to enrollment
      const { error: paymentError } = await supabaseClient
        .from('payments')
        .insert({
          student_id: studentId,
          enrollment_id: enrollment,
          amount: amount,
          payment_method: 'stripe',
          status: 'verified',
          academic_year: 1,
          stripe_payment_id: session.payment_intent,
          stripe_subscription_id: session.subscription || null,
          verified_at: new Date().toISOString(),
        })

      if (paymentError) {
        console.error('Error creating payment record:', paymentError)
      } else {
        console.log('Payment record created for enrollment:', enrollment)
      }

      // Referral: if a brand-new student used a referral code, log it.
      // Only codes of active referral program members count. The referral
      // qualifies 30 days later (referrals.qualifies_at) unless reversed.
      // We re-retrieve the session with expansion because the event payload
      // doesn't include promotion_code by default.
      if (isNewStudent) try {
        const fullSession = await stripe.checkout.sessions.retrieve(session.id, {
          expand: ['total_details.breakdown.discounts', 'total_details.breakdown.discounts.discount.promotion_code'],
        })
        const discount = fullSession.total_details?.breakdown?.discounts?.[0]
        const promoCode = discount?.discount?.promotion_code
        const promoCodeString = typeof promoCode === 'string' ? null : promoCode?.code
        if (promoCodeString) {
          // Look up referrer by their referral_code
          const { data: referrer } = await supabaseClient
            .from('students')
            .select('id')
            .eq('referral_code', promoCodeString)
            .maybeSingle()
          const { data: membership } = referrer
            ? await supabaseClient.from('referral_members').select('status').eq('student_id', referrer.id).maybeSingle()
            : { data: null }
          if (referrer && membership?.status !== 'active') {
            console.log('Referral code used but referrer is not an active member:', promoCodeString)
          }
          if (referrer && referrer.id !== studentId && membership?.status === 'active') {
            const { error: refErr } = await supabaseClient
              .from('referrals')
              .insert({
                referrer_student_id: referrer.id,
                referred_student_id: studentId,
                referral_code: promoCodeString,
                program: program,
                enrollment_id: enrollment,
                stripe_session_id: session.id,
                discount_amount: discount.amount ? discount.amount / 100 : null,
              })
            if (refErr && refErr.code !== '23505') {
              console.error('Referral log error:', refErr)
            } else {
              console.log('Referral logged:', promoCodeString, '->', studentId)
            }
          }
        }
      } catch (refLookupErr) {
        console.error('Referral lookup failed (non-fatal):', refLookupErr)
      }

      // Promotion codes are created when a student joins the referral
      // program from the portal (edge function referral-join), not here.

      // Send welcome email if new student
      if (isNewStudent) {
        try {
          const appUrl = Deno.env.get('APP_URL') || 'https://www.tftmadrasah.nz'
          const supabaseUrl = Deno.env.get('SUPABASE_URL')
          const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

          console.log('Sending welcome email to:', student.email)
          console.log('Student data:', {
            full_name: student.full_name,
            email: student.email,
            student_id: student.student_id,
            program: program,
          })

          const emailResponse = await fetch(`${supabaseUrl}/functions/v1/send-welcome-email`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${serviceRoleKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              studentData: {
                full_name: student.full_name,
                email: student.email,
                student_id: student.student_id,
                program: program,
                referral_code: student.referral_code,
                date_of_birth: student.date_of_birth,
              },
              inviteLink: student.invite_link,
              baseUrl: appUrl,
            }),
          })

          const emailResult = await emailResponse.json()

          if (!emailResponse.ok) {
            console.error('❌ Welcome email failed:', emailResult)
            throw new Error(emailResult.error || 'Failed to send welcome email')
          }

          console.log('✅ Welcome email sent successfully to:', student.email)
        } catch (emailError) {
          console.error('❌ Error sending welcome email:', emailError)
          // Don't throw - enrollment is complete, email is non-critical
        }
      }
    }

    // Handle subscription updates (monthly recurring payments)
    if (event.type === 'invoice.payment_succeeded') {
      const invoice = event.data.object

      if (invoice.subscription) {
        // Find enrollment by subscription ID
        const { data: enrollment, error: enrollmentError } = await supabaseClient
          .from('enrollments')
          .select('*, students(*)')
          .eq('stripe_subscription_id', invoice.subscription)
          .single()

        if (enrollmentError) {
          console.error('Enrollment not found for subscription:', invoice.subscription, enrollmentError)
          return new Response('Enrollment not found', { status: 404 })
        }

        if (enrollment) {
          console.log('Processing payment for enrollment:', enrollment.id, 'program:', enrollment.program)

          // Record the payment linked to this enrollment
          const { error: paymentError } = await supabaseClient
            .from('payments')
            .insert({
              student_id: enrollment.student_id,
              enrollment_id: enrollment.id,
              amount: invoice.amount_paid / 100, // Convert from cents
              payment_method: 'stripe',
              status: 'verified',
              academic_year: 1, // You may want to calculate this based on payment history
              stripe_payment_id: invoice.payment_intent,
              stripe_subscription_id: invoice.subscription,
              verified_at: new Date().toISOString(),
            })

          if (paymentError) {
            console.error('Error recording payment:', paymentError)
          } else {
            console.log('Subscription payment recorded for enrollment:', enrollment.id)
            // The database trigger will automatically update total_paid and balance_remaining
          }
        }
      }
    }

    // Handle subscription cancellations - FLAG for admin review instead of auto-withdraw
    if (event.type === 'customer.subscription.deleted') {
      const subscription = event.data.object

      console.log('Subscription canceled:', subscription.id)

      // Find enrollment by subscription ID
      const { data: enrollment, error: enrollmentError } = await supabaseClient
        .from('enrollments')
        .select('*, students(*)')
        .eq('stripe_subscription_id', subscription.id)
        .single()

      if (enrollmentError) {
        console.error('Enrollment not found for subscription:', subscription.id, enrollmentError)
        return new Response('Enrollment not found', { status: 404 })
      }

      if (enrollment) {
        console.log('Flagging enrollment for admin review (subscription canceled):', enrollment.id)

        // Add admin note flagging the subscription cancellation
        const cancellationNote = `[${new Date().toISOString()}] SUBSCRIPTION CANCELED - Student canceled Stripe subscription. Needs admin review for withdrawal/dropout.`
        const existingNotes = enrollment.admin_notes || ''
        const updatedNotes = existingNotes
          ? `${existingNotes}\n\n${cancellationNote}`
          : cancellationNote

        // Update enrollment with admin note - DO NOT auto-withdraw
        const { error: updateError } = await supabaseClient
          .from('enrollments')
          .update({
            admin_notes: updatedNotes,
            updated_at: new Date().toISOString(),
          })
          .eq('id', enrollment.id)

        if (updateError) {
          console.error('Error flagging enrollment:', updateError)
        } else {
          console.log('Enrollment flagged for admin review. Status remains active until admin manually withdraws.')

          // TODO: Send notification to admin dashboard
          // Admin will need to manually review and decide whether to:
          // 1. Mark as withdrawn/dropout
          // 2. Contact student for payment arrangement
          // 3. Other action
        }
      }
    }

    // Referral: stop counting a referral when the referred student's first
    // payment is fully refunded or disputed. A director can count it again
    // (e.g. after winning a dispute). Unpaid payouts that depended on it are
    // withdrawn by sync_referral_payouts.
    if (event.type === 'charge.refunded' || event.type === 'charge.dispute.created') {
      try {
        const obj = event.data.object
        // Re-fetch with the SDK's API version: the endpoint's newer event
        // payloads no longer include charge.invoice.
        const chargeId = event.type === 'charge.refunded' ? obj.id : (typeof obj.charge === 'string' ? obj.charge : obj.charge?.id)
        const charge = chargeId ? await stripe.charges.retrieve(chargeId) : null
        const fullyRefunded = event.type !== 'charge.refunded' || charge.refunded === true
        if (charge && fullyRefunded) {
          let query = null
          if (charge.invoice) {
            // Monthly plan: only the first invoice of the subscription counts.
            const invoice = await stripe.invoices.retrieve(typeof charge.invoice === 'string' ? charge.invoice : charge.invoice.id)
            if (invoice.billing_reason === 'subscription_create' && invoice.subscription) {
              const { data: enr } = await supabaseClient
                .from('enrollments').select('id').eq('stripe_subscription_id', invoice.subscription).maybeSingle()
              if (enr) query = (q) => q.eq('enrollment_id', enr.id)
            }
          } else if (charge.payment_intent) {
            const sessions = await stripe.checkout.sessions.list({ payment_intent: charge.payment_intent, limit: 1 })
            const sid = sessions.data?.[0]?.id
            if (sid) query = (q) => q.eq('stripe_session_id', sid)
          }
          if (query) {
            const reason = event.type === 'charge.refunded' ? 'Payment refunded (Stripe)' : 'Payment disputed (Stripe)'
            const { data: reversed, error: revErr } = await query(
              supabaseClient.from('referrals')
                .update({ reversed_at: new Date().toISOString(), reversed_reason: reason })
                .is('reversed_at', null)
            ).select('id, referrer_student_id')
            if (revErr) console.error('Referral reversal error:', revErr)
            for (const r of reversed || []) {
              await supabaseClient.rpc('sync_referral_payouts', { p_student: r.referrer_student_id })
              console.log('Referral stopped:', r.id, reason)
            }
          }
        }
      } catch (refErr) {
        console.error('Referral refund/dispute handling failed (non-fatal):', refErr?.message || refErr)
      }
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })

  } catch (error) {
    console.error('Webhook error:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    )
  }
})
