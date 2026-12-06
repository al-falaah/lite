// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { renderEmail, esc, p, button, details, a, signoff } from '../_shared/layout.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { paymentId } = await req.json()

    if (!paymentId) {
      return new Response(
        JSON.stringify({ error: 'Payment ID is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Get payment and student details
    const { data: payment, error: paymentError } = await supabaseClient
      .from('payments')
      .select(`
        *,
        students (
          id,
          full_name,
          email,
          student_id,
          balance_remaining,
          status
        )
      `)
      .eq('id', paymentId)
      .single()

    if (paymentError || !payment) {
      throw new Error('Payment not found')
    }

    const isFirstPayment = payment.students.status === 'pending_payment'
    const appUrl = Deno.env.get('APP_URL') || 'https://tftmadrasah.nz'
    const MINIMUM_ENROLLMENT_AMOUNT = 75

    // If this is the first payment, check if minimum amount met
    if (isFirstPayment) {
      // Get total verified payments for this student
      const { data: verifiedPayments, error: paymentsError } = await supabaseClient
        .from('payments')
        .select('amount')
        .eq('student_id', payment.students.id)
        .eq('status', 'verified')

      const totalPaid = (verifiedPayments || []).reduce((sum, p) => sum + p.amount, 0)
      const meetsMinimum = totalPaid >= MINIMUM_ENROLLMENT_AMOUNT

      console.log(`Student ${payment.students.student_id}: Total paid = $${totalPaid}, Minimum = $${MINIMUM_ENROLLMENT_AMOUNT}, Meets minimum = ${meetsMinimum}`)

      if (!meetsMinimum) {
        // Payment verified but doesn't meet $75 minimum yet
        console.log('Payment verified but minimum enrollment amount not met')

        const remaining = MINIMUM_ENROLLMENT_AMOUNT - totalPaid

        const emailRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${RESEND_API_KEY}`,
          },
          body: JSON.stringify({
            from: 'The FastTrack Madrasah <noreply@tftmadrasah.nz>',
            to: [payment.students.email],
            subject: 'Payment verified: more needed to enrol',
            html: renderEmail({
              preheader: `Payment verified. $${remaining.toFixed(2)} more is needed to enrol.`,
              heading: 'Payment verified',
              body: [
                p(`As-salāmu ʿalaykum ${esc(payment.students.full_name)},`),
                p(`Your payment of <strong>$${payment.amount.toFixed(2)} NZD</strong> is verified. Jazākumullāhu khayran.`),
                p('Enrolment needs a first payment of at least $75 NZD.'),
                details([
                  ['Paid so far', `$${totalPaid.toFixed(2)} NZD`],
                  ['Still needed', `<strong>$${remaining.toFixed(2)} NZD</strong>`],
                ]),
                p('Once the remainder is paid you will be enrolled and receive your student details.'),
                button('Upload another payment', `${appUrl}/payment`),
                p(`Questions: ${a('admin@tftmadrasah.nz', 'mailto:admin@tftmadrasah.nz')}`),
                signoff(),
              ].join(''),
            }),
          }),
        })

        if (!emailRes.ok) {
          console.error('Failed to send minimum payment email')
        }

        return new Response(
          JSON.stringify({
            success: true,
            message: 'Payment verified but minimum $75 not met yet',
            totalPaid,
            minimumNeeded: MINIMUM_ENROLLMENT_AMOUNT
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      // Minimum met - enroll the student
      console.log('First payment verified and minimum met - enrolling student:', payment.students.student_id)

      const { error: updateError } = await supabaseClient
        .from('students')
        .update({ status: 'enrolled' })
        .eq('id', payment.students.id)

      if (updateError) {
        console.error('Error updating student status:', updateError)
        // Don't throw - continue with email
      } else {
        console.log('Student enrolled successfully')
      }

      // Get student's first enrollment to determine program
      const { data: enrollments } = await supabaseClient
        .from('enrollments')
        .select('program')
        .eq('student_id', payment.students.id)
        .order('created_at', { ascending: true })
        .limit(1)

      const program = enrollments && enrollments.length > 0 ? enrollments[0].program : 'essentials'

      // Send welcome email for first payment
      try {
        const welcomeResponse = await supabaseClient.functions.invoke('send-welcome-email', {
          body: {
            studentData: {
              full_name: payment.students.full_name,
              email: payment.students.email,
              student_id: payment.students.student_id,
              program: program,
              password: payment.students.password
            },
            baseUrl: appUrl
          }
        })

        if (welcomeResponse.error) {
          console.error('Failed to send welcome email:', welcomeResponse.error)
        } else {
          console.log('Welcome email sent successfully')
        }
      } catch (emailError) {
        console.error('Error sending welcome email:', emailError)
      }

      // Return success for first payment (welcome email already sent)
      return new Response(
        JSON.stringify({ success: true, message: 'Student enrolled and welcome email sent' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Send email using Resend
    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: 'The FastTrack Madrasah <noreply@tftmadrasah.nz>',
        to: [payment.students.email],
        subject: 'Payment verified | The FastTrack Madrasah',
        html: renderEmail({
          preheader: `Your payment of $${payment.amount.toFixed(2)} is verified.`,
          heading: 'Payment verified',
          body: [
            p(`As-salāmu ʿalaykum ${esc(payment.students.full_name)},`),
            p('Your payment is verified. Jazākumullāhu khayran.'),
            details([
              ['Amount', `$${payment.amount.toFixed(2)} NZD`],
              ['Academic year', `Year ${payment.academic_year}`],
              ['Verified on', new Date(payment.verified_at).toLocaleDateString('en-NZ')],
              ['Balance remaining', `$${payment.students.balance_remaining.toFixed(2)} NZD`],
            ]),
            p(`Questions: ${a('admin@tftmadrasah.nz', 'mailto:admin@tftmadrasah.nz')}`),
            signoff(),
          ].join(''),
        }),
      }),
    })

    if (!emailRes.ok) {
      const error = await emailRes.text()
      throw new Error(`Failed to send email: ${error}`)
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Email sent successfully' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error) {
    console.error('Error:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
