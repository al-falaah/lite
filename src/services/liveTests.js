import { supabase } from './supabase';

// Milestone reading tests read live to the teacher (supabase/migrations/20270106120000_live_reading_tests.sql).

export const PASS_PERCENT = 80;
/** Programmes whose milestone tests are read to the teacher. */
export const hasReadingTests = (program) => program === 'qari';
export const testLink = (program, milestone, studentIds) => `/teacher/test/${program}?m=${milestone}&students=${studentIds.join(',')}`;

/** The reading tests of a programme: each milestone, then the final exam, which is a separate result. */
export const readingTests = (milestones) => [
  ...milestones.map((m, i) => ({ id: m.id, label: `Milestone ${i + 1} · ${m.name}`, when: `Week ${m.weekEnd}` })),
  { id: 'final_exam', label: 'Final reading exam', when: 'After the milestones', exam: true },
];

/** The milestone test due in this week of the course, or the week after it (for retests); else -1. */
export const testDue = (milestones, week) => milestones.findIndex((m) => week === m.weekEnd || week === m.weekEnd + 1);
/** The milestone a student is working towards. */
export const milestoneFor = (milestones, week) => {
  const i = milestones.findIndex((m) => week <= m.weekEnd);
  return i < 0 ? milestones.length - 1 : i;
};

const need = ({ data, error }) => { if (error) throw error; return data; };
const rpc = async (name, args) => need(await supabase.rpc(name, args));

export async function loadTeacherTests(program, studentIds) {
  const [tests, rows, students] = await Promise.all([
    supabase.from('reading_tests').select('milestone_index, version, title, total, pass_percent, sections, exam').eq('program_id', program),
    supabase.from('live_tests').select('*').eq('program_id', program).in('student_id', studentIds).order('created_at', { ascending: false }),
    supabase.from('students').select('id, full_name').in('id', studentIds),
  ]);
  return { tests: need(tests), rows: need(rows), students: need(students) };
}

const body = (id, d) => ({ p_id: id, p_marks: d.marks, p_checks: d.checks, p_surah: d.surah || null, p_note: d.note || null });
export const startTest = (student, program, milestone) => rpc('live_test_start', { p_student: student, p_program: program, p_milestone: milestone });
export const saveTest = (id, d) => rpc('live_test_save', body(id, d));
export const sendTest = (id, d) => rpc('live_test_send', body(id, d));
export const closeTest = (id) => rpc('live_test_close', { p_id: id });
export const markAbsent = (student, program, milestone) => rpc('live_test_absent', { p_student: student, p_program: program, p_milestone: milestone });
/** The signed-in student's open test (text only), or null. */
export const myOpenTest = () => rpc('live_test_mine');
