import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Check, X } from 'lucide-react';
import VoiceNote from '../common/VoiceNote';
import OralPassage from './OralPassage';
import RecordBox from './RecordBox';
import useRecorder from '../../hooks/useRecorder';
import { supabase } from '../../services/supabase';
import { viewOralTest, gradeReading, finishOralTest, signAudio, passageRef, testName } from '../../services/oralTests';

const BTN = 'inline-flex items-center justify-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';
const BTN_PRIMARY = 'inline-flex items-center justify-center gap-1.5 rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:bg-gray-200 disabled:text-gray-400';
const fmt = (n) => (n == null ? '–' : Number(n) % 1 ? Number(n).toFixed(1) : String(Number(n)));

/**
 * Teacher: mark an oral test. One reading at a time: listen, mark 0–5, add a
 * note and/or a voice correction, next. After the last one, send the result;
 * the student then sees every mark, note and voice note.
 */
export default function OralTestReview({ attemptId, onSent }) {
  const [test, setTest] = useState(null);
  const [idx, setIdx] = useState(0);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    try { setTest(await viewOralTest(attemptId)); } catch (e) { toast.error(e.message); setTest(false); }
  }, [attemptId]);
  useEffect(() => { setTest(null); setIdx(0); load(); }, [load]);

  if (test === null) return <p className="py-6 text-sm text-gray-500">Loading…</p>;
  if (test === false) return <p className="py-6 text-sm text-gray-500">This test is not available.</p>;

  const items = test.chosen.map((n) => test.items.find((i) => i.n === n)).filter(Boolean);
  const graded = test.status === 'graded';
  const marked = items.filter((i) => i.reading_mark != null).length;
  const max = test.answer_count * 5;

  if (graded) {
    return (
      <div className="space-y-4 text-sm">
        <p>{testName(test.type, test.milestone_index)} · result <span className="font-semibold">{Math.round(test.percentage)}%</span> · tajweed {fmt(test.theory_score)}/{max} · reading {fmt(test.reading_score)}/{max}</p>
        {test.note && <p className="whitespace-pre-wrap text-gray-700">{test.note}</p>}
        <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
          {items.map((it) => (
            <li key={it.n} className="px-4 py-2.5">
              <p className="font-medium">No. {it.n} · {passageRef(it)} <span className="font-normal text-gray-500">· reading {fmt(it.reading_mark)}/5 · tajweed {fmt(it.theory_points)}/5</span></p>
              {it.note && <p className="mt-0.5 text-gray-600">{it.note}</p>}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const send = async () => {
    setSending(true);
    try {
      const pct = await finishOralTest(test.id, note.trim());
      toast.success(`Result sent: ${Math.round(pct)}%`);
      await load();
      onSent?.(test.id);
    } catch (e) { toast.error(e.message); }
    finally { setSending(false); }
  };

  const it = items[idx];
  return (
    <div className="space-y-5 text-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        {items.map((x, i) => (
          <button key={x.n} onClick={() => setIdx(i)}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums ${i === idx ? 'border-wine-400 bg-wine-50 text-wine-800' : x.reading_mark != null ? 'border-green-300 bg-green-50 text-green-800' : 'border-gray-300 text-gray-600'}`}>
            {i + 1}{x.reading_mark != null ? ` · ${fmt(x.reading_mark)}` : ''}
          </button>
        ))}
        <span className="ml-auto text-xs text-gray-500">{marked} of {items.length} marked</span>
      </div>

      {it && <Reading key={it.n} test={test} it={it} index={idx} total={items.length}
        onSaved={async () => { await load(); if (idx < items.length - 1) setIdx(idx + 1); }} />}

      {marked === items.length && (
        <div className="space-y-3 border-t border-gray-200 pt-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-gray-700">Note on the whole test (optional)</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2}
              className="w-full resize-y rounded-md border border-gray-300 px-3 py-2 focus:border-wine-600 focus:outline-none focus:ring-2 focus:ring-wine-600/15" />
          </label>
          <button onClick={send} disabled={sending} className={`${BTN_PRIMARY} w-full py-2.5 sm:w-auto`}>{sending ? 'Sending…' : 'Send result'}</button>
          <p className="text-xs text-gray-500">The student sees the result, your marks, notes and voice notes once you send it.</p>
        </div>
      )}
    </div>
  );
}

function Reading({ test, it, index, total, onSaved }) {
  const [url, setUrl] = useState(null);
  const [voice, setVoice] = useState(null);
  const [heard, setHeard] = useState(it.reading_mark != null);
  const [mark, setMark] = useState(it.reading_mark);
  const [note, setNote] = useState(it.note || '');
  const [saving, setSaving] = useState(false);
  const recorder = useRecorder();

  useEffect(() => {
    let live = true;
    signAudio(it.audio_path).then((u) => { if (live) setUrl(u); });
    signAudio(it.teacher_audio_path).then((u) => { if (live) setVoice(u); });
    return () => { live = false; };
  }, [it.audio_path, it.teacher_audio_path]);

  const right = it.questions.filter((q) => q.picked === q.answer).length;
  const save = async () => {
    if (mark == null) { toast.error('Choose a mark'); return; }
    if (recorder.state === 'recording' || recorder.state === 'paused') { toast.error('Finish your voice note first'); return; }
    setSaving(true);
    try { await gradeReading(test, it.n, mark, note.trim(), recorder.blob); recorder.reset(); await onSaved(); }
    catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-4">
      <p className="font-medium text-gray-900">Reading {index + 1} of {total} · No. {it.n} · {passageRef(it)}</p>
      {url ? (
        <div>
          <VoiceNote audioUrl={url} onPlay={() => setHeard(true)} />
          {!heard && <p className="mt-1.5 text-xs text-gray-500">Play it before marking.</p>}
        </div>
      ) : <p className="text-gray-500">{it.audio_path ? 'Loading the recording…' : 'No recording.'}</p>}
      <div className="max-h-72 overflow-y-auto rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
        <OralPassage ayat={it.ayat} size="text-xl sm:text-2xl" />
      </div>

      <details className="rounded-lg border border-gray-200 px-4 py-2.5">
        <summary className="cursor-pointer text-gray-700">Tajweed answers: {right} of {it.questions.length} right ({fmt(it.theory_points)}/5, marked automatically)</summary>
        <ul className="mt-2 space-y-2">
          {it.questions.map((q) => {
            const by = Object.fromEntries(q.options.map((o) => [o.id, o]));
            const ok = q.picked === q.answer;
            return (
              <li key={q.q} className="flex items-start gap-2">
                {ok ? <Check className="mt-1 h-4 w-4 flex-none text-green-700" /> : <X className="mt-1 h-4 w-4 flex-none text-red-700" />}
                <span>
                  <span dir="rtl" lang="ar" className="font-quran text-lg">{(it.ayat.find((a) => a.aya === q.aya)?.text || '').trim().split(/\s+/).slice(q.from, q.to + 1).join(' ')}</span>
                  <span className="block text-xs text-gray-600">
                    Answered <span className="font-arabic">{by[q.picked]?.ar}</span>{!ok && <> · correct <span className="font-arabic">{by[q.answer]?.ar}</span></>}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </details>

      <div>
        <p className="mb-2 text-xs font-medium text-gray-700">Reading mark</p>
        <div className="flex gap-1.5">
          {[0, 1, 2, 3, 4, 5].map((m) => (
            <button key={m} type="button" onClick={() => setMark(m)} disabled={!heard}
              className={`h-10 flex-1 rounded-md border text-sm font-semibold tabular-nums disabled:opacity-40 ${mark === m ? 'border-wine-400 bg-wine-50 text-wine-800' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'}`}>{m}</button>
          ))}
        </div>
      </div>
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-gray-700">Note on this reading (optional)</span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Corrections"
          className="w-full resize-y rounded-md border border-gray-300 px-3 py-2 focus:border-wine-600 focus:outline-none focus:ring-2 focus:ring-wine-600/15" />
      </label>
      <div>
        <p className="mb-1.5 text-xs font-medium text-gray-700">Voice correction (optional)</p>
        {voice && !recorder.blob && <div className="mb-2"><VoiceNote audioUrl={voice} compact /></div>}
        <RecordBox recorder={recorder} startLabel={voice ? 'Record a new voice note' : 'Record a correction'} />
      </div>
      <button onClick={save} disabled={saving || mark == null} className={`${BTN_PRIMARY} w-full py-2.5 sm:w-auto`}>
        {saving ? 'Saving…' : index < total - 1 ? 'Save and next reading' : 'Save'}
      </button>
      {it.reading_mark != null && <span className="ml-3 text-xs text-gray-500">Saved {fmt(it.reading_mark)}/5</span>}
    </div>
  );
}

/** The student page (teacher): this student's oral tests, each opens to mark or review. */
export function StudentOralTests({ studentId, program }) {
  const [rows, setRows] = useState(null);
  const [open, setOpen] = useState(null);
  const load = useCallback(async () => {
    const { data } = await supabase
      .from('oral_test_attempts')
      .select('id, type, milestone_index, status, started_at, submitted_at, graded_at, percentage')
      .eq('student_id', studentId).eq('program_id', program)
      .order('started_at', { ascending: false });
    setRows(data || []);
  }, [studentId, program]);
  useEffect(() => { load(); }, [load]);

  if (rows === null) return <p className="text-sm text-gray-500">Loading…</p>;
  const STATUS = { in_progress: 'Taking it now', submitted: 'Mark', graded: 'Graded' };
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {rows.length === 0 ? (
        <p className="px-5 py-6 text-sm text-slate-500">No recitation tests yet. They appear here when the student starts a milestone test or the final exam set to Recitation.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((r) => (
            <li key={r.id}>
              <button onClick={() => setOpen(open === r.id ? null : r.id)} disabled={r.status === 'in_progress'}
                className="flex w-full items-center gap-3 px-5 py-3 text-left text-sm hover:bg-slate-50 disabled:cursor-default disabled:hover:bg-white">
                <span className="min-w-0 flex-1 truncate">{testName(r.type, r.milestone_index)}</span>
                <span className={`flex-none text-xs ${r.status === 'submitted' ? 'font-medium text-wine-700' : 'text-slate-500'}`}>
                  {r.status === 'graded' ? `${Math.round(r.percentage)}%` : STATUS[r.status]}
                </span>
              </button>
              {open === r.id && (
                <div className="border-t border-slate-100 px-5 py-4">
                  <OralTestReview attemptId={r.id} onSent={load} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
