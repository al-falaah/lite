import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { PROGRAMS } from '../../config/programs';
import { Segmented, SelectMenu } from '../common/Picker';
import { average, listFeedback } from '../../services/weekFeedback';
import { StarsShow } from '../feedback/Stars';

const PROGRAM_OPTIONS = Object.values(PROGRAMS).map((p) => ({ value: p.id, label: p.shortName }));
const fmtDay = (d) => new Date(d).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short' });

/**
 * Academic dean and director: students' weekly feedback per program.
 * Average and count per week, low ratings, and every comment.
 */
export default function FeedbackDashboard() {
  const [program, setProgram] = useState(PROGRAM_OPTIONS[0]?.value);
  const [rows, setRows] = useState(null);
  const [teacher, setTeacher] = useState('all');
  const [week, setWeek] = useState('all');

  useEffect(() => {
    let live = true;
    setRows(null); setTeacher('all'); setWeek('all');
    listFeedback({ program })
      .then((r) => { if (live) setRows(r); })
      .catch((e) => { console.error(e); toast.error('Could not load feedback'); if (live) setRows([]); });
    return () => { live = false; };
  }, [program]);

  const teachers = useMemo(() => {
    const m = new Map();
    (rows || []).forEach((r) => { if (r.teacher_id) m.set(r.teacher_id, r.teacher?.full_name || 'Teacher'); });
    return [{ value: 'all', label: 'All teachers' }, ...[...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))];
  }, [rows]);

  const byTeacher = useMemo(() => (rows || []).filter((r) => teacher === 'all' || r.teacher_id === teacher), [rows, teacher]);
  const weeks = useMemo(() => [...new Set(byTeacher.map((r) => r.week_number))].sort((a, b) => a - b), [byTeacher]);
  const shown = byTeacher.filter((r) => week === 'all' || r.week_number === week);
  const rated = shown.filter((r) => !r.skipped);
  const low = rated.filter((r) => r.rating <= 2);
  const comments = rated.filter((r) => r.comment);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented size="sm" value={program} onChange={setProgram} options={PROGRAM_OPTIONS} ariaLabel="Program" />
        {teachers.length > 2 && <SelectMenu size="sm" ariaLabel="Teacher" value={teacher} onChange={setTeacher} options={teachers} />}
        {weeks.length > 0 && (
          <SelectMenu size="sm" ariaLabel="Week" value={week} onChange={setWeek}
            options={[{ value: 'all', label: 'All weeks' }, ...weeks.map((w) => ({ value: w, label: `Week ${w}` }))]} />
        )}
      </div>

      {rows === null ? (
        <p className="mt-6 text-sm text-gray-500">Loading…</p>
      ) : !rows.length ? (
        <p className="mt-6 text-sm text-gray-500">No feedback yet for {PROGRAMS[program]?.shortName || program}. Students are asked after each week's classes are marked done.</p>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat value={average(shown) ?? '–'} label="Average rating" />
            <Stat value={rated.length} label="Ratings" />
            <Stat value={shown.length - rated.length} label="Skipped" />
            <Stat value={low.length} label="Rated 1–2 stars" tone={low.length ? 'red' : ''} />
          </div>

          {week === 'all' && weeks.length > 0 && (
            <section className="mt-6 rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-xs font-medium text-gray-500">Average by week</p>
              <div className="mt-3 flex h-32 items-end gap-2 overflow-x-auto">
                {weeks.map((w) => {
                  const list = byTeacher.filter((r) => r.week_number === w);
                  const avg = average(list);
                  const n = list.filter((r) => !r.skipped).length;
                  return (
                    <button key={w} onClick={() => setWeek(w)} title={`Week ${w}: ${avg ?? 'no'} average from ${n} rating${n === 1 ? '' : 's'}`}
                      className="flex h-full min-w-[2.75rem] flex-1 flex-col items-center justify-end gap-1 rounded hover:bg-gray-50">
                      <span className="text-xs tabular-nums text-gray-700">{avg ?? '–'}</span>
                      <div className={`w-full max-w-[3rem] rounded-t ${avg != null && avg <= 2.5 ? 'bg-red-600' : 'bg-wine-700'}`} style={{ height: `${avg ? (avg / 5) * 70 : 2}%` }} />
                      <span className="text-xs text-gray-500">W{w}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section className="mt-6">
            <h2 className="text-sm font-semibold text-gray-900">Comments{week !== 'all' ? ` · Week ${week}` : ''}</h2>
            {!comments.length ? (
              <p className="mt-2 text-sm text-gray-500">No comments{week !== 'all' ? ' for this week' : ''}.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {comments.map((r) => <FeedbackRow key={r.id} r={r} showStudent />)}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function Stat({ value, label, tone }) {
  return (
    <div className={`rounded-lg border p-3 ${tone === 'red' ? 'border-red-100 bg-red-50' : 'border-gray-200 bg-white'}`}>
      <p className={`text-2xl font-semibold tabular-nums ${tone === 'red' ? 'text-red-700' : 'text-gray-900'}`}>{value}</p>
      <p className={`text-xs ${tone === 'red' ? 'text-red-700' : 'text-gray-500'}`}>{label}</p>
    </div>
  );
}

/** One feedback entry. Used by the dashboard and the teacher's student page. */
export function FeedbackRow({ r, showStudent = false }) {
  return (
    <li className="rounded-lg border border-gray-200 bg-white p-3 text-sm">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
        {r.skipped ? <span>Skipped</span> : <StarsShow value={r.rating} />}
        <span>Week {r.week_number}</span>
        {showStudent && r.student?.full_name && <span>· {r.student.full_name}</span>}
        {showStudent && r.teacher?.full_name && <span>· {r.teacher.full_name}</span>}
        <span>· {fmtDay(r.updated_at)}</span>
      </p>
      {r.comment && <p className="mt-1.5 whitespace-pre-line text-gray-900" dir="auto">{r.comment}</p>}
    </li>
  );
}
