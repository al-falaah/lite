import { Heart } from 'lucide-react';
import { DONATION_LINK } from '../../utils/donation';
import DonationFeeNote from '../common/DonationFeeNote';

// Shown above the footer on every tools page (ToolsLayout).
export default function SupportCard() {
  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
      <div className="rounded-xl border border-wine-100 bg-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
        <div className="flex-1">
          <p className="font-arabic text-lg text-wine-800 mb-1" dir="rtl" lang="ar">ساهم في استمرار هذه الأدوات</p>
          <p className="text-sm text-gray-600">
            These tools are free and have no ads. If they help you, support The FastTrack Madrasah so we can keep
            them online, pay for the data and servers, and build more. A sadaqah jāriyah for everyone who benefits.
          </p>
          <DonationFeeNote className="mt-2" />
        </div>
        <a
          href={DONATION_LINK}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 inline-flex items-center justify-center gap-2 rounded-lg bg-wine-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-wine-700 shadow-sm"
        >
          <Heart className="h-4 w-4" />
          Support us
        </a>
      </div>
    </section>
  );
}
