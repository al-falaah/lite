// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
// Edge Function: Send Teacher Welcome Email
// Triggered when admin creates a new teacher account

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { authorize, deny } from '../_shared/auth.ts';
import { sendEmail } from '../_shared/email.ts';
import { a, button, code, details, esc, h, list, p, renderEmail, signoff } from '../_shared/layout.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function generateEmailHTML(teacherData: any, baseUrl: string, inviteLink: string): string {
  const { full_name, email, staff_id } = teacherData;

  const body = [
    p(`As-salāmu ʿalaykum ${esc(full_name)},`),
    p('Your teacher account is ready. Set a password to open the teacher portal. The link expires in 24 hours.'),
    button('Set your password', inviteLink),
    details([
      ['Staff ID', code(esc(staff_id))],
      ['Sign-in email', esc(email)],
    ]),
    h('In the portal'),
    list([
      'Your students and their progress',
      'Class schedules and meeting links',
      'Lessons and teaching materials',
    ]),
    p(`Questions: ${a('admin@tftmadrasah.nz', 'mailto:admin@tftmadrasah.nz')}`),
    signoff(),
  ].join('');

  return renderEmail({ preheader: 'Set your password to open the teacher portal.', heading: 'Welcome to the teaching team', body });
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        ...corsHeaders,
        'Access-Control-Allow-Methods': 'POST',
      },
    });
  }

  try {
    const auth = await authorize(req, { staff: true });
    if (!auth.ok) return deny(auth, corsHeaders);

    const { teacherData, baseUrl, inviteLink } = await req.json();

    if (!teacherData || !teacherData.email || !teacherData.full_name) {
      return new Response(
        JSON.stringify({ error: 'Missing required teacher data' }),
        { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
      );
    }

    if (!inviteLink) {
      return new Response(
        JSON.stringify({ error: 'Missing invite link' }),
        { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
      );
    }

    const appUrl = baseUrl || Deno.env.get('APP_URL') || 'https://tftmadrasah.nz';
    const emailHTML = generateEmailHTML(teacherData, appUrl, inviteLink);

    const result = await sendEmail({
      to: teacherData.email,
      subject: 'Your teacher account: set your password',
      html: emailHTML,
    });

    if (!result.success) {
      throw new Error(result.error || 'Failed to send email');
    }

    console.log('✅ Teacher welcome email sent to:', teacherData.email);

    return new Response(
      JSON.stringify({ success: true, message: 'Welcome email sent' }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          ...corsHeaders
        },
      }
    );
  } catch (error) {
    console.error('Error in send-teacher-welcome-email:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json',
          ...corsHeaders
        },
      }
    );
  }
});
