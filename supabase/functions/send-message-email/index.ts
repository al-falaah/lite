// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
// Edge Function: Send Message Email (Teacher <-> Student Communication)
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { sendEmail } from '../_shared/email.ts';
import { a, esc, p, panel, renderEmail } from '../_shared/layout.ts';
import { getProgram } from '../_shared/programs.ts';

function generateEmailHTML(messageData: any, recipientType: string): string {
  const { senderName, senderEmail, recipientName, message, program } = messageData;
  const programConfig = getProgram(program);
  const programName = programConfig ? `${programConfig.name} (${programConfig.shortName})` : program;
  const senderRole = recipientType === 'teacher' ? 'Student' : 'Teacher';

  const body = [
    p(`As-salāmu ʿalaykum ${esc(recipientName)},`),
    p(`New message from your ${senderRole.toLowerCase()}, <strong>${esc(senderName)}</strong>${programName ? ` (${esc(programName)})` : ''}.`),
    panel(`<span style="white-space:pre-wrap;">${esc(message)}</span>`),
    p(`Reply by emailing ${a(esc(senderEmail), `mailto:${senderEmail}`)}.`),
  ].join('');
  return renderEmail({
    preheader: `Message from ${senderName}`,
    heading: `Message from ${esc(senderName)}`,
    body,
    footerNote: 'Sent through the madrasah portal.',
  });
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
    const { messageData, recipientType } = await req.json();

    if (!messageData || !messageData.recipientEmail || !messageData.senderName || !messageData.message) {
      return new Response(
        JSON.stringify({ error: 'Missing required message data' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (!recipientType || !['teacher', 'student'].includes(recipientType)) {
      return new Response(
        JSON.stringify({ error: 'Invalid recipient type' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const emailHTML = generateEmailHTML(messageData, recipientType);

    const result = await sendEmail({
      to: messageData.recipientEmail,
      subject: `Message from ${messageData.senderName} | The FastTrack Madrasah`,
      html: emailHTML,
      replyTo: messageData.senderEmail,
    });

    if (!result.success) {
      throw new Error(result.error || 'Failed to send email');
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Message sent successfully' }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  } catch (error) {
    console.error('Error in send-message-email:', error);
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
