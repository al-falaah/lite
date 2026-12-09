import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../services/supabase';
import { ITEM_TYPES, byPosition, classDatesByWeek, datedSchedules, dueDate, fmtDue, isDone, isFinished, loadProgress } from '../../services/courseItems';
import { coursesByStudent } from '../../services/teacherOverview';

// Teacher's view of one student's lessons and tasks: this week and last week
// item by item, earlier weeks folded into one line.

function Badge({ type }) {
  const t = ITEM_TYPES[type] || ITEM_TYPES.text;
  return <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded text-[10px] font-semibold ${t.tone}`} title={t.label}>{t.badge}</span>;
}

function state(item, p, dates, now) {
  const quiz = p.quizByItem[item.id];
  const att = quiz ? p.attempts[quiz] : null;
  const rec = p.recByItem[item.id];
  if (isDone(item, p)) {
    if (item.item_type === 'quiz' && att) return { text: `Passed ${att.score}/${att.total}`, tone: 'text-green-700', done: true };
    if (item.item_type === 'recitation') {
      return rec?.status === 'submitted'
        ? { text: 'Submitted', tone: 'text-slate-600', done: true, review: true }
        : { text: 'Reviewed', tone: 'text-green-700', done: true };
    }
    return { text: 'Read', tone: 'text-green-700', done: true };
  }
  const extra = item.item_type === 'quiz' && att
    ? `${att.used} attempt${att.used === 1 ? '' : 's'}, ${att.score}/${att.total}`
    : item.item_type === 'recitation' ? 'not submitted' : 'not started';
  const due = dueDate(item, dates);
  if (due && due < now) return { text: `Overdue since ${fmtDue(due)} · ${extra}`, tone: 'text-red-700', overdue: true };
  if (due) return { text: `Due ${fmtDue(due)} · ${extra}`, tone: 'text-slate-500' };
  return { text: extra.charAt(0).toUpperCase() + extra.slice(1), tone: 'text-slate-500' };
}

export default function StudentItems({ student, program, schedules }) {
  const [data, setData] = useState(null); // { items, progress } | { error }
  const [showEarlier, setShowEarlier] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const plan = await coursesByStudent(program, [student.id]);
        const ids = plan.of(student.id);
        if (!ids.length) { if (live) setData({ items: [], progress: null }); return; }
        const { data: items, error } = await supabase.from('lesson_chapters')
          .select('id, course_id, week_number, title, item_type, due_rule, position, chapter_number, created_at, published_at')
          .in('course_id', ids).eq('is_published', true);
        if (error) throw error;
        const progress = await loadProgress(items || [], { authUserId: student.auth_user_id, studentId: student.id });
        if (live) setData({ items: (items || []).filter((i) => i.week_number).sort(byPosition), progress });
      } catch (e) {
        console.error('Could not load lessons and tasks:', e);
        if (live) setData({ error: true });
      }
    })();
    return () => { live = false; };
  }, [student.id, student.auth_user_id, program]);

  // Opened from "View" on the teacher's Home: scroll here once loaded.
  useEffect(() => {
    if (data && window.location.hash === '#lessons-and-tasks') {
      document.getElementById('lessons-and-tasks')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [data]);

  const now = useMemo(() => new Date(), []);
  const dates = useMemo(() => classDatesByWeek(schedules, program, now), [schedules, program, now]);
  const week = useMemo(() => {
    const pending = datedSchedules(schedules.filter((s) => s.program === program), now).filter((r) => !isFinished(r) && r.class_type !== 'makeup');
    return pending.length ? Math.min(...pending.map((r) => r.overall_week)) : null;
  }, [schedules, program, now]);

  if (!data) return <p className="text-sm text-slate-500">Loading lessons and tasks…</p>;
  if (data.error) return <p className="text-sm text-red-700">Could not load lessons and tasks.</p>;
  if (!data.items.length) return <p className="text-sm text-slate-500">No published lessons for this student's plan yet.</p>;

  const reached = week == null ? Math.max(...data.items.map((i) => i.week_number)) : week;
  const rows = data.items.filter((i) => i.week_number <= reached).map((i) => ({ item: i, st: state(i, data.progress, dates, now) }));
  const byWeek = {};
  rows.forEach((r) => { (byWeek[r.item.week_number] ||= []).push(r); });
  const weeks = Object.keys(byWeek).map(Number).sort((a, b) => b - a);
  const recent = weeks.slice(0, 2);
  const earlier = weeks.slice(2);
  const earlierOpen = earlier.reduce((n, w) => n + byWeek[w].filter((r) => !r.st.done).length, 0);
  const shownWeeks = showEarlier ? weeks : recent;
  const doneN = rows.filter((r) => r.st.done).length;
  const overdueN = rows.filter((r) => r.st.overdue).length;

  return (
    <div id="lessons-and-tasks" className="scroll-mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <h2 className="text-base font-semibold text-slate-900">Lessons and tasks</h2>
        <span className="text-sm text-slate-500">{doneN} of {rows.length} done{overdueN ? <> · <span className="text-red-700">{overdueN} overdue</span></> : ''}</span>
      </div>
      {shownWeeks.map((w) => (
        <div key={w}>
          <p className="bg-slate-50 px-5 py-2 text-xs font-medium text-slate-500">Week {w}{w === week ? ' · this week' : ''}</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {byWeek[w].map(({ item, st }) => (
              <li key={item.id} className="flex items-center gap-3 px-5 py-2.5">
                <Badge type={item.item_type} />
                <span className="min-w-0 flex-1 truncate" dir="auto">{item.title}</span>
                <span className={`shrink-0 text-right ${st.tone}`}>
                  {st.text}
                  {st.review && <> · <Link to="/teacher?tab=recitations" className="font-medium text-wine-700 hover:text-wine-800">review</Link></>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {earlier.length > 0 && (
        <button onClick={() => setShowEarlier((v) => !v)} className="block w-full border-t border-slate-100 px-5 py-2.5 text-left text-sm text-slate-500 hover:bg-slate-50">
          {showEarlier ? 'Hide earlier weeks' : <>Earlier weeks: {earlierOpen ? <span className="text-red-700">{earlierOpen} not done</span> : 'all done'} · <span className="font-medium text-wine-700">show</span></>}
        </button>
      )}
    </div>
  );
}
