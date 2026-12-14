import { useEffect, useState } from 'react';
import { average, listFeedback } from '../../services/weekFeedback';
import { FeedbackRow } from '../admin/FeedbackDashboard';

/** Teacher's student page: the student's weekly feedback for one program. */
export default function StudentFeedback({ studentId, program }) {
  const [rows, setRows] = useState(null);

  useEffect(() => {
    let live = true;
    listFeedback({ program, studentId })
      .then((r) => { if (live) setRows(r); })
      .catch((e) => { console.error('Could not load feedback:', e); if (live) setRows([]); });
    return () => { live = false; };
  }, [studentId, program]);

  if (!rows?.length) return null;
  const avg = average(rows);
  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-900">Weekly feedback</h2>
        {avg != null && <span className="text-sm text-slate-500">Average {avg} of 5</span>}
      </div>
      <ul className="space-y-2">
        {rows.slice(0, 8).map((r) => <FeedbackRow key={r.id} r={r} />)}
      </ul>
    </section>
  );
}
