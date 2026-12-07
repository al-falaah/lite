import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../services/supabase';
import { loadProgress, byPosition } from '../services/courseItems';

/**
 * Published courses, items, week titles and the signed-in student's progress
 * for one program. RLS limits students to the courses in their lesson plan.
 * Teachers and admins see every course; courseIds narrows a preview.
 */
export default function useCourseItems(program, { studentId, courseIds, withProgress = true } = {}) {
  const [state, setState] = useState({ loading: true, error: false, courses: [], items: [], weekTitles: {}, progress: null });
  const [key, setKey] = useState(0);
  const reload = useCallback(() => setKey((k) => k + 1), []);
  const idsKey = courseIds ? courseIds.join(',') : '';

  useEffect(() => {
    if (!program) { setState((s) => ({ ...s, loading: false })); return undefined; }
    let live = true;
    (async () => {
      try {
        const { data: raw, error } = await supabase.from('lesson_courses').select('*').eq('program_id', program).order('display_order');
        if (error) throw error;
        const only = idsKey ? new Set(idsKey.split(',')) : null;
        const courses = only ? (raw || []).filter((c) => only.has(c.id)) : (raw || []);
        const ids = courses.map((c) => c.id);
        let items = [];
        let weeks = [];
        if (ids.length) {
          const [it, wk] = await Promise.all([
            supabase.from('lesson_chapters').select('*').in('course_id', ids).eq('is_published', true),
            supabase.from('lesson_weeks').select('course_id, week_number, title').in('course_id', ids),
          ]);
          if (it.error) throw it.error;
          const order = Object.fromEntries(courses.map((c, i) => [c.id, i]));
          items = (it.data || []).sort((a, b) =>
            (a.week_number || 9999) - (b.week_number || 9999) || order[a.course_id] - order[b.course_id] || byPosition(a, b));
          weeks = wk.data || [];
        }
        // One title per week; several courses in a week join their titles.
        const weekTitles = {};
        courses.forEach((c) => weeks.filter((w) => w.course_id === c.id && w.title).forEach((w) => {
          weekTitles[w.week_number] = weekTitles[w.week_number] ? `${weekTitles[w.week_number]} · ${w.title}` : w.title;
        }));
        let progress = null;
        if (withProgress) {
          const { data: { user } } = await supabase.auth.getUser();
          progress = await loadProgress(items, { authUserId: user?.id, studentId });
        }
        if (live) setState({ loading: false, error: false, courses, items, weekTitles, progress });
      } catch (e) {
        console.error('Could not load lessons:', e);
        if (live) setState((s) => ({ ...s, loading: false, error: true }));
      }
    })();
    return () => { live = false; };
  }, [program, studentId, idsKey, withProgress, key]);

  return { ...state, reload, setProgress: (fn) => setState((s) => ({ ...s, progress: fn(s.progress) })) };
}
