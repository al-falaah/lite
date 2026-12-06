// Shown beside the main donation buttons. Donations go through a Stripe
// Payment Link where the donor enters the amount, so the fee cannot be added
// automatically; this asks the donor to round up instead.
export default function DonationFeeNote({ className = '' }) {
  return (
    <p className={`text-xs text-gray-500 leading-relaxed ${className}`}>
      Donations are processed by Stripe, which deducts a fee of about 2.7% + 30c from each gift. If you are able,
      please consider adding a little to your donation (for example, $51.70 instead of $50) so that the full amount
      you intend reaches the madrasah. Jazākumullāhu khayran for your support.
    </p>
  );
}
