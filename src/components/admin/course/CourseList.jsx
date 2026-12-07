import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '../../../services/supabase';
import { PROGRAMS } from '../../../config/programs';
import { slugify } from '../../../services/courseItems';
import { Segmented } from '../../common/Picker';

const PROGRAM_OPTIONS = Object.values(PROGRAMS).map((p) => ({ value: p.id, label: p.shortName }));
const defaultWeeks = (program) => PROGRAMS[program]?.duration?.weeks || 24;

const ago = (iso) => {
  if (!iso) return '';
  const d = Math.floor((Date.now() - new Date(iso)) / 86400000);
  if (d <= 0) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 7) return `${d} days ago`;
  if (d < 30) return `${Math.floor(d / 7)} week${d < 14 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' });
};

export function NewCourseDialog({ onClose, onCreated, initialProgram }) {
  const [title, setTitle] = useState('');
  const [program, setProgram] = useState(initialProgram || PROGRAM_OPTIONS[0]?.value);
  const [weeks, setWeeks] = useState(defaultWeeks(initialProgram || PROGRAM_OPTIONS[0]?.value));
  const [touchedWeeks, setTouchedWeeks] = useState(false);
  const [busy, setBusy] = useState(false);

  const pickProgram = (p) => { setProgram(p); if (!touchedWeeks) setWeeks(defaultWeeks(p)); };

  const create = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    const { data: { user } } = await supabase.auth.getUser();
    const { data: last } = await supabase.from('lesson_courses').select('display_order').eq('program_id', program).order('display_order', { ascending: false }).limit(1);
    const { data, error } = await supabase
      .from('lesson_courses')
      .insert({
        title: title.trim(),
        slug: `${slugify(title)}-${Date.now().toString(36)}`,
        description: '',
        program_id: program,
        display_order: (last?.[0]?.display_order ?? -1) + 1,
        week_count: Math.max(1, Number(weeks) || 1),
        created_by: user?.id,
      })
      .select()
      .single();
    setBusy(false);
    if (error) { console.error(error); toast.error(error.message || 'Could not create the course'); return; }
    onCreated(data);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-gray-900/40 px-4 pt-24" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form onSubmit={create} className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <h2 className="text-lg font-semibold">New course</h2>
        <p className="mt-1 text-sm text-gray-500">Three fields. You add content week by week after this.</p>
        <div className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium">Title</label>
            <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium">Program</label>
            <Segmented value={program} onChange={pickProgram} options={PROGRAM_OPTIONS} ariaLabel="Program" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium">Number of weeks</label>
            <input type="number" min={1} max={208} value={weeks} onChange={(e) => { setWeeks(e.target.value); setTouchedWeeks(true); }} className="w-28 rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none" />
            <p className="mt-1.5 text-xs text-gray-500">Weeks are numbered to match the class timetable. You can add more later.</p>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50">Cancel</button>
          <button type="submit" disabled={busy || !title.trim()} className="rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-50">{busy ? 'Creating…' : 'Create course'}</button>
        </div>
      </form>
    </div>
  );
}

export default function CourseList({ onOpen }) {
  const [courses, setCourses] = useState(null);
  const [stats, setStats] = useState({});
  const [filter, setFilter] = useState('all');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    (async () => {
      const [{ data: c, error }, { data: items }] = await Promise.all([
        supabase.from('lesson_courses').select('*').order('program_id').order('display_order'),
        supabase.from('lesson_chapters').select('course_id, is_published, week_number, updated_at'),
      ]);
      if (error) { toast.error('Could not load courses'); setCourses([]); return; }
      const s = {};
      (items || []).forEach((i) => {
        const e = s[i.course_id] || (s[i.course_id] = { items: 0, drafts: 0, maxWeek: 0, updated: null });
        e.items += 1;
        if (!i.is_published) e.drafts += 1;
        if (i.week_number > e.maxWeek) e.maxWeek = i.week_number;
        if (i.updated_at && (!e.updated || i.updated_at > e.updated)) e.updated = i.updated_at;
      });
      setStats(s);
      setCourses(c || []);
    })();
  }, []);

  const shown = useMemo(() => (courses || []).filter((c) => filter === 'all' || c.program_id === filter), [courses, filter]);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Courses</h1>
          <p className="mt-1 text-sm text-gray-500">Each course is a set of weeks. Students see the courses in their lesson plan.</p>
        </div>
        <button onClick={() => setCreating(true)} className="rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800">New course</button>
      </div>

      <div className="mt-6">
        <Segmented size="sm" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, ...PROGRAM_OPTIONS]} ariaLabel="Program" />
      </div>

      <div className="mt-4 overflow-hidden rounded-lg border border-gray-200 bg-white">
        {courses === null ? (
          <p className="px-5 py-8 text-sm text-gray-500">Loading…</p>
        ) : shown.length === 0 ? (
          <p className="px-5 py-8 text-sm text-gray-500">No courses yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs font-medium text-gray-500">
              <tr>
                <th className="px-5 py-2.5">Course</th>
                <th className="px-3">Program</th>
                <th className="hidden px-3 sm:table-cell">Weeks</th>
                <th className="hidden px-3 sm:table-cell">Items</th>
                <th className="px-3">Status</th>
                <th className="hidden px-5 text-right md:table-cell">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {shown.map((c) => {
                const s = stats[c.id] || { items: 0, drafts: 0, maxWeek: 0 };
                return (
                  <tr key={c.id} onClick={() => onOpen(c)} className="cursor-pointer hover:bg-gray-50">
                    <td className="px-5 py-3">
                      <div className="font-medium" dir="auto">{c.title}</div>
                      {c.description && <div className="line-clamp-1 text-xs text-gray-500">{c.description}</div>}
                    </td>
                    <td className="px-3">{PROGRAMS[c.program_id]?.shortName || c.program_id}</td>
                    <td className="hidden px-3 sm:table-cell">{Math.max(c.week_count || 0, s.maxWeek)}</td>
                    <td className="hidden px-3 sm:table-cell">{s.items}</td>
                    <td className="px-3">
                      {s.items === 0 ? <span className="text-xs text-gray-400">Empty</span>
                        : s.drafts === 0 ? <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-800">Published</span>
                          : <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">{s.drafts} draft{s.drafts > 1 ? 's' : ''}</span>}
                    </td>
                    <td className="hidden px-5 text-right text-gray-500 md:table-cell">{ago(s.updated || c.updated_at || c.created_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {creating && (
        <NewCourseDialog
          initialProgram={filter !== 'all' ? filter : undefined}
          onClose={() => setCreating(false)}
          onCreated={(c) => { setCreating(false); toast.success('Course created'); onOpen(c); }}
        />
      )}
    </>
  );
}
