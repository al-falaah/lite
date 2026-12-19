// "Change" on any main or short class (owner, 2026-12-20): opens the reschedule form with that class chosen,
// so a class can be moved from where it is shown without going to the Class changes page.
// mode 'move' (teacher: applies at once) or 'request' (student: the teacher approves).
import { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { supabase } from '../../services/supabase';
import { timeAwayReady } from '../../services/timeAway';
import { Modal } from '../staff/ui';
import RescheduleForm from './RescheduleForm';

const DEFAULT_BTN = 'inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50';

export default function ChangeClassButton({ mode = 'request', studentId, program, scheduleId, label = 'Change', className = DEFAULT_BTN, icon = true, onDone }) {
  const [open, setOpen] = useState(false);
  if (!studentId || !program) return null;
  return (
    <>
      <button type="button" className={className} onClick={(e) => { e.stopPropagation(); setOpen(true); }}>
        {icon && <CalendarClock className="h-4 w-4" />}{label}
      </button>
      {open && <ChangeClassDialog mode={mode} studentId={studentId} program={program} scheduleId={scheduleId}
        onClose={() => setOpen(false)} onDone={() => { setOpen(false); onDone?.(); }} />}
    </>
  );
}

export function ChangeClassDialog({ mode, studentId, program, scheduleId, onClose, onDone }) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let live = true;
    (async () => {
      await timeAwayReady();
      const { data } = await supabase.from('class_schedules')
        .select('id, student_id, program, class_time, class_type, day_of_week, week_number, academic_year, status, completed_at')
        .eq('student_id', studentId).eq('program', program);
      if (live) setRows(data || []);
    })();
    return () => { live = false; };
  }, [studentId, program]);
  return (
    <Modal title={mode === 'move' ? 'Move a class' : 'Reschedule a class'}
      sub={mode === 'move' ? 'The change applies at once. The student is notified by email.' : 'Your teacher approves each change. You are notified by email.'}
      onClose={onClose}>
      {rows ? <RescheduleForm mode={mode} studentId={studentId} program={program} rows={rows} classId={scheduleId || ''} onDone={onDone} />
        : <p className="text-gray-500">Loading…</p>}
    </Modal>
  );
}
