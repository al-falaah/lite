// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { renderEmail, esc, p, h, button, details, panel, SITE } from '../_shared/layout.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getProgram } from '../_shared/programs.ts'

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
    const { applicationId } = await req.json()

    if (!applicationId) {
      return new Response(
        JSON.stringify({ error: 'Application ID is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Get application details
    const { data: application, error } = await supabaseClient
      .from('applications')
      .select('*')
      .eq('id', applicationId)
      .single()

    if (error || !application) {
      throw new Error('Application not found')
    }

    // Get program name from centralized config
    const programConfig = getProgram(application.program);
    const programName = programConfig
      ? `${programConfig.name} (${programConfig.shortName})`
      : application.program;

    // Send email to admin
    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: 'The FastTrack Madrasah <noreply@tftmadrasah.nz>',
        to: [ADMIN_EMAIL],
        subject: `New application: ${application.full_name}, ${programConfig?.shortName || application.program}`,
        html: renderEmail({
          preheader: `${application.full_name} applied for ${programName}.`,
          heading: 'New application',
          body: [
            p(`<strong>${esc(application.full_name)}</strong> applied for <strong>${esc(programName)}</strong>.`),
            button('Review in admin', `${Deno.env.get('APP_URL') || SITE}/admin`),
            h('Applicant'),
            details([
              ['Email', esc(application.email)],
              ['Phone', esc(application.phone)],
              ['Date of birth', application.date_of_birth ? new Date(application.date_of_birth).toLocaleDateString('en-NZ') : 'Not given'],
              ['Gender', esc(application.gender || 'Not given')],
              ['Submitted', new Date(application.submitted_at).toLocaleString('en-NZ', { timeZone: 'Pacific/Auckland' })],
            ]),
            h('Background'),
            details([
              ['Reads the Qur’an', application.can_read_quran ? 'Yes' : 'No'],
              application.can_read_quran && application.tajweed_level ? ['Tajwīd level', esc(application.tajweed_level)] : null,
              ['Studied Arabic', application.has_studied_arabic ? 'Yes' : 'No'],
              application.has_studied_arabic && application.arabic_level ? ['Arabic level', esc(application.arabic_level)] : null,
            ]),
            application.motivation ? h('Motivation') + panel(`<span style="white-space:pre-wrap;">${esc(application.motivation)}</span>`) : '',
          ].join(''),
          footerNote: 'Automatic notification for admissions.',
        }),
      }),
    })

    if (!emailRes.ok) {
      const error = await emailRes.text()
      throw new Error(`Failed to send email: ${error}`)
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Admin notification sent successfully' }),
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
