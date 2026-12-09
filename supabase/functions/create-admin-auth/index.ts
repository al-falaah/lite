// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
// Edge Function: Create Admin Auth User
// Called by director to invite a new admin (registrar, academic_dean)

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { authorize, deny } from '../_shared/auth.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendEmail } from '../_shared/email.ts'
import { SITE, a, button, details, esc, p, renderEmail, signoff } from '../_shared/layout.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const VALID_ADMIN_ROLES = ['registrar', 'academic_dean']

const ROLE_LABELS: Record<string, string> = {
  registrar: 'Registrar',
  academic_dean: 'Academic Dean',
}

const ROLE_DASHBOARDS: Record<string, string> = {
  registrar: '/registrar',
  academic_dean: '/academic-dean',
}

function generateEmailHTML(adminData: { full_name: string; email: string; role: string }, inviteLink: string): string {
  const roleLabel = ROLE_LABELS[adminData.role] || adminData.role
  const dashboard = ROLE_DASHBOARDS[adminData.role] || '/admin'

  const body = [
    p(`As-salāmu ʿalaykum ${esc(adminData.full_name)},`),
    p(`You have been given a <strong>${esc(roleLabel)}</strong> account at The FastTrack Madrasah. Set a password to sign in. The link expires in 24 hours.`),
    button('Set your password', inviteLink),
    details([
      ['Sign-in email', esc(adminData.email)],
      ['Role', esc(roleLabel)],
      ['Dashboard', a(`tftmadrasah.nz${dashboard}`, `${SITE}${dashboard}`)],
    ]),
    p(`Sign in at ${a('tftmadrasah.nz/login', `${SITE}/login`)}. Questions: ${a('admin@tftmadrasah.nz', 'mailto:admin@tftmadrasah.nz')}`),
    signoff(),
  ].join('')

  return renderEmail({ preheader: `Your ${roleLabel} account is ready. Set your password.`, heading: 'Your staff account', body })
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: { ...corsHeaders, 'Access-Control-Allow-Methods': 'POST' },
    })
  }

  try {
    const auth = await authorize(req, { roles: ['director'] })
    if (!auth.ok) return deny(auth, corsHeaders)

    const { email, full_name, role } = await req.json()

    if (!email || !full_name || !role) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: email, full_name, role' }),
        { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
      )
    }

    if (!VALID_ADMIN_ROLES.includes(role)) {
      return new Response(
        JSON.stringify({ error: `Invalid role. Must be one of: ${VALID_ADMIN_ROLES.join(', ')}` }),
        { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
      )
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { autoRefreshToken: false, persistSession: false } }
    )

    // Create auth user
    const { data: authData, error: authError } = await supabaseClient.auth.admin.createUser({
      email: email,
      email_confirm: false,
      user_metadata: { full_name, role },
    })

    if (authError) {
      // Handle existing user
      if (authError.message?.includes('already been registered') || authError.message?.includes('already exists')) {
        console.log('User already exists, looking up...')
        const { data: { users } } = await supabaseClient.auth.admin.listUsers()
        const existingUser = users?.find(u => u.email === email)

        if (existingUser) {
          // Update their profile to the new admin role
          await supabaseClient
            .from('profiles')
            .upsert({
              id: existingUser.id,
              email,
              full_name,
              role,
              is_admin: true,
            })

          // Generate invite link (try invite, fall back to recovery for confirmed users)
          const existingRedirectUrl = `${Deno.env.get('APP_URL') || 'https://www.tftmadrasah.nz'}/reset-password`
          let resetData: any = null
          let resetError: any = null

          const existingInviteResult = await supabaseClient.auth.admin.generateLink({
            type: 'invite',
            email,
            options: { redirectTo: existingRedirectUrl },
          })
          resetData = existingInviteResult.data
          resetError = existingInviteResult.error

          if (resetError) {
            console.log('Invite link failed for existing user, trying recovery:', resetError.message)
            const existingRecoveryResult = await supabaseClient.auth.admin.generateLink({
              type: 'recovery',
              email,
              options: { redirectTo: existingRedirectUrl },
            })
            resetData = existingRecoveryResult.data
            resetError = existingRecoveryResult.error
          }

          if (resetError) {
            return new Response(
              JSON.stringify({ error: 'User exists but failed to generate invite link', auth_user_id: existingUser.id }),
              { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
            )
          }

          // Send welcome email
          const inviteLink = resetData.properties.action_link
          const emailHTML = generateEmailHTML({ full_name, email, role }, inviteLink)
          await sendEmail({ to: email, subject: 'Your staff account | The FastTrack Madrasah', html: emailHTML })

          return new Response(
            JSON.stringify({ success: true, auth_user_id: existingUser.id, message: 'Existing user updated and invite sent' }),
            { status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
          )
        }
      }

      return new Response(
        JSON.stringify({ error: authError.message }),
        { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
      )
    }

    console.log('✅ Admin auth user created:', authData.user.id)

    // Create/update profile with admin role
    await supabaseClient
      .from('profiles')
      .upsert({
        id: authData.user.id,
        email,
        full_name,
        role,
        is_admin: true,
      })

    // Generate invite link (try invite, fall back to recovery for confirmed users)
    const redirectUrl = `${Deno.env.get('APP_URL') || 'https://www.tftmadrasah.nz'}/reset-password`
    let resetData: any = null
    let resetError: any = null

    // Try invite first
    const inviteResult = await supabaseClient.auth.admin.generateLink({
      type: 'invite',
      email,
      options: { redirectTo: redirectUrl },
    })
    resetData = inviteResult.data
    resetError = inviteResult.error

    // If invite fails (e.g. user already confirmed), try recovery
    if (resetError) {
      console.log('Invite link failed, trying recovery link:', resetError.message)
      const recoveryResult = await supabaseClient.auth.admin.generateLink({
        type: 'recovery',
        email,
        options: { redirectTo: redirectUrl },
      })
      resetData = recoveryResult.data
      resetError = recoveryResult.error
    }

    if (resetError) {
      return new Response(
        JSON.stringify({ error: 'User created but failed to generate setup link', auth_user_id: authData.user.id }),
        { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
      )
    }

    // Send welcome email via Resend
    const inviteLink = resetData.properties.action_link
    const emailHTML = generateEmailHTML({ full_name, email, role }, inviteLink)
    const emailResult = await sendEmail({
      to: email,
      subject: 'Your staff account | The FastTrack Madrasah',
      html: emailHTML,
    })

    if (!emailResult.success) {
      console.error('Failed to send invite email:', emailResult.error)
    }

    return new Response(
      JSON.stringify({
        success: true,
        auth_user_id: authData.user.id,
        invite_link: inviteLink,
        email_sent: emailResult.success,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
    )
  } catch (error) {
    console.error('Error in create-admin-auth:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
    )
  }
})
