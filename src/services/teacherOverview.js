// What a teacher needs on their home page and student list: today's classes,
// recitations waiting, and each student's week, next class and overdue items.
//
// Class rows hold a weekday and time per program week; datedSchedules turns
// them into dates (see courseItems).

import { supabase } from './supabase';
import { loadOralForGrading, testName } from './oralTests';
import { PROGRAMS } from '../config/programs';
import { classDatesByWeek, datedSchedules, dueDate, isDone, isOptional, isFinished } from './courseItems';
import { timeAwayReady } from './timeAway';

const DAY = 86400000;
export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;


const totalWeeks = (program) => PROGRAMS[program]?.duration?.weeks || 52;

// Courses each student follows: their lesson plan's courses, else the
// program's default plan, else every course in the program.
export async function coursesByStudent(program, studentIds) {
  const { data: courses } = await supabase.from('lesson_courses').select('id').eq('program_id', program);
  const all = (courses || []).map((c) => c.id);
  const { data: plans } = await supabase.from('lesson_plans').select('id, is_default').eq('program', program);
  if (!plans?.length) return { all, of: () => all };
  const { data: links } = await supabase.from('lesson_plan_courses').select('plan_id, course_id').in('plan_id', plans.map((p) => p.id));
  const byPlan = {};
  (links || []).forEach((l) => { (byPlan[l.plan_id] ||= []).push(l.course_id); });
  const def = plans.find((p) => p.is_default)?.id;
  const { data: enr } = await supabase
    .from('enrollments').select('student_id, lesson_plan_id')
    .eq('program', program).eq('status', 'active').in('student_id', studentIds);
  const planOf = Object.fromEntries((enr || []).map((e) => [e.student_id, e.lesson_plan_id || def]));
  return { all, of: (sid) => byPlan[planOf[sid] || def] || all };
}

/**
 * assignments: rows from teacherAssignments.getByTeacher (with .student).
 * Returns { today, perAssignment: { [assignmentId]: {...} } }.
 */
export async function loadTeacherOverview(assignments, now = new Date()) {
  const rows = assignments.filter((a) => a.student?.id);
  const studentIds = [...new Set(rows.map((a) => a.student.id))];
  if (!studentIds.length) return { today: [], perAssignment: {} };

  await timeAwayReady(); // leave and absences move classes (services/timeAway.js)
  // One read per student keeps each under the 1000-row limit (EASI has 208 rows).
  const reads = await Promise.all(studentIds.map((id) => supabase
    .from('class_schedules')
    .select('id, student_id, program, class_time, class_type, day_of_week, week_number, academic_year, status, completed_at, meeting_link')
    .eq('student_id', id)));
  // A failed read must not look like "no timetable".
  const failed = reads.find((r) => r.error);
  if (failed) throw failed.error;
  // Date each student's timetable on its own: datedSchedules works out the
  // current week per program, so mixing students on different weeks would
  // date everyone from the furthest-behind student's week.
  const schedules = reads.flatMap((r) => datedSchedules(r.data || [], now));
  const near = schedules.filter((s) => s.start && Math.abs(s.start - now) < 35 * DAY);

  const todayKey = ymd(now);
  const byId = Object.fromEntries(rows.map((a) => [a.student.id, a.student]));
  const today = near
    .filter((s) => ymd(s.start) === todayKey)
    .map((s) => ({ ...s, student: byId[s.student_id] }))
    .sort((a, b) => a.start - b.start);

  // Items for the weeks inside the window, per program.
  const programs = [...new Set(rows.map((a) => a.program))];
  const itemsByProgram = {};
  const plansByProgram = {};
  await Promise.all(programs.map(async (p) => {
    const weeks = [...new Set(near.filter((s) => s.program === p).flatMap((s) => [s.overall_week - 1, s.overall_week]))].filter((w) => w > 0);
    const ids = rows.filter((a) => a.program === p).map((a) => a.student.id);
    const plan = await coursesByStudent(p, ids);
    plansByProgram[p] = plan;
    if (!weeks.length || !plan.all.length) { itemsByProgram[p] = []; return; }
    const { data } = await supabase
      .from('lesson_chapters')
      .select('id, course_id, week_number, title, item_type, due_rule, position, chapter_number, created_at, published_at')
      .in('course_id', plan.all).eq('is_published', true).in('week_number', weeks);
    itemsByProgram[p] = data || [];
  }));

  // Done-state for every student over those items, in a few batched reads.
  const items = Object.values(itemsByProgram).flat();
  const itemIds = items.map((i) => i.id);
  const authIds = rows.map((a) => a.student.auth_user_id).filter(Boolean);
  const progress = {};
  rows.forEach((a) => { progress[a.student.id] = { read: new Set(), quizByItem: {}, attempts: {}, recByItem: {} }; });
  if (itemIds.length) {
    const recItemIds = items.filter((i) => i.item_type === 'recitation').map((i) => i.id);
    const [quizzes, read, recs] = await Promise.all([
      supabase.from('lesson_quizzes').select('id, chapter_id, is_published').in('chapter_id', itemIds),
      authIds.length
        ? supabase.from('lesson_progress').select('student_id, chapter_id').in('student_id', authIds).in('chapter_id', itemIds)
        : Promise.resolve({ data: [] }),
      recItemIds.length
        ? supabase.from('recitations').select('student_id, lesson_item_id, status').in('student_id', studentIds).in('lesson_item_id', recItemIds)
        : Promise.resolve({ data: [] }),
    ]);
    const quizByItem = {};
    (quizzes.data || []).forEach((q) => { if (q.is_published) quizByItem[q.chapter_id] = q.id; });
    const quizIds = Object.values(quizByItem);
    const attempts = quizIds.length && authIds.length
      ? (await supabase.from('quiz_drill_attempts').select('student_id, quiz_id, passed, attempts_count').in('student_id', authIds).in('quiz_id', quizIds)).data || []
      : [];
    const sidByAuth = Object.fromEntries(rows.filter((a) => a.student.auth_user_id).map((a) => [a.student.auth_user_id, a.student.id]));
    Object.values(progress).forEach((p) => { p.quizByItem = quizByItem; });
    (read.data || []).forEach((r) => progress[sidByAuth[r.student_id]]?.read.add(r.chapter_id));
    attempts.forEach((r) => { const p = progress[sidByAuth[r.student_id]]; if (p) p.attempts[r.quiz_id] = { passed: !!r.passed, used: r.attempts_count }; });
    (recs.data || []).forEach((r) => { const p = progress[r.student_id]; if (p) p.recByItem[r.lesson_item_id] = r; });
  }

  const perAssignment = {};
  rows.forEach((a) => {
    const sid = a.student.id;
    const mine = schedules.filter((s) => s.student_id === sid && s.program === a.program);
    const pending = mine.filter((s) => !isFinished(s) && s.start).sort((x, y) => x.start - y.start);
    const next = pending.find((s) => s.start.getTime() + 60 * 60000 >= now.getTime()) || null;
    const week = pending.length ? Math.min(...pending.map((s) => s.overall_week)) : null;
    const dates = classDatesByWeek(mine, a.program, now);
    const courses = new Set(plansByProgram[a.program]?.of(sid) || []);
    const own = (itemsByProgram[a.program] || []).filter((i) => courses.has(i.course_id));
    const p = progress[sid];
    const overdue = own
      .filter((i) => !isDone(i, p))
      .map((i) => ({ item: i, date: dueDate(i, dates) }))
      .filter((x) => x.date && x.date < now && now - x.date < 28 * DAY);
    const thisWeek = week ? own.filter((i) => i.week_number === week && !isOptional(i)) : [];
    perAssignment[a.id] = {
      week,
      totalWeeks: totalWeeks(a.program),
      next,
      hasTimetable: mine.length > 0,
      unmarked: pending.filter((s) => s.start < new Date(now - DAY)).length,
      overdue,
      weekDone: thisWeek.filter((i) => isDone(i, p)).length,
      weekTotal: thisWeek.length,
      progressKnown: !!a.student.auth_user_id,
    };
  });

  return { today, perAssignment };
}

/** Recitations for a teacher: waiting to grade, and recently graded. */
// "Week 3 task · al-Fātiḥah 1–7" for a week's recitation task.
// Oral tests: "Milestone 2 test · 5 readings".
export const recordingLabel = (r) =>
  (r?.kind === 'oral' ? `${testName(r.type, r.milestone_index)} · ${r.answer_count} readings`
    : r?.item?.week_number ? `Week ${r.item.week_number} task · ${r.passage}` : r?.passage || 'Recording');

// Recordings sent by the teacher's students: week tasks and oral tests. Includes ones sent before a teacher was set (teacher_id null);
// row-level security limits those to the teacher's assigned students.
export async function loadTeacherRecitations(teacherId) {
  const { data } = await supabase
    .from('recitations')
    .select('id, student_id, program_id, passage, status, grade, submitted_at, reviewed_at, student:students(id, full_name), item:lesson_item_id(title, week_number)')
    .or(`teacher_id.eq.${teacherId},teacher_id.is.null`)
    .not('lesson_item_id', 'is', null)
    .in('status', ['submitted', 'reviewed'])
    .order('submitted_at', { ascending: false })
    .limit(60);
  const all = [...(data || []), ...(await loadOralForGrading())];
  return {
    waiting: all.filter((r) => r.status === 'submitted').sort((a, b) => new Date(a.submitted_at) - new Date(b.submitted_at)),
    graded: all.filter((r) => r.status === 'reviewed').slice(0, 20),
  };
}
