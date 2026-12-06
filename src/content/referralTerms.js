// Referral program terms. DRAFT: have these reviewed before launch.
// When the wording changes in a way members must agree to again, bump
// REFERRAL_TERMS_VERSION here AND TERMS_VERSION in
// supabase/functions/_shared/referral.ts.

export const REFERRAL_TERMS_VERSION = '2026-12-07';

export const REFERRAL_REWARD = { perReferrals: 3, amount: 50, currency: 'NZD', discount: '25%', holdDays: 30 };

// Short version shown beside the tick box.
export const REFERRAL_TERMS_SUMMARY = [
  'Your code gives a new student 25% off their first payment.',
  'For every 3 new students who enrol with your code, we pay you $50 NZD by bank transfer.',
  'A referral counts 30 days after the new student’s first payment, if that payment has not been refunded, disputed or charged back.',
  'Do not use your code for yourself, a second account or your household, and do not post it on coupon sites, in paid ads or as spam.',
  'We can remove you from the program for breaking these terms. Payouts linked to a breach are not paid.',
];

// Full terms: [heading, [paragraphs]]
export const REFERRAL_TERMS = [
  ['1. Who can join', [
    'The referral program is open to students of The FastTrack Madrasah ("the madrasah", "we") with an active enrolment. For a student under 18, a parent or guardian must join on their behalf and the payout is made to the parent or guardian.',
    'You join by accepting these terms in the student portal and giving the bank account we should pay. Your referral code works only while you are an active member.',
    'Staff, teachers and contractors of the madrasah cannot earn payouts.',
  ]],
  ['2. The discount', [
    'A person who uses your code at checkout gets 25% off their first payment. For a monthly program this is the first month only; for a program paid in full it is the full fee.',
    'The code only works for someone who has never paid the madrasah before. It cannot be combined with another code, and cannot be applied after payment.',
    'There is no limit on how many new students can use your code.',
  ]],
  ['3. What counts as a referral', [
    'A referral is a new student who enrols and pays using your code. Existing students, past students, re-enrolments and renewals do not count.',
    'A referral qualifies 30 days after the new student’s first payment, provided that payment has not been refunded, disputed or charged back. Until then it shows as pending in your portal.',
    'If a qualifying payment is later refunded, disputed or charged back, we remove that referral from your count. If a payout for it has already been sent, we deduct it from your next payout.',
    'Our records decide whether a referral counts. A code must be entered at checkout; we cannot add a referral afterwards.',
  ]],
  ['4. Payouts', [
    'For every 3 qualifying referrals, we pay you $50 NZD. Your portal shows referrals pending, payouts owed and payouts sent.',
    'Payouts are made by bank transfer to a New Zealand bank account in your name (or your parent or guardian’s name) within 30 days of becoming owed. We do not pay in cash, credit or fee discounts.',
    'You are responsible for giving correct bank details. We are not responsible for a payment sent to the account you gave us. If the details are wrong, we will hold the payout until you correct them.',
    'You are responsible for any tax on payouts you receive.',
  ]],
  ['5. Sharing your code', [
    'You may share your code with friends, family, your community and on your own social media.',
    'Do not use your code for yourself, a second account, or a person in your household.',
    'Do not create accounts, or ask someone to enrol, only to earn a payout.',
    'Do not post your code on coupon, voucher or deal websites, in paid advertising (including search ads that use the madrasah’s name), or send it as unsolicited bulk messages.',
    'Do not describe the madrasah, its programs, teachers or prices inaccurately, or present yourself as speaking for the madrasah.',
    'Do not offer the person you refer cash or other rewards for using your code.',
  ]],
  ['6. Removal', [
    'We may remove you from the program if you break these terms, give false details, or a referral involves a refund, dispute or chargeback that we believe was deliberate. We will email you the reason.',
    'When you are removed, your code stops working. Payouts linked to a breach are not paid. Payouts owed for genuine referrals made before removal are still paid, unless the removal was for fraud.',
    'Removal from the referral program does not affect your enrolment.',
    'If you think a removal is a mistake, reply to the removal email within 14 days and we will review it.',
  ]],
  ['7. Your details', [
    'We use your bank details only to pay referral payouts. Only the director can see them. We delete them when you leave or are removed and all payouts owed to you have been sent.',
    'People you refer will not see your details, and you will see only their first name and program.',
    'To leave the program, email admin@tftmadrasah.nz. Payouts already owed will still be sent.',
  ]],
  ['8. Changes and ending the program', [
    'We may change these terms or end the program. We will give members at least 30 days’ notice by email. Referrals made before the change or end are handled under the terms that applied when they were made.',
    'If a change needs your agreement, we will ask you to accept the new terms in the portal.',
  ]],
  ['9. General', [
    'The discount and payouts are offered at the madrasah’s discretion and do not form part of any enrolment agreement.',
    'These terms are governed by the laws of New Zealand.',
    'Questions: admin@tftmadrasah.nz.',
  ]],
];

// Director removal reasons. Keys match REMOVAL_REASONS in
// supabase/functions/_shared/referral.ts, which holds the email wording.
export const REMOVAL_REASON_OPTIONS = [
  { key: 'self_referral', label: 'Self-referral, second account or household' },
  { key: 'public_posting', label: 'Coupon sites, paid ads or spam' },
  { key: 'misrepresentation', label: 'Misrepresenting the madrasah or prices' },
  { key: 'chargeback', label: 'Disputed or charged-back payment' },
  { key: 'false_details', label: 'False or someone else’s details' },
  { key: 'breach', label: 'Other breach of the terms' },
  { key: 'other', label: 'Other (note required)' },
];
