import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronRight, GripVertical, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../../services/supabase';
import { PROGRAMS } from '../../../config/programs';
import { ITEM_TYPES, ITEM_TYPE_ORDER, DEFAULT_DUE, dueRuleLabel, byPosition, slugify } from '../../../services/courseItems';
import { Segmented } from '../../common/Picker';
import StudentLessons from '../../student/StudentLessons';
import ItemEditor from './ItemEditor';

const NEW_TITLE = { text: 'New text lesson', pdf: 'New PDF', video: 'New video', quiz: 'New quiz', recitation: 'New recitation task' };
const PROGRAM_OPTIONS = Object.values(PROGRAMS).map((p) => ({ value: p.id, label: p.shortName }));

function TypeBadge({ type }) {
  const t = ITEM_TYPES[type] || ITEM_TYPES.text;
  return <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold ${t.tone}`} title={t.label}>{t.badge}</span>;
}

function WeekTitle({ value, onSave }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  if (!editing) {
    return (
      <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setEditing(true); }}
        className={`truncate rounded px-1 text-left text-sm hover:bg-gray-100 ${value ? 'text-gray-600' : 'text-gray-400'}`}>
        {value || 'Add a title'}
      </button>
    );
  }
  const done = () => { setEditing(false); if (v.trim() !== value) onSave(v.trim()); };
  return (
    <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onBlur={done}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); done(); } if (e.key === 'Escape') { setV(value); setEditing(false); } if (e.key === ' ') e.stopPropagation(); }}
      className="w-64 rounded border border-gray-300 px-2 py-0.5 text-sm focus:border-wine-600 focus:outline-none" dir="auto" />
  );
}

function SettingsDialog({ course, onClose, onSaved, onDeleted }) {
  const [f, setF] = useState({ title: course.title, description: course.description || '', program_id: course.program_id });
  const save = async () => {
    const { data, error } = await supabase.from('lesson_courses').update({ title: f.title.trim(), description: f.description, program_id: f.program_id }).eq('id', course.id).select().single();
    if (error) { toast.error('Could not save'); return; }
    onSaved(data);
  };
  const del = async () => {
    if (!confirm(`Delete "${course.title}" and every item in it? This cannot be undone.`)) return;
    const { error } = await supabase.from('lesson_courses').delete().eq('id', course.id);
    if (error) { toast.error('Could not delete'); return; }
    onDeleted();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-gray-900/40 px-4 pt-24" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <h2 className="text-lg font-semibold">Course settings</h2>
        <div className="mt-5 space-y-4 text-sm">
          <div><label className="mb-1.5 block font-medium">Title</label><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className="w-full rounded-md border border-gray-300 px-3 py-2" dir="auto" /></div>
          <div><label className="mb-1.5 block font-medium">Short description <span className="font-normal text-gray-500">· optional</span></label><textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="w-full rounded-md border border-gray-300 px-3 py-2" /></div>
          <div><label className="mb-1.5 block font-medium">Program</label><Segmented value={f.program_id} onChange={(v) => setF({ ...f, program_id: v })} options={PROGRAM_OPTIONS} /></div>
        </div>
        <div className="mt-6 flex items-center gap-2">
          <button onClick={del} className="text-sm text-red-700 hover:underline">Delete course</button>
          <button onClick={onClose} className="ml-auto rounded-md border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50">Cancel</button>
          <button onClick={save} className="rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800">Save</button>
        </div>
      </div>
    </div>
  );
}

/**
 * One course: its weeks (collapsible) and the items in each. Add an item and
 * it opens in the side panel; drag items to reorder them within a week.
 */
export default function CourseBuilder({ course: initial, onBack }) {
  const [course, setCourse] = useState(initial);
  const [items, setItems] = useState(null);
  const [weekTitles, setWeekTitles] = useState({});
  const [sel, setSel] = useState(null); // week shown on the right
  const [editing, setEditing] = useState(null);
  const [drag, setDrag] = useState(null); // { id, week }
  const [showSettings, setShowSettings] = useState(false);
  const [preview, setPreview] = useState(false);

  const load = useCallback(async () => {
    const [{ data: it, error }, { data: wk }] = await Promise.all([
      supabase.from('lesson_chapters').select('*').eq('course_id', course.id),
      supabase.from('lesson_weeks').select('week_number, title').eq('course_id', course.id),
    ]);
    if (error) { toast.error('Could not load the course'); setItems([]); return; }
    setItems(it || []);
    setWeekTitles(Object.fromEntries((wk || []).map((w) => [w.week_number, w.title])));
  }, [course.id]);

  useEffect(() => { load(); }, [load]);

  const byWeek = useMemo(() => {
    const m = {};
    (items || []).forEach((i) => { const k = i.week_number || 0; (m[k] || (m[k] = [])).push(i); });
    Object.values(m).forEach((a) => a.sort(byPosition));
    return m;
  }, [items]);

  const maxWeek = Math.max(course.week_count || 0, ...Object.keys(byWeek).map(Number));
  const weekNums = Array.from({ length: maxWeek }, (_, i) => i + 1);
  const total = items?.length || 0;
  const drafts = (items || []).filter((i) => !i.is_published).length;

  // Open the first week that has drafts or no content, once, on load.
  useEffect(() => {
    if (!items || sel != null) return;
    const first = weekNums.find((w) => (byWeek[w] || []).some((i) => !i.is_published)) || weekNums.find((w) => !(byWeek[w] || []).length) || 1;
    setSel(byWeek[0]?.length ? 0 : first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  const addItem = async (week, type) => {
    const { data: { user } } = await supabase.auth.getUser();
    const { data: last } = await supabase.from('lesson_chapters').select('chapter_number').eq('course_id', course.id).order('chapter_number', { ascending: false }).limit(1);
    const inWeek = byWeek[week] || [];
    const pos = inWeek.length ? Math.max(...inWeek.map((i) => i.position ?? i.chapter_number * 10)) + 10 : 10;
    const title = NEW_TITLE[type];
    const milestone = (PROGRAMS[course.program_id]?.milestones || []).find((m) => week >= m.weekStart && week <= m.weekEnd)?.id || null;
    const { data, error } = await supabase
      .from('lesson_chapters')
      .insert({
        course_id: course.id,
        title,
        slug: `${slugify(title)}-${Date.now().toString(36)}`,
        chapter_number: (last?.[0]?.chapter_number || 0) + 1,
        content: '',
        is_published: false,
        week_number: week,
        milestone_index: milestone,
        item_type: type,
        position: pos,
        due_rule: DEFAULT_DUE[type],
        created_by: user?.id,
      })
      .select()
      .single();
    if (error) { console.error(error); toast.error('Could not add the item'); return; }
    setItems((xs) => [...xs, data]);
    setEditing(data);
  };

  const togglePublish = async (item) => {
    const next = !item.is_published;
    setItems((xs) => xs.map((x) => (x.id === item.id ? { ...x, is_published: next } : x)));
    const { error } = await supabase.from('lesson_chapters').update({ is_published: next }).eq('id', item.id);
    if (!error && item.item_type === 'quiz') await supabase.from('lesson_quizzes').update({ is_published: next }).eq('chapter_id', item.id);
    if (error) { toast.error('Could not update'); load(); }
  };

  const saveWeekTitle = async (week, title) => {
    setWeekTitles((t) => ({ ...t, [week]: title }));
    const { error } = await supabase.from('lesson_weeks').upsert({ course_id: course.id, week_number: week, title }, { onConflict: 'course_id,week_number' });
    if (error) toast.error('Could not save the week title');
  };

  const addWeek = async () => {
    const n = maxWeek + 1;
    const { data, error } = await supabase.from('lesson_courses').update({ week_count: n }).eq('id', course.id).select().single();
    if (error) { toast.error('Could not add a week'); return; }
    setCourse(data);
    setSel(n);
  };

  const dropOn = async (week, targetId) => {
    if (!drag || drag.week !== week || drag.id === targetId) return;
    const list = [...(byWeek[week] || [])];
    const from = list.findIndex((i) => i.id === drag.id);
    const to = list.findIndex((i) => i.id === targetId);
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    const pos = Object.fromEntries(list.map((i, k) => [i.id, (k + 1) * 10]));
    setItems((xs) => xs.map((x) => (pos[x.id] != null ? { ...x, position: pos[x.id] } : x)));
    setDrag(null);
    const results = await Promise.all(list.map((i) => supabase.from('lesson_chapters').update({ position: pos[i.id] }).eq('id', i.id)));
    if (results.some((r) => r.error)) { toast.error('Could not save the order'); load(); }
  };

  const renderWeek = (w, label) => {
    const list = byWeek[w] || [];
    const isOpen = true;
    const wDrafts = list.filter((i) => !i.is_published).length;
    return (
      <div key={w} className="rounded-lg border border-gray-200 bg-white">
        <div className="flex items-center gap-3 border-b border-gray-100 px-4 py-3">
          <span className="shrink-0 font-medium">{label}</span>
          {w > 0 && <WeekTitle value={weekTitles[w] || ''} onSave={(t) => saveWeekTitle(w, t)} />}
          <span className="ml-auto shrink-0 text-xs text-gray-500">
            {list.length === 0 ? 'Empty' : `${list.length} item${list.length > 1 ? 's' : ''} · ${wDrafts ? `${wDrafts} draft${wDrafts > 1 ? 's' : ''}` : 'all published'}`}
          </span>
        </div>
        {isOpen && (
          <>
            {list.length > 0 && (
              <ul className="divide-y divide-gray-100 text-sm">
                {list.map((i) => (
                  <li key={i.id}
                    draggable={w > 0}
                    onDragStart={() => setDrag({ id: i.id, week: w })}
                    onDragOver={(e) => { if (drag?.week === w) e.preventDefault(); }}
                    onDrop={() => dropOn(w, i.id)}
                    onDragEnd={() => setDrag(null)}
                    className={`group flex items-center gap-3 px-4 py-2.5 ${drag?.id === i.id ? 'opacity-40' : ''} hover:bg-gray-50`}>
                    {w > 0 && <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-gray-300 group-hover:text-gray-400" />}
                    <TypeBadge type={i.item_type} />
                    <button onClick={() => setEditing(i)} className="min-w-0 flex-1 truncate text-left hover:text-wine-700" dir="auto">{i.title}</button>
                    <span className="hidden shrink-0 text-xs text-gray-500 sm:inline">{dueRuleLabel(i.due_rule)}</span>
                    <button onClick={() => togglePublish(i)} title={i.is_published ? 'Click to unpublish' : 'Click to publish'}
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${i.is_published ? 'bg-green-50 text-green-800 hover:bg-green-100' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>
                      {i.is_published ? 'Published' : 'Draft'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {w > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 px-4 py-3 text-sm">
                <span className="text-gray-500">Add:</span>
                {ITEM_TYPE_ORDER.map((t) => (
                  <button key={t} onClick={() => addItem(w, t)} className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:border-gray-400 hover:bg-gray-50">{ITEM_TYPES[t].label}</button>
                ))}
              </div>
            )}
            {w === 0 && <p className="border-t border-gray-100 px-4 py-2.5 text-xs text-gray-500">These items have no week. Open one and choose its week.</p>}
          </>
        )}
      </div>
    );
  };

  return (
    <>
      <p className="text-sm text-gray-500">
        <button onClick={onBack} className="hover:text-gray-900">Courses</button> / {PROGRAMS[course.program_id]?.shortName || course.program_id}
      </p>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight" dir="auto">{course.title}</h1>
          <p className="mt-1 text-sm text-gray-500">{maxWeek} weeks · {total} items{drafts ? ` · ${drafts} draft${drafts > 1 ? 's' : ''}` : ''}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setPreview(true)} className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium hover:bg-gray-50">Preview as student</button>
          <button onClick={() => setShowSettings(true)} className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium hover:bg-gray-50">Settings</button>
        </div>
      </div>

      {items === null ? (
        <p className="mt-8 text-sm text-gray-500">Loading…</p>
      ) : (
        <div className="mt-6 grid gap-5 md:grid-cols-[13rem_1fr]">
          <nav className="self-start overflow-hidden rounded-lg border border-gray-200 bg-white text-sm md:sticky md:top-6">
            <p className="border-b border-gray-100 px-4 py-2.5 text-xs font-medium text-gray-500">Weeks</p>
            <ul className="max-h-[65vh] overflow-y-auto">
              {[...(byWeek[0]?.length ? [0] : []), ...weekNums].map((w) => {
                const list = byWeek[w] || [];
                const d = list.filter((i) => !i.is_published).length;
                return (
                  <li key={w}>
                    <button onClick={() => setSel(w)} className={`flex w-full items-center gap-2 px-4 py-2 text-left ${sel === w ? 'bg-gray-100 font-medium text-gray-900' : 'text-gray-600 hover:bg-gray-50'}`}>
                      <span className="min-w-0 flex-1 truncate">{w === 0 ? 'No week' : `Week ${w}`}{weekTitles[w] ? <span className="font-normal text-gray-400"> · {weekTitles[w]}</span> : null}</span>
                      {d > 0 && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" title={`${d} draft${d > 1 ? 's' : ''}`} />}
                      <span className="shrink-0 text-xs tabular-nums text-gray-400">{list.length}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <button onClick={addWeek} className="w-full border-t border-gray-100 px-4 py-2.5 text-left text-gray-600 hover:bg-gray-50 hover:text-gray-900">+ Add week</button>
          </nav>
          <div className="min-w-0">{sel != null && renderWeek(sel, sel === 0 ? 'No week' : `Week ${sel}`)}</div>
        </div>
      )}

      {editing && (
        <ItemEditor
          key={editing.id}
          item={editing}
          course={course}
          weekCount={maxWeek}
          onClose={() => setEditing(null)}
          onSaved={(row, opts) => {
            setItems((xs) => xs.map((x) => (x.id === row.id ? row : x)));
            if (opts?.keepOpen) setEditing(row); else setEditing(null);
            if (row.week_number) setSel(row.week_number);
          }}
          onDeleted={(id) => { setItems((xs) => xs.filter((x) => x.id !== id)); setEditing(null); toast.success('Deleted'); }}
        />
      )}

      {showSettings && (
        <SettingsDialog course={course} onClose={() => setShowSettings(false)}
          onSaved={(c) => { setCourse(c); setShowSettings(false); toast.success('Saved'); }}
          onDeleted={() => { toast.success('Course deleted'); onBack(); }} />
      )}

      {preview && (
        <div className="fixed inset-0 z-50 flex flex-col bg-white">
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-gray-200 px-4 text-sm">
            <span className="font-medium">Student preview · published items only</span>
            <button onClick={() => setPreview(false)} className="rounded p-1 text-gray-500 hover:bg-gray-100" aria-label="Close preview"><X className="h-5 w-5" /></button>
          </div>
          <div className="flex-1 overflow-y-auto bg-gray-50 px-4 py-6 sm:px-8">
            <StudentLessons previewProgram={course.program_id} previewCourseIds={[course.id]} />
          </div>
        </div>
      )}
    </>
  );
}
