// What a teacher needs on their home page and student list: today's classes,
// recitations waiting, and each student's week, next class and overdue items.
//
// Only a window of the timetable is read (5 weeks back, 2 weeks ahead), so the
// queries stay small however long a program runs.

import { supabase } from './supabase';
import { PROGRAMS } from '../config/programs';
import { classDatesByWeek, dueDate, isDone, overallWeek } from './courseItems';

const DAY = 86400000;
export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Local start time of a class_schedules row. */
export const classStart = (s) => new Date(`${s.scheduled_date}T${(s.class_time || '00:00').slice(0, 5)}`);

const totalWeeks = (program) => PROGRAMS[program]?.duration?.weeks || 52;

// Courses each student follows: their lesson plan's courses, else the
// program's default plan, else every course in the program.
async function coursesByStudent(program, studentIds) {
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

  const { data: sched } = await supabase
    .from('class_schedules')
    .select('id, student_id, program, scheduled_date, class_time, class_type, week_number, academic_year, status, meeting_link')
    .in('student_id', studentIds)
    .gte('scheduled_date', ymd(new Date(now - 35 * DAY)))
    .lte('scheduled_date', ymd(new Date(now.getTime() + 14 * DAY)))
    .order('scheduled_date');
  const schedules = sched || [];

  const todayKey = ymd(now);
  const byId = Object.fromEntries(rows.map((a) => [a.student.id, a.student]));
  const today = schedules
    .filter((s) => s.scheduled_date === todayKey)
    .map((s) => ({ ...s, student: byId[s.student_id], start: classStart(s) }))
    .sort((a, b) => a.start - b.start);

  // Items for the weeks inside the window, per program.
  const programs = [...new Set(rows.map((a) => a.program))];
  const itemsByProgram = {};
  const plansByProgram = {};
  await Promise.all(programs.map(async (p) => {
    const weeks = [...new Set(schedules.filter((s) => s.program === p).flatMap((s) => {
      const w = overallWeek(s, p);
      return [w - 1, w];
    }))].filter((w) => w > 0);
    const ids = rows.filter((a) => a.program === p).map((a) => a.student.id);
    const plan = await coursesByStudent(p, ids);
    plansByProgram[p] = plan;
    if (!weeks.length || !plan.all.length) { itemsByProgram[p] = []; return; }
    const { data } = await supabase
      .from('lesson_chapters')
      .select('id, course_id, week_number, title, item_type, due_rule, position, chapter_number')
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
      ? (await supabase.from('quiz_drill_attempts').select('student_id, quiz_id').in('student_id', authIds).in('quiz_id', quizIds)).data || []
      : [];
    const sidByAuth = Object.fromEntries(rows.filter((a) => a.student.auth_user_id).map((a) => [a.student.auth_user_id, a.student.id]));
    Object.values(progress).forEach((p) => { p.quizByItem = quizByItem; });
    (read.data || []).forEach((r) => progress[sidByAuth[r.student_id]]?.read.add(r.chapter_id));
    attempts.forEach((r) => { const p = progress[sidByAuth[r.student_id]]; if (p) p.attempts[r.quiz_id] = true; });
    (recs.data || []).forEach((r) => { const p = progress[r.student_id]; if (p) p.recByItem[r.lesson_item_id] = r; });
  }

  const perAssignment = {};
  rows.forEach((a) => {
    const sid = a.student.id;
    const mine = schedules.filter((s) => s.student_id === sid && s.program === a.program);
    const next = mine.find((s) => classStart(s) >= now) || null;
    const last = [...mine].reverse().find((s) => classStart(s) < now) || null;
    // Current week: the last class if it was within the past week, else the next one.
    const ref = last && now - classStart(last) < 7 * DAY ? last : next || last;
    const week = ref ? overallWeek(ref, a.program) : null;
    const dates = classDatesByWeek(mine, a.program);
    const courses = new Set(plansByProgram[a.program]?.of(sid) || []);
    const own = (itemsByProgram[a.program] || []).filter((i) => courses.has(i.course_id));
    const p = progress[sid];
    const overdue = own
      .filter((i) => !isDone(i, p))
      .map((i) => ({ item: i, date: dueDate(i, dates) }))
      .filter((x) => x.date && x.date < now && now - x.date < 28 * DAY);
    const thisWeek = week ? own.filter((i) => i.week_number === week) : [];
    perAssignment[a.id] = {
      week,
      totalWeeks: totalWeeks(a.program),
      next,
      nextWeekBooked: mine.some((s) => { const t = classStart(s); return t >= now && t - now < 8 * DAY; }),
      unmarked: mine.filter((s) => s.status !== 'completed' && classStart(s) < new Date(now - DAY)).length,
      overdue,
      weekDone: thisWeek.filter((i) => isDone(i, p)).length,
      weekTotal: thisWeek.length,
      progressKnown: !!a.student.auth_user_id,
    };
  });

  return { today, perAssignment };
}

/** Recitations for a teacher: waiting to grade, and recently graded. */
export async function loadTeacherRecitations(teacherId) {
  const { data } = await supabase
    .from('recitations')
    .select('id, student_id, program_id, passage, status, grade, submitted_at, reviewed_at, student:students(id, full_name)')
    .eq('teacher_id', teacherId)
    .in('status', ['submitted', 'reviewed'])
    .order('submitted_at', { ascending: false })
    .limit(60);
  const all = data || [];
  return {
    waiting: all.filter((r) => r.status === 'submitted').sort((a, b) => new Date(a.submitted_at) - new Date(b.submitted_at)),
    graded: all.filter((r) => r.status === 'reviewed').slice(0, 20),
  };
}
