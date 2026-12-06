// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
// Edge Function: Send Application Confirmation Email
// Triggered when a new application is submitted

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { sendEmail } from '../_shared/email.ts';
import { a, details, esc, h, list, p, renderEmail, signoff } from '../_shared/layout.ts';
import { getProgram } from '../_shared/programs.ts';

function generateEmailHTML(applicantData: any): string {
  const { full_name, email, program } = applicantData;

  const programConfig = getProgram(program);
  const programName = programConfig ? `${programConfig.name} (${programConfig.shortName})` : program;
  const programDuration = programConfig
    ? (programConfig.duration.months < 12
        ? `${programConfig.duration.months} months`
        : `${programConfig.duration.years} year${programConfig.duration.years > 1 ? 's' : ''}`)
    : 'TBC';

  const body = [
    p(`As-salāmu ʿalaykum ${esc(full_name)},`),
    p('We have received your application. Jazākumullāhu khayran for applying.'),
    details([
      ['Name', esc(full_name)],
      ['Email', esc(email)],
      ['Program', esc(programName)],
      ['Length', esc(programDuration)],
    ]),
    h('Next steps'),
    list([
      'Admissions reviews your application.',
      'If approved, you receive an email with a payment link.',
      'After payment, you are enrolled and your classes are scheduled.',
    ], true),
    p(`Questions: ${a('admin@tftmadrasah.nz', 'mailto:admin@tftmadrasah.nz')}`),
    signoff(),
  ].join('');

  return renderEmail({ preheader: `Application received for ${programName}.`, heading: 'Application received', body });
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
    const { applicantData } = await req.json();

    if (!applicantData || !applicantData.email || !applicantData.full_name) {
      return new Response(
        JSON.stringify({ error: 'Missing required applicant data' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const emailHTML = generateEmailHTML(applicantData);

    const result = await sendEmail({
      to: applicantData.email,
      subject: 'Application received | The FastTrack Madrasah',
      html: emailHTML,
    });

    if (!result.success) {
      throw new Error(result.error || 'Failed to send email');
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Confirmation email sent' }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  } catch (error) {
    console.error('Error in send-application-confirmation:', error);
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
