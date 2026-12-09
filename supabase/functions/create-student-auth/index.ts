// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
// Edge Function: Create Student Auth User
// Called when student completes payment to create Supabase Auth account

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { authorize, deny } from '../_shared/auth.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        ...corsHeaders,
        'Access-Control-Allow-Methods': 'POST',
      },
    })
  }

  try {
    const auth = await authorize(req, { staff: true, service: true })
    if (!auth.ok) return deny(auth, corsHeaders)

    const { email, full_name, student_id } = await req.json()

    if (!email || !full_name || !student_id) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields' }),
        {
          status: 400,
          headers: {
            'Content-Type': 'application/json',
            ...corsHeaders
          }
        }
      )
    }

    // Create Supabase client with service role key
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    )

    // Create user without password - they'll set it via invite link
    const { data: authData, error: authError } = await supabaseClient.auth.admin.createUser({
      email: email,
      email_confirm: false, // Don't auto-confirm - they need to set password first
      user_metadata: {
        full_name: full_name,
        student_id: student_id,
        role: 'student',
      },
    })

    if (authError) {
      // If user already exists, look them up instead of failing
      if (authError.message?.includes('already been registered') || authError.message?.includes('already exists')) {
        console.log('Auth user already exists for email, looking up existing user...')
        const { data: { users }, error: listError } = await supabaseClient.auth.admin.listUsers()
        const existingUser = !listError && users?.find(u => u.email === email)
        if (existingUser) {
          console.log('✅ Found existing auth user:', existingUser.id)

          // Update user metadata to keep student_id in sync
          const { error: updateError } = await supabaseClient.auth.admin.updateUserById(existingUser.id, {
            user_metadata: {
              full_name: full_name,
              student_id: student_id,
              role: 'student',
            },
          })
          if (updateError) {
            console.error('Failed to update auth user metadata:', updateError)
          } else {
            console.log('✅ Updated auth user metadata with student_id:', student_id)
          }

          const { data: resetData, error: resetError } = await supabaseClient.auth.admin.generateLink({
            type: 'invite',
            email: email,
            options: { redirectTo: `${Deno.env.get('APP_URL') || 'https://www.tftmadrasah.nz'}/reset-password` },
          })
          if (resetError) {
            return new Response(
              JSON.stringify({ error: 'Failed to generate invite link', auth_user_id: existingUser.id }),
              { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
            )
          }
          return new Response(
            JSON.stringify({ success: true, auth_user_id: existingUser.id, invite_link: resetData.properties.action_link }),
            { status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
          )
        }
      }
      console.error('Failed to create student auth:', authError)
      return new Response(
        JSON.stringify({ error: authError.message }),
        { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
      )
    }

    console.log('✅ Student auth user created:', authData.user.id)

    // Generate password reset link (this is the invite link)
    const redirectUrl = `${Deno.env.get('APP_URL') || 'https://www.tftmadrasah.nz'}/reset-password`

    const { data: resetData, error: resetError } = await supabaseClient.auth.admin.generateLink({
      type: 'invite',
      email: email,
      options: {
        redirectTo: redirectUrl,
      },
    })

    if (resetError) {
      console.error('Failed to generate invite link:', resetError)
      return new Response(
        JSON.stringify({ error: 'Failed to generate invite link', auth_user_id: authData.user.id }),
        { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
      )
    }

    console.log('✅ Invite link generated')

    return new Response(
      JSON.stringify({
        success: true,
        auth_user_id: authData.user.id,
        invite_link: resetData.properties.action_link, // This is the link to include in our custom email
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          ...corsHeaders
        },
      }
    )
  } catch (error) {
    console.error('Error in create-student-auth:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json',
          ...corsHeaders
        },
      }
    )
  }
})
