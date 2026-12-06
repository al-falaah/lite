import { Helmet } from 'react-helmet-async';
import { REFERRAL_TERMS, REFERRAL_TERMS_SUMMARY, REFERRAL_TERMS_VERSION } from '../content/referralTerms';

export default function ReferralTerms() {
  const updated = new Date(REFERRAL_TERMS_VERSION).toLocaleDateString('en-NZ', { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <>
      <Helmet><title>Referral program terms | The FastTrack Madrasah</title></Helmet>

      <header className="border-b border-gray-200">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-gray-900">Referral program terms</h1>
          <p className="mt-3 text-gray-600">Version {REFERRAL_TERMS_VERSION} · updated {updated}</p>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">In short</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-gray-700">
            {REFERRAL_TERMS_SUMMARY.map((s) => <li key={s}>{s}</li>)}
          </ul>
        </section>

        <div className="mt-10 space-y-8">
          {REFERRAL_TERMS.map(([heading, paras]) => (
            <section key={heading}>
              <h2 className="text-lg font-semibold text-gray-900">{heading}</h2>
              <ul className="mt-3 space-y-3 text-gray-700 leading-relaxed">
                {paras.map((t) => <li key={t}>{t}</li>)}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
