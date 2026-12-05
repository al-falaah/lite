import { useCallback, useEffect, useState } from 'react';
import { FileText, Upload, Trash2, Loader2, Layers, Star, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../services/supabase';
import { stampCopyright, pdfFileName } from '../../utils/pdfStamp';


// Lesson plans for a program (lesson_plans + lesson_plan_courses): named groups
// of the program's courses. Each student is on one plan (their own choice in
// enrollments.lesson_plan_id, else the default plan); with no plans, students
// see every course.
export function LessonPlansPanel({ program, programName, courses }) {
  const [plans, setPlans] = useState(null); // null = loading
  const [links, setLinks] = useState([]); // [{ plan_id, course_id }]
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data: p, error } = await supabase
      .from('lesson_plans').select('*').eq('program', program).order('created_at');
    if (error) { console.error('Could not load lesson plans:', error); setPlans([]); return; }
    setPlans(p || []);
    const ids = (p || []).map((x) => x.id);
    if (!ids.length) { setLinks([]); return; }
    const { data: l } = await supabase.from('lesson_plan_courses').select('plan_id, course_id').in('plan_id', ids);
    setLinks(l || []);
  }, [program]);

  useEffect(() => { load(); }, [load]);

  const run = async (fn, failMsg) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      console.error(failMsg, e);
      toast.error(failMsg);
    } finally {
      setBusy(false);
      load();
    }
  };
  const check = ({ error }) => { if (error) throw error; };

  const addPlan = () => {
    const name = newName.trim();
    if (!name) return;
    run(async () => {
      check(await supabase.from('lesson_plans').insert({
        program, name, is_default: !plans?.length,
      }));
      setNewName('');
    }, 'Could not add the plan (is the name already used?)');
  };

  const rename = (plan, name) => {
    const n = name.trim();
    if (!n || n === plan.name) return;
    run(async () => check(await supabase.from('lesson_plans').update({ name: n }).eq('id', plan.id)),
      'Could not rename the plan');
  };

  const makeDefault = (plan) => run(async () => {
    check(await supabase.from('lesson_plans').update({ is_default: false }).eq('program', program).eq('is_default', true));
    if (!plan.is_default) check(await supabase.from('lesson_plans').update({ is_default: true }).eq('id', plan.id));
  }, 'Could not change the default plan');

  const toggleCourse = (plan, courseId, on) => run(async () => {
    if (on) check(await supabase.from('lesson_plan_courses').insert({ plan_id: plan.id, course_id: courseId }));
    else check(await supabase.from('lesson_plan_courses').delete().eq('plan_id', plan.id).eq('course_id', courseId));
  }, 'Could not update the plan');

  const removePlan = (plan) => {
    if (!confirm(`Delete the plan "${plan.name}"? Students on it go back to the default plan.`)) return;
    run(async () => check(await supabase.from('lesson_plans').delete().eq('id', plan.id)), 'Could not delete the plan');
  };

  if (plans === null) return null;
  const hasDefault = plans.some((p) => p.is_default);
  return (
    <details className="mt-4 rounded-lg border border-gray-200 bg-gray-50 text-sm" open={plans.length > 0}>
      <summary className="cursor-pointer select-none px-3 py-2.5 flex items-center gap-2">
        <Layers className="h-4 w-4 text-gray-500" />
        <span className="font-semibold text-gray-800">Lesson plans for {programName}</span>
        <span className="text-xs text-gray-500">
          {plans.length ? `${plans.length} plan${plans.length === 1 ? '' : 's'}` : 'none: every student sees all courses'}
        </span>
      </summary>
      <div className="px-3 pb-3 space-y-3">
        <p className="text-xs text-gray-500">
          A plan is a set of this program&apos;s courses. Students see only the courses in their plan.
          New students go on the default plan{hasDefault ? '' : ' (none set, so students not given a plan see all courses)'};
          you or their teacher can move a student to another plan.
        </p>
        {plans.map((plan) => {
          const inPlan = new Set(links.filter((l) => l.plan_id === plan.id).map((l) => l.course_id));
          return (
            <div key={plan.id} className="rounded-lg border border-gray-200 bg-white p-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  defaultValue={plan.name}
                  onBlur={(e) => rename(plan, e.target.value)}
                  className="flex-1 min-w-[10rem] font-semibold text-gray-900 border border-transparent hover:border-gray-200 focus:border-gray-300 rounded px-1.5 py-0.5"
                  aria-label="Plan name"
                />
                <button
                  type="button"
                  onClick={() => makeDefault(plan)}
                  disabled={busy}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${plan.is_default ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'border-gray-200 text-gray-500 hover:bg-gray-50'}`}
                  title={plan.is_default ? 'Click to remove the default' : 'New students go on this plan'}
                >
                  <Star className={`h-3 w-3 ${plan.is_default ? 'fill-current' : ''}`} />
                  {plan.is_default ? 'Default' : 'Make default'}
                </button>
                <span className="text-xs text-gray-400 tabular-nums">{inPlan.size} of {courses.length} courses</span>
                <button type="button" onClick={() => removePlan(plan)} disabled={busy} className="p-1 text-gray-400 hover:text-red-600" aria-label={`Delete ${plan.name}`}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-2 grid sm:grid-cols-2 gap-x-4 gap-y-1">
                {courses.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 text-gray-700">
                    <input
                      type="checkbox"
                      checked={inPlan.has(c.id)}
                      disabled={busy}
                      onChange={(e) => toggleCourse(plan, c.id, e.target.checked)}
                      className="rounded border-gray-300 text-indigo-600"
                    />
                    <span className="truncate">{c.title}</span>
                  </label>
                ))}
              </div>
            </div>
          );
        })}
        <div className="flex gap-2">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') addPlan(); }}
            placeholder="New plan name, e.g. TMP Group A"
            className="flex-1 px-2.5 py-1.5 border border-gray-300 rounded text-sm"
          />
          <button type="button" onClick={addPlan} disabled={busy || !newName.trim()} className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-slate-800 text-white text-xs font-semibold disabled:opacity-50">
            <Plus className="h-3.5 w-3.5" /> Add plan
          </button>
        </div>
      </div>
    </details>
  );
}

// PDF notes for a chapter (lesson_chapters.attachments + 'lesson-pdfs' bucket).
// Each upload is stamped with the copyright footer before it is stored, and the
// chapter row is updated straight away so the files and the list never disagree.
export function ChapterPdfUploader({ chapter, onChange }) {
  const [busy, setBusy] = useState(false);
  const files = Array.isArray(chapter.attachments) ? chapter.attachments : [];

  const persist = async (next) => {
    const { error } = await supabase.from('lesson_chapters').update({ attachments: next }).eq('id', chapter.id);
    if (error) throw error;
    onChange(next);
  };

  const upload = async (file) => {
    if (!file) return;
    if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
      toast.error('Please upload a PDF. In PowerPoint: File → Export → Create PDF.');
      return;
    }
    setBusy(true);
    try {
      const bytes = await stampCopyright(new Uint8Array(await file.arrayBuffer()), { title: chapter.title });
      const safe = pdfFileName(file.name).replace(/[^\w.-]+/g, '-');
      const path = `${chapter.id}/${Date.now()}-${safe}`;
      const { error } = await supabase.storage.from('lesson-pdfs')
        .upload(path, new Blob([bytes], { type: 'application/pdf' }), { contentType: 'application/pdf' });
      if (error) throw error;
      await persist([...files, {
        path,
        name: pdfFileName(file.name).replace(/\.pdf$/i, ''),
        size: bytes.length,
        uploaded_at: new Date().toISOString(),
      }]);
      toast.success(`Uploaded ${file.name} (copyright stamped)`);
    } catch (e) {
      console.error('PDF upload failed:', e);
      toast.error('Upload failed. Is the PDF password-protected or damaged?');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (f) => {
    if (!confirm(`Remove "${f.name}" from this lesson?`)) return;
    setBusy(true);
    try {
      await supabase.storage.from('lesson-pdfs').remove([f.path]);
      await persist(files.filter((x) => x.path !== f.path));
    } catch (e) {
      console.error('PDF remove failed:', e);
      toast.error('Could not remove the PDF');
    } finally {
      setBusy(false);
    }
  };

  const rename = async (f, name) => {
    const n = name.trim();
    if (!n || n === f.name) return;
    try {
      await persist(files.map((x) => (x.path === f.path ? { ...x, name: n } : x)));
    } catch {
      toast.error('Could not rename');
    }
  };

  return (
    <div>
      <label className="block text-sm font-semibold text-gray-900 mb-2">Notes (PDF)</label>
      {files.length > 0 && (
        <ul className="mb-2 space-y-1.5">
          {files.map((f) => (
            <li key={f.path} className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2">
              <FileText className="h-4 w-4 text-gray-500 shrink-0" />
              <input
                defaultValue={f.name}
                onBlur={(e) => rename(f, e.target.value)}
                className="flex-1 min-w-0 text-sm border-0 p-0 focus:ring-0"
                aria-label="Name shown to students"
              />
              <span className="text-xs text-gray-400 shrink-0">{(f.size / 1048576).toFixed(1)} MB</span>
              <button type="button" onClick={() => remove(f)} disabled={busy} className="p-1 text-gray-400 hover:text-red-600" aria-label={`Remove ${f.name}`}>
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className={`inline-flex items-center gap-2 px-3 py-2 bg-gray-100 text-gray-700 rounded-lg text-sm transition-colors ${busy ? 'opacity-60' : 'hover:bg-gray-200 cursor-pointer'}`}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        {busy ? 'Working…' : 'Upload PDF'}
        <input
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          disabled={busy}
          onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }}
        />
      </label>
      <p className="text-xs text-gray-400 mt-1">
        Export your PowerPoint as PDF first (File → Export → Create PDF). Every page is stamped
        “© The FastTrack Madrasah. All rights reserved.” on upload; each student’s copy also carries
        their name and email. Students view the slides in the lesson and can download only this PDF.
        PDF uploads are saved immediately; the other fields (video link, text) still need Save.
      </p>
    </div>
  );
}
