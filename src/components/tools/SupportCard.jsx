import { Heart } from 'lucide-react';
import DonateLink from '../common/DonateLink';

// Shown above the footer on every tools page (ToolsLayout).
export default function SupportCard() {
  return (
    <section className="hidden sm:block max-w-3xl mx-auto px-4 sm:px-6 py-10">
      <div className="rounded-xl border border-gray-200 bg-white px-5 py-5 sm:px-6 flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-semibold text-gray-900">Support these tools</h2>
          <p className="mt-0.5 text-sm text-gray-500">Free, with no adverts. Donations cover the servers and new tools.</p>
        </div>
        <DonateLink className="shrink-0 inline-flex items-center justify-center gap-2 rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-800 transition-colors">
          <Heart className="h-4 w-4" />
          Donate
        </DonateLink>
      </div>
    </section>
  );
}
