// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { renderEmail, esc, p, h, details, button, SITE } from '../_shared/layout.ts'

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const ADMIN_EMAIL = 'admin@tftmadrasah.nz'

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

    // Determine time period (last 12 hours for twice-daily digests)
    const now = new Date()
    const twelveHoursAgo = new Date(now.getTime() - 12 * 60 * 60 * 1000)

    // Get NZ time to determine if it's morning or evening
    const nzHour = parseInt(new Date().toLocaleString('en-US', {
      timeZone: 'Pacific/Auckland',
      hour: 'numeric',
      hour12: false
    }))
    const isPM = nzHour >= 12
    const digestType = isPM ? 'Evening' : 'Morning'

    // Format NZ date and time for display
    const nzDateStr = new Date().toLocaleDateString('en-NZ', {
      timeZone: 'Pacific/Auckland',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    })
    const nzTimeStr = new Date().toLocaleTimeString('en-NZ', {
      timeZone: 'Pacific/Auckland',
      hour: '2-digit',
      minute: '2-digit'
    })

    // Get new applications in the last 12 hours
    const { data: newApplications, error: appError } = await supabaseClient
      .from('applications')
      .select('*')
      .gte('created_at', twelveHoursAgo.toISOString())
      .order('created_at', { ascending: false })

    if (appError) {
      console.error('Error fetching applications:', appError)
    }

    // Get new payment uploads in the last 12 hours
    const { data: newPayments, error: paymentError } = await supabaseClient
      .from('payments')
      .select(`
        *,
        student:students(full_name, student_id)
      `)
      .gte('created_at', twelveHoursAgo.toISOString())
      .eq('status', 'pending_verification')
      .order('created_at', { ascending: false })

    if (paymentError) {
      console.error('Error fetching payments:', paymentError)
    }

    const applicationCount = newApplications?.length || 0
    const paymentCount = newPayments?.length || 0

    // Only send email if there's something to report
    if (applicationCount === 0 && paymentCount === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          message: 'No new activity to report',
          skipped: true
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Generate email HTML
    const plural = (n, w) => `${n} ${w}${n !== 1 ? 's' : ''}`
    const emailHTML = renderEmail({
      preheader: `${plural(applicationCount, 'new application')}, ${plural(paymentCount, 'payment')} to verify.`,
      heading: `${digestType} digest`,
      body: [
        p(`${esc(nzDateStr)}, ${esc(nzTimeStr)} NZ time. Activity in the last 12 hours.`, { muted: true }),
        details([
          ['New applications', `<strong>${applicationCount}</strong>`],
          ['Payments to verify', `<strong>${paymentCount}</strong>`],
        ]),
        applicationCount > 0 ? h('New applications') + newApplications.map((app) => details([
          ['Name', `<strong>${esc(app.full_name)}</strong>`],
          ['Contact', `${esc(app.email)}<br>${esc(app.phone)}`],
          ['Status', esc(app.status)],
          ['Reads the Qur’an', `${app.can_read_quran ? 'Yes' : 'No'}${app.can_read_quran && app.tajweed_level ? ` (${esc(app.tajweed_level)})` : ''}`],
          ['Studied Arabic', `${app.has_studied_arabic ? 'Yes' : 'No'}${app.has_studied_arabic && app.arabic_level ? ` (${esc(app.arabic_level)})` : ''}`],
          ['Submitted', new Date(app.created_at).toLocaleString('en-NZ', { timeZone: 'Pacific/Auckland' })],
        ])).join('') : '',
        paymentCount > 0 ? h('Payments to verify') + newPayments.map((payment) => details([
          ['Student', `<strong>${esc(payment.student?.full_name || 'Unknown')}</strong> (${esc(payment.student?.student_id || 'N/A')})`],
          ['Amount', `$${payment.amount?.toFixed(2) || '0.00'}`],
          ['Paid on', payment.payment_date ? new Date(payment.payment_date).toLocaleDateString('en-NZ') : 'Not given'],
          ['Method', esc((payment.payment_method || 'Not given').replace(/_/g, ' '))],
          ['Uploaded', new Date(payment.created_at).toLocaleString('en-NZ', { timeZone: 'Pacific/Auckland' })],
        ])).join('') : '',
        button('Open admin', `${Deno.env.get('APP_URL') || SITE}/admin`),
      ].join(''),
      footerNote: 'Sent twice a day when there is new activity.',
    })

    // Send email via Resend
    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: 'The FastTrack Madrasah <noreply@tftmadrasah.nz>',
        to: [ADMIN_EMAIL],
        subject: `${digestType} digest: ${plural(applicationCount, 'application')}, ${plural(paymentCount, 'payment')} to review`,
        html: emailHTML,
      }),
    })

    if (!emailRes.ok) {
      const error = await emailRes.text()
      throw new Error(`Failed to send email: ${error}`)
    }

    const emailData = await emailRes.json()
    console.log('Digest email sent:', emailData.id)

    return new Response(
      JSON.stringify({
        success: true,
        message: `${digestType} digest sent successfully`,
        stats: {
          applications: applicationCount,
          payments: paymentCount,
          emailId: emailData.id
        }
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
