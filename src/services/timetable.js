import { supabase, teacherAssignments } from './supabase';
import { PROGRAMS } from '../config/programs';
import { weeksPerYear } from './courseItems';

/**
 * Create a student's timetable for a program: a main and a short class every
 * week for the whole program (week 1 falls in the current week), and assign
 * the teacher. main / short: { day: 'Saturday', time: '10:00' } in NZ time.
 * assignment: the student's current assignment for the program, if any.
 */
export async function createTimetable({ studentId, program, teacherId, link, main, short, assignment }) {
  const { data: existing } = await supabase.from('class_schedules').select('id').eq('student_id', studentId).eq('program', program).limit(1);
  if (existing?.length) throw new Error('A timetable already exists for this program');
  const years = PROGRAMS[program]?.duration?.years || 1;
  const perYear = weeksPerYear(program);
  const rows = [];
  for (let y = 1; y <= years; y += 1) {
    for (let w = 1; w <= perYear; w += 1) {
      const base = { student_id: studentId, program, academic_year: y, week_number: w, meeting_link: link || null, status: 'scheduled' };
      rows.push({ ...base, class_type: 'main', day_of_week: main.day, class_time: main.time });
      rows.push({ ...base, class_type: 'short', day_of_week: short.day, class_time: short.time });
    }
  }
  for (let i = 0; i < rows.length; i += 100) {
    const { error } = await supabase.from('class_schedules').insert(rows.slice(i, i + 100));
    if (error) throw error;
  }
  let assignError = null;
  if (teacherId && teacherId !== assignment?.teacher_id) {
    if (assignment) await teacherAssignments.remove(assignment.id);
    const { error } = await teacherAssignments.assign(teacherId, studentId, program, assignment ? 'Reassigned from another teacher' : null);
    assignError = error;
  }
  return { count: rows.length, assignError };
}
