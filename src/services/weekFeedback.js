// Weekly feedback: a student's star rating (1-5) and optional comment for a
// program week, or a skip. Students write their own; RLS lets their teacher
// read it and the academic dean and director read all of it.
import { supabase } from './supabase';
import { currentWeek, isFinished, overallWeek } from './courseItems';

/**
 * The week to ask about: the most recent week whose classes are all done.
 * null if no week has finished yet.
 */
export function feedbackWeek(schedules, program) {
  const cur = currentWeek(schedules, program);
  if (cur) return cur > 1 ? cur - 1 : null;
  const rows = (schedules || []).filter((r) => r.program === program && r.week_number && isFinished(r));
  return rows.length ? Math.max(...rows.map((r) => overallWeek(r, program))) : null;
}

/** Whether any of the student's courses in this program asks for weekly feedback. */
export async function feedbackEnabled(program) {
  const { data, error } = await supabase.from('lesson_courses').select('id').eq('program_id', program).eq('weekly_feedback', true).limit(1);
  if (error) throw error;
  return (data || []).length > 0;
}

export async function getMyFeedback(studentId, program, week) {
  const { data, error } = await supabase.from('week_feedback').select('id, rating, comment, skipped')
    .eq('student_id', studentId).eq('program', program).eq('week_number', week).maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveFeedback({ studentId, program, week, rating = null, comment = '', skipped = false }) {
  const { error } = await supabase.from('week_feedback').upsert({
    student_id: studentId, program, week_number: week,
    rating: skipped ? null : rating,
    comment: skipped ? null : (comment.trim() || null),
    skipped,
  }, { onConflict: 'student_id,program,week_number' });
  if (error) throw error;
}

/** Feedback rows with student and teacher names, newest first. */
export async function listFeedback({ program, studentId } = {}) {
  let q = supabase.from('week_feedback')
    .select('id, student_id, program, week_number, rating, comment, skipped, teacher_id, created_at, updated_at, student:students(full_name), teacher:teachers(full_name)')
    .order('updated_at', { ascending: false });
  if (program) q = q.eq('program', program);
  if (studentId) q = q.eq('student_id', studentId);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

/** Average of the given (non-skipped) rows, one decimal, or null. */
export function average(rows) {
  const r = rows.filter((x) => !x.skipped && x.rating);
  return r.length ? Math.round((r.reduce((s, x) => s + x.rating, 0) / r.length) * 10) / 10 : null;
}
