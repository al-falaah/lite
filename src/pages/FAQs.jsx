import { Helmet } from 'react-helmet-async';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Mail } from 'lucide-react';
import { PROGRAMS, PROGRAM_IDS } from '../config/programs';

const Q = PROGRAMS[PROGRAM_IDS.QARI];
const T = PROGRAMS[PROGRAM_IDS.TAJWEED];
const E = PROGRAMS[PROGRAM_IDS.ESSENTIALS];

const FAQS = [
  {
    q: 'I can’t read Arabic at all. Which program is for me?',
    a: `QARI. Over ${Q.duration.display} you learn the alphabet and pronunciation, then read the Qur’an fluently. It suits adults, new Muslims and anyone starting from zero.`,
  },
  {
    q: 'I can already read. What are my options?',
    a: `If you read with vowel marks but don’t know tajwīd, take TMP (${T.duration.display}). If you already have tajwīd and want Arabic grammar and the Islamic sciences, take EASI (${E.duration.display}).`,
  },
  {
    q: 'Can I take more than one program at once?',
    a: 'We recommend one at a time. Each program is intensive; start with the one that matches your level.',
  },
  {
    q: 'How is this different from other classes?',
    a: `Each program has a fixed length (${Q.shortName} ${Q.duration.weeks} weeks, ${T.shortName} ${T.duration.weeks} weeks, ${E.shortName} ${E.duration.weeks} weeks), weekly goals, regular assessments and a mentor who follows your progress.`,
  },
  {
    q: 'How much time do I need each week?',
    a: 'Two live sessions: the main class (length depends on the program) and a 30-minute mentoring session, plus 2–3 hours of your own study.',
  },
  {
    q: 'What if I fall behind?',
    a: 'Classes move at a set pace, so tell your mentor early. They will work out a plan with you.',
  },
  {
    q: 'Why is there an interview?',
    a: 'To place you in the right program for your level and goals.',
  },
  {
    q: 'Do I need to buy books?',
    a: 'For QARI, yes: Al-Qāʿidah al-Qurʾāniyyah, from our store or elsewhere. In TMP and EASI the teacher writes on the board and you take handwritten notes; online materials are provided as well.',
  },
  {
    q: 'What does mentoring include?',
    a: 'Your progress is tracked every week. In the follow-up session your mentor works with you one-to-one on anything you are finding hard before you move on.',
  },
];

const FAQs = () => {
  const [open, setOpen] = useState(0);
  return (
    <>
      <Helmet><title>FAQs | The FastTrack Madrasah</title></Helmet>

      <header id="frequently-asked-questions" className="border-b border-gray-200">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-gray-900">FAQs</h1>
          <p className="mt-3 text-lg text-gray-600">Programs, admission and how classes run.</p>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <ul className="divide-y divide-gray-200 border-y border-gray-200">
          {FAQS.map((f, i) => (
            <li key={f.q}>
              <button
                type="button"
                onClick={() => setOpen(open === i ? null : i)}
                aria-expanded={open === i}
                className="w-full py-4 flex items-start justify-between gap-4 text-left"
              >
                <span className="font-medium text-gray-900">{f.q}</span>
                <ChevronDown className={`h-5 w-5 shrink-0 text-gray-400 transition-transform ${open === i ? 'rotate-180' : ''}`} />
              </button>
              {open === i && <p className="pb-5 -mt-1 text-gray-600 leading-relaxed">{f.a}</p>}
            </li>
          ))}
        </ul>

        <div className="mt-10 rounded-xl border border-gray-200 p-6 sm:p-8">
          <h2 className="text-lg font-semibold text-gray-900">Still have a question?</h2>
          <p className="mt-1 text-gray-600">Email us, or apply and we’ll discuss it at the interview.</p>
          <div className="mt-5 flex flex-col sm:flex-row gap-3">
            <Link to="/apply" className="inline-flex items-center justify-center rounded-lg bg-wine-700 px-5 py-3 text-sm font-medium text-white hover:bg-wine-800">Apply</Link>
            <a href="mailto:salam@tftmadrasah.nz" className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 px-5 py-3 text-sm font-medium text-gray-900 hover:bg-gray-50">
              <Mail className="h-4 w-4" /> salam@tftmadrasah.nz
            </a>
          </div>
        </div>
      </div>
    </>
  );
};

export default FAQs;
