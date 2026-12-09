// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { authorize, deny } from '../_shared/auth.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { sendEmail } from '../_shared/email.ts';
import { EMAIL_STYLES, getHeaderHTML, getFooterHTML } from '../_shared/email-template.ts';
import { isAdult } from '../_shared/referral.ts';
import { renderEmail, esc, p, signoff } from '../_shared/layout.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function substituteVariables(text: string, student: any): string {
  return text
    .replace(/\{\{full_name\}\}/g, student.full_name || '')
    .replace(/\{\{referral_code\}\}/g, student.referral_code || '');
}

// Resolve templating placeholders in marketing templates (__EMAIL_STYLES__,
// __HEADER__('title', 'subtitle'), __FOOTER__).
function resolveTemplate(body: string): string {
  let out = body.replace(/__EMAIL_STYLES__/g, EMAIL_STYLES);
  out = out.replace(/__HEADER__\(\s*'([^']*)'\s*,\s*'([^']*)'\s*\)/g, (_, title, subtitle) => getHeaderHTML(title, subtitle));
  out = out.replace(/__HEADER__\(\s*'([^']*)'\s*\)/g, (_, title) => getHeaderHTML(title));
  out = out.replace(/__FOOTER__/g, getFooterHTML());
  return out;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const auth = await authorize(req, { staff: true });
    if (!auth.ok) return deny(auth, corsHeaders);

    const { studentIds, subject, message, isHtml = false, adultsOnly = false } = await req.json();

    if (!studentIds || !Array.isArray(studentIds) || studentIds.length === 0) {
      return new Response(
        JSON.stringify({ error: 'Student IDs are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!subject || !message) {
      return new Response(
        JSON.stringify({ error: 'Subject and message are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    let { data: students, error } = await supabase
      .from('students')
      .select('id, email, full_name, referral_code, date_of_birth')
      .in('id', studentIds);

    if (error) {
      console.error('Error fetching students:', error);
      return new Response(
        JSON.stringify({ error: 'Failed to fetch student emails' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Referral emails go only to students aged 18 and over.
    let skippedUnder18 = 0;
    if (adultsOnly && students) {
      const before = students.length;
      students = students.filter((st) => isAdult(st.date_of_birth));
      skippedUnder18 = before - students.length;
    }

    if (!students || students.length === 0) {
      return new Response(
        JSON.stringify({ error: 'No students found with provided IDs' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const getEmailHtml = (student: any) => {
      const personalisedSubject = substituteVariables(subject, student);

      if (isHtml) {
        // Legacy: a full HTML document using the old __HEADER__/__FOOTER__ placeholders.
        if (/<html[\s>]/i.test(message)) {
          return substituteVariables(resolveTemplate(message), student);
        }
        // Template body: wrap in the shared layout.
        return renderEmail({ heading: esc(personalisedSubject), body: substituteVariables(message, student) });
      }

      // Plain-text message: escape, keep line breaks, add greeting and sign-off.
      const text = esc(substituteVariables(message, student));
      return renderEmail({
        heading: esc(personalisedSubject),
        body: [
          p(`As-salāmu ʿalaykum ${esc(student.full_name)},`),
          `<div style="margin:0 0 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#374151;white-space:pre-wrap;">${text}</div>`,
          signoff(),
        ].join(''),
      });
    };

    // Sequential send with 100ms delay to stay under Resend's 10/sec rate limit.
    // Previous Promise.all would 429 above ~10 recipients.
    const results: any[] = [];
    console.log(`Sending to ${students.length} students (sequential, 100ms spacing)...`);
    for (let i = 0; i < students.length; i++) {
      const student = students[i];
      const personalisedSubject = substituteVariables(subject, student);
      try {
        const result = await sendEmail({
          to: student.email,
          subject: personalisedSubject,
          html: getEmailHtml(student),
        });
        results.push({
          email: student.email,
          name: student.full_name,
          success: result.success,
          error: result.error,
        });
        if (result.success) {
          console.log(`✅ ${i + 1}/${students.length} → ${student.email}`);
        } else {
          console.error(`❌ ${i + 1}/${students.length} → ${student.email}: ${result.error}`);
        }
      } catch (err: any) {
        console.error(`❌ ${i + 1}/${students.length} → ${student.email}:`, err.message);
        results.push({ email: student.email, name: student.full_name, success: false, error: err.message });
      }
      if (i < students.length - 1) {
        await delay(100);
      }
    }

    const successCount = results.filter((r) => r.success).length;
    const failureCount = results.filter((r) => !r.success).length;

    console.log(`Done: ${successCount} successful, ${failureCount} failed`);

    return new Response(
      JSON.stringify({
        success: true,
        sent: successCount,
        skippedUnder18,
        failed: failureCount,
        results: results,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in send-student-email function:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
