import { useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Play, Square, Mic, Upload } from 'lucide-react';
import useRecorder, { fmtTime } from '../hooks/useRecorder';
import { LETTERS, GROUPS } from '../features/makharij/letters';
import { listRecordings, saveRecording, deleteRecording, MAX_BYTES, ALLOWED } from '../features/makharij/recordings';

// Makhārij Explorer · Recordings: staff record or upload the sākin syllable of each letter (owner approved the
// mockup, 2026-12-17). A saved recording plays in the explorer when the animation reaches the makhraj.
// `offline` (the e2e build) shows the page without contacting storage.
const btn = 'inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';
const primary = 'inline-flex items-center gap-1.5 rounded-md bg-wine-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-50';
const chip = (tone) => `rounded-full px-2 py-0.5 text-xs ${tone}`;
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export default function MakharijRecordings({ offline = false }) {
  const rec = useRecorder();
  const location = useLocation(); // carries the page that opened the explorer, so its Back still goes there
  const [saved, setSaved] = useState({}); // { id: { url, updated } }
  const [loaded, setLoaded] = useState(offline);
  const [active, setActive] = useState(null); // the letter being recorded, or holding an unsaved take
  const [busy, setBusy] = useState(null); // the letter being saved or deleted
  const [error, setError] = useState('');
  const audio = useRef(null);
  const fileFor = useRef(null);
  const fileInput = useRef(null);

  const refresh = async () => {
    if (offline) return;
    try { setSaved(await listRecordings()); } catch { setError('The recordings could not be loaded. Check the connection and reload the page.'); }
    setLoaded(true);
  };
  useEffect(() => { refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const play = (url) => {
    audio.current?.pause();
    audio.current = new Audio(url);
    audio.current.play().catch(() => setError('This recording could not be played.'));
  };

  const record = async (id) => {
    setError('');
    audio.current?.pause();
    rec.reset();
    setActive(id);
    await rec.start();
  };

  const save = async (id, blob) => {
    setBusy(id); setError('');
    try {
      await saveRecording(id, blob);
      if (id === active) { rec.reset(); setActive(null); }
      await refresh();
    } catch {
      setError('The recording could not be saved. Check the connection and try again.');
    }
    setBusy(null);
  };

  const remove = async (id, letter) => {
    if (!window.confirm(`Delete the recording of ${letter.syl.sakin}? The explorer will play nothing for this letter.`)) return;
    setBusy(id); setError('');
    try { await deleteRecording(id); await refresh(); } catch { setError('The recording could not be deleted. Try again.'); }
    setBusy(null);
  };

  const pickFile = (id) => { fileFor.current = id; fileInput.current.value = ''; fileInput.current.click(); };
  const onFile = (e) => {
    const f = e.target.files?.[0];
    const id = fileFor.current;
    if (!f || !id) return;
    if (!ALLOWED.includes(f.type)) { setError('Choose an mp3, m4a, wav, ogg or webm audio file.'); return; }
    if (f.size > MAX_BYTES) { setError('The file is larger than 5 MB. Choose a shorter recording.'); return; }
    save(id, f);
  };

  const count = LETTERS.filter((l) => saved[l.id]).length;
  const recError = rec.error && active ? rec.error : '';

  const row = (l) => {
    const id = l.id;
    const mine = active === id;
    const recording = mine && rec.state === 'recording';
    const pending = mine && rec.state === 'done' && rec.blob;
    const s = saved[id];
    const working = busy === id;
    const others = (active && !mine && rec.state === 'recording') || (busy && !working);
    return (
      <li key={id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 ${recording ? 'bg-wine-50' : ''}`}>
        <span className="w-8 shrink-0 text-center font-arabic text-2xl leading-none text-wine-700">{l.l}</span>
        <span className="w-14 shrink-0 text-center font-arabic text-2xl leading-none text-gray-900" dir="rtl">{l.syl.sakin}</span>
        <span className="min-w-0 flex-1">
          {recording ? (
            <span className="inline-flex items-center gap-2 text-sm font-medium text-wine-700" role="status">
              <span className="h-2 w-2 animate-pulse rounded-full bg-wine-700" /> Recording… {fmtTime(rec.elapsed)}
            </span>
          ) : working ? (
            <span className={chip('bg-gray-100 text-gray-600')} role="status">Saving…</span>
          ) : pending ? (
            <span className={chip('bg-amber-50 text-amber-800')}>Not saved yet</span>
          ) : s ? (
            <span className={chip('bg-green-50 text-green-800')}>Recorded · {fmtDate(s.updated)}</span>
          ) : (
            <span className={chip('bg-gray-100 text-gray-600')}>Not recorded</span>
          )}
          <span className="mt-1 block truncate text-xs text-gray-500">{l.mk.split(' · ').slice(1).join(' · ')}</span>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {recording ? (
            <button type="button" onClick={rec.stop} className={primary}><Square className="h-3.5 w-3.5" /> Stop</button>
          ) : pending ? (
            <>
              <button type="button" onClick={() => play(rec.blobUrl)} className={btn}><Play className="h-3.5 w-3.5" /> Play</button>
              <button type="button" onClick={() => record(id)} disabled={!!busy} className={btn}>Record again</button>
              <button type="button" onClick={() => save(id, rec.blob)} disabled={!!busy} className={primary}>Save</button>
            </>
          ) : s ? (
            <>
              <button type="button" onClick={() => play(s.url)} className={btn}><Play className="h-3.5 w-3.5" /> Play</button>
              {rec.supported && <button type="button" onClick={() => record(id)} disabled={others || working} className={btn}>Record again</button>}
              <button type="button" onClick={() => pickFile(id)} disabled={others || working} className={btn} aria-label={`Upload a file for ${l.syl.sakin}`}><Upload className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => remove(id, l)} disabled={others || working} className="px-2 py-1.5 text-sm text-gray-500 hover:text-red-700 disabled:opacity-50">Delete</button>
            </>
          ) : (
            <>
              {rec.supported && <button type="button" onClick={() => record(id)} disabled={others || working || !loaded} className={primary}><Mic className="h-3.5 w-3.5" /> Record</button>}
              <button type="button" onClick={() => pickFile(id)} disabled={others || working || !loaded} className="px-2 py-1.5 text-sm text-gray-600 underline-offset-2 hover:underline disabled:opacity-50">
                {rec.supported ? 'or upload a file' : 'Upload a file'}
              </button>
            </>
          )}
        </span>
      </li>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50 font-sans text-gray-900">
      <Helmet><title>Recordings · Makhārij Explorer</title></Helmet>
      <header className="flex h-14 items-center gap-3 border-b border-gray-200 bg-white px-3 sm:px-5">
        <Link to="/student/makharij" state={{ from: location.state?.from }} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100">
          <ArrowLeft className="h-4 w-4" /> Explorer
        </Link>
        <span className="h-5 w-px bg-gray-200" />
        <p className="min-w-0 truncate text-sm text-gray-500">Makhārij Explorer · <span className="font-medium text-gray-900">Recordings</span></p>
        <span className="ml-auto text-xs text-gray-500">Staff only</span>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight">Recordings</h1>
        <p className="mt-1 text-sm leading-6 text-gray-600">
          Pronounce each syllable once, clearly. The recording plays in the explorer when the animation reaches the makhraj. Saved recordings take effect immediately.
        </p>
        <p className="mt-3 text-sm text-gray-600"><span className="font-semibold text-gray-900">{count} of {LETTERS.length}</span> recorded</p>

        {(error || recError) && (
          <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800" role="alert">{error || recError}</p>
        )}
        {!rec.supported && (
          <p className="mt-4 rounded-md border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-600">This browser cannot record audio. Upload a recorded file instead.</p>
        )}

        {GROUPS.map((g) => (
          <section key={g.key} className="mt-6" aria-label={`${g.name}, ${g.where}`}>
            <h2 className="flex items-baseline gap-2 px-1 pb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
              {g.name}<span className="font-arabic text-sm normal-case tracking-normal text-gray-400" dir="rtl">{g.ar}</span>
              <span className="font-normal normal-case tracking-normal text-gray-400">· {g.where}</span>
            </h2>
            {(g.subs || [{ ids: g.ids }]).map((s) => (
              <div key={s.name || g.key} className={s.name ? 'mt-2' : ''}>
                {s.name && <h3 className="flex items-baseline gap-2 px-1 pb-1.5 text-xs text-gray-500"><span className="font-medium">{s.name}</span><span className="font-arabic text-sm text-gray-400" dir="rtl">{s.ar}</span></h3>}
                <ul className="divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200 bg-white">
                  {s.ids.map((id) => row(LETTERS.find((l) => l.id === id)))}
                </ul>
              </div>
            ))}
          </section>
        ))}

        <p className="mt-4 text-xs text-gray-500">
          The browser asks for permission to use the microphone the first time Record is pressed. Uploads: mp3, m4a, wav, ogg or webm, up to 5 MB.
        </p>
        <input ref={fileInput} type="file" accept="audio/*" className="hidden" onChange={onFile} />
      </main>
    </div>
  );
}
