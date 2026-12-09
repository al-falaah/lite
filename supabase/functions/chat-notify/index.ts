// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
// Chat: email people who have had an unread message for 15 minutes.
// Run by pg_cron every 5 minutes. It only sends what
// claim_chat_notifications() hands it (each unread batch once, at most once an
// hour per conversation), so it needs no caller key. The email is a link, never
// the message text.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { sendEmail } from '../_shared/email.ts';
import { SITE, button, esc, p, renderEmail, signoff } from '../_shared/layout.ts';
import { adminClient } from '../_shared/auth.ts';

serve(async () => {
  const db = adminClient();
  const { data, error } = await db.rpc('claim_chat_notifications');
  if (error) {
    console.error('claim_chat_notifications failed:', error);
    return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  }

  // Send in parallel; a failed send is handed back so the next run retries it.
  const results = await Promise.all((data || []).filter((n) => n.to_email).map(async (n) => {
    const link = n.recipient === 'teacher' ? `${SITE}/teacher?tab=messages` : `${SITE}/student?tab=messages`;
    const html = renderEmail({
      preheader: `New message from ${n.from_name}`,
      heading: 'New message',
      body: [
        p(`As-salāmu ʿalaykum ${esc(n.to_name)},`),
        p(`You have a new message from <strong>${esc(n.from_name)}</strong>.`),
        button('Open the chat', link),
        signoff(),
      ].join(''),
      footerNote: 'You get one email when a message has been unread for 15 minutes.',
    });
    let r;
    try {
      r = await sendEmail({ to: n.to_email, subject: `New message from ${n.from_name}`, html });
    } catch (e) {
      r = { success: false, error: String(e) };
    }
    if (r.success) return true;
    console.error('chat-notify email failed:', r.error);
    const { error: e2 } = await db.rpc('unclaim_chat_notification', { p_student: n.student_id, p_teacher: n.teacher_id, p_recipient: n.recipient });
    if (e2) console.error('unclaim failed:', e2);
    return false;
  }));
  const sent = results.filter(Boolean).length;
  const failed = results.length - sent;
  return new Response(JSON.stringify({ sent, failed }), { headers: { 'Content-Type': 'application/json' } });
});
