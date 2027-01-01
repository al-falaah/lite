import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../services/supabase';
import { PROGRAMS } from '../../config/programs';
import { milestoneFor, PASS_PERCENT, readingTests, testLink } from '../../services/liveTests';
import { isFinished } from '../../services/courseItems';
import { useLive } from '../../services/live';

/** A student's milestone reading tests and final reading exam, on the teacher's page for that student. */
export default function StudentReadingTests({ studentId, program, schedules = [] }) {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('live_tests').select('id, milestone_index, status, score, total, created_at')
      .eq('student_id', studentId).eq('program_id', program).order('created_at', { ascending: false });
    setFailed(!!error);
    if (!error) setRows(data || []);
  }, [studentId, program]);
  useEffect(() => { load(); }, [load]);
  useLive(['live_tests'], load);

  const { milestones, duration } = PROGRAMS[program];
  const perYear = Math.ceil(duration.weeks / duration.years);
  const left = schedules.filter((s) => s.week_number && !isFinished(s)).map((s) => (s.academic_year - 1) * perYear + s.week_number);
  const next = milestoneFor(milestones, left.length ? Math.min(...left) : duration.weeks);

  if (failed) return <p className="text-sm text-slate-500">Could not load the reading tests. <button onClick={load} className="underline">Try again</button></p>;
  if (!rows) return <p className="text-sm text-slate-500">Loading…</p>;
  return (
    <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {readingTests(milestones).map((m, i) => {
        const mine = rows.filter((r) => r.milestone_index === i);
        const sent = mine.filter((r) => r.status === 'sent');
        const best = sent.reduce((b, r) => (!b || r.score > b.score ? r : b), null);
        const open = mine.some((r) => r.status === 'open');
        const pass = best && best.score * 100 >= PASS_PERCENT * best.total;
        // The final exam opens when every milestone test has a result.
        const locked = m.exam && !open && !best && milestones.some((_, k) => !rows.some((r) => r.milestone_index === k && r.status === 'sent'));
        return (
          <li key={m.id} className="flex items-center gap-3 px-5 py-3 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-slate-900">{m.label}</span>
              <span className={`block text-xs ${best ? (pass ? 'text-green-700' : 'text-red-700') : 'text-slate-500'}`}>
                {open ? 'Open now' : best ? `${best.score} of ${best.total} · ${pass ? 'Passed' : 'Retest needed'}${sent.length > 1 ? ` · best of ${sent.length}` : ''}` : mine.some((r) => r.status === 'absent') ? 'Absent' : m.when}
              </span>
            </span>
            {!locked && <Link to={testLink(program, i, [studentId])} className={`inline-flex min-h-[40px] flex-none items-center rounded-md px-3 text-sm font-medium ${open || (i === next && !pass) ? 'bg-wine-700 text-white hover:bg-wine-800' : 'border border-slate-300 text-slate-700 hover:bg-slate-50'}`}>{open ? 'Continue' : best ? 'Open' : m.exam ? 'Exam' : 'Test'}</Link>}
          </li>
        );
      })}
    </ul>
  );
}
