// Marketing email templates used by the admin bulk-email modal.
//
// `body` is the inner HTML of the email only. The send-student-email edge
// function wraps it in the shared layout (logo, heading, footer) from
// supabase/functions/_shared/layout.ts, using the subject as the title.
// Styles are inline so they survive Gmail and Outlook.
//
// Variables replaced per recipient in send-student-email:
//   {{full_name}}      recipient's full name
//   {{referral_code}}  recipient's referral code

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const P = `margin:0 0 16px;font-family:${FONT};font-size:15px;line-height:1.6;color:#374151;`;
const H = `margin:28px 0 10px;font-family:${FONT};font-size:13px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#6b7280;`;
const UL = `margin:0 0 20px;padding-left:22px;font-family:${FONT};font-size:15px;line-height:1.6;color:#374151;`;
const CODE = 'font-family:SFMono-Regular,Menlo,Consolas,monospace;font-size:15px;font-weight:600;color:#111827;';
const LINK = 'color:#67262f;text-decoration:underline;';

const p = (html) => `<p style="${P}">${html}</p>`;
const h = (text) => `<p style="${H}">${text}</p>`;
const ul = (items) => `<ul style="${UL}">${items.map((i) => `<li style="margin:0 0 8px;">${i}</li>`).join('')}</ul>`;
const button = (label, url) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr><td bgcolor="#67262f" style="border-radius:8px;"><a href="${url}" target="_blank" style="display:inline-block;padding:12px 22px;font-family:${FONT};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">${label}</a></td></tr></table>`;
const signoff = `<p style="margin:28px 0 0;font-family:${FONT};font-size:15px;line-height:1.6;color:#374151;">Jazākumullāhu khayran,<br><span style="color:#111827;font-weight:600;">The FastTrack Madrasah</span></p>`;

export const MARKETING_TEMPLATES = [
  {
    key: 'referral_announcement',
    label: 'Referral program announcement',
    description: 'The $50 for 3 referrals program: join from the portal',
    subject: 'Our referral program',
    body: [
      p('As-salāmu ʿalaykum {{full_name}},'),
      p('Jazākumullāhu khayran for studying with The FastTrack Madrasah. If you know someone who would benefit, you can now refer them.'),
      h('How it works'),
      ul([
        'Join from the <strong>Refer</strong> tab in your student portal: accept the terms and give the bank account for payouts.',
        `Share your code (<span style="${CODE}">{{referral_code}}</span>). It works once you have joined.`,
        'A new student who uses it gets <strong>25% off their first payment</strong>.',
        'For every <strong>3</strong> new students who enrol with it, we pay you <strong>$50 NZD</strong> by bank transfer.',
        'A referral counts 30 days after the new student’s first payment. Your portal shows what is pending, owed and paid.',
      ]),
      button('Open the portal', 'https://www.tftmadrasah.nz/student'),
      p(`Full terms: <a href="https://www.tftmadrasah.nz/referral-terms" style="${LINK}">tftmadrasah.nz/referral-terms</a>`),
      p(`Questions: reply to this email or write to <a href="mailto:admin@tftmadrasah.nz" style="${LINK}">admin@tftmadrasah.nz</a>.`),
      signoff,
    ].join('\n'),
  },
  {
    key: 'cohort_launch',
    label: 'New cohort / program launch',
    description: 'Announce a program or cohort opening for enrolment',
    subject: '[Program] enrolment is open',
    body: [
      p('As-salāmu ʿalaykum {{full_name}},'),
      p('Enrolment for our next cohort is open.'),
      p('[Edit: program name, start date, schedule, price.]'),
      button('See programs', 'https://www.tftmadrasah.nz/programs'),
      p('Referral program members: new students who use your code get 25% off their first payment. Join from the Refer tab in your portal.'),
      p('Reply to this email with any questions.'),
      signoff,
    ].join('\n'),
  },
  {
    key: 'check_in',
    label: 'Student check-in',
    description: 'Mid-program check-in',
    subject: 'How are your classes going?',
    body: [
      p('As-salāmu ʿalaykum {{full_name}},'),
      p('We are checking in on your classes. If anything is unclear, or you have missed sessions and want to catch up, let us know.'),
      h('What helps'),
      ul([
        'Review your notes soon after each class.',
        'Do the drills in the student portal between sessions.',
        'Ask your teacher as soon as something is unclear.',
      ]),
      p('Reply to this email with feedback or questions.'),
      signoff,
    ].join('\n'),
  },
];

export function getTemplate(key) {
  return MARKETING_TEMPLATES.find((t) => t.key === key) || null;
}

// Preview only: approximates the frame added by renderEmail() in
// supabase/functions/_shared/layout.ts so admins see the real layout.
export function previewShell(heading, bodyHtml) {
  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<!DOCTYPE html><html><body style="margin:0;padding:24px 12px;background:#f3f4f6;">
<div style="max-width:560px;margin:0 auto;">
  <div style="background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:28px 28px 32px;">
    <img src="/email/logo.png" width="144" alt="The FastTrack Madrasah" style="display:block;margin:0 0 28px;">
    <h1 style="margin:0 0 20px;font-family:${FONT};font-size:22px;line-height:1.3;font-weight:600;color:#111827;">${esc(heading)}</h1>
    ${bodyHtml}
  </div>
  <p style="margin:20px 4px 0;font-family:${FONT};font-size:12px;color:#6b7280;">The FastTrack Madrasah · New Zealand · salam@tftmadrasah.nz · tftmadrasah.nz</p>
</div></body></html>`;
}
