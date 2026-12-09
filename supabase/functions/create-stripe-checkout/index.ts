// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Stripe from 'https://esm.sh/stripe@14.21.0'
import { PROGRAMS, PROGRAM_IDS, getProgram, isValidProgram } from '../_shared/programs.ts'
import { authorize } from '../_shared/auth.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // coverFees: the payer chose to add Stripe's card fee (one-time / annual only)
    const { email, planType, program, coverFees } = await req.json() // program: 'essentials' or 'tajweed' (optional)

    if (!email || !planType) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Get student details by email (works for both new and existing students)
    const { data: student, error: studentError } = await supabaseClient
      .from('students')
      .select('*')
      .eq('email', email)
      .single()

    if (studentError || !student) {
      console.error('Student lookup error:', studentError)
      return new Response(
        JSON.stringify({ error: `No student found for: ${email}` }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const currentProgram = program || PROGRAM_IDS.ESSENTIALS
    if (!isValidProgram(currentProgram)) {
      return json({ error: `Invalid program: ${currentProgram}` }, 400)
    }

    // A student who already has an account pays while signed in as
    // themselves, so nobody can start a payment in their name.
    if (student.auth_user_id) {
      const auth = await authorize(req, { user: true })
      if (!auth.ok || auth.caller.kind !== 'user' || auth.caller.id !== student.auth_user_id) {
        return json({ error: 'Sign in to your student account to pay for a program.' }, 403)
      }
    }

    // Only for a program the registrar has approved for this person.
    const { data: approved } = await supabaseClient
      .from('applications')
      .select('id')
      .eq('email', student.email)
      .eq('program', currentProgram)
      .eq('status', 'approved')
      .limit(1)
    if (!approved?.length) {
      return json({ error: `No approved application for ${getProgram(currentProgram)?.name || currentProgram}. Ask for the program from your student portal first.` }, 403)
    }

    // Not twice: refuse if already enrolled in this program.
    const { data: current } = await supabaseClient
      .from('enrollments')
      .select('id')
      .eq('student_id', student.id)
      .eq('program', currentProgram)
      .eq('status', 'active')
      .limit(1)
    if (current?.length) {
      return json({ error: `You are already enrolled in ${getProgram(currentProgram)?.name || currentProgram}.` }, 409)
    }

    const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
      apiVersion: '2023-10-16',
    })

    // Create or get Stripe customer
    let customerId = student.stripe_customer_id

    // Try to verify existing customer or create new one
    if (customerId) {
      try {
        // Verify the customer exists in Stripe
        await stripe.customers.retrieve(customerId)
        console.log('Using existing Stripe customer:', customerId)
      } catch (error) {
        // Customer doesn't exist (wrong account, deleted, etc.)
        console.warn('Invalid Stripe customer ID, creating new:', error.message)
        customerId = null
      }
    }

    if (!customerId) {
      // Create new customer
      const customer = await stripe.customers.create({
        email: student.email,
        name: student.full_name,
        metadata: {
          student_id: student.id,
          student_number: student.student_id || 'pending',
        },
      })
      customerId = customer.id
      console.log('Created new Stripe customer:', customerId)

      // Save customer ID to database
      await supabaseClient
        .from('students')
        .update({ stripe_customer_id: customerId })
        .eq('id', student.id)
    }

    const appUrl = Deno.env.get('APP_URL') || 'https://tftmadrasah.nz'

    // Get program config
    const programConfig = getProgram(currentProgram)!

    // Fetch live pricing from program_pricing table
    const { data: livePricing, error: pricingError } = await supabaseClient
      .from('program_pricing')
      .select('*')
      .eq('program_id', currentProgram)
      .single()

    if (pricingError || !livePricing) {
      console.warn('No live pricing found, using static config fallback for', currentProgram)
    }

    // Calculate price in cents from live DB pricing (fallback to static config)
    let priceCents: number
    if (livePricing) {
      if (livePricing.pricing_type === 'one-time') {
        priceCents = Math.round(livePricing.current_price * 100)
      } else {
        priceCents = planType === 'monthly'
          ? Math.round(livePricing.current_price_monthly * 100)
          : Math.round(livePricing.current_price_annual * 100)
      }
    } else {
      // Static fallback
      if (programConfig.pricing.type === 'one-time') {
        priceCents = programConfig.pricing.oneTimeCents || 0
      } else {
        priceCents = planType === 'monthly'
          ? (programConfig.pricing.monthlyCents || 0)
          : (programConfig.pricing.annualCents || 0)
      }
    }

    // Create checkout session based on plan type and program
    const sessionConfig: any = {
      customer: customerId,
      line_items: [],
      mode: planType === 'monthly' ? 'subscription' : 'payment',
      success_url: `${appUrl}/payment-success?session_id={CHECKOUT_SESSION_ID}&program=${currentProgram}`,
      cancel_url: `${appUrl}/payment-cancel?program=${currentProgram}&email=${encodeURIComponent(email)}`,
      allow_promotion_codes: true,
      metadata: {
        student_id: student.id,
        plan_type: planType,
        program: currentProgram,
      },
    }

    // Program-specific pricing using centralized config
    if (programConfig.pricing.type === 'one-time') {
      // One-time payment program (e.g., Tajweed)
      sessionConfig.line_items.push({
        price_data: {
          currency: programConfig.pricing.currency.toLowerCase(),
          product_data: {
            name: `The FastTrack Madrasah - ${programConfig.name}`,
            description: programConfig.description,
          },
          unit_amount: priceCents,
        },
        quantity: 1,
      })
    } else {
      // Subscription program (e.g., Essentials)
      if (planType === 'monthly') {
        // Monthly subscription
        sessionConfig.line_items.push({
          price_data: {
            currency: programConfig.pricing.currency.toLowerCase(),
            product_data: {
              name: `The FastTrack Madrasah - ${programConfig.shortName} Monthly`,
              description: programConfig.description,
            },
            unit_amount: priceCents,
            recurring: {
              interval: 'month',
            },
          },
          quantity: 1,
        })
      } else {
        // Annual one-time payment
        sessionConfig.line_items.push({
          price_data: {
            currency: programConfig.pricing.currency.toLowerCase(),
            product_data: {
              name: `The FastTrack Madrasah - ${programConfig.shortName} Annual`,
              description: `${programConfig.description} (Year 1)`,
            },
            unit_amount: priceCents,
          },
          quantity: 1,
        })
      }
    }

    // Optional card-fee cover, worked out here from the real price (never taken
    // from the browser). Not offered on monthly subscriptions: their invoices are
    // recorded at the amount charged, so a fee line would count towards the fees.
    // 2.7% + 30c — keep in step with src/utils/stripeFees.js.
    if (coverFees && planType !== 'monthly') {
      const gross = Math.ceil((priceCents + 30) / (1 - 0.027))
      sessionConfig.line_items.push({
        price_data: {
          currency: programConfig.pricing.currency.toLowerCase(),
          product_data: {
            name: 'Card processing fee (optional)',
            description: 'Covers the Stripe fee so the full course fee reaches the madrasah. Jazākumullāhu khayran.',
          },
          unit_amount: gross - priceCents,
        },
        quantity: 1,
      })
      sessionConfig.metadata.cover_fee_cents = String(gross - priceCents)
    }

    const session = await stripe.checkout.sessions.create(sessionConfig)

    // Record the session: the webhook enrols only for sessions made here.
    const { error: recordError } = await supabaseClient.from('stripe_checkouts').insert({
      session_id: session.id,
      student_id: student.id,
      program: currentProgram,
      plan_type: planType,
    })
    if (recordError) {
      console.error('Could not record checkout session:', recordError)
      throw new Error('Could not start the payment. Please try again.')
    }

    return new Response(
      JSON.stringify({
        success: true,
        checkout_url: session.url,
        session_id: session.id,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error) {
    console.error('Error creating checkout:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
