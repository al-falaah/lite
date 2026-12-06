import { feeToCoverCents, dollars } from '../../utils/stripeFees';

// Optional tick box on the fee payment page: adds Stripe's card fee to the
// payment so the full course fee reaches the madrasah. Unticked by default.
export default function CoverFeeOption({ price, checked, onChange }) {
  const fee = feeToCoverCents(Math.round(price * 100));
  return (
    <label className="flex items-start gap-3 text-left rounded-lg border border-gray-200 bg-gray-50 p-4 mb-6 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 rounded border-gray-300 text-wine-600 focus:ring-wine-500"
      />
      <span className="text-sm text-gray-700 leading-relaxed">
        <span className="block font-semibold text-gray-900 mb-1">
          Add ${dollars(fee)} to cover the card processing fee
        </span>
        Stripe deducts a processing fee from every card payment, so the madrasah receives less than the course fee
        you pay. If you are able, please consider adding this amount so that the full fee reaches us. It is entirely
        optional and does not affect your enrolment.
        <span className="block mt-1">Jazākumullāhu khayran.</span>
      </span>
    </label>
  );
}
