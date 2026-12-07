// Referral program terms. DRAFT: have these reviewed before launch.
// When the wording changes in a way members must agree to again, bump
// REFERRAL_TERMS_VERSION here AND TERMS_VERSION in
// supabase/functions/_shared/referral.ts.

export const REFERRAL_TERMS_VERSION = '2026-12-07';

export const REFERRAL_REWARD = { perReferrals: 3, amount: 50, currency: 'NZD', discount: '25%', holdDays: 30 };

// Short version shown beside the tick box and at the top of the terms page.
export const REFERRAL_TERMS_SUMMARY = [
  'New students who use your code get 25% off their first payment.',
  'We pay you $50 NZD for every 3 new students who enrol with it.',
  'A referral counts 30 days after their payment, if it has not been refunded or charged back.',
  'There is no limit on how many people can use your code.',
  'Do not use it for yourself or a second account, and do not post it on coupon sites, in paid ads or as spam.',
];

// Full terms: [heading, [points]]
export const REFERRAL_TERMS = [
  ['1. Joining', [
    'Open to any student with an active enrolment. If you are under 18, a parent or guardian joins for you and receives the payouts.',
    'You join in the student portal by accepting these terms and giving a NZ bank account. Your code works only while you are a member.',
    'Madrasah staff and teachers cannot earn payouts.',
  ]],
  ['2. The discount', [
    '25% off the new student’s first payment. On a monthly plan, that is the first month only.',
    'Only for people who have never paid the madrasah before. One code per checkout.',
    'No limit on how many people can use your code.',
  ]],
  ['3. Referrals and payouts', [
    'A referral is a new student who pays with your code. Renewals and re-enrolments do not count.',
    'It counts 30 days after their first payment. If that payment is later refunded or charged back, it stops counting.',
    'For every 3 referrals that count, we pay you $50 NZD by bank transfer within 30 days. Your portal shows what is pending, owed and paid.',
    'We pay only the account you give us. You are responsible for correct details and for any tax.',
  ]],
  ['4. Sharing your code', [
    'Share it with anyone you know, in person or on your own social media.',
    'Do not use it for yourself or for a second account of yours.',
    'Do not post it on coupon or deal sites, in paid ads, or send it as spam.',
    'Do not misdescribe the madrasah or its prices, or claim to speak for us.',
  ]],
  ['5. Removal', [
    'If you break these terms, we can remove you from the program. We email you the reason and your code stops working.',
    'Payouts for genuine referrals are still paid, unless the removal is for fraud. Payouts linked to the breach are not paid.',
    'Your enrolment is not affected. To appeal, reply to the email within 14 days.',
  ]],
  ['6. Your details', [
    'Your bank details are kept confidential, used only to pay referral payouts, and not shared with anyone outside the madrasah. We delete them once you leave and have been paid.',
    'You see only the first name and program of the people you refer.',
    'To leave, email admin@tftmadrasah.nz.',
  ]],
  ['7. Changes', [
    'We may change or end the program with 30 days’ notice by email. Referrals already made are honoured.',
    'New Zealand law applies. Questions: admin@tftmadrasah.nz.',
  ]],
];

// Director removal reasons. Keys match REMOVAL_REASONS in
// supabase/functions/_shared/referral.ts, which holds the email wording.
export const REMOVAL_REASON_OPTIONS = [
  { key: 'self_referral', label: 'Self-referral or second account' },
  { key: 'public_posting', label: 'Coupon sites, paid ads or spam' },
  { key: 'misrepresentation', label: 'Misrepresenting the madrasah or prices' },
  { key: 'chargeback', label: 'Disputed or charged-back payment' },
  { key: 'false_details', label: 'False or someone else’s details' },
  { key: 'breach', label: 'Other breach of the terms' },
  { key: 'other', label: 'Other (note required)' },
];
