import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Mic, Pause, Play, Square } from 'lucide-react';
import { supabase } from '../../services/supabase';
import VoiceNote from '../common/VoiceNote';
import PassageView from '../recitation/PassageView';
import useRecorder, { fmtTime, audioExt } from '../../hooks/useRecorder';
import { recordingLabel } from '../../services/teacherOverview';
import OralTestReview from '../oral/OralTestReview';

const GRADE_OPTIONS = [
  { value: 'excellent', label: 'Excellent' },
  { value: 'good', label: 'Good' },
  { value: 'fair', label: 'Fair' },
  { value: 'needs_improvement', label: 'Needs improvement' },
];
const GRADE_LABEL = Object.fromEntries(GRADE_OPTIONS.map((g) => [g.value, g.label]));

const BTN = 'inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const BTN_PRIMARY = 'inline-flex items-center justify-center gap-1.5 rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:bg-slate-200 disabled:text-slate-400';
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' }) : '');

/**
 * Grade one recording (by id): play it, see the passage, choose a grade,
 * add a written note and/or a voice note, send. Once sent the student sees
 * the grade, note and voice note on that task. Grading deletes the
 * student's audio to save storage; the grade stays.
 */
export default function RecordingReview({ kind, ...props }) {
  return kind === 'oral' ? <OralTestReview attemptId={props.recId} onSent={props.onSent} /> : <WeeklyReview {...props} />;
}

function WeeklyReview({ recId, teacherId, onSent, showTitle = true }) {
  const [rec, setRec] = useState(null);
  const [studentUrl, setStudentUrl] = useState(null);
  const [teacherUrl, setTeacherUrl] = useState(null);
  const [heard, setHeard] = useState(false);
  const [grade, setGrade] = useState('');
  const [feedback, setFeedback] = useState('');
  const [sending, setSending] = useState(false);
  const recorder = useRecorder();

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('recitations')
      .select('*, item:lesson_item_id(title, week_number)')
      .eq('id', recId)
      .maybeSingle();
    if (error || !data) { toast.error('Could not load this recording'); setRec(false); return; }
    setRec(data);
    const sign = async (path) => (path ? (await supabase.storage.from('recitations').createSignedUrl(path, 3600)).data?.signedUrl || null : null);
    setStudentUrl(await sign(data.student_audio_url));
    setTeacherUrl(await sign(data.teacher_audio_url));
  }, [recId]);
  useEffect(() => { setRec(null); setHeard(false); setGrade(''); setFeedback(''); recorder.reset(); load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [load]);

  const send = async () => {
    if (!grade) { toast.error('Choose a grade'); return; }
    if (recorder.state === 'recording' || recorder.state === 'paused') { toast.error('Finish your voice note first'); return; }
    setSending(true);
    try {
      const update = { grade, feedback: feedback.trim() || null, status: 'reviewed', reviewed_at: new Date().toISOString() };
      if (recorder.blob) {
        const type = recorder.blob.type.split(';')[0] || 'audio/webm';
        const path = `${rec.student_id}/${rec.id}/teacher.${audioExt(type)}`;
        const { error } = await supabase.storage.from('recitations').upload(path, recorder.blob, { contentType: type, upsert: true });
        if (error) throw error;
        update.teacher_audio_url = path;
      }
      if (teacherId && !rec.teacher_id) update.teacher_id = teacherId;
      if (rec.student_audio_url) {
        const { error } = await supabase.storage.from('recitations').remove([rec.student_audio_url]);
        if (!error) { update.student_audio_url = null; update.student_audio_deleted_at = new Date().toISOString(); }
      }
      const { error } = await supabase.from('recitations').update(update).eq('id', rec.id);
      if (error) throw error;
      toast.success('Grade sent');
      recorder.reset();
      await load();
      onSent?.(rec.id);
    } catch (e) {
      console.error(e);
      toast.error('Could not send the grade');
    } finally {
      setSending(false);
    }
  };

  if (rec === null) return <p className="py-6 text-sm text-slate-500">Loading…</p>;
  if (rec === false) return <p className="py-6 text-sm text-slate-500">This recording is not available.</p>;
  const { state } = recorder;
  const passage = <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 px-4 py-3"><PassageView rec={rec} size="text-xl sm:text-2xl" /></div>;

  return (
    <div className="space-y-5 text-sm">
      {showTitle && (
        <div>
          <p className="font-medium text-slate-900">{recordingLabel(rec)}</p>
          <p className="text-xs text-slate-500">{rec.status === 'reviewed' ? `Graded ${fmtDate(rec.reviewed_at)}` : `Sent ${fmtDate(rec.submitted_at)}`}</p>
        </div>
      )}

      {rec.status === 'reviewed' ? (
        <>
          {passage}
          <p><span className="text-slate-500">Grade:</span> <span className="font-medium">{GRADE_LABEL[rec.grade] || rec.grade}</span></p>
          {rec.feedback && <p className="whitespace-pre-wrap text-slate-700">{rec.feedback}</p>}
          {teacherUrl && <div><p className="mb-1 text-xs text-slate-500">Your voice note</p><VoiceNote audioUrl={teacherUrl} compact /></div>}
        </>
      ) : rec.status !== 'submitted' ? (
        <p className="text-slate-500">Not sent yet.</p>
      ) : (
        <>
          {studentUrl ? (
            <div>
              <VoiceNote audioUrl={studentUrl} onPlay={() => setHeard(true)} />
              {!heard && <p className="mt-1.5 text-xs text-slate-500">Play it before grading. The recording is deleted once you send the grade.</p>}
            </div>
          ) : <p className="text-slate-500">The recording is missing.</p>}
          {passage}

          <div>
            <p className="mb-2 text-xs font-medium text-slate-700">Grade</p>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {GRADE_OPTIONS.map((o) => (
                <button key={o.value} type="button" onClick={() => setGrade(o.value)}
                  className={`rounded-md border px-3 py-2 text-sm font-medium ${grade === o.value ? 'border-wine-300 bg-wine-50 text-wine-700' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{o.label}</button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-700">Note (optional)</span>
            <textarea value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={3} placeholder="Corrections or encouragement"
              className="w-full resize-y rounded-md border border-slate-300 px-3 py-2 focus:border-wine-600 focus:outline-none focus:ring-2 focus:ring-wine-600/15" />
          </label>

          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-700">Voice note (optional)</p>
            {recorder.error && <p className="mb-2 text-red-700">{recorder.error}</p>}
            {state === 'idle' && !recorder.blob && <button type="button" onClick={recorder.start} className={BTN}><Mic className="h-4 w-4" /> Record a voice note</button>}
            {(state === 'recording' || state === 'paused') && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                <span className="flex items-center gap-2 text-slate-700">
                  <span className={`h-2 w-2 rounded-full ${state === 'recording' ? 'animate-pulse bg-red-500' : 'bg-slate-400'}`} />
                  <span className="tabular-nums">{fmtTime(recorder.elapsed)}</span>
                </span>
                <span className="flex gap-2">
                  {state === 'recording'
                    ? <button type="button" onClick={recorder.pause} className={BTN}><Pause className="h-3.5 w-3.5" /> Pause</button>
                    : <button type="button" onClick={recorder.resume} className={BTN}><Play className="h-3.5 w-3.5" /> Resume</button>}
                  <button type="button" onClick={recorder.stop} className={BTN_PRIMARY}><Square className="h-3.5 w-3.5 fill-current" /> Finish</button>
                </span>
              </div>
            )}
            {recorder.blob && recorder.blobUrl && state === 'done' && <VoiceNote audioUrl={recorder.blobUrl} knownDuration={recorder.elapsed} onDelete={recorder.reset} />}
          </div>

          <button type="button" onClick={send} disabled={!grade || sending || (!!studentUrl && !heard)} className={`${BTN_PRIMARY} w-full py-2.5 sm:w-auto`}>
            {sending ? 'Sending…' : 'Send grade'}
          </button>
        </>
      )}
    </div>
  );
}

/** A student's week-task recordings on the teacher's student page. */
export function StudentRecordings({ studentId, program, teacherId }) {
  const [rows, setRows] = useState(null);
  const [open, setOpen] = useState(null);
  const load = useCallback(async () => {
    const { data } = await supabase
      .from('recitations')
      .select('id, passage, status, grade, submitted_at, reviewed_at, item:lesson_item_id(title, week_number)')
      .eq('student_id', studentId).eq('program_id', program)
      .not('lesson_item_id', 'is', null)
      .in('status', ['submitted', 'reviewed'])
      .order('submitted_at', { ascending: false });
    setRows(data || []);
  }, [studentId, program]);
  useEffect(() => { load(); }, [load]);

  if (rows === null) return <p className="text-sm text-slate-500">Loading…</p>;
  const waiting = rows.filter((r) => r.status === 'submitted');
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-5 py-3 text-xs text-slate-500">
        {waiting.length ? `${waiting.length} waiting to be graded` : 'Nothing waiting'} · recordings from weekly tasks
      </div>
      {rows.length === 0 ? (
        <p className="px-5 py-6 text-sm text-slate-500">No recordings yet. They appear here when the student sends a weekly recitation task.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((r) => (
            <li key={r.id}>
              <button onClick={() => setOpen(open === r.id ? null : r.id)} className="flex w-full items-center gap-3 px-5 py-3 text-left text-sm hover:bg-slate-50">
                <span className="min-w-0 flex-1 truncate">{recordingLabel(r)}</span>
                {r.status === 'submitted'
                  ? <span className="flex-none text-xs font-medium text-wine-700">Grade · sent {fmtDate(r.submitted_at)}</span>
                  : <span className="flex-none text-xs text-slate-500">{GRADE_LABEL[r.grade] || 'Graded'}</span>}
              </button>
              {open === r.id && (
                <div className="border-t border-slate-100 bg-white px-5 py-4">
                  <RecordingReview recId={r.id} teacherId={teacherId} showTitle={false} onSent={load} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
