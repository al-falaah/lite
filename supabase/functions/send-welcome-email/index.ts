// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
// Edge Function: Send Welcome Email
// Triggered when student completes enrollment

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { authorize, deny } from '../_shared/auth.ts';
import { sendEmail } from '../_shared/email.ts';
import { a, button, code, details, esc, h, list, p, renderEmail, signoff } from '../_shared/layout.ts';
import { isAdult } from '../_shared/referral.ts';
import { getProgram } from '../_shared/programs.ts';

function generateEmailHTML(studentData: any, baseUrl: string, inviteLink: string): string {
  const { full_name, email, student_id, program, date_of_birth } = studentData;

  const programConfig = getProgram(program);
  const programName = programConfig ? `${programConfig.name} (${programConfig.shortName})` : program;
  const programDuration = programConfig
    ? (programConfig.duration.months < 12
        ? `${programConfig.duration.months} months`
        : `${programConfig.duration.years} year${programConfig.duration.years > 1 ? 's' : ''}`)
    : 'TBC';

  const body = [
    p(`As-salāmu ʿalaykum ${esc(full_name)},`),
    p('Your enrolment is complete. Set a password to open your student portal. The link expires in 24 hours.'),
    button('Set your password', inviteLink),
    details([
      ['Student ID', code(esc(student_id))],
      ['Program', esc(programName)],
      ['Length', esc(programDuration)],
      ['Sign-in email', esc(email)],
    ]),
    h('In the portal'),
    list([
      'Your class times and meeting links',
      'Lessons, drills and progress',
      'Enrolment details and payment history',
    ]),
    !isAdult(date_of_birth) ? '' : h('Referral program') + p('Join from the Refer tab in your portal. New students who use your code get 25% off their first payment, and we pay you $50 NZD for every 3 who enrol.'),
    p(`Questions: ${a('admin@tftmadrasah.nz', 'mailto:admin@tftmadrasah.nz')}`),
    signoff(),
  ].join('');

  return renderEmail({ preheader: 'Set your password to open the student portal.', heading: 'Welcome to the madrasah', body });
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
    const auth = await authorize(req, { staff: true, service: true });
    if (!auth.ok) return deny(auth, { 'Access-Control-Allow-Origin': '*' });

    const { studentData, baseUrl, inviteLink } = await req.json();

    if (!studentData || !studentData.email || !studentData.full_name) {
      return new Response(
        JSON.stringify({ error: 'Missing required student data' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (!inviteLink) {
      return new Response(
        JSON.stringify({ error: 'Missing invite link' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const appUrl = baseUrl || Deno.env.get('APP_URL') || 'https://tftmadrasah.nz';
    const emailHTML = generateEmailHTML(studentData, appUrl, inviteLink);

    const result = await sendEmail({
      to: studentData.email,
      subject: 'Welcome to The FastTrack Madrasah: set your password',
      html: emailHTML,
    });

    if (!result.success) {
      throw new Error(result.error || 'Failed to send email');
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Welcome email sent' }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  } catch (error) {
    console.error('Error in send-welcome-email:', error);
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
