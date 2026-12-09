import { supabase } from './supabase';
import { PROGRAMS } from '../config/programs';
import { SURAH_NAMES } from '../utils/quran';
import { audioExt } from '../hooks/useRecorder';

// Recorded oral tests. Every call goes through the database functions in
// 20261228120000_oral_tests.sql, so the answer key stays on the server until
// the student submits.

const rpc = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
};

export const startOralTest = (program, type, milestone) =>
  rpc('oral_test_start', { p_program: program, p_type: type, p_milestone: type === 'milestone' ? Number(milestone) : null });
export const viewOralTest = (id) => rpc('oral_test_view', { p_attempt: id });
export const myOralTests = (program) => rpc('oral_test_mine', { p_program: program });
export const chooseNumber = (id, n) => rpc('oral_test_choose', { p_attempt: id, p_n: n });
export const answerQuestion = (id, n, q, topic) => rpc('oral_test_answer', { p_attempt: id, p_n: n, p_q: q, p_topic: topic });
export const submitOralTest = (id) => rpc('oral_test_submit', { p_attempt: id });
export const finishOralTest = (id, note) => rpc('oral_test_finish', { p_attempt: id, p_note: note || null });

async function upload(path, blob) {
  const type = blob.type.split(';')[0] || 'audio/webm';
  const full = `${path}.${audioExt(type)}`;
  const { error } = await supabase.storage.from('recitations').upload(full, blob, { contentType: type, upsert: true });
  if (error) throw new Error(error.message);
  return full;
}

/** Upload a reading and attach it to number n. Replaces an earlier take. */
export async function saveReading(test, n, blob, oldPath) {
  const path = await upload(`${test.student_id}/oral/${test.id}/${n}-${Date.now()}`, blob);
  await rpc('oral_test_save_reading', { p_attempt: test.id, p_n: n, p_path: path });
  if (oldPath && oldPath !== path) supabase.storage.from('recitations').remove([oldPath]).catch(() => {});
  return path;
}

/** Teacher: mark one reading (0–5) with an optional note and voice note. */
export async function gradeReading(test, n, mark, note, blob) {
  const voice = blob ? await upload(`${test.student_id}/oral/${test.id}/${n}-teacher-${Date.now()}`, blob) : null;
  await rpc('oral_test_grade_reading', { p_attempt: test.id, p_n: n, p_mark: mark, p_note: note || null, p_teacher_audio: voice });
}

export async function signAudio(path) {
  if (!path) return null;
  const { data } = await supabase.storage.from('recitations').createSignedUrl(path, 3600);
  return data?.signedUrl || null;
}

/** "Milestone 2 test" / "Final exam". */
export const testName = (type, milestoneIndex) =>
  (type === 'final_exam' ? 'Final exam' : `Milestone ${Number(milestoneIndex) + 1} test`);

export const milestoneTitle = (program, type, milestoneIndex) => {
  if (type === 'final_exam') return 'Final exam';
  const m = PROGRAMS[program]?.milestones?.[Number(milestoneIndex)];
  return `Milestone ${Number(milestoneIndex) + 1}${m ? ` · ${m.name}` : ''}`;
};

/** "al-Falaq 113:2–4". */
export const passageRef = (it) =>
  `${SURAH_NAMES[it.sura] || 'Sūrah'} ${it.sura}:${it.from}${it.to !== it.from ? `–${it.to}` : ''}`;

/** A topic option: Arabic first, transliteration in brackets. */
export const optionLabel = (o) => `${o.ar} (${o.tr})`;

/** Per number: has a reading, and every question answered. */
export const itemDone = (it) => !!it.audio_path && (it.questions || []).every((q) => q.picked);

/** Teacher's Grade list rows for oral tests (submitted = waiting). */
export async function loadOralForGrading() {
  const { data } = await supabase
    .from('oral_test_attempts')
    .select('id, student_id, program_id, type, milestone_index, answer_count, status, submitted_at, graded_at, percentage, student:students(id, full_name)')
    .in('status', ['submitted', 'graded'])
    .order('submitted_at', { ascending: false })
    .limit(40);
  return (data || []).map((a) => ({
    ...a,
    kind: 'oral',
    status: a.status === 'graded' ? 'reviewed' : 'submitted',
    reviewed_at: a.graded_at,
  }));
}
