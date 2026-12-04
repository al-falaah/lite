import { useState, useMemo, useCallback, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, ChevronDown, ChevronRight, BookOpen, Info } from 'lucide-react';
import ToolSeo from '../../components/tools/ToolSeo';
import VerseReader from '../../components/common/VerseReader';
import { SURAH_NAMES } from '../../utils/quran';

// Data: public/content/collocations/<layer>/ — built by
// scripts/collocations/build_quran.py (see docs/COLLOCATIONS_PLAN.md).
const LAYERS = [
  { key: 'quran', label: "Qur'an", available: true },
  { key: 'msa', label: 'Modern', available: false },
  { key: 'classical', label: 'Classical', available: false },
];

// Same normalisation as RootExplorer / buildRootIndex.js.
const DIACRITICS_RE = /[ً-ٰٟۖ-ۭـ]/g;
function normalise(s) {
  return s
    .replace(DIACRITICS_RE, '')
    .replace(/[ٱإأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[-\s]/g, '')
    .trim();
}

const POS_LABELS = { N: 'Noun', V: 'Verb' };

// Pattern groups, in display order. `~` is the headword. `order` says how the
// pair reads in Arabic: 'hc' = headword then collocate, 'ch' = collocate first.
const PATTERNS = [
  { key: 'subj', ar: 'الفعل + الفاعل', en: '~ + subject', order: 'hc' },
  { key: 'obj', ar: 'الفعل + المفعول به', en: '~ + object', order: 'hc' },
  { key: 'v_prep', ar: 'الفعل + حرف الجر', en: '~ + preposition', order: 'hc' },
  { key: 'mutlaq', ar: 'المفعول المطلق', en: '~ + its verbal noun', order: 'hc' },
  { key: 'amod', ar: 'الموصوف + الصفة', en: '~ + adjective', order: 'hc' },
  { key: 'idafa', ar: 'إضافة: ~ مضاف', en: '~ + noun (iḍāfah)', order: 'hc' },
  { key: 'idafa_of', ar: 'إضافة: ~ مضاف إليه', en: 'noun + ~ (iḍāfah)', order: 'ch' },
  { key: 'obj_of', ar: '~ مفعولًا به', en: 'verb + ~ as object', order: 'ch' },
  { key: 'subj_of', ar: '~ فاعلًا', en: 'verb + ~ as subject', order: 'ch' },
  { key: 'v_prep_of', ar: 'فعل + حرف جر + ~', en: 'verb + preposition + ~', order: 'ch' },
  { key: 'mutlaq_of', ar: '~ مفعولًا مطلقًا', en: 'verb + ~ as its verbal noun', order: 'ch' },
  { key: 'amod_of', ar: '~ صفةً', en: 'noun + ~ as adjective', order: 'ch' },
  { key: 'conj', ar: 'العطف بالواو', en: '~ and noun', order: 'hc', joiner: 'وَ' },
  { key: 'conj_of', ar: 'العطف بالواو', en: 'noun and ~', order: 'ch', joiner: 'وَ' },
];
const PREFIX_PREPS = new Set(['ب', 'ل', 'ك']); // written joined: بِـ لِـ كَـ

const dataCache = new Map(); // url → Promise<json>
function loadJson(url) {
  if (!dataCache.has(url)) {
    const p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`Failed to load ${url}`);
      return r.json();
    });
    p.catch(() => dataCache.delete(url));
    dataCache.set(url, p);
  }
  return dataCache.get(url);
}
const base = (layer) => `/content/collocations/${layer}`;

// Look a query up: the exact form first; only if that finds nothing, try it
// without ال / a joined و ف ب ل ك (so كتاب is not read as كـ + تاب), then as root letters.
function findLemmas(index, q) {
  const norm = normalise(q);
  if (!norm) return [];
  const lookup = (forms) => {
    const ids = [];
    for (const t of forms) for (const id of index.forms[t] || []) if (!ids.includes(id)) ids.push(id);
    return ids;
  };
  const exact = lookup([norm]);
  if (exact.length) return exact;
  const tries = [];
  const bare = norm.replace(/^[وف]/, '');
  for (const t of [norm, bare]) {
    if (t.startsWith('لل')) tries.push(t.slice(2));
    if (t.startsWith('ال')) tries.push(t.slice(2));
    if (/^[بلك]/.test(t)) tries.push(t.slice(1), t.slice(1).replace(/^ال/, ''));
  }
  tries.push(bare);
  const stripped = lookup(tries);
  return stripped.length ? stripped : [...(index.roots[norm] || [])];
}

function lemmaParam(L) {
  return `${L[0]}|${L[1]}`;
}

function Collocations() {
  const [params, setParams] = useSearchParams();
  const layer = 'quran';
  const [index, setIndex] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null); // { type: 'none' | 'multi' | 'lemma', ... }
  const [open, setOpen] = useState(null); // "pattern:i" of the expanded collocation
  const [reading, setReading] = useState(null); // { s, a, words }

  useEffect(() => {
    loadJson(`${base(layer)}/index.json`).then(setIndex).catch(() => setLoadError(true));
  }, [layer]);

  const lemmaById = useCallback((id) => index?.lemmas[id], [index]);

  const showLemma = useCallback(async (id) => {
    const L = index.lemmas[id];
    const shard = await loadJson(`${base(layer)}/lemmas/${id % index.meta.buckets}.json`);
    setResult({ type: 'lemma', id, L, entry: shard[id] || null });
    setOpen(null);
  }, [index, layer]);

  // The URL is the source of truth: ?q=<word> for a search, ?lemma=<lemma|POS>
  // for an entry. Every change pushes a history entry, so Back/Forward work.
  const urlQ = params.get('q');
  const urlLemma = params.get('lemma');
  useEffect(() => {
    if (!index) return;
    if (urlLemma) {
      const id = index.lemmas.findIndex((L) => lemmaParam(L) === urlLemma);
      if (id >= 0) { setQuery(index.lemmas[id][0]); showLemma(id); return; }
    }
    if (urlQ) {
      setQuery(urlQ);
      const ids = findLemmas(index, urlQ);
      const withEntries = ids.filter((id) => index.lemmas[id][4]);
      if (ids.length === 0) setResult({ type: 'none' });
      else if (withEntries.length === 1) showLemma(withEntries[0]);
      else setResult({ type: 'multi', ids: [...ids].sort((p, q) => index.lemmas[q][4] - index.lemmas[p][4] || index.lemmas[q][3] - index.lemmas[p][3]) });
      return;
    }
    setResult(null);
    setQuery('');
  }, [index, urlQ, urlLemma, showLemma]);

  const goSearch = (q) => {
    const t = q.trim();
    if (t) setParams({ q: t });
  };
  const goLemma = (id) => {
    setParams({ lemma: lemmaParam(index.lemmas[id]) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const groups = useMemo(() => {
    if (result?.type !== 'lemma' || !result.entry) return [];
    return PATTERNS.filter((p) => result.entry.patterns[p.key]?.length).map((p) => ({
      ...p,
      items: result.entry.patterns[p.key],
    }));
  }, [result]);

  if (loadError) {
    return <div className="max-w-3xl mx-auto px-4 py-16 text-center text-gray-500">Could not load the collocation data. Please refresh the page.</div>;
  }
  if (!index) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <div className="animate-pulse text-gray-500">Loading collocation data...</div>
      </div>
    );
  }

  return (
    <>
      <ToolSeo
        path="/tools/collocations"
        title="Mutalāzimāt — Arabic Collocation Dictionary | The FastTrack Madrasah"
        name="Mutalāzimāt — Arabic Collocation Dictionary"
        description="Search an Arabic word and see the words it combines with in the Qur'an — verbs and their objects, nouns and their adjectives, iḍāfah, verbs and their prepositions — each with its āyah."
      />
      <div className="border-b border-gray-200">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
          <h1 className="text-2xl sm:text-3xl font-semibold text-gray-900 mb-2 tracking-tight">
            Mutalāzimāt (متلازمات)
          </h1>
          <p className="text-sm sm:text-base text-gray-600">
            Collocation Dictionary — Search a word and see the words it combines with, grouped by grammatical
            pattern, each with the āyāt it occurs in.
          </p>
          <p className="text-xs text-gray-400 mt-2">
            {index.meta.pairs.toLocaleString()} word pairs for {index.meta.lemmasWithEntries.toLocaleString()} words, each occurring at least {index.meta.minFreq} times
          </p>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6">
        {/* Layers */}
        <div className="flex gap-1 mb-4 border-b border-gray-200" role="tablist" aria-label="Corpus">
          {LAYERS.map((l) => (
            <button
              key={l.key}
              type="button"
              role="tab"
              aria-selected={l.key === layer}
              disabled={!l.available}
              title={l.available ? undefined : 'In preparation'}
              className={`px-3 py-2 text-sm -mb-px border-b-2 transition-colors ${
                l.key === layer
                  ? 'border-wine-600 text-wine-700 font-medium'
                  : 'border-transparent text-gray-400 cursor-not-allowed'
              }`}
            >
              {l.label}
              {!l.available && <span className="ml-1 text-[10px] uppercase tracking-wide">soon</span>}
            </button>
          ))}
        </div>

        {/* Search */}
        <form onSubmit={(e) => { e.preventDefault(); goSearch(query); }} className="mb-6">
          <div className="relative">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type a word, with or without tashkīl (عذاب، صلاة، آمن)..."
              dir="rtl"
              lang="ar"
              aria-label="Arabic word"
              className="w-full pl-12 pr-4 py-3 text-[16px] sm:text-lg border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-wine-500 focus:border-wine-500"
              style={{ lineHeight: '2.2' }}
            />
            <button type="submit" aria-label="Search" className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-wine-600 transition-colors">
              <Search className="h-5 w-5" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            {['عذاب', 'صلاة', 'يوم', 'آمن', 'صراط', 'أرض'].map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => goSearch(ex)}
                className="text-sm px-3 py-1.5 rounded-full bg-gray-100 text-gray-600 active:bg-wine-50 active:text-wine-700 sm:hover:bg-wine-50 sm:hover:text-wine-700 transition-colors font-arabic"
              >
                {ex}
              </button>
            ))}
          </div>
        </form>

        {result?.type === 'none' && (
          <div className="text-center py-12 text-gray-500">
            <p className="text-lg mb-1">Word not found in the Qur'an</p>
            <p className="text-sm">Check the spelling, or try the word without prefixes</p>
          </div>
        )}

        {result?.type === 'multi' && (
          <div className="space-y-2">
            <p className="text-sm text-gray-500 mb-3">More than one word matches — select one:</p>
            {result.ids.slice(0, 20).map((id) => {
              const L = lemmaById(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => goLemma(id)}
                  disabled={!L[4]}
                  className="w-full flex items-center justify-between gap-3 text-right bg-white border border-gray-200 rounded-lg p-3 sm:p-4 enabled:active:border-wine-300 enabled:sm:hover:border-wine-300 enabled:sm:hover:shadow-sm disabled:opacity-60 transition-all"
                >
                  <span className="text-xs sm:text-sm text-gray-500 text-left">
                    {POS_LABELS[L[1]]} · {L[3]}× in the Qur'an{!L[4] && ' · no collocations recorded'}
                  </span>
                  <span className="font-arabic text-lg sm:text-xl text-wine-700 font-semibold" dir="rtl" lang="ar">{L[0]}</span>
                </button>
              );
            })}
          </div>
        )}

        {result?.type === 'lemma' && (
          <div className="space-y-6">
            <div className="bg-white border border-gray-200 rounded-lg p-4 sm:p-5">
              <h2 className="font-arabic text-3xl sm:text-4xl text-wine-700 font-bold" dir="rtl" lang="ar">{result.L[0]}</h2>
              <div className="mt-3 flex flex-wrap gap-2 text-xs sm:text-sm text-gray-600">
                <span className={`px-2 sm:px-2.5 py-0.5 rounded-full ${result.L[1] === 'V' ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-700'}`}>
                  {POS_LABELS[result.L[1]]}
                </span>
                <span className="bg-gray-100 px-2 sm:px-2.5 py-0.5 rounded-full">{result.L[3]}× in the Qur'an</span>
                {result.L[2] && (
                  <Link
                    to={`/tools/roots?root=${encodeURIComponent(result.L[2])}`}
                    className="bg-wine-50 text-wine-700 px-2 sm:px-2.5 py-0.5 rounded-full hover:bg-wine-100"
                  >
                    Root <span className="font-arabic" lang="ar">{result.L[2].split('').join(' ')}</span> in Tasreef →
                  </Link>
                )}
              </div>
            </div>

            {!result.entry && (
              <p className="text-center py-8 text-gray-500 text-sm">
                No pattern with this word occurs {index.meta.minFreq} or more times in the Qur'an.
              </p>
            )}

            {groups.map((g) => (
              <section key={g.key}>
                <h3 className="flex flex-wrap items-baseline justify-between gap-x-3 mb-2">
                  <span className="text-sm font-semibold text-gray-900">
                    {g.en.split('~').map((part, i, arr) => (
                      <span key={i}>
                        {part}
                        {i < arr.length - 1 && <bdi dir="rtl" lang="ar" className="font-arabic text-wine-700">{result.L[0]}</bdi>}
                      </span>
                    ))}
                  </span>
                  <span className="font-arabic text-sm text-gray-500" dir="rtl" lang="ar">{g.ar.replace('~', result.L[0])}</span>
                </h3>
                <div className="bg-white border border-gray-200 rounded-lg divide-y divide-gray-100">
                  {g.items.map((item, i) => (
                    <CollocationRow
                      key={`${item.c}-${item.prep || ''}`}
                      group={g}
                      item={item}
                      head={result.L}
                      col={item.c === null ? null : lemmaById(item.c)}
                      expanded={open === `${g.key}:${i}`}
                      onToggle={() => setOpen(open === `${g.key}:${i}` ? null : `${g.key}:${i}`)}
                      onOpenLemma={() => item.c !== null && lemmaById(item.c)[4] && goLemma(item.c)}
                      onRead={(ex) => setReading({ s: ex.s, a: ex.a, words: ex.t.split(' ').filter((_, k) => ex.h.includes(k)) })}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {!result && (
          <div className="text-center py-12 text-gray-400">
            <BookOpen className="h-12 w-12 mx-auto mb-3 opacity-50" />
            <p className="text-base">Search for a noun or verb to see the words that go with it</p>
          </div>
        )}

        {/* Method and sources */}
        <div className="mt-10 flex gap-2 text-xs text-gray-500 border-t border-gray-200 pt-4">
          <Info className="h-4 w-4 shrink-0 mt-0.5" />
          <p>
            Automatically extracted, not yet reviewed. Pairs are taken from neighbouring words in each āyah using the
            word-by-word grammatical tags of the{' '}
            <a href="https://corpus.quran.com" target="_blank" rel="noopener noreferrer" className="text-wine-600 hover:underline">
              Qur'anic Arabic Corpus
            </a>{' '}
            (morphology v0.4). Only pairs that occur at least {index.meta.minFreq} times are listed, ranked by logDice.
            Some pairs will be wrong — read each one in its āyah.
          </p>
        </div>
      </div>

      {reading && (
        <VerseReader sura={reading.s} aya={reading.a} highlight={reading.words} onClose={() => setReading(null)} />
      )}
    </>
  );
}

function prepText(prep) {
  return PREFIX_PREPS.has(prep) ? `${prep}ـ` : prep;
}

function CollocationRow({ group, item, head, col, expanded, onToggle, onOpenLemma, onRead }) {
  const colText = col ? col[0] : null;
  const canOpen = col && col[4];
  // Build the pair in reading order (RTL): e.g. آمَنَ بـ اللَّه, عَذاب أَلِيم, أَقامَ صَلاة.
  const headEl = <span className="text-gray-500">{head[0]}</span>;
  const colEl = colText ? (
    <span className="text-gray-900 font-semibold">{colText}</span>
  ) : (
    <span className="text-gray-400 text-sm font-sans" dir="ltr">(pronoun)</span>
  );
  const prepEl = item.prep ? <span className="text-wine-700">{prepText(item.prep)}</span> : null;
  let parts;
  if (group.key === 'v_prep') parts = [headEl, prepEl, colEl];
  else if (group.key === 'v_prep_of') parts = [colEl, prepEl, headEl];
  else if (group.joiner) parts = group.order === 'hc' ? [headEl, <span key="j" className="text-gray-400">{group.joiner}</span>, colEl] : [colEl, <span key="j" className="text-gray-400">{group.joiner}</span>, headEl];
  else parts = group.order === 'hc' ? [headEl, colEl] : [colEl, headEl];

  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-3 p-3 text-left active:bg-gray-50 sm:hover:bg-gray-50 transition-colors"
      >
        <span className="flex items-center gap-1.5 shrink-0 text-[11px] sm:text-xs text-gray-400">
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          {item.freq}×
        </span>
        <span className="font-arabic text-lg sm:text-xl flex flex-wrap gap-x-2" dir="rtl" lang="ar">
          {parts.map((p, k) => <span key={k}>{p}</span>)}
        </span>
      </button>
      {expanded && (
        <div className="border-t border-gray-100 bg-gray-50 p-3 space-y-2">
          {item.ex.map((ex) => (
            <button
              type="button"
              key={`${ex.s}:${ex.a}`}
              onClick={() => onRead(ex)}
              className="group block w-full text-left bg-white border border-gray-200 rounded-lg p-3 hover:border-wine-300 focus-visible:ring-2 focus-visible:ring-wine-600/40 outline-none transition"
            >
              <span className="flex items-center justify-between mb-1">
                <span className="text-[11px] sm:text-xs text-gray-400 font-medium">
                  {SURAH_NAMES[ex.s] || `Surah ${ex.s}`} ({ex.s}:{ex.a})
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-medium text-wine-700 opacity-70 group-hover:opacity-100">
                  <BookOpen className="h-3.5 w-3.5" /> Read āyah
                </span>
              </span>
              <span className="block font-quran text-xl sm:text-2xl leading-[2.1] text-gray-800" dir="rtl" lang="ar">
                {ex.pre ? '… ' : ''}
                {ex.t.split(' ').map((w, k) => (
                  <span key={k}>
                    {k > 0 && ' '}
                    {ex.h.includes(k) ? <span className="text-wine-700 bg-wine-50 rounded px-0.5">{w}</span> : w}
                  </span>
                ))}
                {ex.post ? ' …' : ''}
              </span>
            </button>
          ))}
          {canOpen && (
            <button type="button" onClick={onOpenLemma} className="text-sm text-wine-600 hover:text-wine-700 font-medium">
              Collocations of <bdi dir="rtl" lang="ar" className="font-arabic">{colText}</bdi> →
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default Collocations;
