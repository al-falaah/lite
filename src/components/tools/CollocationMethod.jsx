import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// Methodology for each layer of the Collocation Dictionary (pages/tools/Collocations.jsx),
// shown in a modal from the ⓘ beside each corpus tab. Keep in step with scripts/collocations/.

function A({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-wine-700 hover:underline break-words">
      {children}
    </a>
  );
}

// Arabic inside English text: isolated, so the surrounding punctuation keeps its order.
function Ar({ children }) {
  return (
    <bdi dir="rtl" lang="ar" className="font-arabic text-[1.1em]">
      {children}
    </bdi>
  );
}

const REF = {
  qac: (
    <>
      Dukes, K. and Habash, N. (2010). Morphological Annotation of Quranic Arabic. <i>Proceedings of the Seventh
      International Conference on Language Resources and Evaluation (LREC 2010)</i>. Data:{' '}
      <A href="https://corpus.quran.com">corpus.quran.com</A>, morphology v0.4, via{' '}
      <A href="https://github.com/mustafa0x/quran-morphology">github.com/mustafa0x/quran-morphology</A>.
    </>
  ),
  stanza: (
    <>
      Qi, P., Zhang, Y., Zhang, Y., Bolton, J. and Manning, C. D. (2020). Stanza: A Python Natural Language
      Processing Toolkit for Many Human Languages. <i>Proceedings of the 58th Annual Meeting of the Association for
      Computational Linguistics: System Demonstrations</i>. <A href="https://stanfordnlp.github.io/stanza/">stanfordnlp.github.io/stanza</A>.
    </>
  ),
  padt: (
    <>
      Universal Dependencies, Arabic-PADT treebank (Prague Arabic Dependency Treebank), the training data of
      Stanza&apos;s Arabic model. <A href="https://universaldependencies.org/treebanks/ar_padt/">universaldependencies.org/treebanks/ar_padt</A>.
    </>
  ),
  logdice: (
    <>
      Rychlý, P. (2008). A Lexicographer-Friendly Association Score. <i>Proceedings of Recent Advances in Slavonic
      Natural Language Processing (RASLAN 2008)</i>, 6–9.
    </>
  ),
  wiki: (
    <>
      Arabic Wikipedia, <A href="https://ar.wikipedia.org">ar.wikipedia.org</A>, text under{' '}
      <A href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</A>; taken from the ArabicText-Large
      collection, <A href="https://huggingface.co/datasets/Jr23xd23/ArabicText-Large">huggingface.co/datasets/Jr23xd23/ArabicText-Large</A>.
    </>
  ),
  openiti: (
    <>
      Nigst, L., Romanov, M., Savant, S. B., Seydi, M., Verkinderen, P. and Hakimi, H. OpenITI: a Machine-Readable
      Corpus of Islamicate Texts, release 2025.1.9. Zenodo.{' '}
      <A href="https://doi.org/10.5281/zenodo.17767721">doi:10.5281/zenodo.17767721</A>. Licence{' '}
      <A href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</A>.
    </>
  ),
};

const RANK = (
  <>
    <b>Ranking.</b> Within each pattern, pairs are ordered by logDice (Rychlý 2008), a score of how strongly two words
    attract each other: 14 + log<sub>2</sub>(2·f(xy) / (f(x) + f(y))). It favours pairs that occur together more often
    than their separate frequencies predict, not simply the commonest words.
  </>
);

function steps(layer, meta) {
  const n = (v) => (v ? v.toLocaleString() : '…');
  const min = meta?.minFreq;
  if (layer === 'quran') {
    return {
      title: "Qur'an",
      intro: 'Every pair and every example is a stretch of the Qur\'an with its sūrah and āyah. Nothing is typed in by hand.',
      steps: [
        <>
          <b>Source.</b> The morphological annotation of the Quranic Arabic Corpus (v0.4): each word of the Qur&apos;an
          is tagged for part of speech, lemma, root, case, definiteness and voice.
        </>,
        <>
          <b>Pairs.</b> The annotation used here has no syntax, so pairs are read from adjacent words within one āyah,
          using those tags:
          <ul className="list-disc ml-5 mt-1 space-y-0.5">
            <li>verb + object (accusative noun), also after an explicit subject;</li>
            <li>verb + subject (nominative noun);</li>
            <li>verb + maṣdar of the same root (mafʿūl muṭlaq);</li>
            <li>noun + adjective (tagged adjective, same case);</li>
            <li>iḍāfah: a noun in construct (no <Ar>ال</Ar>, no tanwīn) + a genitive noun;</li>
            <li>verb + preposition + noun or pronoun;</li>
            <li>noun + <Ar>و</Ar> + noun in the same case.</li>
          </ul>
        </>,
        <>
          <b>Both directions.</b> Each pair is listed under both words, e.g. <Ar>أَقَامَ الصَّلَاةَ</Ar> under{' '}
          <Ar>أقام</Ar> (its objects) and under <Ar>صلاة</Ar> (the verbs it is the object of).
        </>,
        <>
          <b>Threshold.</b> A pair is listed if it occurs at least {min ?? 2} times.
        </>,
        RANK,
      ],
      limits: [
        'Adjacent words only: a pair separated by other words is missed, and two neighbouring words are occasionally paired that do not belong together grammatically.',
        'Automatically extracted and not yet reviewed. Read each pair in its āyah.',
      ],
      refs: [REF.qac, REF.logdice],
    };
  }
  const shared = (subjNote) => [
    <>
      <b>Sentences.</b> Texts are split into sentences. A sentence is kept if it has 6–60 words and at least 85% of its
      letters are Arabic; exact repeats are dropped.
    </>,
    <>
      <b>Parsing.</b> Each sentence is tokenised, lemmatised, tagged for part of speech and given a dependency parse by
      the Stanza Arabic parser (Qi et al. 2020), trained on the Arabic-PADT treebank of modern news text.
    </>,
    <>
      <b>Pairs.</b> These grammatical relations are read from the parse:
      <ul className="list-disc ml-5 mt-1 space-y-0.5">
        {subjNote ? null : <li>verb + subject;</li>}
        <li>verb + object;</li>
        <li>verb + preposition + noun or pronoun;</li>
        <li>noun + adjective;</li>
        <li>iḍāfah: noun + genitive noun;</li>
        <li>noun + preposition + noun;</li>
        <li>noun + <Ar>و</Ar> + noun.</li>
      </ul>
      Proper names are not used. Each pair is listed under both words.
      {subjNote && <> {subjNote}</>}
    </>,
  ];
  if (layer === 'msa') {
    return {
      title: 'Modern',
      intro: `${n(meta?.words)} words in ${n(meta?.sentences)} sentences of modern written Arabic.`,
      steps: [
        <>
          <b>Source.</b> A random sample of whole articles from Arabic Wikipedia, taken from the ArabicText-Large
          collection. Each example links to its article.
        </>,
        ...shared(),
        <>
          <b>Threshold and cleanup.</b> A pair is listed if it occurs at least {min ?? 5} times. The verbs{' '}
          <Ar>كان</Ar> and <Ar>ليس</Ar>, which pair with almost everything, are left out, as are lemmas the parser
          built wrongly (a preposition or <Ar>و</Ar> left attached), found by checking the collocations of 50 frequent
          words.
        </>,
        <>
          <b>Examples.</b> One sentence is shown per pair, preferring sentences of 8–25 words from different articles.
        </>,
        RANK,
      ],
      limits: [
        'The parser makes mistakes, so some pairs are wrong. Check each one against its sentence.',
        'Wikipedia is encyclopaedic writing: news, literary and spoken registers are under-represented.',
      ],
      refs: [REF.wiki, REF.stanza, REF.padt, REF.logdice],
    };
  }
  return {
    title: 'Classical',
    intro: `${n(meta?.words)} words in ${n(meta?.sentences)} sentences from ${n(meta?.books?.length)} classical prose works.`,
    steps: [
      <>
        <b>Source.</b> The OpenITI corpus, release 2025.1.9 (Nigst et al.). Works were chosen as follows:
        <ul className="list-disc ml-5 mt-1 space-y-0.5">
          <li>authors who died by 1000 AH;</li>
          <li>prose in five genres, each given an equal share: tafsīr, ḥadīth commentary, adab and balāgha, sīra, and history;</li>
          <li>no poetry and no fiqh; paragraphs that contain verse are left out;</li>
          <li>texts marked as uncorrected OCR are excluded, and so are two further texts found to be garbled OCR;</li>
          <li>Shīʿī works are excluded, as are editions in which the ṣalawāt formula was altered;</li>
          <li>of each work, the digital version with the most punctuation is used, and works with too little punctuation to divide into sentences are skipped;</li>
          <li>at most 150,000 words of randomly chosen paragraphs are taken from each work.</li>
        </ul>
        Each example names its work, author and the author&apos;s year of death.
      </>,
      ...shared(
        'Verb + subject pairs are not listed: in classical word order the parser often takes the object for the subject.',
      ),
      <>
        <b>Threshold and cleanup.</b> A pair is listed if it occurs at least {min ?? 5} times. Removed after checking
        the collocations of 50 frequent words:
        <ul className="list-disc ml-5 mt-1 space-y-0.5">
          <li>lemmas the parser built wrongly (a pronoun or prefix left attached, a plural taken as the lemma);</li>
          <li>formulas read as objects (<Ar>عز وجل</Ar>, <Ar>سبحان</Ar>) and time words read as objects (<Ar>مات سنةَ…</Ar>, <Ar>أقام مدةً</Ar>);</li>
          <li>regnal titles, which are names (<Ar>الملك العادل</Ar>, <Ar>الملك الكامل</Ar>);</li>
          <li>glosses with <Ar>يعني</Ar> and the edition&apos;s numbering (<Ar>رقم</Ar>).</li>
        </ul>
        The vowelling of some lemmas that the parser vowels wrongly is corrected.
      </>,
      <>
        <b>Examples.</b> One sentence is shown per pair, preferring sentences of 8–25 words from different passages, and
        avoiding sentences with editorial brackets or citation apparatus.
      </>,
      RANK,
    ],
    limits: [
      'The parser was trained on modern Arabic, so classical sentences are parsed less reliably than modern ones. Some pairs are wrong; check each one against its sentence.',
      <>
        The texts are unvowelled, so words spelled alike share one entry: <Ar>سَنَة</Ar> and <Ar>سُنَّة</Ar>,{' '}
        <Ar>ذَنْب</Ar> and <Ar>ذَنَب</Ar>, <Ar>خَرَجَ</Ar> and <Ar>خَرَّجَ</Ar>.
      </>,
      'This layer’s data is shared under the same licence as OpenITI, CC BY-NC-SA 4.0 (non-commercial).',
    ],
    refs: [REF.openiti, REF.stanza, REF.padt, REF.logdice],
  };
}

export default function CollocationMethod({ layer, meta, onClose }) {
  const closeBtn = useRef(null);
  const m = steps(layer, meta);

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

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-[#2a1013]/50 sm:p-6"
      onMouseDown={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="colloc-method-title"
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl ring-1 ring-black/5 overflow-hidden"
      >
        <div className="flex items-center gap-3 px-5 py-3.5 border-b border-gray-200">
          <h2 id="colloc-method-title" className="flex-1 text-[15px] font-semibold text-gray-900">
            Method — {m.title} layer
          </h2>
          <button
            ref={closeBtn}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-9 w-9 rounded-full inline-flex items-center justify-center text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-wine-600/40 outline-none"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 sm:px-7 py-5 text-sm text-gray-700 leading-relaxed space-y-5">
          <p className="text-gray-600">
            {m.intro} Automatically extracted; not yet reviewed by a specialist.
          </p>
          <section>
            <h3 className="font-semibold text-gray-900 mb-2">Steps</h3>
            <ol className="list-decimal ml-5 space-y-2.5">
              {m.steps.map((s, i) => <li key={i}>{s}</li>)}
            </ol>
          </section>
          <section>
            <h3 className="font-semibold text-gray-900 mb-2">Limitations</h3>
            <ul className="list-disc ml-5 space-y-1.5">
              {m.limits.map((s, i) => <li key={i}>{s}</li>)}
            </ul>
          </section>
          <section>
            <h3 className="font-semibold text-gray-900 mb-2">References</h3>
            <ul className="space-y-2 text-xs text-gray-600">
              {m.refs.map((r, i) => <li key={i} className="pl-4 -indent-4">{r}</li>)}
            </ul>
          </section>
        </div>
      </div>
    </div>,
    document.body,
  );
}
