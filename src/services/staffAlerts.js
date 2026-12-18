// Sidebar badges for the school office and director (owner, 2026-12-18): what is waiting on someone.
// Each count matches the "to do" view of its page.
import { supabase } from './supabase';

const STORE_TODO = ['pending', 'invoice_sent', 'paid']; // as StoreAdmin's "To do"

const count = async (q) => { const { count: n, error } = await q; return error ? 0 : n || 0; };

/** { applications, scheduling, certificates, store } for an admin; zeros on error. */
export async function staffAlerts() {
  const [applications, store, enrolled, tables, passed, certs] = await Promise.all([
    // Applications: "To review".
    count(supabase.from('applications').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
    // Store: "To do".
    count(supabase.from('store_orders').select('id', { count: 'exact', head: true }).in('status', STORE_TODO)),
    // Scheduling: active enrolments of enrolled students without a timetable ("Place students").
    supabase.from('enrollments').select('student_id, program, student:students!inner(status)').eq('status', 'active').eq('student.status', 'enrolled'),
    supabase.from('class_schedules').select('student_id, program').eq('academic_year', 1).eq('week_number', 1).eq('class_type', 'main'),
    // Certificates: passed a program without a certificate yet ("Waiting").
    supabase.from('student_program_results').select('student_id, program_id').eq('status', 'passed'),
    supabase.from('certificates').select('student_id, program_id'),
  ]);
  const hasTable = new Set((tables.data || []).map((r) => `${r.student_id}:${r.program}`));
  const have = new Set((certs.data || []).map((c) => `${c.student_id}:${c.program_id}`));
  return {
    applications,
    store,
    scheduling: (enrolled.data || []).filter((e) => !hasTable.has(`${e.student_id}:${e.program}`)).length,
    certificates: (passed.data || []).filter((r) => !have.has(`${r.student_id}:${r.program_id}`)).length,
  };
}
