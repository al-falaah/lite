import { supabase } from './supabase';
import { classDatesByWeek, datedSchedules, isFinished } from './courseItems';
import { timeAwayReady } from './timeAway';

/**
 * Students who follow a course (through their lesson plan, or every active
 * student in the program when it has no plans), and where each one is.
 *   week: the week they are on; Infinity when every class is done; null when
 *         they have no timetable yet.
 *   dates: { [week]: { main, first } } for due dates.
 *   classes: { [week]: Date[] } every class start in that week.
 */
export async function loadCourseStudents(course) {
  const program = course.program_id;
  const { data: plans } = await supabase.from('lesson_plans').select('id, is_default').eq('program', program);
  let planIds = null;
  if (plans?.length) {
    const { data: links } = await supabase.from('lesson_plan_courses').select('plan_id').eq('course_id', course.id);
    planIds = (links || []).map((l) => l.plan_id);
  }
  const def = plans?.find((p) => p.is_default)?.id;
  const { data: enr, error } = await supabase
    .from('enrollments')
    .select('student_id, lesson_plan_id, student:students(id, full_name)')
    .eq('program', program).eq('status', 'active');
  if (error) throw error;
  const mine = (enr || []).filter((e) => e.student && (planIds === null || planIds.includes(e.lesson_plan_id || def)));
  if (!mine.length) return [];

  await timeAwayReady(); // leave and absences move classes (services/timeAway.js)
  const reads = await Promise.all(mine.map((e) => supabase
    .from('class_schedules')
    .select('student_id, program, class_time, class_type, day_of_week, week_number, academic_year, status, completed_at')
    .eq('student_id', e.student_id).eq('program', program)));
  const failed = reads.find((r) => r.error);
  if (failed) throw failed.error;

  return mine.map((e, i) => {
    const rows = reads[i].data || [];
    const dated = datedSchedules(rows);
    const pending = dated.filter((r) => !isFinished(r) && r.class_type !== 'makeup');
    const week = !rows.length ? null : pending.length ? Math.min(...pending.map((r) => r.overall_week)) : Infinity;
    const classes = {};
    dated.filter((r) => r.start && r.class_type !== 'makeup').forEach((r) => { (classes[r.overall_week] ||= []).push(r.start); });
    Object.values(classes).forEach((a) => a.sort((x, y) => x - y));
    return { id: e.student.id, name: e.student.full_name, week, dates: classDatesByWeek(rows, program), classes };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

const first = (n) => n.split(/\s+/)[0];

/** "Omar", "Omar and Suliman", "Omar, Suliman and Luai". */
export function names(list) {
  const f = list.map((s) => first(s.name));
  return f.length <= 1 ? f.join('') : `${f.slice(0, -1).join(', ')} and ${f[f.length - 1]}`;
}
