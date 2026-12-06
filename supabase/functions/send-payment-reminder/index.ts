// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { renderEmail, esc, p, h, button, details, a, signoff, SITE } from '../_shared/layout.ts'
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
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Get all pending payments with due dates in the past
    const today = new Date().toISOString().split('T')[0]

    const { data: overduePayments, error } = await supabaseClient
      .from('payments')
      .select(`
        *,
        students (
          full_name,
          email,
          student_id,
          balance_remaining
        )
      `)
      .eq('status', 'pending')
      .lt('due_date', today)
      .not('students', 'is', null)

    if (error) {
      throw new Error(`Failed to fetch overdue payments: ${error.message}`)
    }

    if (!overduePayments || overduePayments.length === 0) {
      return new Response(
        JSON.stringify({ success: true, message: 'No overdue payments found', count: 0 }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Group payments by student
    const paymentsByStudent = overduePayments.reduce((acc, payment) => {
      const studentEmail = payment.students.email
      if (!acc[studentEmail]) {
        acc[studentEmail] = {
          student: payment.students,
          payments: []
        }
      }
      acc[studentEmail].payments.push(payment)
      return acc
    }, {})

    // Send reminder emails
    const emailPromises = Object.values(paymentsByStudent).map(async ({ student, payments }) => {
      const totalOverdue = payments.reduce((sum, p) => sum + p.amount, 0)
      const oldestPayment = payments.sort((a, b) =>
        new Date(a.due_date).getTime() - new Date(b.due_date).getTime()
      )[0]

      const daysOverdue = Math.floor(
        (new Date().getTime() - new Date(oldestPayment.due_date).getTime()) / (1000 * 60 * 60 * 24)
      )

      return fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${RESEND_API_KEY}`,
        },
        body: JSON.stringify({
          from: 'The FastTrack Madrasah <noreply@tftmadrasah.nz>',
          to: [student.email],
          subject: 'Payment reminder | The FastTrack Madrasah',
          html: renderEmail({
          preheader: `You have ${payments.length} overdue payment${payments.length > 1 ? 's' : ''}.`,
          heading: 'Payment reminder',
          body: [
            p(`As-salāmu ʿalaykum ${esc(student.full_name)},`),
            p(`You have ${payments.length} overdue payment${payments.length > 1 ? 's' : ''}. If you have already paid, please upload the proof of payment.`),
            details([
              ['Total overdue', `$${totalOverdue.toFixed(2)} NZD`],
              ['Oldest due date', `${new Date(oldestPayment.due_date).toLocaleDateString('en-NZ')} (${daysOverdue} days ago)`],
              ['Balance', `$${student.balance_remaining.toFixed(2)} NZD`],
            ]),
            h('Overdue'),
            details(payments.map((x) => [`Year ${x.academic_year}, due ${new Date(x.due_date).toLocaleDateString('en-NZ')}`, `$${x.amount.toFixed(2)}`])),
            button('Upload proof of payment', `${Deno.env.get('APP_URL') || SITE}/payment`),
            p(`If you are having difficulty paying, contact ${a('admin@tftmadrasah.nz', 'mailto:admin@tftmadrasah.nz')} to arrange a plan.`),
            signoff(),
          ].join(''),
        }),
        }),
      })
    })

    await Promise.all(emailPromises)

    return new Response(
      JSON.stringify({
        success: true,
        message: `Sent ${emailPromises.length} reminder emails`,
        count: emailPromises.length
      }),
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
