// Stripe's card fee for New Zealand cards: 2.7% + 30c per payment.
// Keep in step with supabase/functions/create-stripe-checkout/index.ts.
export const STRIPE_PERCENT = 0.027;
export const STRIPE_FIXED_CENTS = 30;

// The amount to add to `priceCents` so that, after Stripe's fee, the madrasah
// still receives `priceCents`: (price + 30c) / (1 - 2.7%), less the price.
export function feeToCoverCents(priceCents) {
  const gross = Math.ceil((priceCents + STRIPE_FIXED_CENTS) / (1 - STRIPE_PERCENT));
  return gross - priceCents;
}

export function dollars(cents) {
  return (cents / 100).toFixed(2);
}
