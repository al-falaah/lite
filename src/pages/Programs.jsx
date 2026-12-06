import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ArrowRight, Check, Mail, Phone, MessageCircle } from 'lucide-react';
import { PROGRAMS, PROGRAM_IDS } from '../config/programs';
import usePricing from '../hooks/usePricing';
import SubsidizedPrice from '../components/common/SubsidizedPrice';

const qari = PROGRAMS[PROGRAM_IDS.QARI];
const tmp = PROGRAMS[PROGRAM_IDS.TAJWEED];
const easi = PROGRAMS[PROGRAM_IDS.ESSENTIALS];

// Plain-English summary of each track. Facts (texts, schedule, age) come from config.
const TRACKS = [
  {
    p: qari,
    level: 'Cannot read Arabic yet',
    summary: 'The Arabic alphabet, letter sounds and vowels, then fluent reading of the Qur’an. Suitable for adults and new Muslims.',
    learn: ['All Arabic letters and their forms', 'Correct pronunciation', 'Fluent reading of the Qur’an'],
    texts: [qari.primaryText],
    requires: 'Able to read English. No Arabic needed.',
  },
  {
    p: tmp,
    level: 'Can read, no tajwīd',
    summary: 'The rules of tajwīd from beginning to end, applied orally every week, with an introduction to ʿUlūm al-Qurʾān.',
    learn: ['Every tajwīd rule, with oral practice', 'Introduction to ʿUlūm al-Qurʾān'],
    texts: [tmp.primaryText],
    requires: 'Reads the Qur’an fluently but has not studied tajwīd.',
  },
  {
    p: easi,
    level: 'Want to understand the Arabic',
    summary: 'Naḥw, ṣarf and imlāʾ to an intermediate level, alongside ʿaqīdah, fiqh and ādāb.',
    learn: ['Grammar (naḥw), morphology (ṣarf), spelling (imlāʾ)', 'ʿAqīdah, fiqh and ādāb'],
    texts: easi.primaryTexts,
    requires: 'Reads Arabic with ḥarakāt fluently.',
  },
];

function Price({ id, pricing }) {
  if (id === PROGRAM_IDS.ESSENTIALS) {
    const e = pricing?.essentials;
    return (
      <>
        <SubsidizedPrice fullPrice={e?.full_monthly} price={e?.current_price_monthly ?? easi.pricing.monthly} suffix="/month" />
        <span className="block text-sm font-normal text-gray-500">or ${e?.current_price_annual ?? easi.pricing.annual}/year</span>
      </>
    );
  }
  const row = id === PROGRAM_IDS.QARI ? pricing?.qari : pricing?.tajweed;
  const base = PROGRAMS[id].pricing.oneTime;
  return (
    <>
      <SubsidizedPrice fullPrice={row?.full_price} price={row?.current_price ?? base} previousPrice={row?.previous_price} suffix=" NZD" />
      <span className="block text-sm font-normal text-gray-500">One-time</span>
    </>
  );
}

function Track({ t, step, pricing }) {
  const { p } = t;
  return (
    <article id={p.id} className="scroll-mt-24 rounded-xl border border-gray-200 bg-white">
      <div className="p-5 sm:p-8 grid gap-6 lg:grid-cols-[1fr_16rem]">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Track {step} · {t.level}</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">
            {p.name} <span className="text-gray-400 font-normal">({p.shortName})</span>
          </h2>
          <p className="mt-1 text-gray-500"><bdi dir="rtl" lang="ar" className="font-arabic">{p.arabicName}</bdi></p>
          <p className="mt-4 text-gray-700 leading-relaxed">{t.summary}</p>

          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            <div>
              <h3 className="text-sm font-semibold text-gray-900">You will learn</h3>
              <ul className="mt-2 space-y-1.5">
                {t.learn.map((l) => (
                  <li key={l} className="flex gap-2 text-sm text-gray-700"><Check className="h-4 w-4 mt-0.5 shrink-0 text-wine-700" />{l}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-gray-900">Texts</h3>
              <ul className="mt-2 space-y-1.5 text-sm text-gray-700">
                {t.texts.map((x) => (
                  <li key={x.transliteration}>
                    {x.transliteration} · <bdi dir="rtl" lang="ar" className="font-arabic text-gray-500">{x.arabic}</bdi>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <aside className="rounded-lg bg-gray-50 p-5 h-fit">
          <p className="text-2xl font-semibold text-gray-900"><Price id={p.id} pricing={pricing} /></p>
          <dl className="mt-4 space-y-3 text-sm">
            <div><dt className="text-gray-500">Length</dt><dd className="text-gray-900">{p.duration.display} ({p.duration.displayWeeks})</dd></div>
            <div>
              <dt className="text-gray-500">Each week</dt>
              <dd className="text-gray-900">{p.schedule.session1.duration.toLowerCase()} class + {p.schedule.session2.duration} follow-up</dd>
            </div>
            <div><dt className="text-gray-500">Entry</dt><dd className="text-gray-900">Age {p.prerequisites.age.replace(' years old', '')}. {t.requires}</dd></div>
          </dl>
          <Link to="/apply" className="mt-5 flex items-center justify-center gap-2 rounded-lg bg-wine-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-wine-800">
            Apply for {p.shortName} <ArrowRight className="h-4 w-4" />
          </Link>
        </aside>
      </div>
    </article>
  );
}

const Programs = () => {
  const { pricing } = usePricing();

  return (
    <>
      <Helmet>
        <title>Programs: QARI, Tajwīd and Arabic | The FastTrack Madrasah</title>
        <meta name="description" content="QARI: read the Qur’an from zero (1 year). TMP: tajwīd (6 months). EASI: Arabic and Islamic sciences (2 years). Live online classes from New Zealand." />
        <meta property="og:title" content="Programs | The FastTrack Madrasah" />
        <meta property="og:description" content="Three tracks, from the Arabic alphabet to classical texts." />
      </Helmet>

      <header className="border-b border-gray-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-gray-900">Programs</h1>
          <p className="mt-3 text-lg text-gray-600">Three tracks. Start at the one that matches your level.</p>

          <nav className="mt-8 grid gap-2 sm:grid-cols-3" aria-label="Tracks">
            {TRACKS.map((t, i) => (
              <a key={t.p.id} href={`#${t.p.id}`} className="group rounded-lg border border-gray-200 p-4 hover:border-gray-400">
                <p className="text-xs text-gray-500">{i + 1}. {t.level}</p>
                <p className="mt-1 font-semibold text-gray-900 flex items-center justify-between">
                  {t.p.shortName} <span className="text-sm font-normal text-gray-500">{t.p.duration.display}</span>
                </p>
              </a>
            ))}
          </nav>
        </div>
      </header>

      <section id="our-programs" className="bg-gray-50">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-6">
          {TRACKS.map((t, i) => <Track key={t.p.id} t={t} step={i + 1} pricing={pricing} />)}

          <div className="rounded-xl border border-gray-200 bg-white p-5 sm:p-8">
            <h2 className="text-lg font-semibold text-gray-900">Not sure which track?</h2>
            <p className="mt-1 text-gray-600">The admissions process confirms the right track. Or ask us.</p>
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <a href="mailto:salam@tftmadrasah.nz" className="inline-flex items-center gap-1.5 text-gray-900 hover:text-wine-700"><Mail className="h-4 w-4" />salam@tftmadrasah.nz</a>
              <a href="tel:+64272131486" className="inline-flex items-center gap-1.5 text-gray-900 hover:text-wine-700"><Phone className="h-4 w-4" />+64 27 213 1486</a>
              <a href="https://wa.me/64224653509" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-gray-900 hover:text-wine-700"><MessageCircle className="h-4 w-4" />WhatsApp</a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
};

export default Programs;
