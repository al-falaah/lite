// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
// Edge Function: Send Payment Instructions Email
// Triggered when application is approved

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { authorize, deny } from '../_shared/auth.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { sendEmail } from '../_shared/email.ts';
import { a, button, esc, h, list, p, renderEmail, signoff } from '../_shared/layout.ts';
import { getProgram } from '../_shared/programs.ts';

// The price the applicant will be charged: the live program_pricing row (the same
// source create-stripe-checkout uses), else the static config.
async function oneTimePrice(program: string): Promise<number> {
  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const { data } = await supabase.from('program_pricing').select('current_price').eq('program_id', program).single();
    if (data?.current_price != null) return Number(data.current_price);
  } catch (e) {
    console.warn('Live pricing lookup failed, using static config:', e);
  }
  return getProgram(program)?.pricing.oneTime || 0;
}

function generateEmailHTML(applicantData: any, appUrl: string, price: number, reminder = false): string {
  const { full_name, email, program } = applicantData;

  const programConfig = getProgram(program);
  const programName = programConfig ? `${programConfig.name} (${programConfig.shortName})` : program;
  const isOneTimePayment = programConfig?.pricing.type === 'one-time';
  const payUrl = `${appUrl}/payment?email=${encodeURIComponent(email)}&program=${program}`;

  const body = [
    p(`As-salāmu ʿalaykum ${esc(full_name)},`),
    reminder
      ? p(`This is a reminder that your application for <strong>${esc(programName)}</strong> was approved, but payment has not been made yet. Complete payment to keep your place. If we do not hear from you, the application will be closed and you would need to apply again.`)
      : p(`Your application for <strong>${esc(programName)}</strong> has been approved. Complete payment to enrol.`),
    button(isOneTimePayment ? `Pay $${price} NZD` : 'Choose a plan and pay', payUrl),
    p('Payment is through Stripe. You are enrolled as soon as it goes through.', { muted: true, small: true }),
    h('After payment'),
    list([
      'You receive a welcome email with your student ID and a link to set your password.',
      'Your classes are scheduled.',
    ]),
    p(`Questions about payment: ${a('admin@tftmadrasah.nz', 'mailto:admin@tftmadrasah.nz')}`),
    signoff(),
  ].join('');

  return reminder
    ? renderEmail({ preheader: 'Your place is waiting. Complete payment to enrol.', heading: 'Payment reminder', body })
    : renderEmail({ preheader: 'Your application is approved. Complete payment to enrol.', heading: 'Application approved', body });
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

    const { applicantData, appUrl, reminder = false, applicationId = null } = await req.json();

    console.log('Received payment instructions request:', {
      email: applicantData?.email,
      program: applicantData?.program,
      full_name: applicantData?.full_name
    });

    if (!applicantData || !applicantData.email || !applicantData.full_name) {
      return new Response(
        JSON.stringify({ error: 'Missing required applicant data' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const baseUrl = appUrl || Deno.env.get('APP_URL') || 'https://tftmadrasah.nz';
    console.log(`Generating payment link: ${baseUrl}/payment?email=${encodeURIComponent(applicantData.email)}&program=${applicantData.program}`);
    
    const emailHTML = generateEmailHTML(applicantData, baseUrl, await oneTimePrice(applicantData.program), reminder);

    const result = await sendEmail({
      to: applicantData.email,
      subject: reminder ? 'Reminder: complete your payment to enrol' : 'Application approved: complete your payment',
      html: emailHTML,
    });

    if (!result.success) {
      throw new Error(result.error || 'Failed to send email');
    }

    // Count reminders on the application, so the office can see when to close it.
    if (reminder && applicationId) {
      const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
      const { data: app } = await db.from('applications').select('payment_reminders').eq('id', applicationId).maybeSingle();
      if (app) {
        await db.from('applications')
          .update({ payment_reminders: (app.payment_reminders || 0) + 1, last_reminded_at: new Date().toISOString() })
          .eq('id', applicationId);
      }
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Payment instructions email sent' }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  } catch (error) {
    console.error('Error in send-payment-instructions:', error);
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
