import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, BookOpen, Info, ExternalLink } from 'lucide-react';
import ToolSeo from '../../components/tools/ToolSeo';
import VerseReader from '../../components/common/VerseReader';
import ArabicKeyboard from '../../components/tools/ArabicKeyboard';
import CollocationMethod from '../../components/tools/CollocationMethod';
import { SURAH_NAMES, toMushafFont } from '../../utils/quran';
import ToolTitle from '../../components/tools/ToolTitle';

// Data: Supabase storage bucket "collocations" (<layer>/index.json, <layer>/lemmas/*.json),
// built by scripts/collocations/ into data/collocations/ and uploaded with upload.sh.
// Kept out of the site build so deployments stay small. VITE_COLLOCATIONS_URL overrides.
// (build_quran.py for the Qur'an; fetch_corpus → clean → parse → extract → export
// for Modern; fetch_classical → clean → … → export --layer classical for Classical).
// layers.json lists the layers that have been built.
const LAYERS = {
  quran: {
    label: "Qur'an",
    corpus: "the Qur'an",
    examples: ['عذاب', 'صلاة', 'يوم', 'آمن', 'صراط', 'أرض'],
  },
  msa: {
    label: 'Modern',
    corpus: 'the Modern Arabic corpus',
    examples: ['دور', 'حرب', 'قرار', 'نظام', 'تاريخ', 'حصل'],
  },
  classical: {
    label: 'Classical',
    corpus: 'the Classical Arabic corpus',
    examples: ['علم', 'صلاة', 'قلب', 'عذاب', 'أمر', 'حديث'],
  },
};
const LAYER_ORDER = ['quran', 'msa', 'classical'];

// Same normalisation as RootExplorer / buildRootIndex.js.
const DIACRITICS_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
function normalise(s) {
  return s
    .replace(DIACRITICS_RE, '')
    .replace(/[ٱإأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[-\s]/g, '')
    .trim();
}

const POS_LABELS = { N: 'Noun', A: 'Adjective', V: 'Verb' };
const POS_AR = { N: 'اسم', A: 'صفة', V: 'فعل' };
const POS_STYLES = { N: 'bg-amber-50 text-amber-700', A: 'bg-emerald-50 text-emerald-700', V: 'bg-blue-50 text-blue-700' };

// Pattern groups, in display order. `~` is the headword. `ar` is the Arabic
// heading shown first; `en` follows it in parentheses. `order` says how the pair
// reads in Arabic: 'hc' = headword then collocate, 'ch' = collocate first.
const PATTERNS = [
  { key: 'subj', ar: '~ + فاعل', en: 'subject', order: 'hc' },
  { key: 'obj', ar: '~ + مفعول به', en: 'object', order: 'hc' },
  { key: 'v_prep', ar: '~ + حرف جر', en: 'prep.', order: 'hc' },
  { key: 'mutlaq', ar: '~ + مفعول مطلق', en: 'verbal noun', order: 'hc' },
  { key: 'amod', ar: '~ + صفة', en: 'adj.', order: 'hc' },
  { key: 'idafa', ar: '~ + مضاف إليه', en: 'noun, iḍāfah', order: 'hc' },
  { key: 'idafa_of', ar: 'مضاف + ~', en: 'noun + ~, iḍāfah', order: 'ch' },
  { key: 'n_prep', ar: '~ + حرف جر + اسم', en: 'prep. + noun', order: 'hc' },
  { key: 'obj_of', ar: 'فعل + ~ مفعولًا به', en: 'verb + ~ as object', order: 'ch' },
  { key: 'subj_of', ar: 'فعل + ~ فاعلًا', en: 'verb + ~ as subject', order: 'ch' },
  { key: 'v_prep_of', ar: 'فعل + حرف جر + ~', en: 'verb + prep. + ~', order: 'ch' },
  { key: 'n_prep_of', ar: 'اسم + حرف جر + ~', en: 'noun + prep. + ~', order: 'ch' },
  { key: 'mutlaq_of', ar: 'فعل + ~ مفعولًا مطلقًا', en: 'verb + ~ as verbal noun', order: 'ch' },
  { key: 'amod_of', ar: 'موصوف + ~ صفةً', en: 'noun + ~ as adj.', order: 'ch' },
  { key: 'conj', ar: '~ و …', en: '~ and …', order: 'hc', joiner: 'وَ' },
  { key: 'conj_of', ar: '… و ~', en: '… and ~', order: 'ch', joiner: 'وَ' },
];
const PREFIX_PREPS = new Set(['ب', 'ل', 'ك']); // written joined: بـ لـ كـ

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
const DATA_URL = import.meta.env.VITE_COLLOCATIONS_URL
  || `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/collocations`;
const base = (layer) => `${DATA_URL}/${layer}`;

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

function wikiUrl(title) {
  return `https://ar.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}

// A classical example's book: [title, author, death year AH] from index.meta.books.
function bookLabel(book) {
  return book ? `${book[0]} — ${book[1]} (d. ${book[2]} AH)` : '';
}

function Collocations() {
  const [params, setParams] = useSearchParams();
  const [available, setAvailable] = useState(['quran']);
  const urlLayer = params.get('layer');
  const layer = urlLayer && LAYERS[urlLayer] && available.includes(urlLayer) ? urlLayer : 'quran';
  const L10 = LAYERS[layer];
  const [loaded, setLoaded] = useState(null); // { layer, index }
  const index = loaded?.layer === layer ? loaded.index : null;
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);
  const [result, setResult] = useState(null); // { type: 'none' | 'multi' | 'lemma', ... }
  const [open, setOpen] = useState(null); // "pattern:i" of the expanded collocation
  const [reading, setReading] = useState(null); // { s, a, words }
  const [method, setMethod] = useState(null); // { layer, meta } of the open methodology modal

  // A tab's ⓘ can be opened for a layer that is not loaded yet; its index.json gives the figures.
  const openMethod = (l) => {
    setMethod({ layer: l, meta: l === layer ? index?.meta : null });
    if (l !== layer || !index) {
      loadJson(`${base(l)}/index.json`)
        .then((idx) => setMethod((m) => (m?.layer === l ? { layer: l, meta: idx.meta } : m)))
        .catch(() => {});
    }
  };
  const closeMethod = useCallback(() => setMethod(null), []);

  useEffect(() => {
    loadJson(`${DATA_URL}/layers.json`)
      .then((l) => Array.isArray(l) && l.length && setAvailable(l))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    setLoadError(false);
    loadJson(`${base(layer)}/index.json`)
      .then((idx) => alive && setLoaded({ layer, index: idx }))
      .catch(() => alive && setLoadError(true));
    return () => { alive = false; };
  }, [layer]);

  const lemmaById = useCallback((id) => index?.lemmas[id], [index]);

  const showLemma = useCallback(async (id) => {
    const L = index.lemmas[id];
    const shard = await loadJson(`${base(layer)}/lemmas/${id % index.meta.buckets}.json`);
    setResult({ type: 'lemma', id, L, entry: shard[id] || null });
    setOpen(null);
  }, [index, layer]);

  // The URL is the source of truth: ?layer=, then ?q=<word> for a search or
  // ?lemma=<lemma|POS> for an entry. Every change pushes a history entry.
  const urlQ = params.get('q');
  const urlLemma = params.get('lemma');
  useEffect(() => {
    if (!index) return;
    if (urlLemma) {
      const id = index.lemmas.findIndex((L) => lemmaParam(L) === urlLemma);
      if (id >= 0) { setQuery(index.lemmas[id][0]); showLemma(id); return; }
    }
    const q = urlQ || (urlLemma ? urlLemma.split('|')[0] : '');
    if (q) {
      setQuery(q);
      const ids = findLemmas(index, q);
      const withEntries = ids.filter((id) => index.lemmas[id][4]);
      if (ids.length === 0) setResult({ type: 'none' });
      else if (withEntries.length === 1) showLemma(withEntries[0]);
      else setResult({ type: 'multi', ids: [...ids].sort((p, r) => index.lemmas[r][4] - index.lemmas[p][4] || index.lemmas[r][3] - index.lemmas[p][3]) });
      return;
    }
    setResult(null);
    setQuery('');
  }, [index, urlQ, urlLemma, showLemma]);

  const withLayer = (p, l = layer) => (l === 'quran' ? p : { layer: l, ...p });
  const goSearch = (q) => {
    const t = q.trim();
    if (t) setParams(withLayer({ q: t }));
  };
  const goLemma = (id) => {
    setParams(withLayer({ lemma: lemmaParam(index.lemmas[id]) }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  // Switching corpus keeps the word being looked at.
  const goLayer = (l) => {
    if (l === layer) return;
    const t = (result?.type === 'lemma' ? result.L[0] : query).trim();
    setResult(null);
    setParams(withLayer(t ? { q: t } : {}, l));
  };

  const groups = useMemo(() => {
    if (result?.type !== 'lemma' || !result.entry) return [];
    return PATTERNS.filter((p) => result.entry.patterns[p.key]?.length).map((p) => ({
      ...p,
      items: result.entry.patterns[p.key],
    }));
  }, [result]);

  const seo = (
    <ToolSeo
      path="/tools/collocations"
      title="Muʿjam al-Mutalāzimāt — Arabic Collocation Dictionary | The FastTrack Madrasah"
      name="Muʿjam al-Mutalāzimāt — Arabic Collocation Dictionary"
      description="Search an Arabic word and see the words it combines with — verbs and their objects, nouns and their adjectives, iḍāfah, verbs and their prepositions — with real examples from the Qur'an, classical works and modern Arabic."
      alternateName={['معجم المتلازمات', 'Muʿjam al-Mutalāzimāt', 'Mujam al-Mutalazimat', 'Arabic Collocation Dictionary', 'Arabic collocations dictionary']}
      keywords="Arabic collocations, Arabic collocation dictionary, معجم المتلازمات, المتلازمات اللفظية, Arabic word combinations, Arabic verb preposition, Arabic idafah examples, Quranic Arabic vocabulary, learn Arabic vocabulary"
    />
  );

  return (
    <>
      {seo}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-12">
          <ToolTitle path="/tools/collocations" />
          {index && (
            <p className="text-xs text-gray-400 mt-2">
              {L10.label}: {index.meta.pairs.toLocaleString()} word pairs for {index.meta.lemmasWithEntries.toLocaleString()} words,
              each occurring at least {index.meta.minFreq} times
              {index.meta.words ? ` in ${index.meta.words.toLocaleString()} words of text` : ''}
            </p>
          )}
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6">
        {/* Layers */}
        <div className="flex gap-1 mb-4 border-b border-gray-200" role="tablist" aria-label="Corpus">
          {LAYER_ORDER.map((key) => {
            const on = available.includes(key);
            return (
              <div key={key} className="flex items-center">
              <button
                type="button"
                role="tab"
                aria-selected={key === layer}
                disabled={!on}
                onClick={() => goLayer(key)}
                title={on ? undefined : 'In preparation'}
                className={`px-3 py-2 text-sm -mb-px border-b-2 transition-colors ${
                  key === layer
                    ? 'border-wine-600 text-wine-700 font-medium'
                    : on
                      ? 'border-transparent text-gray-600 hover:text-wine-700'
                      : 'border-transparent text-gray-400 cursor-not-allowed'
                }`}
              >
                {LAYERS[key].label}
                {!on && <span className="ml-1 text-[10px] uppercase tracking-wide">soon</span>}
              </button>
              {on && (
                <button
                  type="button"
                  onClick={() => openMethod(key)}
                  aria-label={`Method and sources: ${LAYERS[key].label}`}
                  title="Method and sources"
                  className="-ml-1 mr-1 p-1 rounded-full text-gray-400 hover:text-wine-700 hover:bg-wine-50 focus-visible:ring-2 focus-visible:ring-wine-600/40 outline-none"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              )}
              </div>
            );
          })}
        </div>

        {/* Search */}
        <form onSubmit={(e) => { e.preventDefault(); goSearch(query); }} className="mb-6">
          <div className="relative">
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type a word, with or without tashkīl..."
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
          <ArabicKeyboard inputRef={inputRef} value={query} onChange={setQuery} onEnter={() => goSearch(query)} />
          <div className="flex flex-wrap gap-2 mt-3">
            {L10.examples.map((ex) => (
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

        {loadError && (
          <p className="text-center py-12 text-gray-500">Could not load the collocation data. Please refresh the page.</p>
        )}
        {!index && !loadError && (
          <p className="text-center py-12 animate-pulse text-gray-500">Loading collocation data...</p>
        )}

        {index && result?.type === 'none' && (
          <div className="text-center py-12 text-gray-500">
            <p className="text-lg mb-1">Word not found in {L10.corpus}</p>
            <p className="text-sm">Check the spelling, or try the word without prefixes</p>
          </div>
        )}

        {index && result?.type === 'multi' && (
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
                    <span className="font-arabic" lang="ar">{POS_AR[L[1]]}</span> ({POS_LABELS[L[1]]}) · {L[3].toLocaleString()}× in {L10.corpus}{!L[4] && ' · no collocations recorded'}
                  </span>
                  <span className="font-arabic text-lg sm:text-xl text-wine-700 font-semibold" dir="rtl" lang="ar">{L[0]}</span>
                </button>
              );
            })}
          </div>
        )}

        {index && result?.type === 'lemma' && (
          <div>
            <div className="bg-gray-200/80 px-4 sm:px-5 py-3 flex flex-wrap items-baseline gap-x-4" dir="rtl">
              <h2 className="font-arabic text-3xl sm:text-4xl text-wine-700 font-bold" dir="rtl" lang="ar">{result.L[0]}</h2>
              <span className="text-xl sm:text-2xl text-gray-600">
                <span className="font-arabic" lang="ar">{POS_AR[result.L[1]]}</span>{' '}
                <bdi dir="ltr" className="italic text-base sm:text-lg text-gray-500">({POS_LABELS[result.L[1]]?.toLowerCase()})</bdi>
              </span>
            </div>
            <div className="mt-2 mb-6 flex flex-wrap justify-end gap-x-4 gap-y-1 text-xs sm:text-sm text-gray-500">
              <span>{result.L[3].toLocaleString()}× in {L10.corpus}</span>
              {result.L[2] && (
                <Link to={`/tools/roots?root=${encodeURIComponent(result.L[2])}`} className="text-wine-700 hover:underline">
                  Root <span className="font-arabic" lang="ar">{result.L[2].split('').join(' ')}</span> in Tasreef →
                </Link>
              )}
            </div>

            {!result.entry && (
              <p className="text-center py-8 text-gray-500 text-sm">
                No pattern with this word occurs {index.meta.minFreq} or more times in {L10.corpus}.
              </p>
            )}

            <div className="space-y-5">
              {groups.map((g) => (
                <PatternBlock
                  key={`${result.id}:${g.key}`}
                  layer={layer}
                  books={index.meta.books}
                  group={g}
                  head={result.L}
                  lemmaById={lemmaById}
                  openIdx={open?.startsWith(`${g.key}:`) ? Number(open.split(':')[1]) : null}
                  onToggle={(i) => setOpen(open === `${g.key}:${i}` ? null : `${g.key}:${i}`)}
                  onOpenLemma={(id) => lemmaById(id)?.[4] && goLemma(id)}
                  onRead={(ex) => setReading({ s: ex.s, a: ex.a, words: ex.t.split(' ').filter((_, k) => ex.h.includes(k)) })}
                />
              ))}
            </div>
          </div>
        )}

        {index && !result && (
          <div className="text-center py-12 text-gray-400">
            <BookOpen className="h-12 w-12 mx-auto mb-3 opacity-50" />
            <p className="text-base">Search a noun, verb or adjective</p>
          </div>
        )}

      </div>

      {reading && (
        <VerseReader sura={reading.s} aya={reading.a} highlight={reading.words} onClose={() => setReading(null)} />
      )}
      {method && <CollocationMethod layer={method.layer} meta={method.meta} onClose={closeMethod} />}
    </>
  );
}

const TATWEEL = String.fromCharCode(0x0640);
function prepText(prep) {
  return PREFIX_PREPS.has(prep) ? `${prep}${TATWEEL}` : prep;
}

const INLINE_EXAMPLES = 3; // collocates in a pattern that show an example inline
const SHOWN = 15; // collocates listed before "more"

// `muted` keeps the pair only slightly darker (inline examples); otherwise it is highlighted.
function ExampleText({ ex, className, muted }) {
  return (
    <span className={className} dir="rtl" lang="ar">
      {ex.pre ? '… ' : ''}
      {toMushafFont(ex.t).split(' ').map((w, k) => (
        <span key={k}>
          {k > 0 && ' '}
          {ex.h.includes(k)
            ? <span className={muted ? 'text-gray-800' : 'text-wine-700 bg-wine-50 rounded px-0.5'}>{w}</span>
            : w}
        </span>
      ))}
      {ex.post ? ' …' : ''}
    </span>
  );
}

// The collocate as it reads beside the headword: آمَنَ [بـ اللَّه], [أَقامَ] الصَّلاة.
function CollocateText({ group, item, col }) {
  const colEl = col ? col[0] : <span className="font-normal text-gray-400">ضمير <span className="font-sans text-xs">(pronoun)</span></span>;
  if (!item.prep) return colEl;
  const prepEl = <span className="text-wine-700">{prepText(item.prep)}</span>;
  return group.order === 'hc' ? <>{prepEl} {colEl}</> : <>{colEl} {prepEl}</>;
}

function ExampleRef({ layer, ex, onRead, books }) {
  if (layer === 'quran') {
    return (
      <button
        type="button"
        onClick={() => onRead(ex)}
        className="font-sans text-xs text-gray-400 hover:text-wine-700 align-middle"
        title={`Read ${SURAH_NAMES[ex.s] || `Surah ${ex.s}`} ${ex.s}:${ex.a}`}
        dir="ltr"
      >
        ({ex.s}:{ex.a})
      </button>
    );
  }
  if (layer === 'classical') {
    const label = bookLabel(books?.[ex.b]);
    return label ? (
      <span className="inline-flex align-middle text-gray-400 cursor-help" title={label} aria-label={`Source: ${label}`}>
        <BookOpen className="h-3 w-3" />
      </span>
    ) : null;
  }
  if (!ex.w) return null;
  return (
    <a
      href={wikiUrl(ex.w)}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex align-middle text-gray-400 hover:text-wine-700"
      title={`Wikipedia: ${ex.w}`}
      aria-label={`Source: Wikipedia, ${ex.w}`}
    >
      <ExternalLink className="h-3 w-3" />
    </a>
  );
}

function PatternBlock({ layer, books, group, head, lemmaById, openIdx, onToggle, onOpenLemma, onRead }) {
  const [all, setAll] = useState(false);
  const items = group.items;
  const shown = all ? items : items.slice(0, SHOWN);
  // Examples are set apart from the bold Naskh collocates: Mushaf script for
  // āyāt, a smaller sans for modern sentences.
  const exFont = layer === 'quran' ? 'font-quran' : 'font-arabic-sans';
  const inlineEx = layer === 'quran' ? 'text-gray-500' : 'text-[0.82em] text-gray-500';
  const opened = openIdx !== null ? items[openIdx] : null;
  const openedCol = opened && opened.c !== null ? lemmaById(opened.c) : null;

  return (
    <section>
      <p className="font-arabic text-lg sm:text-xl leading-[2.3] text-gray-800" dir="rtl" lang="ar">
        <span className="text-orange-600 underline underline-offset-[6px] decoration-orange-300 ml-1.5">
          {group.ar.split('~').map((part, i, arr) => (
            <span key={i}>
              {part}
              {i < arr.length - 1 && head[0]}
            </span>
          ))}
        </span>
        <bdi dir="ltr" className="font-sans text-[11px] sm:text-xs uppercase tracking-wide text-orange-600/80 ml-2">
          ({group.en.replace('~', 'word')})
        </bdi>{' '}
        {shown.map((item, i) => (
          <span key={`${item.c}-${item.prep || ''}`}>
            {i > 0 && <span className="text-gray-400 mx-1.5">|</span>}
            <button
              type="button"
              onClick={() => onToggle(i)}
              aria-expanded={openIdx === i}
              title={`${item.freq}× — show examples`}
              className={`font-bold rounded hover:text-wine-700 ${openIdx === i ? 'text-wine-700 bg-wine-50 px-0.5' : 'text-gray-900'}`}
            >
              <CollocateText group={group} item={item} col={item.c === null ? null : lemmaById(item.c)} />
            </button>
            {i < INLINE_EXAMPLES && item.ex[0] && (
              <>
                {' '}
                <ExampleText ex={item.ex[0]} muted className={`${exFont} ${inlineEx}`} />{' '}
                <ExampleRef layer={layer} ex={item.ex[0]} onRead={onRead} books={books} />
              </>
            )}
          </span>
        ))}
        {items.length > shown.length && (
          <>
            <span className="text-gray-400 mx-1.5">|</span>
            <button type="button" onClick={() => setAll(true)} className="font-sans text-xs sm:text-sm text-wine-600 hover:underline" dir="ltr">
              +{items.length - shown.length} more
            </button>
          </>
        )}
      </p>

      {opened && (
        <div className="mt-2 bg-gray-50 border border-gray-200 rounded-lg p-3 space-y-2">
          <div className="flex items-baseline justify-between gap-3 text-xs text-gray-500">
            <span>{opened.freq}× in this pattern</span>
            <button type="button" onClick={() => onToggle(openIdx)} className="hover:text-wine-700">Close</button>
          </div>
          {opened.ex.map((ex, k) => (
            <div key={k} className="bg-white border border-gray-200 rounded-lg p-3">
              <ExampleText ex={ex} className={`block ${exFont} ${layer === 'quran' ? 'text-xl sm:text-2xl leading-[2.1]' : 'text-base sm:text-lg leading-[2]'} text-gray-800`} />
              {layer === 'quran' ? (
                <button
                  type="button"
                  onClick={() => onRead(ex)}
                  className="mt-1 inline-flex items-center gap-1 text-[11px] sm:text-xs text-gray-400 hover:text-wine-700"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  {SURAH_NAMES[ex.s] || `Surah ${ex.s}`} ({ex.s}:{ex.a}) · Read āyah
                </button>
              ) : layer === 'classical' ? (
                books?.[ex.b] && (
                  <p className="mt-1 flex items-center gap-1 text-[11px] sm:text-xs text-gray-400">
                    <BookOpen className="h-3.5 w-3.5 shrink-0" />
                    <bdi dir="rtl" lang="ar" className="font-arabic">{books[ex.b][0]}</bdi>
                    <span>—</span>
                    <bdi dir="rtl" lang="ar" className="font-arabic">{books[ex.b][1]}</bdi>
                    <span>(d. {books[ex.b][2]} AH)</span>
                  </p>
                )
              ) : ex.w && (
                <a
                  href={wikiUrl(ex.w)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1 text-[11px] sm:text-xs text-gray-400 hover:text-wine-700"
                >
                  <ExternalLink className="h-3 w-3" />
                  Wikipedia: <bdi dir="rtl" lang="ar" className="font-arabic">{ex.w}</bdi>
                </a>
              )}
            </div>
          ))}
          {openedCol?.[4] ? (
            <button type="button" onClick={() => onOpenLemma(opened.c)} className="text-sm text-wine-600 hover:text-wine-700 font-medium">
              Collocations of <bdi dir="rtl" lang="ar" className="font-arabic">{openedCol[0]}</bdi> →
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}

export default Collocations;
