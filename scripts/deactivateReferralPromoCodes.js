// One-off for referral program v2: switch off every active promotion code on
// the old REFERRAL_25_OFF coupon (100-use limit), and any code on the new
// REFERRAL_25_FIRST coupon that does not belong to an active referral_members row. The old codes were made for every student with a
// 10-use cap; from v2 a code is created (uncapped, first-time customers only)
// when the student joins from the portal.
//
// Dry run by default. Add --apply to make changes.
//   STRIPE_SECRET_KEY=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
//   node scripts/deactivateReferralPromoCodes.js [--apply]

import Stripe from 'stripe';
import { adminClient } from './_lib/supabase.js';

const OLD_COUPON = 'REFERRAL_25_OFF';
const COUPON = 'REFERRAL_25_FIRST';
const apply = process.argv.includes('--apply');

if (!process.env.STRIPE_SECRET_KEY) {
  console.error('Set STRIPE_SECRET_KEY.');
  process.exit(1);
}
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const supabase = adminClient();

async function run() {
  const { data: members, error } = await supabase
    .from('referral_members')
    .select('status, students(referral_code)')
    .eq('status', 'active');
  if (error) throw error;
  const keep = new Set(members.map((m) => m.students?.referral_code?.toUpperCase()).filter(Boolean));

  let checked = 0;
  let off = 0;
  for (const coupon of [OLD_COUPON, COUPON]) for await (const pc of stripe.promotionCodes.list({ coupon, active: true, limit: 100 })) {
    checked++;
    const uncapped = pc.max_redemptions == null && pc.restrictions?.first_time_transaction === true;
    if (coupon === COUPON && keep.has(pc.code.toUpperCase()) && uncapped) continue;
    off++;
    console.log(`${apply ? 'Deactivating' : 'Would deactivate'} ${pc.code} (${pc.id}, used ${pc.times_redeemed}/${pc.max_redemptions ?? '∞'})`);
    if (apply) await stripe.promotionCodes.update(pc.id, { active: false });
  }
  console.log(`${checked} active codes checked, ${off} ${apply ? 'deactivated' : 'to deactivate'}.`);
  if (!apply) console.log('Dry run. Re-run with --apply to make changes.');
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
