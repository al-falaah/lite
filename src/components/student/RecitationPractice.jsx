import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../../services/supabase';
import { toast } from 'sonner';
import { Mic, Send, Square, RotateCcw, Clock, Check, Pause, Play } from 'lucide-react';
import * as M from '../../design/mashq';
import { SpecLabel } from './mashq/Sheet';
import VoiceNote from '../common/VoiceNote';
import PassageView from '../recitation/PassageView';
import PassagePicker from '../recitation/PassagePicker';
import useRecorder, { fmtTime, audioExt } from '../../hooks/useRecorder';
import { fetchHistory, fetchRange, passageColumns, passageLabel, nextLevel, MAX_LEVEL } from '../../services/recitationPassages';

const METER_BARS = 28;

const GRADE_LABELS = {
  excellent: 'Excellent',
  good: 'Good',
  fair: 'Fair',
  needs_improvement: 'Needs improvement',
};

const plain = (html) => String(html || '')
  .replace(/<br\s*\/?>/g, '\n').replace(/<[^>]*>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/[ \t]+/g, ' ').trim();

// The recitation row for a week's recitation item, created on first open.
async function itemRecitation(item, studentId, programId, teacherId) {
  const find = () => supabase.from('recitations').select('*').eq('student_id', studentId).eq('lesson_item_id', item.id).maybeSingle();
  const { data } = await find();
  if (data) return data;
  const rows = await fetchRange(item.recitation_sura, item.recitation_aya_from, item.recitation_aya_to).catch(() => []);
  const words = rows.reduce((n, r) => n + r.words, 0);
  const row = {
    student_id: studentId,
    program_id: programId,
    status: 'assigned',
    lesson_item_id: item.id,
    passage: passageLabel(item.recitation_sura, item.recitation_aya_from, item.recitation_aya_to),
    sura: item.recitation_sura,
    aya_from: item.recitation_aya_from,
    aya_to: item.recitation_aya_to,
    word_count: words || null,
    notes: plain(item.content) || null,
  };
  if (teacherId) row.teacher_id = teacherId;
  const { data: made, error } = await supabase.from('recitations').insert(row).select().single();
  if (error) {
    if (error.code === '23505') return (await find()).data; // opened twice at once
    throw error;
  }
  return made;
}


/**
 * Reading practice, student side.
 *
 * One active recitation per (student, program). The passage is a Qur'an
 * reference (sūrah + āyāt) chosen by the teacher or by the student from a
 * suggestion that grows longer as the student's grades improve. The student
 * records (no time limit, pause/resume), listens back, and sends it. After the
 * teacher grades it, the recording is deleted to save space; the grade,
 * written feedback and teacher's voice note remain.
 *
 * With `item` (a recitation item from a course week) the passage is the
 * item's, and the recitation row is tied to the item. Without it, this shows
 * the latest recitation not tied to an item (one the teacher sent).
 * allowChoose=false hides choosing a passage yourself.
 */
export default function RecitationPractice({ studentId, programId, teacherId, item = null, allowChoose = true, onSubmitted }) {
  const [rec, setRec] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showStart, setShowStart] = useState(false);
  const [starting, setStarting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [studentUrl, setStudentUrl] = useState(null);
  const [teacherUrl, setTeacherUrl] = useState(null);
  const [teacherRecording, setTeacherRecording] = useState(false);
  const itemRef = useRef(item);
  itemRef.current = item;
  const itemId = item?.id;
  const broadcastRef = useRef(null);

  // Tell the teacher's screen when the student is recording.
  const sendRecordingFlag = useCallback((active) => {
    const ch = broadcastRef.current;
    if (!ch) return;
    const payload = { role: 'student', active };
    try {
      if (typeof ch.httpSend === 'function') Promise.resolve(ch.httpSend('recording', payload)).catch(() => {});
      else ch.send({ type: 'broadcast', event: 'recording', payload });
    } catch { /* non-fatal */ }
  }, []);

  const recorder = useRecorder({ onStateChange: (s) => sendRecordingFlag(s === 'recording' || s === 'paused') });

  const load = useCallback(async () => {
    try {
      const rows = await fetchHistory(studentId, programId);
      let latest;
      if (itemRef.current) {
        latest = await itemRecitation(itemRef.current, studentId, programId, teacherId);
      } else {
        const own = rows.find((r) => !r.lesson_item_id);
        latest = own ? (await supabase.from('recitations').select('*').eq('id', own.id).single()).data : null;
      }
      setHistory(rows);
      setRec(latest);
      setStudentUrl(null);
      setTeacherUrl(null);
      if (latest?.status === 'reviewed' && !latest.feedback_seen_at) {
        supabase.from('recitations').update({ feedback_seen_at: new Date().toISOString() }).eq('id', latest.id).then(() => {});
      }
      if (latest?.student_audio_url) {
        const { data: s } = await supabase.storage.from('recitations').createSignedUrl(latest.student_audio_url, 3600);
        if (s?.signedUrl) setStudentUrl(s.signedUrl);
      }
      if (latest?.teacher_audio_url) {
        const { data: s } = await supabase.storage.from('recitations').createSignedUrl(latest.teacher_audio_url, 3600);
        if (s?.signedUrl) setTeacherUrl(s.signedUrl);
      }
    } catch (e) {
      console.error('load recitation:', e);
    } finally {
      setLoading(false);
    }
  }, [studentId, programId, itemId, teacherId]); // eslint-disable-line react-hooks/exhaustive-deps -- reload when the item changes

  useEffect(() => { if (studentId && programId) load(); }, [studentId, programId, load]);

  useEffect(() => {
    if (!studentId || !programId) return undefined;
    const channel = supabase
      .channel(`rec-student-${studentId}-${programId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'recitations', filter: `student_id=eq.${studentId}` }, () => { load(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [studentId, programId, load]);

  useEffect(() => {
    if (!studentId || !programId) return undefined;
    const ch = supabase.channel(`rec-live-${studentId}-${programId}`);
    ch.on('broadcast', { event: 'recording' }, ({ payload }) => {
      if (payload?.role === 'teacher') setTeacherRecording(payload.active);
    }).subscribe();
    broadcastRef.current = ch;
    return () => { supabase.removeChannel(ch); broadcastRef.current = null; };
  }, [studentId, programId]);

  // Remove the audio of the current row. An unrecorded row is deleted outright;
  // a graded one is kept (without audio) as history.
  const clearCurrent = async () => {
    if (!rec) return;
    const files = [rec.student_audio_url, rec.teacher_audio_url].filter(Boolean);
    if (files.length) await supabase.storage.from('recitations').remove(files);
    if (rec.status === 'assigned') {
      await supabase.from('recitations').delete().eq('id', rec.id);
    } else if (files.length) {
      await supabase.from('recitations').update({ student_audio_url: null, teacher_audio_url: null }).eq('id', rec.id);
    }
  };

  const handleStart = async (p) => {
    setStarting(true);
    try {
      await clearCurrent();
      const row = { student_id: studentId, program_id: programId, status: 'assigned', ...passageColumns(p) };
      if (teacherId) row.teacher_id = teacherId;
      const { error } = await supabase.from('recitations').insert(row);
      if (error) throw error;
      setShowStart(false);
      toast.success('Passage set. Record when ready.');
      load();
    } catch (e) {
      console.error(e);
      toast.error('Could not set the passage');
    } finally {
      setStarting(false);
    }
  };

  const submit = async () => {
    if (!recorder.blob || !rec) return;
    setUploading(true);
    try {
      const type = recorder.blob.type.split(';')[0] || 'audio/webm';
      const path = `${studentId}/${rec.id}/student.${audioExt(type)}`;
      const { error: ue } = await supabase.storage.from('recitations').upload(path, recorder.blob, { contentType: type, upsert: true });
      if (ue) throw ue;
      const { error: de } = await supabase.from('recitations').update({
        student_audio_url: path, status: 'submitted', submitted_at: new Date().toISOString(),
      }).eq('id', rec.id);
      if (de) throw de;
      recorder.reset();
      toast.success('Sent to your teacher');
      onSubmitted?.();
      load();
    } catch (e) {
      console.error(e);
      toast.error('Could not send. Your recording is still here; try again.');
    } finally {
      setUploading(false);
    }
  };

  const deleteMyAudio = async () => {
    if (!rec?.student_audio_url) return;
    try {
      await supabase.storage.from('recitations').remove([rec.student_audio_url]);
      await supabase.from('recitations').update({ student_audio_url: null, status: 'assigned', submitted_at: null }).eq('id', rec.id);
      toast.success('Recording deleted. You can record again.');
      load();
    } catch (e) {
      console.error(e);
      toast.error('Could not delete');
    }
  };

  const discardPassage = async () => {
    try {
      await clearCurrent();
      toast.success('Passage removed');
      load();
    } catch (e) { console.error(e); }
  };

  if (loading) {
    return (
      <section className={`${M.SHEET} ${M.SHEET_PAD} space-y-3`}>
        <div className="h-3 w-28 bg-[var(--mq-rule-soft)] rounded animate-pulse" />
        <div className="h-16 bg-[var(--mq-paper-tint)] rounded animate-pulse" />
      </section>
    );
  }

  const status = rec?.status;
  const { state, elapsed, level, blob, blobUrl } = recorder;
  const busy = state === 'recording' || state === 'paused';

  let statusText = 'No passage yet';
  let statusTone = 'text-[var(--mq-ink-faint)]';
  if (showStart) statusText = 'Choose a passage';
  else if (status === 'assigned') { statusText = state === 'recording' ? 'Recording' : state === 'paused' ? 'Paused' : blob ? 'Listen, then send' : 'Ready to record'; statusTone = 'text-[var(--mq-accent)]'; }
  else if (status === 'submitted') { statusText = 'With your teacher'; statusTone = 'text-[var(--mq-warn)]'; }
  else if (status === 'reviewed') { statusText = 'Reviewed'; statusTone = 'text-[var(--mq-accent)]'; }

  const levelLine = rec?.level ? `Level ${rec.level} of ${MAX_LEVEL}` : null;

  return (
    <section className={`${M.SHEET} overflow-hidden`}>
      <div className="px-5 sm:px-6 py-3.5 border-b border-[var(--mq-rule-soft)] flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <span className="text-sm font-semibold text-[var(--mq-ink)]">Recitation</span>
          <span className="text-[var(--mq-rule-strong)]">·</span>
          <span className={`text-sm ${statusTone}`}>{statusText}</span>
        </div>
        {allowChoose && !item && (status === 'reviewed' || !rec) && !showStart && (
          <button onClick={() => setShowStart(true)} className={M.BTN_SECONDARY + ' !py-1.5 !px-3'}>
            {rec ? 'Next passage' : 'Choose a passage'}
          </button>
        )}
      </div>

      <p className="sr-only" aria-live="polite">{state === 'recording' ? `Recording, ${fmtTime(elapsed)}` : statusText}</p>

      {/* Choose a passage */}
      {showStart && (
        <div className="px-5 sm:px-6 py-6">
          <PassagePicker
            theme="mashq"
            history={history}
            busy={starting}
            submitLabel="Use this passage"
            onPick={handleStart}
            onCancel={() => setShowStart(false)}
          />
        </div>
      )}

      {/* Empty */}
      {!rec && !showStart && (
        <div className="px-5 sm:px-6 py-8 text-center">
          <Mic className="mx-auto h-6 w-6 text-[var(--mq-ink-ghost)]" strokeWidth={1.75} />
          <p className="mt-3 text-sm text-[var(--mq-ink-soft)] max-w-sm mx-auto">
            {allowChoose
              ? 'Your teacher sets a passage, or you can choose one. Passages start short and get longer as you improve.'
              : 'No recitation from your teacher right now.'}
          </p>
          {allowChoose && <button onClick={() => setShowStart(true)} className={`${M.BTN_PRIMARY} mt-5`}>Choose a passage</button>}
        </div>
      )}

      {/* Read and record */}
      {status === 'assigned' && !showStart && (
        <div className="px-5 sm:px-6 py-6">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[var(--mq-ink)]">{rec.passage}</p>
              {levelLine && <p className="text-xs text-[var(--mq-ink-faint)]">{levelLine}{rec.word_count ? ` · ${rec.word_count} words` : ''}</p>}
            </div>
            {state === 'idle' && !blob && allowChoose && !item && (
              <button onClick={discardPassage} className="text-xs text-[var(--mq-ink-ghost)] hover:text-[var(--mq-bad)]">Remove</button>
            )}
          </div>
          <div className="mb-6 rounded-lg bg-[var(--mq-paper-sunk)] border border-[var(--mq-rule)] px-4 sm:px-6 py-6 max-h-[60vh] overflow-y-auto text-[var(--mq-ink)]">
            <PassageView rec={rec} />
            {rec.notes && <p className="mt-4 text-center text-sm text-[var(--mq-ink-soft)]">Teacher’s note: {rec.notes}</p>}
          </div>

          {!blob && (
            <div className="rounded-lg border border-[var(--mq-rule)] bg-[var(--mq-paper-raised)] px-5 py-4">
              {!recorder.supported ? (
                <p className="text-sm text-[var(--mq-ink-soft)]">This browser cannot record audio. Use Chrome, Safari or Edge.</p>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={`inline-flex h-2 w-2 rounded-full ${state === 'recording' ? 'bg-[var(--mq-accent)] mashq-rec-pulse' : 'bg-[var(--mq-rule-strong)]'}`} />
                      <span className="tabular-nums text-sm text-[var(--mq-ink)]">{fmtTime(elapsed)}</span>
                      {state === 'paused' && <span className="text-xs text-[var(--mq-ink-faint)]">Paused</span>}
                    </div>
                    <div className="mashq-strokes h-5 flex-1 justify-center max-w-[220px]" aria-hidden="true">
                      {Array.from({ length: METER_BARS }).map((_, i) => {
                        const on = state === 'recording' && level >= ((i + 1) / METER_BARS) * 0.85;
                        return <span key={i} className={`mashq-stroke ${on ? 'is-done' : ''}`} style={{ height: 6 + ((i * 31) % 14), width: 3 }} />;
                      })}
                    </div>
                  </div>
                  {recorder.error && <p className="mt-3 text-sm text-[var(--mq-bad)]">{recorder.error}</p>}
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {state === 'idle' && (
                      <button onClick={recorder.start} className={M.BTN_PRIMARY}><Mic className="h-4 w-4" /> Start recording</button>
                    )}
                    {state === 'recording' && (
                      <button onClick={recorder.pause} className={M.BTN_SECONDARY}><Pause className="h-3.5 w-3.5" /> Pause</button>
                    )}
                    {state === 'paused' && (
                      <button onClick={recorder.resume} className={M.BTN_SECONDARY}><Play className="h-3.5 w-3.5" /> Resume</button>
                    )}
                    {busy && (
                      <button onClick={recorder.stop} className={M.BTN_PRIMARY}><Square className="h-3.5 w-3.5 fill-current" /> Finish</button>
                    )}
                  </div>
                  {state === 'idle' && (
                    <p className="mt-3 text-center text-xs text-[var(--mq-ink-faint)]">No time limit. Find a quiet place and hold the phone about 20 cm away.</p>
                  )}
                </>
              )}
            </div>
          )}

          {blob && blobUrl && (
            <div className="rounded-lg border border-[var(--mq-rule)] bg-[var(--mq-paper-raised)] px-5 py-4 space-y-4">
              <SpecLabel>Your recording · {fmtTime(elapsed)}</SpecLabel>
              <VoiceNote audioUrl={blobUrl} knownDuration={elapsed} color="mashq" />
              <div className="flex justify-end gap-2">
                <button onClick={recorder.reset} disabled={uploading} className={M.BTN_SECONDARY}><RotateCcw className="h-3.5 w-3.5" /> Record again</button>
                <button onClick={submit} disabled={uploading} className={M.BTN_PRIMARY}>
                  {uploading ? 'Sending…' : (<><Send className="h-4 w-4" /> Send to teacher</>)}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Waiting for the teacher */}
      {status === 'submitted' && !showStart && (
        <div className="px-5 sm:px-6 py-6 space-y-5">
          <div>
            <p className="text-sm font-semibold text-[var(--mq-ink)]">{rec.passage}</p>
            {levelLine && <p className="text-xs text-[var(--mq-ink-faint)]">{levelLine}</p>}
          </div>
          <div className="flex items-center gap-2.5 text-[var(--mq-warn)]">
            <Clock className="h-4 w-4" />
            <span className="text-sm font-medium">With your teacher for review</span>
            <span className="text-xs text-[var(--mq-ink-ghost)] ml-auto">
              {rec.submitted_at ? new Date(rec.submitted_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
            </span>
          </div>
          {studentUrl && (
            <div>
              <SpecLabel>Your recording</SpecLabel>
              <div className="mt-2"><VoiceNote audioUrl={studentUrl} onDelete={deleteMyAudio} color="mashq" /></div>
              <p className="mt-1.5 text-xs text-[var(--mq-ink-faint)]">Delete it to record again before your teacher reviews it.</p>
            </div>
          )}
          {teacherRecording && (
            <p className="text-xs text-[var(--mq-accent)] inline-flex items-center gap-1.5" aria-live="polite">
              <span className="h-1.5 w-1.5 bg-[var(--mq-accent)] rounded-full mashq-rec-pulse" />
              Your teacher is recording feedback…
            </p>
          )}
        </div>
      )}

      {/* Reviewed */}
      {status === 'reviewed' && !showStart && (
        <div className="px-5 sm:px-6 py-6 space-y-5">
          <div>
            <p className="text-sm font-semibold text-[var(--mq-ink)]">{rec.passage}</p>
            {levelLine && <p className="text-xs text-[var(--mq-ink-faint)]">{levelLine}</p>}
          </div>

          {rec.grade && (
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 rounded-full bg-wine-50 items-center justify-center">
                <Check className="h-4 w-4 text-[var(--mq-accent)]" />
              </span>
              <div>
                <p className="text-xs text-[var(--mq-ink-faint)]">Grade</p>
                <p className="font-semibold text-[var(--mq-accent)] leading-tight">{GRADE_LABELS[rec.grade] || rec.grade}</p>
              </div>
            </div>
          )}

          {rec.feedback && (
            <blockquote className="border-l-2 border-[var(--mq-accent)] pl-4 text-[var(--mq-ink-soft)]">{rec.feedback}</blockquote>
          )}

          {teacherUrl && (
            <div>
              <SpecLabel>Teacher’s voice note</SpecLabel>
              <div className="mt-2"><VoiceNote audioUrl={teacherUrl} compact color="mashq" /></div>
            </div>
          )}

          {rec.level && rec.grade && (
            <p className="text-sm text-[var(--mq-ink-soft)]">
              {nextLevel(rec.level, rec.grade) > rec.level
                ? `Next passage moves up to level ${nextLevel(rec.level, rec.grade)}.`
                : nextLevel(rec.level, rec.grade) < rec.level
                  ? `Next passage is a little shorter (level ${nextLevel(rec.level, rec.grade)}).`
                  : `Next passage stays at level ${rec.level}.`}
            </p>
          )}
          {rec.student_audio_deleted_at && (
            <p className="text-xs text-[var(--mq-ink-faint)]">Your recording was deleted after grading to save space.</p>
          )}
        </div>
      )}
    </section>
  );
}
