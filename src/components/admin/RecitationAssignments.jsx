import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../../services/supabase';
import { toast } from 'sonner';
import { Mic, Pause, Play, Square } from 'lucide-react';
import VoiceNote from '../common/VoiceNote';
import PassageView from '../recitation/PassageView';
import PassagePicker from '../recitation/PassagePicker';
import useRecorder, { fmtTime, audioExt } from '../../hooks/useRecorder';
import { fetchHistory, passageColumns, nextLevel, MAX_LEVEL } from '../../services/recitationPassages';

const GRADE_OPTIONS = [
  { value: 'excellent', label: 'Excellent' },
  { value: 'good', label: 'Good' },
  { value: 'fair', label: 'Fair' },
  { value: 'needs_improvement', label: 'Needs improvement' },
];
const GRADE_LABEL = Object.fromEntries(GRADE_OPTIONS.map((g) => [g.value, g.label]));
const LEVEL_EFFECT = { excellent: 'next passage: level up', good: 'next passage: level up', fair: 'next passage: same level', needs_improvement: 'next passage: level down' };

const inputClass = 'w-full text-sm text-slate-900 placeholder-slate-400 border border-slate-300 rounded-md px-3 py-2 bg-white focus:border-wine-600 focus:ring-2 focus:ring-wine-600/15 focus:outline-none';
const btnPrimary = 'inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-wine-700 text-white text-sm font-medium rounded-md hover:bg-wine-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors';
const btnSecondary = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors';
const btnGhost = 'inline-flex items-center justify-center px-2 py-1 text-slate-600 text-xs font-medium rounded hover:bg-slate-100 hover:text-slate-900 transition-colors';

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');

/**
 * Recitation assessment, teacher side.
 *
 * The teacher assigns a Qur'an passage (a suggestion that continues from the
 * last one and grows with the student's grades, or any sūrah and āyāt). The
 * student records and sends it. The teacher plays it, grades it, and can add
 * written feedback and a voice note. Grading deletes the student's recording
 * to save storage; the grade and passage stay in the history.
 */
export default function RecitationAssignments({ student, program, teacherId }) {
  const [rec, setRec] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAssign, setShowAssign] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [grade, setGrade] = useState('');
  const [feedback, setFeedback] = useState('');
  const [heard, setHeard] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [studentUrl, setStudentUrl] = useState(null);
  const [teacherUrl, setTeacherUrl] = useState(null);
  const [studentRecording, setStudentRecording] = useState(false);
  const broadcastRef = useRef(null);

  const sendFlag = useCallback((active) => {
    broadcastRef.current?.send({ type: 'broadcast', event: 'recording', payload: { role: 'teacher', active } });
  }, []);
  const recorder = useRecorder({ onStateChange: (s) => sendFlag(s === 'recording' || s === 'paused') });

  const load = useCallback(async () => {
    try {
      const [{ data, error }, rows] = await Promise.all([
        supabase.rpc('get_active_recitation', { p_student_id: student.id, p_program_id: program }).maybeSingle(),
        fetchHistory(student.id, program).catch(() => []),
      ]);
      if (error) throw error;
      setRec(data);
      setHistory(rows);
      setStudentUrl(null);
      setTeacherUrl(null);
      setHeard(false);
      if (data?.student_audio_url) {
        const { data: s } = await supabase.storage.from('recitations').createSignedUrl(data.student_audio_url, 3600);
        if (s?.signedUrl) setStudentUrl(s.signedUrl);
      }
      if (data?.teacher_audio_url) {
        const { data: s } = await supabase.storage.from('recitations').createSignedUrl(data.teacher_audio_url, 3600);
        if (s?.signedUrl) setTeacherUrl(s.signedUrl);
      }
    } catch (err) {
      console.error('Error loading recitation:', err);
    } finally {
      setLoading(false);
    }
  }, [student?.id, program]);

  useEffect(() => { if (student?.id && program) load(); }, [student?.id, program, teacherId, load]);

  useEffect(() => {
    if (!student?.id || !program) return undefined;
    const channel = supabase
      .channel(`rec-teacher-${student.id}-${program}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'recitations', filter: `student_id=eq.${student.id}` }, () => { load(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [student?.id, program, load]);

  useEffect(() => {
    if (!student?.id || !program) return undefined;
    const ch = supabase.channel(`rec-live-${student.id}-${program}`);
    ch.on('broadcast', { event: 'recording' }, ({ payload }) => {
      if (payload?.role === 'student') setStudentRecording(payload.active);
    }).subscribe();
    broadcastRef.current = ch;
    return () => { supabase.removeChannel(ch); broadcastRef.current = null; };
  }, [student?.id, program]);

  // Remove the current passage's audio. An unrecorded passage is deleted; a
  // graded one stays (without audio) as history.
  const clearCurrent = async () => {
    if (!rec) return;
    const files = [rec.student_audio_url, rec.teacher_audio_url].filter(Boolean);
    if (files.length) await supabase.storage.from('recitations').remove(files);
    if (rec.status === 'assigned') await supabase.from('recitations').delete().eq('id', rec.id);
    else if (files.length) await supabase.from('recitations').update({ student_audio_url: null, teacher_audio_url: null }).eq('id', rec.id);
  };

  const handleAssign = async (p, notes) => {
    setAssigning(true);
    try {
      await clearCurrent();
      const { error } = await supabase.from('recitations').insert({
        student_id: student.id,
        teacher_id: teacherId,
        program_id: program,
        status: 'assigned',
        notes: notes || null,
        ...passageColumns(p),
      });
      if (error) throw error;
      setShowAssign(false);
      toast.success(`Assigned ${p.label}`);
      load();
    } catch (err) {
      console.error('Error assigning:', err);
      toast.error('Could not assign the passage');
    } finally {
      setAssigning(false);
    }
  };

  const handleSubmitReview = async () => {
    if (!grade || !rec) { toast.error('Choose a grade'); return; }
    if (recorder.state === 'recording' || recorder.state === 'paused') { toast.error('Finish your voice note first'); return; }
    setUploading(true);
    try {
      let teacherAudioPath = null;
      if (recorder.blob) {
        const type = recorder.blob.type.split(';')[0] || 'audio/webm';
        const path = `${student.id}/${rec.id}/teacher.${audioExt(type)}`;
        const { error: ue } = await supabase.storage.from('recitations').upload(path, recorder.blob, { contentType: type, upsert: true });
        if (ue) throw ue;
        teacherAudioPath = path;
      }
      const updateData = {
        grade,
        feedback: feedback.trim() || null,
        status: 'reviewed',
        reviewed_at: new Date().toISOString(),
      };
      if (teacherAudioPath) updateData.teacher_audio_url = teacherAudioPath;
      if (teacherId && !rec.teacher_id) updateData.teacher_id = teacherId;
      // Heard and graded: delete the student's recording to save storage.
      if (rec.student_audio_url) {
        const { error: rmErr } = await supabase.storage.from('recitations').remove([rec.student_audio_url]);
        if (!rmErr) {
          updateData.student_audio_url = null;
          updateData.student_audio_deleted_at = new Date().toISOString();
        }
      }
      const { error } = await supabase.from('recitations').update(updateData).eq('id', rec.id);
      if (error) throw error;
      setGrade('');
      setFeedback('');
      recorder.reset();
      toast.success('Review sent');
      load();
    } catch (err) {
      console.error('Review error:', err);
      toast.error('Could not send the review');
    } finally {
      setUploading(false);
    }
  };

  const deleteRecitation = async () => {
    if (!rec) return;
    try {
      await clearCurrent();
      toast.success('Passage removed');
      load();
    } catch (e) { console.error(e); }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 space-y-3">
        <div className="h-4 w-32 bg-slate-100 rounded animate-pulse" />
        <div className="h-12 bg-slate-100 rounded animate-pulse" />
      </div>
    );
  }

  const status = rec?.status;
  const needsReview = status === 'submitted';
  const canAssign = !rec || status === 'reviewed';
  const { state } = recorder;
  const past = history.filter((h) => h.status === 'reviewed').slice(0, 6);

  let statusText = null;
  let statusClass = 'text-slate-500';
  if (needsReview) { statusText = 'Recording to review'; statusClass = 'text-amber-700'; }
  else if (status === 'assigned' && studentRecording) { statusText = 'Student is recording…'; statusClass = 'text-wine-700'; }
  else if (status === 'assigned') statusText = 'Waiting for the student';
  else if (status === 'reviewed' && !rec.feedback_seen_at) statusText = 'Reviewed · student has not opened it yet';
  else if (status === 'reviewed') statusText = 'Reviewed';

  const passageHeader = (
    <div>
      <p className="text-sm font-medium text-slate-900">{rec?.passage}</p>
      <p className="text-xs text-slate-500">
        {[rec?.level && `Level ${rec.level} of ${MAX_LEVEL}`, rec?.word_count && `${rec.word_count} words`, rec?.notes && `Note: ${rec.notes}`].filter(Boolean).join(' · ')}
      </p>
    </div>
  );

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div className="flex items-baseline justify-between gap-3 px-5 py-4 border-b border-slate-100">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Recitation assessment</h3>
          {statusText && <p className={`text-xs mt-0.5 ${statusClass}`}>{statusText}</p>}
        </div>
        {canAssign && !showAssign && (
          <button onClick={() => setShowAssign(true)} className={btnSecondary}>
            {rec ? 'Assign next passage' : 'Assign passage'}
          </button>
        )}
      </div>

      {/* Review */}
      {needsReview && (
        <div className="px-5 py-4 space-y-5">
          {passageHeader}
          <details className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
            <summary className="cursor-pointer text-xs font-medium text-slate-600">Show the passage</summary>
            <div className="mt-2 max-h-72 overflow-y-auto text-slate-900"><PassageView rec={rec} size="text-xl sm:text-2xl" /></div>
          </details>

          {studentUrl ? (
            <div>
              <p className="text-xs font-medium text-slate-700 mb-1.5">Student recording · sent {fmtDate(rec.submitted_at)}</p>
              <VoiceNote audioUrl={studentUrl} onPlay={() => setHeard(true)} />
              {!heard && <p className="mt-1.5 text-xs text-slate-500">Play the recording before grading. It is deleted once you send the review.</p>}
            </div>
          ) : (
            <p className="text-sm text-slate-500">Loading the recording…</p>
          )}

          <div>
            <p className="text-xs font-medium text-slate-700 mb-2">Grade</p>
            <div className="flex flex-wrap gap-2">
              {GRADE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setGrade(opt.value)}
                  className={`text-sm px-3 py-1.5 rounded-md border font-medium transition-colors ${grade === opt.value ? 'bg-wine-50 text-wine-700 border-wine-300' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {grade && rec.level && <p className="mt-1.5 text-xs text-slate-500">{LEVEL_EFFECT[grade]} ({nextLevel(rec.level, grade)} of {MAX_LEVEL})</p>}
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700 block mb-1.5">Written feedback (optional)</label>
            <textarea value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={3} placeholder="A note for the student" className={`${inputClass} resize-y`} />
          </div>

          <div>
            <p className="text-xs font-medium text-slate-700 mb-1.5">Voice note (optional, no time limit)</p>
            {recorder.error && <p className="mb-2 text-sm text-red-700">{recorder.error}</p>}
            {state === 'idle' && !recorder.blob && (
              <button onClick={recorder.start} className={btnSecondary}><Mic className="h-4 w-4" /> Record a voice note</button>
            )}
            {(state === 'recording' || state === 'paused') && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 border border-slate-200 rounded-md bg-slate-50">
                <div className="flex items-center gap-2 text-sm text-slate-700">
                  <span className={`w-2 h-2 rounded-full ${state === 'recording' ? 'bg-red-500 animate-pulse' : 'bg-slate-400'}`} />
                  <span className="tabular-nums">{fmtTime(recorder.elapsed)}</span>
                  <span className="text-slate-500">{state === 'paused' ? 'paused' : 'recording'}</span>
                </div>
                <div className="flex gap-2">
                  {state === 'recording'
                    ? <button onClick={recorder.pause} className={btnSecondary}><Pause className="h-3.5 w-3.5" /> Pause</button>
                    : <button onClick={recorder.resume} className={btnSecondary}><Play className="h-3.5 w-3.5" /> Resume</button>}
                  <button onClick={recorder.stop} className={btnPrimary}><Square className="h-3.5 w-3.5 fill-current" /> Finish</button>
                </div>
              </div>
            )}
            {recorder.blob && recorder.blobUrl && state === 'done' && (
              <VoiceNote audioUrl={recorder.blobUrl} knownDuration={recorder.elapsed} onDelete={recorder.reset} />
            )}
          </div>
        </div>
      )}
      {needsReview && (
        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex justify-end">
          <button onClick={handleSubmitReview} disabled={!grade || uploading || (!!studentUrl && !heard)} className={btnPrimary}>
            {uploading ? 'Sending…' : 'Send review'}
          </button>
        </div>
      )}

      {/* Waiting for the student */}
      {status === 'assigned' && !showAssign && (
        <div className="px-5 py-4">
          <div className="flex items-baseline justify-between gap-3">
            {passageHeader}
            <button onClick={deleteRecitation} className={btnGhost}>Remove</button>
          </div>
        </div>
      )}

      {/* Reviewed */}
      {status === 'reviewed' && !showAssign && (
        <div className="px-5 py-4 space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            {passageHeader}
            {rec.grade && <span className="text-sm font-medium px-2.5 py-1 rounded-md bg-wine-50 text-wine-700 border border-wine-200">{GRADE_LABEL[rec.grade] || rec.grade}</span>}
          </div>
          {rec.feedback && <p className="text-sm text-slate-700 italic">“{rec.feedback}”</p>}
          {teacherUrl && (
            <div>
              <p className="text-xs font-medium text-slate-500 mb-1">Your voice note</p>
              <VoiceNote audioUrl={teacherUrl} compact />
            </div>
          )}
        </div>
      )}

      {/* Assign */}
      {showAssign && (
        <div className="px-5 py-4 border-t border-slate-100 bg-slate-50">
          <PassagePicker
            theme="staff"
            history={history}
            busy={assigning}
            showNotes
            replaceNote={!rec ? null : rec.feedback_seen_at ? 'The last passage stays in the history; its voice notes are deleted.' : 'The student has not opened the last review yet. Its voice note will be deleted if you assign now.'}
            onPick={handleAssign}
            onCancel={() => setShowAssign(false)}
          />
        </div>
      )}

      {/* Empty */}
      {!rec && !showAssign && (
        <div className="px-5 py-8 text-center">
          <p className="text-sm text-slate-600">No recitation yet.</p>
          <p className="text-xs text-slate-500 mt-1">Assign a passage. The first suggestion is short; they get longer as grades improve.</p>
        </div>
      )}

      {/* History */}
      {past.length > 0 && (
        <div className="border-t border-slate-100 px-5 py-3">
          <p className="text-xs font-medium text-slate-500 mb-2">History</p>
          <ul className="space-y-1 text-sm">
            {past.map((h) => (
              <li key={h.id} className="flex items-baseline justify-between gap-3">
                <span className="text-slate-700 truncate">{h.passage}{h.level ? <span className="text-slate-400"> · L{h.level}</span> : null}</span>
                <span className="flex-none text-xs text-slate-500">{GRADE_LABEL[h.grade] || '—'} · {fmtDate(h.reviewed_at)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
