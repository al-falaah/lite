import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Heart, X, ExternalLink } from 'lucide-react';
import { DONATION_LINK } from '../../utils/donation';
import { feeToCoverCents, dollars, STRIPE_PERCENT, STRIPE_FIXED_CENTS } from '../../utils/stripeFees';

// Every "Donate / Support us" link on the site. Donations go through a Stripe
// Payment Link where the donor types the amount, so the card fee cannot be added
// for them; a short note asks them to round up, then sends them on to Stripe.
// The link keeps its href, so a middle-click / open-in-new-tab still works.

function DonateModal({ onClose }) {
  const closeBtn = useRef(null);
  const [amount, setAmount] = useState('');
  const cents = Math.round((parseFloat(amount) || 0) * 100);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtn.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const rate = `${(STRIPE_PERCENT * 100).toFixed(1)}% + ${STRIPE_FIXED_CENTS}c`;

  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center bg-[#2a1013]/50 sm:p-6"
      onMouseDown={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="donate-title"
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl ring-1 ring-black/5 overflow-hidden text-left"
      >
        <div className="flex items-start gap-3 px-6 pt-6">
          <span className="h-10 w-10 shrink-0 rounded-full bg-wine-50 text-wine-700 inline-flex items-center justify-center">
            <Heart className="h-5 w-5" />
          </span>
          <div className="flex-1 min-w-0">
            <h2 id="donate-title" className="text-lg font-semibold text-gray-900">Before you donate</h2>
            <p className="text-sm text-gray-500">The FastTrack Madrasah</p>
          </div>
          <button
            ref={closeBtn}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 -mt-1 h-9 w-9 rounded-full inline-flex items-center justify-center text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-wine-600/40 outline-none"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4 text-sm text-gray-700 leading-relaxed">
          <p>
            Donations are processed by Stripe, which deducts a fee of about {rate} from each gift. If you are able,
            please consider adding a little to your donation so that the full amount you intend reaches the madrasah.
          </p>
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-3.5">
            <label htmlFor="donate-amount" className="block text-xs font-medium text-gray-600 mb-1.5">
              Fee calculator: any amount is welcome
            </label>
            <div className="flex items-center gap-2">
              <span className="text-gray-500">I&apos;d like to give $</span>
              <input
                id="donate-amount"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
                placeholder="amount"
                className="w-28 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-base focus:outline-none focus:ring-2 focus:ring-wine-500 focus:border-wine-500"
              />
            </div>
            <p className="mt-2 text-sm text-gray-600 min-h-[1.5rem]" aria-live="polite">
              {cents > 0 ? (
                <>
                  Enter <b className="text-gray-900">${dollars(cents + feeToCoverCents(cents))}</b> on the next page and
                  the madrasah receives ${dollars(cents)}.
                </>
              ) : (
                'Type the amount you wish to give to see what to enter.'
              )}
            </p>
          </div>
          <p className="text-gray-600">Jazākumullāhu khayran for your support.</p>
        </div>

        <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end px-6 pb-6">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-sm font-medium text-gray-700 rounded-lg border border-gray-300 hover:bg-gray-50"
          >
            Cancel
          </button>
          <a
            href={DONATION_LINK}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white rounded-lg bg-wine-600 hover:bg-wine-700 shadow-sm"
          >
            Continue to donation
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default function DonateLink({ children, onClick, ...props }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <a
        href={DONATION_LINK}
        target="_blank"
        rel="noopener noreferrer"
        {...props}
        onClick={(e) => {
          onClick?.(e);
          // modifier-clicks open Stripe directly, as a normal link would
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
          e.preventDefault();
          setOpen(true);
        }}
      >
        {children}
      </a>
      {open && <DonateModal onClose={close} />}
    </>
  );
}
