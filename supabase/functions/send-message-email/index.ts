// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
// Edge Function: Send Message Email (Teacher <-> Student Communication)
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { sendEmail } from '../_shared/email.ts';
import { a, esc, p, panel, renderEmail } from '../_shared/layout.ts';
import { getProgram } from '../_shared/programs.ts';
import { adminClient, authorize, deny } from '../_shared/auth.ts';

const CORS = { 'Access-Control-Allow-Origin': '*' };

// Students may write to their own teachers, teachers to their own students.
// The sender is taken from the signed-in account, never from the request.
async function resolveSender(userId: string, recipientType: string, recipientEmail: string) {
  const db = adminClient();
  const email = String(recipientEmail).trim().toLowerCase();
  if (recipientType === 'teacher') {
    const { data: me } = await db.from('students').select('id, full_name, email').eq('auth_user_id', userId).maybeSingle();
    if (!me) return null;
    const { data: rows } = await db.from('teacher_student_assignments')
      .select('teachers(full_name, email)').eq('student_id', me.id).eq('status', 'assigned');
    const to = (rows || []).map((r) => r.teachers).find((t) => t?.email?.toLowerCase() === email);
    return to ? { senderName: me.full_name, senderEmail: me.email, recipientName: to.full_name, recipientEmail: to.email } : null;
  }
  const { data: me } = await db.from('teachers').select('id, full_name, email').eq('auth_user_id', userId).maybeSingle();
  if (!me) return null;
  const { data: rows } = await db.from('teacher_student_assignments')
    .select('students(full_name, email)').eq('teacher_id', me.id).eq('status', 'assigned');
  const to = (rows || []).map((r) => r.students).find((st) => st?.email?.toLowerCase() === email);
  return to ? { senderName: me.full_name, senderEmail: me.email, recipientName: to.full_name, recipientEmail: to.email } : null;
}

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
    const auth = await authorize(req, { user: true });
    if (!auth.ok) return deny(auth, CORS);

    const { messageData, recipientType } = await req.json();

    if (!messageData || !messageData.recipientEmail || !messageData.senderName || !messageData.message) {
      return new Response(
        JSON.stringify({ error: 'Missing required message data' }),
        { status: 400, headers: { ...CORS, 'Content-Type': 'application/json' } }
      );
    }

    if (!recipientType || !['teacher', 'student'].includes(recipientType)) {
      return new Response(
        JSON.stringify({ error: 'Invalid recipient type' }),
        { status: 400, headers: { ...CORS, 'Content-Type': 'application/json' } }
      );
    }

    if (String(messageData.message).length > 5000) {
      return new Response(JSON.stringify({ error: 'The message is too long' }), { status: 400, headers: { ...CORS, 'Content-Type': 'application/json' } });
    }
    const people = await resolveSender(auth.caller.id, recipientType, messageData.recipientEmail);
    if (!people) {
      return new Response(JSON.stringify({ error: 'You can only message your own teacher or students' }), { status: 403, headers: { ...CORS, 'Content-Type': 'application/json' } });
    }
    Object.assign(messageData, people);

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
