// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
// Edge Function: Send Invite Email
// Triggered when admin approves application and sends invite

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { authorize, deny } from '../_shared/auth.ts';
import { sendEmail } from '../_shared/email.ts';
import { a, button, esc, p, renderEmail, signoff } from '../_shared/layout.ts';
import { getProgram } from '../_shared/programs.ts';

function generateEmailHTML(applicantData: any, signupUrl: string): string {
  const { full_name, program } = applicantData;
  const programConfig = getProgram(program);
  const programName = programConfig ? `${programConfig.name} (${programConfig.shortName})` : program;

  const body = [
    p(`As-salāmu ʿalaykum ${esc(full_name)},`),
    p(`Your application for <strong>${esc(programName)}</strong> has been approved. Create your account to complete enrolment. The link expires in 7 days.`),
    button('Create your account', signupUrl),
    p(`If the button does not work, open this link:<br>${a(esc(signupUrl), signupUrl)}`, { small: true, muted: true }),
    p(`Questions: ${a('admin@tftmadrasah.nz', 'mailto:admin@tftmadrasah.nz')}`),
    signoff(),
  ].join('');
  return renderEmail({ preheader: 'Your application is approved. Create your account to enrol.', heading: 'Application approved', body });
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    });
  }

  try {
    const auth = await authorize(req, { staff: true });
    if (!auth.ok) return deny(auth, { 'Access-Control-Allow-Origin': '*' });

    const { applicantData, inviteToken, baseUrl } = await req.json();

    if (!applicantData || !applicantData.email || !inviteToken) {
      return new Response(
        JSON.stringify({ error: 'Missing required data' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const appUrl = baseUrl || Deno.env.get('APP_URL') || 'http://localhost:5173';
    const signupUrl = `${appUrl}/signup?token=${inviteToken}`;

    const emailHTML = generateEmailHTML(applicantData, signupUrl);

    const result = await sendEmail({
      to: applicantData.email,
      subject: 'Application approved | The FastTrack Madrasah',
      html: emailHTML,
    });

    if (!result.success) {
      throw new Error(result.error || 'Failed to send email');
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Invite email sent', signupUrl }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  } catch (error) {
    console.error('Error in send-invite-email:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  }
});
