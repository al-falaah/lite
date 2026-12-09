import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { toast } from 'sonner';
import { Check, ChevronLeft, X } from 'lucide-react';
import OralPassage from '../components/oral/OralPassage';
import RecordBox from '../components/oral/RecordBox';
import VoiceNote from '../components/common/VoiceNote';
import useRecorder from '../hooks/useRecorder';
import {
  startOralTest, viewOralTest, chooseNumber, answerQuestion, submitOralTest, saveReading, signAudio,
  milestoneTitle, passageRef, itemDone,
} from '../services/oralTests';

// Student: a recorded oral test. Pick numbers from the pool; for each, read
// the passage aloud and record it, then answer 1–3 tajweed questions on
// highlighted words. After submitting, the tajweed part is marked at once;
// the reading waits for the teacher.

const BTN = 'inline-flex items-center justify-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';
const BTN_PRIMARY = 'inline-flex items-center justify-center gap-1.5 rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:bg-gray-200 disabled:text-gray-400';
const BACK = '/student?tab=assessment';
const fmt = (n) => (n == null ? '–' : Number(n) % 1 ? Number(n).toFixed(1) : String(Number(n)));

function Option({ o, picked, correct, wrong, onClick, disabled }) {
  const tone = correct ? 'border-green-400 bg-green-50' : wrong ? 'border-red-300 bg-red-50' : picked ? 'border-wine-400 bg-wine-50' : 'border-gray-300 bg-white hover:bg-gray-50';
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`flex w-full items-center gap-2 rounded-lg border px-4 py-3 text-left text-sm ${tone} disabled:cursor-default`}>
      <span dir="rtl" lang="ar" className="font-arabic text-lg">{o.ar}</span>
      <span className="text-gray-600">({o.tr})</span>
      {correct && <Check className="ml-auto h-4 w-4 text-green-700" />}
      {wrong && <X className="ml-auto h-4 w-4 text-red-700" />}
    </button>
  );
}

function Shell({ title, sub, onBack, children }) {
  return (
    <div className="min-h-screen bg-[#fdf6e8]">
      <div className="sticky top-0 z-10 border-b border-amber-200 bg-white/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          {onBack
            ? <button onClick={onBack} className="-ml-1 rounded p-1 text-gray-600 hover:bg-gray-100" aria-label="Back"><ChevronLeft className="h-5 w-5" /></button>
            : <Link to={BACK} className="-ml-1 rounded p-1 text-gray-600 hover:bg-gray-100" aria-label="Back to tests"><ChevronLeft className="h-5 w-5" /></Link>}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-gray-900">{title}</p>
            {sub && <p className="truncate text-xs text-gray-500">{sub}</p>}
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-2xl px-4 py-6">{children}</div>
    </div>
  );
}

export default function OralTest() {
  const { programId, type, milestoneIndex } = useParams();
  const [params] = useSearchParams();
  const viewId = params.get('id'); // a finished attempt, opened from the Tests table
  const [test, setTest] = useState(null);
  const [error, setError] = useState(null);
  const [openN, setOpenN] = useState(null);
  const [step, setStep] = useState(0); // 0 = reading, k = question k
  const [asking, setAsking] = useState(null); // number waiting for confirmation
  const [busy, setBusy] = useState(false);
  const title = `${milestoneTitle(programId, type, milestoneIndex)} test`.replace('Final exam test', 'Final exam');

  const reload = useCallback(async (id) => { const v = await viewOralTest(id); setTest(v); return v; }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const id = viewId || await startOralTest(programId, type, milestoneIndex);
        const v = await viewOralTest(id);
        if (live) setTest(v);
      } catch (e) { if (live) setError(e.message); }
    })();
    return () => { live = false; };
  }, [programId, type, milestoneIndex, viewId]);

  if (error) {
    return (
      <Shell title={title}>
        <div className="rounded-lg border border-gray-200 bg-white p-6 text-center text-sm text-gray-700">
          <p>{error}</p>
          <Link to={BACK} className={`${BTN} mt-4`}>Back to tests</Link>
        </div>
      </Shell>
    );
  }
  if (!test) return <Shell title={title}><p className="py-10 text-center text-sm text-gray-500">Loading…</p></Shell>;
  if (test.status !== 'in_progress') return <Results test={test} title={title} />;

  const items = test.items;
  const item = openN ? items.find((i) => i.n === openN) : null;

  if (item) {
    const goGrid = () => { setOpenN(null); setStep(0); };
    return (
      <Shell title={`Number ${item.n}`} sub={step === 0 ? 'Step 1 of 2 · reading' : `Step 2 of 2 · question ${step} of ${item.questions.length}`} onBack={goGrid}>
        {step === 0
          ? <ReadStep key={item.n} test={test} item={item} onSaved={() => reload(test.id)}
              onNext={() => (item.questions.length ? setStep(1) : goGrid())} />
          : <QuestionStep key={`${item.n}-${step}`} test={test} item={item} k={step} onAnswered={() => reload(test.id)}
              onPrev={() => setStep(step - 1)} onNext={() => (step < item.questions.length ? setStep(step + 1) : goGrid())} />}
      </Shell>
    );
  }

  const chosen = test.chosen || [];
  const done = items.filter((i) => i.open && itemDone(i)).map((i) => i.n);
  const going = chosen.filter((n) => !done.includes(n));
  const left = test.answer_count - chosen.length;
  const ready = left === 0 && going.length === 0;

  const open = async (it) => {
    if (it.open) {
      setOpenN(it.n);
      setStep(!it.audio_path ? 0 : Math.max(1, it.questions.findIndex((q) => !q.picked) + 1));
      return;
    }
    if (left <= 0) { toast.error(`You have chosen all ${test.answer_count}. Finish those.`); return; }
    setAsking(it.n);
  };
  const confirmOpen = async () => {
    setBusy(true);
    try { await chooseNumber(test.id, asking); await reload(test.id); setOpenN(asking); setStep(0); setAsking(null); }
    catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };
  const submit = async () => {
    if (!window.confirm('Submit your test? You cannot change it afterwards.')) return;
    setBusy(true);
    try { setTest(await submitOralTest(test.id)); window.scrollTo(0, 0); }
    catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  return (
    <Shell title={title} sub={`Recitation · answer ${test.answer_count} of ${test.pool}`}>
      <Helmet><title>{title} | The FastTrack Madrasah</title></Helmet>
      <p className="text-sm text-gray-700">
        Pick a number. Each one is a passage to read aloud and record, then 1 to 3 tajweed questions on it.
        Each number is worth 10: 5 for the reading (marked by your teacher) and 5 for the questions.
      </p>
      <div className="mt-5 grid grid-cols-5 gap-2 sm:gap-3">
        {items.map((it) => {
          const isDone = done.includes(it.n);
          const isGoing = going.includes(it.n);
          return (
            <button key={it.n} onClick={() => open(it)}
              className={`flex aspect-square items-center justify-center rounded-lg border text-lg font-semibold tabular-nums transition-colors
                ${isDone ? 'border-green-300 bg-green-50 text-green-800' : isGoing ? 'border-wine-400 bg-wine-50 text-wine-800' : left > 0 ? 'border-gray-300 bg-white text-gray-800 hover:border-wine-400' : 'border-gray-200 bg-gray-50 text-gray-300'}`}>
              {isDone ? <Check className="h-5 w-5" /> : it.n}
            </button>
          );
        })}
      </div>
      <p className="mt-4 text-sm text-gray-600">
        {done.length > 0 && <>Done: {done.join(', ')} · </>}
        {going.length > 0 && <>In progress: {going.join(', ')} · </>}
        {left > 0 ? `${left} left to choose` : 'All chosen'}
      </p>

      {asking && (
        <div className="mt-5 rounded-lg border border-wine-200 bg-white p-4 text-sm">
          <p>Open number {asking}? It counts as one of your {test.answer_count}, and you cannot swap it later.</p>
          <div className="mt-3 flex gap-2">
            <button onClick={confirmOpen} disabled={busy} className={BTN_PRIMARY}>Open number {asking}</button>
            <button onClick={() => setAsking(null)} className={BTN}>Cancel</button>
          </div>
        </div>
      )}

      <div className="mt-8 border-t border-amber-200 pt-5">
        <button onClick={submit} disabled={!ready || busy} className={`${BTN_PRIMARY} w-full py-3 sm:w-auto`}>Submit test</button>
        {!ready && <p className="mt-2 text-xs text-gray-500">Submit opens once all {test.answer_count} numbers are recorded and answered.</p>}
      </div>
    </Shell>
  );
}

function ReadStep({ test, item, onSaved, onNext }) {
  const recorder = useRecorder();
  const [url, setUrl] = useState(null);
  const [saving, setSaving] = useState(false);
  const [redo, setRedo] = useState(false);
  const started = item.questions.some((q) => q.picked);

  useEffect(() => { let live = true; signAudio(item.audio_path).then((u) => { if (live) setUrl(u); }); return () => { live = false; }; }, [item.audio_path]);

  const save = async () => {
    setSaving(true);
    try { await saveReading(test, item.n, recorder.blob, item.audio_path); recorder.reset(); setRedo(false); await onSaved(); toast.success('Reading saved'); }
    catch (e) { toast.error(e.message || 'Could not save the reading'); }
    finally { setSaving(false); }
  };

  const recording = !item.audio_path || redo;
  return (
    <div className="space-y-5">
      <p className="text-sm text-gray-700">Read this passage aloud and record it.</p>
      <div className="rounded-lg border border-amber-200 bg-white px-4 py-5">
        <OralPassage ayat={item.ayat} />
        <p className="mt-2 text-center text-xs text-gray-500">{passageRef(item)}</p>
      </div>
      {recording ? (
        <div className="space-y-3">
          <RecordBox recorder={recorder} big />
          {recorder.blob && recorder.state === 'done' && (
            <button onClick={save} disabled={saving} className={`${BTN_PRIMARY} w-full py-3`}>{saving ? 'Saving…' : 'Use this reading'}</button>
          )}
          {redo && <button onClick={() => { recorder.reset(); setRedo(false); }} className={BTN}>Keep the earlier reading</button>}
          <p className="text-xs text-gray-500">Listen back before you save. You can record again until you start the questions.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm font-medium text-green-800">Reading saved.</p>
          {url && <VoiceNote audioUrl={url} />}
          <div className="flex flex-wrap gap-2">
            <button onClick={onNext} className={BTN_PRIMARY}>{item.questions.length ? 'Next: tajweed questions' : 'Back to numbers'}</button>
            {!started && <button onClick={() => setRedo(true)} className={BTN}>Record again</button>}
          </div>
        </div>
      )}
    </div>
  );
}

function QuestionStep({ test, item, k, onAnswered, onPrev, onNext }) {
  const q = item.questions[k - 1];
  const [picked, setPicked] = useState(q.picked || null);
  const [saving, setSaving] = useState(false);
  const pick = async (id) => {
    setPicked(id); setSaving(true);
    try { await answerQuestion(test.id, item.n, q.q, id); await onAnswered(); }
    catch (e) { toast.error(e.message); setPicked(q.picked || null); }
    finally { setSaving(false); }
  };
  const words = (item.ayat.find((a) => a.aya === q.aya)?.text || '').trim().split(/\s+/).slice(q.from, q.to + 1);
  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-amber-200 bg-white px-4 py-5">
        <OralPassage ayat={item.ayat} only={q.aya} mark={q} size="text-2xl sm:text-3xl" />
      </div>
      <p className="text-sm font-medium text-gray-900">What is the ruling on the highlighted word{words.length > 1 ? 's' : ''}?</p>
      <div className="space-y-2">
        {q.options.map((o) => <Option key={o.id} o={o} picked={picked === o.id} onClick={() => pick(o.id)} disabled={saving} />)}
      </div>
      <div className="flex justify-between gap-2 pt-2">
        <button onClick={onPrev} className={BTN}>{k === 1 ? 'Back to reading' : 'Previous'}</button>
        <button onClick={onNext} disabled={!picked || saving} className={BTN_PRIMARY}>{k < item.questions.length ? 'Next question' : 'Done · back to numbers'}</button>
      </div>
    </div>
  );
}

function Results({ test, title }) {
  const [open, setOpen] = useState(null);
  const graded = test.status === 'graded';
  const max = test.answer_count * 5;
  const items = test.chosen.map((n) => test.items.find((i) => i.n === n)).filter(Boolean);
  return (
    <Shell title={title} sub={`Submitted ${new Date(test.submitted_at).toLocaleDateString('en-NZ', { day: 'numeric', month: 'long' })}`}>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-gray-200 bg-white p-4">
          <p className="text-xs text-gray-500">Tajweed questions</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{fmt(test.theory_score)} <span className="text-base font-normal text-gray-400">/ {max}</span></p>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4">
          <p className="text-xs text-gray-500">Reading</p>
          {graded
            ? <p className="mt-1 text-2xl font-semibold tabular-nums">{fmt(test.reading_score)} <span className="text-base font-normal text-gray-400">/ {max}</span></p>
            : <p className="mt-1 text-sm font-medium text-amber-700">Waiting for your teacher</p>}
        </div>
      </div>
      {graded && <p className="mt-3 rounded-lg border border-gray-200 bg-white p-4 text-sm">Result <span className="text-lg font-semibold">{Math.round(test.percentage)}%</span></p>}
      {graded && test.note && <p className="mt-3 whitespace-pre-wrap rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-700">{test.note}</p>}
      {!graded && <p className="mt-3 text-sm text-gray-600">Your final mark appears when your teacher has listened to your readings.</p>}

      <h2 className="mt-8 text-sm font-semibold text-gray-900">Your answers</h2>
      <ul className="mt-2 divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200 bg-white">
        {items.map((it) => {
          const right = it.questions.filter((q) => q.picked === q.answer).length;
          return (
            <li key={it.n}>
              <button onClick={() => setOpen(open === it.n ? null : it.n)} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-gray-50">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">No. {it.n} · {passageRef(it)}</span>
                  <span className="block text-xs text-gray-500">
                    {it.questions.length ? `${right} of ${it.questions.length} right` : 'No questions'} · {graded ? `reading ${fmt(it.reading_mark)}/5` : 'reading waiting'}
                  </span>
                </span>
                <span className="text-xs text-gray-400">{open === it.n ? 'Hide' : 'Show'}</span>
              </button>
              {open === it.n && <ItemReview it={it} graded={graded} />}
            </li>
          );
        })}
      </ul>
      <Link to={BACK} className={`${BTN} mt-6`}>Back to tests</Link>
    </Shell>
  );
}

function ItemReview({ it, graded }) {
  const [voice, setVoice] = useState(null);
  useEffect(() => { let live = true; signAudio(it.teacher_audio_path).then((u) => { if (live) setVoice(u); }); return () => { live = false; }; }, [it.teacher_audio_path]);
  return (
    <div className="space-y-5 border-t border-gray-100 bg-gray-50/60 px-4 py-4">
      {it.questions.map((q) => (
        <div key={q.q}>
          <OralPassage ayat={it.ayat} only={q.aya} mark={q} size="text-xl sm:text-2xl" />
          <div className="mt-2 space-y-1.5">
            {q.options.filter((o) => o.id === q.picked || o.id === q.answer).map((o) => (
              <Option key={o.id} o={o} correct={o.id === q.answer} wrong={o.id === q.picked && o.id !== q.answer} disabled />
            ))}
          </div>
        </div>
      ))}
      {graded && (
        <div className="space-y-2 text-sm">
          <p><span className="text-gray-500">Reading:</span> <span className="font-medium">{fmt(it.reading_mark)} / 5</span></p>
          {it.note && <p className="whitespace-pre-wrap text-gray-700">{it.note}</p>}
          {voice && <div><p className="mb-1 text-xs text-gray-500">Your teacher's voice note</p><VoiceNote audioUrl={voice} compact /></div>}
        </div>
      )}
    </div>
  );
}
