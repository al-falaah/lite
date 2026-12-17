import { useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { listRecordings } from '../features/makharij/recordings';
import { ArrowLeft, Settings } from 'lucide-react';
import { toMushafFont } from '../utils/quran';
import QuranText from '../components/common/QuranText';
import { LETTERS, GROUPS, GROUP_START, audioSrc } from '../features/makharij/letters';
import { createSideView } from '../features/makharij/sideView';
import { createPalView } from '../features/makharij/palView';
import { createFrontView } from '../features/makharij/frontView';
import { createGlottisView } from '../features/makharij/glottisView';
import { createEngine } from '../features/makharij/engine';
import '../features/makharij/makharij.css';

// Makhārij Explorer, in the student portal's lesson-reader layout (owner approved redesign, 2026-12-16; light only).
const letters = LETTERS;
const START = 0; // the page opens on the first letter in the sidebar, ا (owner, 2026-12-17)
const SECOND_CAPTION = { pal: 'Roof of the mouth and tongue', front: 'The lips from the front', glottis: 'The vocal folds from above' };

// "Makhraj 8 · the side edge of the tongue" → ["Makhraj 8", "The side edge of the tongue"]
const splitMk = (mk) => {
  const [num, ...rest] = mk.split(' · ');
  const where = rest.join(' · ');
  return [num, where.charAt(0).toUpperCase() + where.slice(1)];
};

// Only at-Tajwīd al-Muṣawwar is cited on the page (owner, 2026-12-16): "… · at-Tajwīd al-Muṣawwar p. 116" → "p. 116"
const bookPages = (pg) => (pg.split(' · ').find((x) => x.startsWith('at-Tajwīd')) || '').replace('at-Tajwīd al-Muṣawwar ', '');

// home: where Back goes when we don't know the page the visitor came from (the gate sets it by role).
export default function MakharijExplorer({ home = '/student' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const sideRef = useRef(null);
  const palRef = useRef(null);
  const frontRef = useRef(null);
  const glottisRef = useRef(null);
  const engineRef = useRef(null);
  const viewsRef = useRef([]);
  const recordingsRef = useRef({}); // the owner's saved recordings, by letter id
  const audioRef = useRef(null); // the recording now playing
  const autoplayRef = useRef(false); // set by a click on a letter, so the new letter plays
  const { profile } = useAuth();
  const stageRef = useRef(null);
  const [index, setIndex] = useState(START);
  const [status, setStatus] = useState('Press Play to show the articulation of this letter.');
  const [playLabel, setPlayLabel] = useState('Play');
  const [slow, setSlow] = useState(false);
  const [hold, setHold] = useState(false);
  const [labels, setLabels] = useState(true);
  const letter = letters[index];
  const [mkNum, mkWhere] = splitMk(letter.mk);

  useEffect(() => {
    const views = [createSideView(sideRef.current), createPalView(palRef.current), createFrontView(frontRef.current), createGlottisView(glottisRef.current)];
    viewsRef.current = views;
    // Play the saved recording of the syllable (from storage), or a file bundled in ./audio; with none, return nothing.
    // `started` settles once the sound is actually playing (or fails, or after 1.5 s), so the movement can start with
    // it; `ended` settles when it ends (or after 8 s at most), so the mouth stays at the makhraj until then.
    const onSound = (l) => {
      const src = recordingsRef.current[l.id]?.url || audioSrc(l.id);
      if (!src) return null;
      audioRef.current?.pause();
      const a = new Audio(src);
      audioRef.current = a;
      let begin;
      const started = new Promise((r) => { begin = r; setTimeout(r, 1500); });
      const ended = new Promise((done) => {
        const t = setTimeout(done, 8000);
        const end = () => { clearTimeout(t); begin(); done(); };
        a.addEventListener('playing', begin);
        a.addEventListener('ended', end); a.addEventListener('error', end); a.addEventListener('pause', end);
        a.play().catch(end);
      });
      return { started, ended };
    };
    // One listing of the recordings bucket; if it fails (or in the e2e build) the explorer stays silent.
    if (import.meta.env.MODE !== 'e2e') listRecordings().then((r) => { recordingsRef.current = r; }).catch(() => {});
    const engine = createEngine({ views, onStatus: setStatus, onPlayLabel: setPlayLabel, onSound });
    engineRef.current = engine;
    return () => { engine.destroy(); audioRef.current?.pause(); };
  }, []);

  useEffect(() => {
    audioRef.current?.pause();
    engineRef.current.setLetter(letter);
    if (autoplayRef.current) { autoplayRef.current = false; engineRef.current.play(); }
  }, [letter]);
  useEffect(() => {
    // Scroll only the letter list (the sidebar, or the row on phones), never the page around it.
    document.querySelectorAll(`[data-letter="${letter.id}"]`).forEach((b) => {
      const box = b.closest('[data-letter-list]');
      if (!box || !b.offsetParent) return;
      const r = b.getBoundingClientRect(), c = box.getBoundingClientRect();
      if (r.top < c.top) box.scrollTop -= c.top - r.top + 8;
      else if (r.bottom > c.bottom) box.scrollTop += r.bottom - c.bottom + 8;
      if (r.left < c.left) box.scrollLeft -= c.left - r.left + 8;
      else if (r.right > c.right) box.scrollLeft += r.right - c.right + 8;
    });
  }, [letter]);
  useEffect(() => { engineRef.current.setSlow(slow); }, [slow]);
  useEffect(() => { engineRef.current.setHold(hold); }, [hold]);
  useEffect(() => { viewsRef.current.forEach((v) => v.showLabels(labels)); }, [labels]);

  // Keys: space plays, ↑ ↓ move to the previous or next letter, 1–4 jump to the first letter of each area,
  // L shows or hides labels.
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT' || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === ' ') { e.preventDefault(); engineRef.current.play(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => Math.min(letters.length - 1, i + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => Math.max(0, i - 1)); }
      else if (e.key.length === 1 && e.key >= '1' && e.key <= String(GROUPS.length)) setIndex(GROUP_START[+e.key - 1]);
      else if (e.key === 'l' || e.key === 'L') setLabels((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Back goes to the page that opened the explorer (the links pass it as state.from, and the Recordings page hands it
  // back), else to the visitor's own home. Not history: after a visit to Recordings that would loop between the two.
  const from = location.state?.from;
  const goBack = () => navigate(from || home);
  const fullScreen = () => {
    try { document.fullscreenElement ? document.exitFullscreen() : stageRef.current.requestFullscreen().catch(() => {}); } catch { /* not supported */ }
  };

  // Clicking a letter plays it at once (owner, 2026-12-18); the arrow keys and opening the page do not.
  const pick = (i) => {
    if (i === index) { engineRef.current.play(); return; }
    autoplayRef.current = true;
    setIndex(i);
  };

  const letterButton = (l, i, compact) => {
    const active = i === index;
    if (compact) {
      return (
        <button key={l.id} data-letter={l.id} onClick={() => pick(i)} aria-pressed={active} aria-label={'Letter ' + l.l + (l.jawf && l.id !== 'alif' ? ', madd' : '') + (l.variant ? ', ' + l.variant : '')}
          className={`shrink-0 rounded-md px-3 py-1.5 font-arabic text-2xl leading-none ${active ? 'bg-white text-wine-700 shadow-sm ring-1 ring-gray-200' : 'text-gray-600 hover:bg-white/70'}`}>
          {l.l}
        </button>
      );
    }
    return (
      <button key={l.id} data-letter={l.id} onClick={() => pick(i)} aria-pressed={active} aria-label={'Letter ' + l.l + (l.jawf && l.id !== 'alif' ? ', madd' : '') + (l.variant ? ', ' + l.variant : '')}
        className={`flex w-full items-center gap-3 rounded-md px-2 py-2 text-left ${active ? 'bg-white shadow-sm ring-1 ring-gray-200' : 'text-gray-600 hover:bg-white/70'}`}>
        <span className={`w-8 shrink-0 text-center font-arabic text-2xl leading-none ${active ? 'text-wine-700' : ''}`}>{l.l}</span>
        <span className={`min-w-0 truncate ${active ? 'font-medium text-gray-900' : ''}`}><QuranText text={l.short} /></span>
      </button>
    );
  };

  return (
    <div className="mkx mashq-vars fixed inset-0 z-40 flex flex-col bg-white font-sans text-gray-900">
      <Helmet><title>Makhārij Explorer</title></Helmet>

      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-gray-200 px-3 sm:px-5">
        <button onClick={goBack} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <span className="h-5 w-px bg-gray-200" />
        <p className="min-w-0 truncate text-sm text-gray-500">Tajwīd · <span className="font-medium text-gray-900">Makhārij Explorer</span></p>
        <span className="ml-auto hidden text-xs text-gray-500 md:block">Keys: space plays · ↑ ↓ letter · 1–4 area · L labels</span>
        {profile?.is_admin && ['director', 'academic_dean'].includes(profile.role) && (
          <Link to="/student/makharij/recordings" state={{ from }} className="ml-auto shrink-0 rounded-md px-2 py-1.5 text-sm font-medium text-wine-700 hover:bg-wine-50 md:ml-3">Recordings</Link>
        )}
      </header>

      <div className="flex min-h-0 flex-1">
        <aside data-letter-list className="hidden w-72 shrink-0 overflow-y-auto border-r border-gray-200 bg-gray-50 lg:block">
          <nav className="space-y-0.5 p-3 text-sm" aria-label="Letter">
            <p className="px-2 pb-1 pt-1 text-xs font-medium text-gray-500">Letters · sākin</p>
            {GROUPS.map((g) => (
              <div key={g.key} role="group" aria-label={`${g.name}, ${g.where}`}>
                <p className="flex items-baseline gap-2 whitespace-nowrap px-2 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  <span className="shrink-0">{g.name}</span>
                  <span className="shrink-0 font-arabic text-sm normal-case tracking-normal text-gray-400" dir="rtl">{g.ar}</span>
                  <span className="min-w-0 truncate font-normal normal-case tracking-normal text-gray-400">· {g.where}</span>
                </p>
                {(g.subs || [{ ids: g.ids }]).map((s) => (
                  <div key={s.name || g.key} role={s.name ? 'group' : undefined} aria-label={s.name ? `${s.name} of the tongue` : undefined}>
                    {s.name && (
                      <p className="flex items-baseline gap-2 whitespace-nowrap pb-0.5 pl-3 pr-2 pt-2 text-xs text-gray-500">
                        <span className="shrink-0 font-medium">{s.name}</span>
                        <span className="shrink-0 font-arabic text-sm text-gray-400" dir="rtl">{s.ar}</span>
                      </p>
                    )}
                    {letters.map((l, i) => (s.ids.includes(l.id) ? letterButton(l, i, false) : null))}
                  </div>
                ))}
              </div>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 overflow-y-auto bg-gray-50">
          {/* Phones and tablets: the letters as a row */}
          <nav data-letter-list className="flex gap-1 overflow-x-auto border-b border-gray-200 px-3 py-2 lg:hidden" aria-label="Letter">
            {GROUPS.map((g) => (
              <div key={g.key} role="group" aria-label={`${g.name}, ${g.where}`} className="flex shrink-0 items-center gap-1">
                <span className="shrink-0 pl-2 pr-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">{g.name}</span>
                {letters.map((l, i) => (l.group === g.key ? letterButton(l, i, true) : null))}
              </div>
            ))}
          </nav>

          <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-6">
            <div className="flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-wine-700">{mkNum}</p>
                <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{mkWhere}</h1>
                <p className="mt-1 text-sm text-gray-500"><i>at-Tajwīd al-Muṣawwar</i>, Dr Ayman Rushdi Suwaid, {bookPages(letter.pg)}</p>
                {letter.rise && (
                  <p className="mt-2 inline-flex items-center gap-2 rounded-md bg-wine-50 px-2.5 py-1 text-sm text-wine-700">
                    <span className="font-arabic" dir="rtl">اسْتِعْلَاء</span>
                    <span>Istiʿlāʾ: the back of the tongue rises, so {letter.l} is heavy.</span>
                  </p>
                )}
              </div>
              <p className="shrink-0 font-arabic text-4xl leading-none text-gray-900 sm:text-5xl" dir="rtl">{letter.syl.sakin}</p>
            </div>

            <section ref={stageRef} className="mkx-stage mt-5 rounded-lg border border-gray-200 bg-white" aria-label="Animation">
              <div className={`grid gap-px bg-gray-100 ${letter.second === 'none' ? '' : 'sm:grid-cols-[1.55fr_1fr]'}`}>
                <figure className="m-0 bg-white p-3" data-testid="side-view">
                  <figcaption className="mb-1 text-xs font-medium text-gray-500">Side view</figcaption>
                  <svg ref={sideRef} viewBox="10 92 570 468" role="img" aria-label="Side view of the mouth and throat"
                    className={`mx-auto w-full max-h-[calc(100dvh-22rem)] ${letter.second === 'none' ? 'max-w-[680px]' : ''}`} />
                </figure>
                {/* The book has no second picture for some letters (ع ح غ خ); then the side view stands alone. */}
                <figure className={`m-0 bg-white p-3 ${letter.second === 'none' ? '!hidden' : ''}`} data-testid="second-view">
                  <figcaption className="mb-1 text-xs font-medium text-gray-500">{SECOND_CAPTION[letter.second]}</figcaption>
                  <svg ref={palRef} viewBox="0 -28 360 730" role="img" className={`mx-auto w-full max-w-[300px] max-h-[calc(100dvh-22rem)] ${letter.second === 'pal' ? '' : '!hidden'}`}
                    aria-label="The roof of the mouth and the upper teeth seen from below" />
                  <svg ref={frontRef} viewBox="0 0 360 330" role="img" className={`mx-auto w-full max-w-[360px] max-h-[calc(100dvh-22rem)] ${letter.second === 'front' ? '' : '!hidden'}`}
                    aria-label="The lips seen from the front" />
                  <svg ref={glottisRef} viewBox="0 0 360 330" role="img" className={`mx-auto w-full max-w-[360px] max-h-[calc(100dvh-22rem)] ${letter.second === 'glottis' ? '' : '!hidden'}`}
                    aria-label="The vocal folds seen from above" />
                </figure>
              </div>
              <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 rounded-b-lg border-t border-gray-200 bg-white px-4 py-3">
                <button onClick={() => engineRef.current.play()}
                  className="min-w-[96px] rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wine-700">
                  {playLabel}
                </button>
                <p className="min-w-0 flex-1 text-sm text-gray-500" role="status">{status}</p>
                <details className="relative">
                  <summary aria-label="Settings" title="Settings" className="inline-flex cursor-pointer list-none items-center rounded-md p-2 text-gray-500 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-wine-700 [&::-webkit-details-marker]:hidden">
                    <Settings className="h-5 w-5" />
                  </summary>
                  <div className="absolute bottom-12 right-0 z-10 grid w-[min(320px,86vw)] gap-1 rounded-lg border border-gray-200 bg-white p-3 text-sm shadow-lg">
                    <label className="flex min-h-[40px] items-center gap-3"><input type="checkbox" className="h-4 w-4 accent-wine-700" checked={slow} onChange={(e) => setSlow(e.target.checked)} /> Slow motion</label>
                    <label className="flex min-h-[40px] items-center gap-3"><input type="checkbox" className="h-4 w-4 accent-wine-700" checked={hold} onChange={(e) => setHold(e.target.checked)} /> Stop at the makhraj until I press Play again</label>
                    <label className="flex min-h-[40px] items-center gap-3"><input type="checkbox" className="h-4 w-4 accent-wine-700" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> Show labels</label>
                    <button onClick={fullScreen} className="mt-1 rounded-md border border-gray-300 px-3 py-2 text-left font-medium text-gray-700 hover:bg-gray-50">Full screen</button>
                  </div>
                </details>
              </div>
            </section>

            <section className="mt-5 rounded-lg border border-gray-200 bg-white p-5">
              <p className="text-sm leading-6 text-gray-700"><QuranText text={letter.en} /></p>
              {letter.id === 'dad' && <p className="mt-2 text-sm leading-6 text-gray-700">ض can be said from both sides of the tongue, as shown, or from one side only.</p>}
              <p className="mt-2 text-sm leading-6 text-gray-500"><QuranText text={letter.cf} /></p>
              <div className="mt-3 flex flex-wrap gap-6 font-quran text-3xl leading-[1.9] text-gray-900" dir="rtl" aria-label="In the Qur'an">{letter.ex.map((w) => <span key={w}>{toMushafFont(w)}</span>)}</div>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
