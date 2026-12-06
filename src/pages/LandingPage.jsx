import { Helmet } from 'react-helmet-async';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Mic, Repeat, GraduationCap, BookOpen, Mail, Phone, MessageCircle } from 'lucide-react';
import { storage } from '../services/supabase';
import { PROGRAMS, PROGRAM_IDS } from '../config/programs';

const PROGRAM_CARDS = [
  { id: PROGRAM_IDS.QARI, anchor: 'qari', who: 'Never read Arabic', what: 'Read the Qur’an from the first letter.' },
  { id: PROGRAM_IDS.TAJWEED, anchor: 'tajweed', who: 'Can read, no tajwīd', what: 'Learn the rules and apply them in recitation.' },
  { id: PROGRAM_IDS.ESSENTIALS, anchor: 'easi', who: 'Want to understand', what: 'Arabic grammar and the Islamic sciences.' },
];

const FEATURES = [
  { Icon: Mic, title: 'Weekly recitation feedback', body: 'Send a recording; your teacher grades it and writes notes.' },
  { Icon: Repeat, title: 'Practice drills', body: 'Tajwīd and Arabic drills between lessons.' },
  { Icon: GraduationCap, title: 'Tests and certificate', body: 'Milestone tests, a final exam and a verifiable certificate.' },
  { Icon: BookOpen, title: 'Free study tools', body: 'Qur’anic examples, roots, collocations and hadith. No account needed.' },
];

const STEPS = [
  ['Apply online', 'Tell us your background and goals.'],
  ['Interview', 'A short call to place you in the right program.'],
  ['Enrol', 'Accept your offer and pay to secure your place.'],
  ['Start', 'Get your student ID and meet your mentor.'],
  ['Study', 'Classes, drills and regular assessments.'],
  ['Final exam', 'Sit the exam at the end of the program.'],
  ['Certificate', 'Graduate and join the alumni.'],
];

const LandingPage = () => {
  const [articles, setArticles] = useState([]);
  const photo = storage.getPublicUrl('lesson-images', 'public/landing-lightboard.webp');

  useEffect(() => {
    const url = `${import.meta.env.VITE_SUPABASE_URL}/rest/v1/blog_posts?status=eq.published&select=id,title,slug,published_at&order=published_at.desc&limit=3`;
    fetch(url, { headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY } })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => Array.isArray(d) && setArticles(d))
      .catch(() => {});
  }, []);

  return (
    <>
      <Helmet>
        <title>The FastTrack Madrasah | Learn Qur'an, Tajwīd and Arabic online</title>
        <meta name="description" content="An online madrasah with live and self-paced classes, weekly recitation feedback and graded tests. Based in New Zealand, open worldwide." />
        <link rel="canonical" href="https://www.tftmadrasah.nz/" />
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://www.tftmadrasah.nz/" />
        <meta property="og:title" content="Learn Qur'an, Tajwīd and Arabic online with a real teacher" />
        <meta property="og:description" content="An online madrasah with live and self-paced classes, weekly recitation feedback and graded tests. Based in New Zealand, open worldwide." />
        <meta property="og:site_name" content="The FastTrack Madrasah" />
        <meta property="og:locale" content="en_NZ" />
        {/* og:image / twitter:image are the site-wide default in index.html (single source) */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="Learn Qur'an, Tajwīd and Arabic online with a real teacher" />
        <meta name="twitter:description" content="An online madrasah with live and self-paced classes, weekly recitation feedback and graded tests. Based in New Zealand, open worldwide." />
      </Helmet>

      {/* Hero */}
      <section className="border-b border-gray-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-16 lg:py-20 grid lg:grid-cols-2 gap-10 lg:gap-14 items-center">
          <div>
            <h1 className="font-display text-[2.1rem] leading-[1.1] sm:text-5xl font-semibold tracking-tight text-gray-900">
              Learn the Qur’an, Tajwīd and Arabic with a real teacher.
            </h1>
            <p className="mt-4 text-base sm:text-lg text-gray-600">
              Live or self-paced classes online. Based in New Zealand, open worldwide.
            </p>
            <div className="mt-7 flex flex-col sm:flex-row gap-3">
              <Link to="/apply" className="inline-flex items-center justify-center gap-2 rounded-lg bg-wine-700 px-5 py-3 text-sm font-medium text-white hover:bg-wine-800">
                Apply for the next intake <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/programs" className="inline-flex items-center justify-center rounded-lg border border-gray-300 px-5 py-3 text-sm font-medium text-gray-900 hover:bg-gray-50">
                See programs
              </Link>
            </div>
          </div>
          <figure className="rounded-2xl overflow-hidden bg-[#1f0d11] border border-gray-200">
            <img
              src={photo}
              alt="A teacher writing tajwīd rules on a lightboard during a live lesson"
              width="1536"
              height="886"
              className="w-full h-auto"
            />
          </figure>
        </div>
      </section>

      {/* Programs */}
      <section className="py-14 sm:py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex items-end justify-between gap-4 mb-8">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-gray-900">Programs</h2>
            <Link to="/programs" className="text-sm font-medium text-wine-700 hover:text-wine-800 inline-flex items-center gap-1">
              All details <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {PROGRAM_CARDS.map(({ id, anchor, who, what }) => (
              <Link
                key={id}
                to={`/programs#${anchor}`}
                className="group rounded-xl border border-gray-200 p-5 hover:border-gray-300 hover:bg-gray-50/60 transition-colors"
              >
                <p className="text-xs font-medium text-gray-500">{who}</p>
                <h3 className="mt-2 text-lg font-semibold text-gray-900">
                  {PROGRAMS[id].shortName} <span className="font-normal text-gray-500">· {PROGRAMS[id].duration.display}</span>
                </h3>
                <p className="text-sm text-gray-600">{PROGRAMS[id].name}</p>
                <p className="mt-3 text-sm text-gray-600">{what}</p>
              </Link>
            ))}
          </div>
          <p className="mt-4 text-sm text-gray-500">
            Children who can already read often take Tajwīd and EASI together.{' '}
            <Link to="/faqs" className="text-wine-700 hover:underline">Not sure which fits? Read the FAQs</Link>.
          </p>
        </div>
      </section>

      {/* What you get */}
      <section className="py-14 sm:py-20 bg-gray-50 border-y border-gray-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-gray-900 mb-8">Between classes</h2>
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(({ Icon, title, body }) => (
              <div key={title}>
                <Icon className="h-5 w-5 text-wine-700" strokeWidth={1.75} />
                <h3 className="mt-3 font-semibold text-gray-900">{title}</h3>
                <p className="mt-1 text-sm text-gray-600">{body}</p>
              </div>
            ))}
          </div>
          <Link to="/tools" className="mt-8 inline-flex items-center gap-1 text-sm font-medium text-wine-700 hover:text-wine-800">
            Open the free tools <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* Admission */}
      <section className="py-14 sm:py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-gray-900 mb-8">How admission works</h2>
          <ol className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="flex gap-3">
                <span className="h-7 w-7 shrink-0 rounded-full border border-gray-300 text-xs font-medium text-gray-700 inline-flex items-center justify-center">{i + 1}</span>
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
                  <p className="text-sm text-gray-600">{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Hadith */}
      <section className="border-y border-gray-200 bg-[#faf6f0]">
        <figure className="max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16 text-center">
          <blockquote className="font-display text-xl sm:text-2xl text-gray-900 leading-snug">
            “The best of you are those who learn the Qur’an and teach it.”
          </blockquote>
          <figcaption className="mt-3 text-sm text-gray-500">Ṣaḥīḥ al-Bukhārī 5027</figcaption>
        </figure>
      </section>

      {/* Blog */}
      {articles.length > 0 && (
        <section className="py-14 sm:py-20">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="flex items-end justify-between gap-4 mb-6">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-gray-900">From the blog</h2>
              <Link to="/blog" className="text-sm font-medium text-wine-700 hover:text-wine-800 inline-flex items-center gap-1">
                All articles <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <ul className="divide-y divide-gray-200 border-y border-gray-200">
              {articles.map((a) => (
                <li key={a.id}>
                  <Link to={`/blog/${a.slug}`} className="flex items-baseline justify-between gap-4 py-4 group">
                    <span className="text-gray-900 group-hover:text-wine-700">{a.title}</span>
                    <span className="shrink-0 text-xs text-gray-500">
                      {a.published_at && new Date(a.published_at).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Apply */}
      <section className="py-14 sm:py-20 bg-gray-900 text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 grid gap-8 lg:grid-cols-2 lg:items-center">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">Apply for the next intake</h2>
            <p className="mt-2 text-gray-300">We’ll review your application and place you in the right program.</p>
            <Link to="/apply" className="mt-6 inline-flex items-center gap-2 rounded-lg bg-white px-5 py-3 text-sm font-medium text-gray-900 hover:bg-gray-100">
              Start application <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <ul className="grid gap-3 text-sm text-gray-300 lg:justify-self-end">
            <li><a href="mailto:salam@tftmadrasah.nz" className="inline-flex items-center gap-2 hover:text-white"><Mail className="h-4 w-4" />salam@tftmadrasah.nz</a></li>
            <li><a href="tel:+64272131486" className="inline-flex items-center gap-2 hover:text-white"><Phone className="h-4 w-4" />+64 27 213 1486</a></li>
            <li><a href="https://wa.me/64224653509" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 hover:text-white"><MessageCircle className="h-4 w-4" />WhatsApp +64 22 465 3509</a></li>
          </ul>
        </div>
      </section>
    </>
  );
};

export default LandingPage;
