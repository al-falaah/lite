import { useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { BookOpen, Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import StaffShell from '../components/layout/StaffShell';
import VersePicker from '../components/common/VersePicker';
import { Segmented, SelectMenu } from '../components/common/Picker';
import { normalizeUthmani } from '../utils/uthmani';

/*
 * Brand Studio: posters in one house style. A small label, a large headline
 * with one coloured phrase, a supporting line, a rule and the logo, with three
 * stepped arches in the corner. Pick a template, a colour and a size, fill in
 * the text, download a PNG (rendered client-side with html2canvas-pro).
 */

const SIZES = [
  { value: 'square', label: 'Square', w: 1080, h: 1080, note: 'Instagram feed' },
  { value: 'portrait', label: 'Portrait', w: 1080, h: 1350, note: 'Instagram feed' },
  { value: 'story', label: 'Story', w: 1080, h: 1920, note: 'Status and stories' },
  { value: 'wide', label: 'Wide', w: 1200, h: 675, note: 'X, LinkedIn, WhatsApp link' },
];

const THEMES = [
  { id: 'night', name: 'Night', bg: '#1f0d11', ink: '#ffffff', soft: '#d9c9cc', accent: '#c9a25b', rule: 'rgba(255,255,255,0.18)', logo: '/favicon-white.svg', arches: ['#7a2e39', '#c9a25b', '#efe4d2'] },
  { id: 'wine', name: 'Wine', bg: '#67262f', ink: '#ffffff', soft: '#f1dfe2', accent: '#efc98a', rule: 'rgba(255,255,255,0.25)', logo: '/favicon-white.svg', arches: ['#1f0d11', '#c9a25b', '#efe4d2'] },
  { id: 'paper', name: 'Paper', bg: '#f7f1e7', ink: '#1f0d11', soft: '#5b4a4d', accent: '#67262f', rule: 'rgba(31,13,17,0.15)', logo: '/favicon-wine.svg', arches: ['#67262f', '#c9a25b', '#1f0d11'] },
  { id: 'white', name: 'White', bg: '#ffffff', ink: '#111827', soft: '#4b5563', accent: '#67262f', rule: '#e5e7eb', logo: '/favicon-wine.svg', arches: ['#efe4d2', '#c9a25b', '#67262f'] },
];

const ARABIC_FONTS = [
  { value: 'kfgqpc', label: 'KFGQPC Hafs (mushaf, best for āyāt)', css: "'KFGQPC Hafs', 'Noto Naskh Arabic', serif", mushaf: true },
  { value: 'amiri', label: 'Amiri', css: "'Amiri', serif" },
  { value: 'quran', label: 'Amiri Quran', css: "'Amiri Quran', 'Amiri', serif" },
  { value: 'naskh', label: 'Noto Naskh Arabic', css: "'Noto Naskh Arabic', 'Amiri', serif" },
  { value: 'cairo', label: 'Cairo (sans)', css: "'Cairo', 'Amiri', sans-serif" },
  { value: 'plex', label: 'IBM Plex Sans Arabic', css: "'IBM Plex Sans Arabic', 'Amiri', sans-serif" },
];

// Field definitions. ar: Arabic input. quran: offers the verse picker.
const FIELDS = {
  kicker: { label: 'Label', kind: 'text' },
  headline: { label: 'Headline', kind: 'area', rows: 2, hint: 'Put [brackets] around the words to colour.' },
  body: { label: 'Supporting line', kind: 'area', rows: 2 },
  arabic: { label: 'Arabic', kind: 'area', rows: 3, ar: true, quran: true },
  translation: { label: 'Translation', kind: 'area', rows: 3, hint: 'Put [brackets] around the words to colour.' },
  reference: { label: 'Reference', kind: 'text' },
  term: { label: 'Term', kind: 'text' },
  termAr: { label: 'Term in Arabic', kind: 'text', ar: true },
  definition: { label: 'Meaning', kind: 'area', rows: 3 },
  date: { label: 'Date', kind: 'text' },
  time: { label: 'Time', kind: 'text' },
  place: { label: 'Where', kind: 'text' },
  quote: { label: 'Quote', kind: 'area', rows: 3, hint: 'Put [brackets] around the words to colour.' },
  attribution: { label: 'Said by', kind: 'text' },
  footer: { label: 'Under the logo', kind: 'text' },
  word: { label: 'Word in Arabic', kind: 'text', ar: true },
  wordMeaning: { label: 'Translation', kind: 'text' },
  wordNote: { label: 'Grammar note', kind: 'text', hint: 'Optional, e.g. noun · plural كُتُب' },
  ex1Ar: { label: 'Example 1 in Arabic', kind: 'area', rows: 2, ar: true },
  ex1En: { label: 'Example 1 meaning', kind: 'text' },
  ex2Ar: { label: 'Example 2 in Arabic', kind: 'area', rows: 2, ar: true },
  ex2En: { label: 'Example 2 meaning', kind: 'text' },
  ex3Ar: { label: 'Example 3 in Arabic', kind: 'area', rows: 2, ar: true },
  ex3En: { label: 'Example 3 meaning', kind: 'text' },
};

const TEMPLATES = [
  {
    id: 'announcement', name: 'Announcement',
    fields: ['kicker', 'headline', 'body', 'footer'],
    sample: { kicker: 'Enrolment', headline: 'The [2027 intake] is now open.', body: "Tajwīd, Qur'an reading and Arabic. Live one-to-one classes online.", footer: 'tftmadrasah.nz/apply' },
  },
  {
    id: 'ayah', name: 'Āyah',
    fields: ['kicker', 'arabic', 'translation', 'reference'],
    sample: { kicker: 'Āyah of the week', arabic: 'فَإِنَّ مَعَ ٱلْعُسْرِ يُسْرًا', translation: 'For indeed, with hardship [comes ease].', reference: 'Al-Sharḥ 94:5' },
  },
  {
    id: 'term', name: 'Term',
    fields: ['kicker', 'term', 'termAr', 'definition', 'footer'],
    sample: { kicker: 'Term', term: 'Tajwīd', termAr: 'تَجْوِيد', definition: 'Giving every letter its right: its correct articulation and its qualities.', footer: '' },
  },
  {
    id: 'event', name: 'Event',
    fields: ['kicker', 'headline', 'date', 'time', 'place', 'footer'],
    sample: { kicker: 'Open class', headline: 'Try a tajwīd class [free].', date: 'Sat 10 Jan', time: '7:00 pm NZT', place: 'Online', footer: 'Register at tftmadrasah.nz' },
  },
  {
    id: 'quote', name: 'Quote',
    fields: ['kicker', 'arabic', 'quote', 'attribution', 'reference'],
    sample: { kicker: 'From the scholars', arabic: '', quote: 'Write the quote here. [Colour] the key words.', attribution: 'Name of the scholar', reference: 'Book, volume and page' },
  },
  {
    id: 'vocab', name: 'Vocabulary',
    fields: ['kicker', 'word', 'wordMeaning', 'wordNote', 'ex1Ar', 'ex1En', 'ex2Ar', 'ex2En', 'ex3Ar', 'ex3En', 'footer'],
    sample: {
      kicker: 'Word of the week', word: 'كِتَابٌ', wordMeaning: 'book', wordNote: 'noun · plural: كُتُبٌ',
      ex1Ar: 'هٰذَا كِتَابٌ', ex1En: 'This is a book.',
      ex2Ar: 'قَرَأْتُ الْكِتَابَ', ex2En: 'I read the book.',
      ex3Ar: '', ex3En: '', footer: '',
    },
  },
  {
    id: 'milestone', name: 'Milestone',
    fields: ['kicker', 'headline', 'body'],
    sample: { kicker: 'Graduation', headline: '[Our students] finished Tajwīd Mastery.', body: 'Congratulations to each of them and to their teachers.' },
  },
];

// "[word]" → coloured span. Returns React nodes; never injects HTML.
function Accent({ text, color }) {
  const parts = String(text || '').split(/(\[[^\]]+\])/g);
  return parts.map((p, i) => (p.startsWith('[') && p.endsWith(']')
    ? <span key={i} style={{ color }}>{p.slice(1, -1)}</span>
    : <span key={i}>{p}</span>));
}

const plainLen = (t) => String(t || '').replace(/[[\]]/g, '').length;
// Shrink type as text grows so long lines still fit.
const fit = (text, base, free, min = 0.55, rate = 0.012) =>
  base * Math.max(min, Math.min(1, 1 - (plainLen(text) - free) * rate));

function Poster({ tpl, f, theme, size, arFont, arches }) {
  const { w, h } = size;
  const tall = h / w;
  // Scale against the square design. Wide cards keep type larger than their
  // height alone would allow; stories get slightly larger type.
  const s = (Math.min(w, h * 1.15) / 1080) * (tall > 1.4 ? 1.12 : 1);
  const pad = 96 * s;
  const archW = 120 * s;
  const archSet = arches ? 3 * archW : 0;
  const archH = [540, 420, 310].map((x) => x * s * (tall > 1.4 ? 1.3 : 1));
  const bottomW = w - pad - archSet - 40 * s;
  // On wide cards the arches take the right side, so text stays left of them.
  const textW = tall < 0.7 ? bottomW : w - 2 * pad;
  const ar = (t) => (arFont.mushaf ? t : normalizeUthmani(t || ''));
  const t = theme;

  const kicker = f.kicker ? (
    <p style={{ fontWeight: 600, fontSize: 32 * s, color: t.ink, letterSpacing: '-0.01em', margin: 0 }}>{f.kicker}</p>
  ) : null;
  const headline = (text, free = 28) => (
    <h2 style={{ margin: `${52 * s}px 0 0`, fontWeight: 800, fontSize: fit(text, 116 * s, free), lineHeight: 1.03, letterSpacing: '-0.035em', color: t.ink, maxWidth: textW }}>
      <Accent text={text} color={t.accent} />
    </h2>
  );
  const body = (text) => (text ? (
    <p style={{ margin: `0 0 ${44 * s}px`, fontSize: 34 * s, lineHeight: 1.5, color: t.soft, maxWidth: bottomW }}>{text}</p>
  ) : null);
  const arabic = (text, base, free) => (text ? (
    <p dir="rtl" lang="ar" style={{ margin: `${56 * s}px 0 0`, fontFamily: arFont.css, fontSize: fit(text, base * s, free, 0.5, 0.01), lineHeight: 1.75, color: t.ink, textAlign: 'right', maxWidth: w - 2 * pad }}>{ar(text)}</p>
  ) : null);

  let top = null;
  let bottom = null;
  if (tpl.id === 'announcement' || tpl.id === 'milestone') {
    top = <>{kicker}{headline(f.headline)}</>;
    bottom = body(f.body);
  } else if (tpl.id === 'event') {
    top = (
      <>
        {kicker}
        {headline(f.headline)}
        <div style={{ marginTop: 56 * s, display: 'flex', gap: 56 * s, color: t.ink, flexWrap: 'wrap' }}>
          {[['Date', f.date], ['Time', f.time], ['Where', f.place]].filter(([, v]) => v).map(([k, v]) => (
            <div key={k}>
              <p style={{ margin: 0, fontSize: 26 * s, color: t.soft }}>{k}</p>
              <p style={{ margin: `${4 * s}px 0 0`, fontWeight: 700, fontSize: 44 * s, letterSpacing: '-0.02em' }}>{v}</p>
            </div>
          ))}
        </div>
      </>
    );
  } else if (tpl.id === 'ayah') {
    top = (
      <>
        {kicker}
        {arabic(f.arabic, 100, 40)}
        <p style={{ margin: `${24 * s}px 0 0`, fontWeight: 700, fontSize: fit(f.translation, 60 * s, 50, 0.6, 0.008), lineHeight: 1.2, letterSpacing: '-0.02em', color: t.ink, maxWidth: textW }}>
          <Accent text={f.translation} color={t.accent} />
        </p>
        {f.reference && <p style={{ margin: `${20 * s}px 0 0`, fontSize: 30 * s, color: t.soft }}>{f.reference}</p>}
      </>
    );
  } else if (tpl.id === 'term') {
    top = (
      <>
        {kicker}
        <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: `0 ${36 * s}px`, marginTop: 52 * s }}>
          <h2 style={{ margin: 0, fontWeight: 800, fontSize: fit(f.term, 128 * s, 10, 0.5, 0.04), letterSpacing: '-0.035em', color: t.accent }}>{f.term}</h2>
          {f.termAr && <span dir="rtl" lang="ar" style={{ fontFamily: arFont.css, fontSize: 104 * s, color: t.ink }}>{ar(f.termAr)}</span>}
        </div>
        <p style={{ margin: `${36 * s}px 0 0`, fontWeight: 600, fontSize: fit(f.definition, 52 * s, 80, 0.6, 0.006), lineHeight: 1.3, letterSpacing: '-0.015em', color: t.ink, maxWidth: textW }}>{f.definition}</p>
      </>
    );
  } else if (tpl.id === 'vocab') {
    const examples = [[f.ex1Ar, f.ex1En], [f.ex2Ar, f.ex2En], [f.ex3Ar, f.ex3En]].filter(([x, y]) => x || y);
    const k = examples.length > 2 ? 0.82 : 1; // three examples: smaller type
    // The grammar note may mix English and Arabic: give the Arabic runs the Arabic font.
    const mixed = (text) => String(text || '').split(/([؀-ۿ][؀-ۿ\s]*[؀-ۿ])/g).map((part, i) => (
      /[؀-ۿ]/.test(part)
        ? <span key={i} dir="rtl" lang="ar" style={{ fontFamily: arFont.css, fontSize: '1.2em' }}>{ar(part)}</span>
        : <span key={i}>{part}</span>));
    top = (
      <>
        {kicker}
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: `0 ${36 * s}px`, marginTop: 40 * s, maxWidth: w - 2 * pad }}>
          <h2 style={{ margin: 0, fontWeight: 800, fontSize: fit(f.wordMeaning, 96 * s * k, 10, 0.5, 0.03), letterSpacing: '-0.035em', color: t.ink }}>{f.wordMeaning}</h2>
          {f.word && <span dir="rtl" lang="ar" style={{ fontFamily: arFont.css, fontSize: fit(f.word, 132 * s * k, 8, 0.5, 0.04), lineHeight: 1.4, color: t.accent }}>{ar(f.word)}</span>}
        </div>
        {f.wordNote && <p style={{ margin: `${8 * s}px 0 0`, fontSize: 30 * s, color: t.soft }}>{mixed(f.wordNote)}</p>}
        {examples.length > 0 && (
          <div style={{ marginTop: 44 * s * k, maxWidth: bottomW }}>
            {examples.map(([exAr, exEn], i) => (
              <div key={i} style={{ borderTop: `${Math.max(1, 2 * s)}px solid ${t.rule}`, padding: `${22 * s * k}px 0` }}>
                {exAr && <p dir="rtl" lang="ar" style={{ margin: 0, fontFamily: arFont.css, fontSize: fit(exAr, 62 * s * k, 24, 0.55, 0.012), lineHeight: 1.6, color: t.ink, textAlign: 'right' }}>{ar(exAr)}</p>}
                {exEn && <p style={{ margin: `${4 * s}px 0 0`, fontSize: fit(exEn, 34 * s * k, 40, 0.7, 0.006), lineHeight: 1.35, color: t.soft }}>{exEn}</p>}
              </div>
            ))}
          </div>
        )}
      </>
    );
  } else if (tpl.id === 'quote') {
    top = (
      <>
        {kicker}
        {arabic(f.arabic, 80, 60)}
        <p style={{ margin: `${f.arabic ? 24 * s : 52 * s}px 0 0`, fontWeight: 700, fontSize: fit(f.quote, 64 * s, 60, 0.55, 0.008), lineHeight: 1.2, letterSpacing: '-0.025em', color: t.ink, maxWidth: textW }}>
          <Accent text={f.quote} color={t.accent} />
        </p>
        {(f.attribution || f.reference) && (
          <p style={{ margin: `${28 * s}px 0 0`, fontSize: 30 * s, color: t.soft }}>
            {f.attribution && <span style={{ fontWeight: 600, color: t.ink }}>{f.attribution}</span>}
            {f.attribution && f.reference ? ' · ' : ''}{f.reference}
          </p>
        )}
      </>
    );
  }

  const sub = tpl.fields.includes('footer') ? f.footer : '';

  return (
    <div style={{ width: w, height: h, background: t.bg, position: 'relative', overflow: 'hidden', fontFamily: "'Inter', sans-serif", boxSizing: 'border-box', display: 'flex', flexDirection: 'column', padding: `${(tall > 1.4 ? 320 : tall < 0.7 ? 110 : 144) * s}px ${pad}px ${88 * s}px` }}>
      <div>{top}</div>
      <div style={{ flex: 1 }} />
      <div>
        {bottom}
        <div style={{ width: bottomW }}>
          <div style={{ height: Math.max(1, 2 * s), background: t.rule }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 20 * s, marginTop: 32 * s }}>
            <img src={t.logo} alt="" style={{ width: 60 * s, height: 60 * s }} />
            <div style={{ lineHeight: 1.25 }}>
              <div style={{ fontWeight: 700, fontSize: 30 * s, color: t.ink, whiteSpace: 'nowrap' }}>The FastTrack Madrasah</div>
              {sub && <div style={{ fontSize: 24 * s, color: t.soft }}>{sub}</div>}
            </div>
          </div>
        </div>
      </div>
      {arches && t.arches.map((c, i) => (
        <div
          key={i}
          style={{
            position: 'absolute', bottom: 0, right: (2 - i) * archW, width: archW, height: archH[i],
            background: c, borderTopLeftRadius: archW / 2, borderTopRightRadius: archW / 2,
          }}
        />
      ))}
    </div>
  );
}

function useBoxSize() {
  const ref = useRef(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, box];
}

const INPUT = 'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 focus:border-wine-600 focus:outline-none focus:ring-2 focus:ring-wine-600/20 sm:text-sm';

export default function BrandStudio() {
  const captureRef = useRef(null);
  const [tplId, setTplId] = useState('announcement');
  const [themeId, setThemeId] = useState('night');
  const [sizeId, setSizeId] = useState('square');
  const [fontId, setFontId] = useState('kfgqpc');
  const [arches, setArches] = useState(true);
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(null);
  const [values, setValues] = useState(() => Object.fromEntries(TEMPLATES.map((t) => [t.id, { ...t.sample }])));

  const tpl = TEMPLATES.find((t) => t.id === tplId);
  const theme = THEMES.find((t) => t.id === themeId);
  const size = SIZES.find((x) => x.value === sizeId);
  const arFont = ARABIC_FONTS.find((x) => x.value === fontId);
  const f = values[tplId];
  const setField = (k, v) => setValues((all) => ({ ...all, [tplId]: { ...all[tplId], [k]: v } }));
  const hasArabic = tpl.fields.some((k) => FIELDS[k].ar);

  const insertAyah = (key) => ({ sura, aya, suraName, text }) => {
    setField(key, text);
    if (tpl.fields.includes('reference')) setField('reference', `${suraName} ${sura}:${aya}`);
    setPicker(null);
  };

  const [stageRef, stage] = useBoxSize();
  const scale = stage.w ? Math.min((stage.w - 16) / size.w, (stage.h - 16) / size.h, 1) : 0.4;

  const download = async () => {
    if (!captureRef.current) return;
    setBusy(true);
    try {
      await document.fonts?.ready;
      const html2canvas = (await import('html2canvas-pro')).default;
      const canvas = await html2canvas(captureRef.current, { scale: 1, useCORS: true, backgroundColor: theme.bg });
      const blob = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
      const filename = `tftm-${tpl.id}-${theme.id}-${size.value}-${new Date().toISOString().slice(0, 10)}.png`;
      const file = new File([blob], filename, { type: 'image/png' });
      const standalone = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
      if (standalone && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'The FastTrack Madrasah' }); return; } catch (e) { if (e?.name === 'AbortError') return; }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      if (standalone) window.open(url, '_blank');
    } catch (e) {
      console.error('Export failed', e);
      toast.error('Could not make the image. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const poster = <Poster tpl={tpl} f={f} theme={theme} size={size} arFont={arFont} arches={arches} />;

  return (
    <StaffShell wide>
      <Helmet><title>Brand studio | The FastTrack Madrasah</title></Helmet>
      <div className="flex flex-col lg:h-screen lg:flex-row">
        {/* Controls */}
        <div className="order-2 space-y-5 border-gray-200 bg-white p-5 text-sm lg:order-1 lg:w-80 lg:flex-none lg:overflow-y-auto lg:border-r">
          <h1 className="text-lg font-semibold">Brand studio</h1>
          <div>
            <p className="mb-1.5 font-medium">Template</p>
            <div className="grid grid-cols-2 gap-2">
              {TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTplId(t.id)}
                  className={`rounded-md px-2 py-1.5 text-xs ${t.id === tplId ? 'border-2 border-wine-700 font-medium text-gray-900' : 'border border-gray-300 text-gray-600 hover:border-gray-400'}`}
                >
                  {t.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 font-medium">Colour</p>
            <div className="flex gap-2.5" role="radiogroup" aria-label="Colour">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  role="radio"
                  aria-checked={t.id === themeId}
                  title={t.name}
                  onClick={() => setThemeId(t.id)}
                  className={`h-8 w-8 rounded-full border border-gray-300 ${t.id === themeId ? 'ring-2 ring-wine-700 ring-offset-2' : ''}`}
                  style={{ background: t.bg }}
                >
                  <span className="sr-only">{t.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 font-medium">Size</p>
            <Segmented size="sm" value={sizeId} onChange={setSizeId} options={SIZES} ariaLabel="Size" />
            <p className="mt-1 text-xs text-gray-500">{size.w} × {size.h} · {size.note}</p>
          </div>

          {tpl.fields.map((k) => {
            const d = FIELDS[k];
            return (
              <div key={k}>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor={`f-${k}`} className="font-medium">{d.label}</label>
                  {d.quran && (
                    <button type="button" onClick={() => setPicker(k)} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-wine-700 hover:bg-wine-50">
                      <BookOpen className="h-3.5 w-3.5" />Pick an āyah
                    </button>
                  )}
                </div>
                {d.kind === 'area' ? (
                  <textarea
                    id={`f-${k}`}
                    rows={d.rows}
                    dir={d.ar ? 'rtl' : undefined}
                    value={f[k] || ''}
                    onChange={(e) => setField(k, e.target.value)}
                    className={`${INPUT} resize-y ${d.ar ? 'text-lg leading-relaxed' : ''}`}
                    style={d.ar ? { fontFamily: "'Amiri', serif" } : undefined}
                  />
                ) : (
                  <input
                    id={`f-${k}`}
                    dir={d.ar ? 'rtl' : undefined}
                    value={f[k] || ''}
                    onChange={(e) => setField(k, e.target.value)}
                    className={INPUT}
                    style={d.ar ? { fontFamily: "'Amiri', serif" } : undefined}
                  />
                )}
                {d.hint && <p className="mt-1 text-xs text-gray-500">{d.hint}</p>}
              </div>
            );
          })}

          {hasArabic && (
            <div>
              <p className="mb-1.5 font-medium">Arabic font</p>
              <SelectMenu value={fontId} onChange={setFontId} options={ARABIC_FONTS} ariaLabel="Arabic font" />
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-2.5">
            <input type="checkbox" checked={arches} onChange={(e) => setArches(e.target.checked)} className="h-4 w-4 rounded border-gray-300 text-wine-700 focus:ring-wine-600" />
            <span>Corner arches</span>
          </label>
        </div>

        {/* Preview */}
        <div className="order-1 flex flex-1 flex-col items-center gap-4 bg-gray-50 p-4 sm:p-8 lg:order-2">
          <div ref={stageRef} className="flex h-[48vh] w-full flex-1 items-center justify-center lg:h-auto">
            <div className="overflow-hidden shadow-2xl" style={{ width: size.w * scale, height: size.h * scale }}>
              <div style={{ width: size.w, height: size.h, transform: `scale(${scale})`, transformOrigin: 'top left' }}>{poster}</div>
            </div>
          </div>
          <button onClick={download} disabled={busy} className="inline-flex items-center gap-2 rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-60">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Download PNG
          </button>
        </div>
      </div>

      {/* Full-size copy, off screen, for the PNG */}
      <div aria-hidden style={{ position: 'fixed', top: 0, left: -99999, pointerEvents: 'none' }}>
        <div ref={captureRef}>{poster}</div>
      </div>

      {picker && <VersePicker onInsert={insertAyah(picker)} onClose={() => setPicker(null)} />}
    </StaffShell>
  );
}
