import { useEffect, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../../services/supabase';
import { PROGRAMS } from '../../../config/programs';
import { ITEM_TYPES, DUE_RULES, slugify, playLevel, isLaidOut } from '../../../services/courseItems';
import { passageLabel } from '../../../services/recitationPassages';
import { SURAH_NAMES, AYAH_COUNTS } from '../../../utils/quran';
import { getYouTubeEmbedUrl } from '../../../utils/youtube';
import RichTextEditor from '../../common/TiptapEditor';
import { SelectMenu, Segmented } from '../../common/Picker';
import { ChapterPdfUploader } from '../LessonAdminExtras';
import PassageView from '../../recitation/PassageView';
import QuizEditor from './QuizEditor';
import LaidOutLesson from './LaidOutLesson';

const INPUT = 'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none';
const LABEL = 'mb-1.5 block text-sm font-medium text-gray-900';

const SURAH_OPTIONS = Array.from({ length: 114 }, (_, i) => ({ value: i + 1, label: `${i + 1}. ${SURAH_NAMES[i + 1]}` }));

const LEVEL_OPTIONS = Array.from({ length: 52 }, (_, i) => ({ value: i + 1, label: `Level ${i + 1}` }));

const milestoneFor = (program, week) =>
  (PROGRAMS[program]?.milestones || []).find((m) => week >= m.weekStart && week <= m.weekEnd)?.id || null;

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const noteToHtml = (s) => s.trim() ? s.trim().split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('') : '';
const htmlToNote = (h) => String(h || '').replace(/<br\s*\/?>/g, '\n').replace(/<\/p>\s*<p>/g, '\n\n').replace(/<[^>]*>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const FIELDS = ['title', 'content', 'content_type', 'video_url', 'week_number', 'due_rule', 'is_published', 'recitation_sura', 'recitation_aya_from', 'recitation_aya_to'];

/**
 * Side panel to edit one item of a course week. Text lessons and quizzes get a
 * wide panel; the rest a narrow one.
 */
export default function ItemEditor({ item, course, weekCount, onSaved, onDeleted, onClose, confirmPublish }) {
  const [draft, setDraft] = useState(item);
  const hasNote = item.item_type === 'video' || item.item_type === 'recitation';
  const [note, setNote] = useState(hasNote ? htmlToNote(item.content) : '');
  const [saving, setSaving] = useState(false);
  const type = ITEM_TYPES[item.item_type] || ITEM_TYPES.text;
  const wide = item.item_type === 'text' || item.item_type === 'quiz';

  useEffect(() => { setDraft(item); setNote(hasNote ? htmlToNote(item.content) : ''); }, [item, hasNote]);

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const current = hasNote ? { ...draft, content: noteToHtml(note) } : draft;
  const dirty = FIELDS.some((k) => String(item[k] ?? '') !== String(current[k] ?? ''));

  const close = () => {
    if (dirty && !confirm('Discard your changes to this item?')) return;
    onClose();
  };

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = async () => {
    if (!current.title?.trim()) { toast.error('Give the item a title'); return; }
    if (item.item_type === 'recitation' && !current.recitation_sura) { toast.error('Choose the passage'); return; }
    if (current.is_published && !item.is_published && confirmPublish) {
      const go = await confirmPublish({ ...item, ...current, title: current.title.trim() });
      if (!go) return;
    }
    setSaving(true);
    const row = {
      title: current.title.trim(),
      slug: `${slugify(current.title)}-${item.id.slice(0, 8)}`,
      content: current.content || '',
      content_type: current.content_type || 'rich_text',
      video_url: current.video_url?.trim() || null,
      week_number: current.week_number || null,
      milestone_index: current.week_number ? milestoneFor(course.program_id, current.week_number) : null,
      due_rule: current.due_rule || 'none',
      is_published: !!current.is_published,
      recitation_sura: current.recitation_sura || null,
      recitation_aya_from: current.recitation_aya_from || null,
      recitation_aya_to: current.recitation_aya_to || null,
    };
    const { data, error } = await supabase.from('lesson_chapters').update(row).eq('id', item.id).select().single();
    if (!error && item.item_type === 'quiz') {
      await supabase.from('lesson_quizzes').update({ title: row.title, is_published: row.is_published }).eq('chapter_id', item.id);
    }
    setSaving(false);
    if (error) { console.error(error); toast.error('Could not save'); return; }
    toast.success('Saved');
    onSaved(data);
  };

  const remove = async () => {
    if (!confirm(`Delete "${item.title}"? Students lose their progress on it.`)) return;
    const files = (item.attachments || []).map((f) => f.path);
    if (files.length) await supabase.storage.from('lesson-pdfs').remove(files);
    const { error } = await supabase.from('lesson_chapters').delete().eq('id', item.id);
    if (error) { toast.error('Could not delete'); return; }
    onDeleted(item.id);
  };

  const embed = getYouTubeEmbedUrl(draft.video_url);
  const maxAya = AYAH_COUNTS[draft.recitation_sura] || 1;
  const weeks = Array.from({ length: Math.max(weekCount, draft.week_number || 0) }, (_, i) => ({ value: i + 1, label: `Week ${i + 1}` }));

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-gray-900/30" onClick={close} />
      <div className={`relative flex h-full w-full flex-col bg-white shadow-xl ${wide ? 'max-w-4xl' : 'max-w-md'}`}>
        <div className="flex items-start justify-between border-b border-gray-200 px-6 py-4">
          <div>
            <p className="text-xs font-medium text-gray-500">{type.label} · {item.is_overview ? 'Course overview' : `Week ${draft.week_number || '–'}`}</p>
            <h2 className="mt-0.5 text-lg font-semibold">Edit item</h2>
          </div>
          <button onClick={close} className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-sm">
          <div>
            <label className={LABEL}>Title</label>
            <input value={draft.title} onChange={(e) => set({ title: e.target.value })} className={INPUT} dir="auto" />
          </div>

          {item.item_type === 'text' && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-sm font-medium">Content</label>
                {!isLaidOut(item.content) && <Segmented size="sm" value={draft.content_type === 'full_html' ? 'full_html' : 'rich_text'}
                  onChange={(v) => set({ content_type: v })}
                  options={[{ value: 'rich_text', label: 'Write' }, { value: 'full_html', label: 'HTML file' }]} />}
              </div>
              {isLaidOut(item.content) ? (
                <LaidOutLesson value={draft.content} onChange={(v) => set({ content: v })} />
              ) : draft.content_type !== 'full_html' ? (
                <RichTextEditor value={draft.content} onChange={(v) => set({ content: v })} placeholder="Write the lesson notes" />
              ) : (
                <div className="space-y-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-gray-300 px-3 py-2 hover:bg-gray-50">
                    <Upload className="h-4 w-4" /> {draft.content ? 'Replace file' : 'Choose file'}
                    <input type="file" accept=".html,.htm" className="hidden" onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const r = new FileReader();
                      r.onload = (ev) => set({ content: ev.target.result, content_type: 'full_html' });
                      r.readAsText(f);
                      e.target.value = '';
                    }} />
                  </label>
                  {draft.content && (
                    <iframe title="Preview" sandbox="allow-same-origin" srcDoc={draft.content} className="h-96 w-full rounded-md border border-gray-200" />
                  )}
                </div>
              )}
            </div>
          )}

          {item.item_type === 'video' && (
            <>
              <div>
                <label className={LABEL}>YouTube link</label>
                <input value={draft.video_url || ''} onChange={(e) => set({ video_url: e.target.value })} className={INPUT} placeholder="https://youtu.be/…" />
              </div>
              {embed ? (
                <div className="aspect-video overflow-hidden rounded-md bg-gray-900"><iframe src={embed} title="Video" className="h-full w-full" allowFullScreen /></div>
              ) : draft.video_url ? <p className="text-xs text-red-700">That does not look like a YouTube link.</p> : null}
              <div>
                <label className={LABEL}>Note under the video <span className="font-normal text-gray-500">· optional</span></label>
                <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} className={INPUT} />
              </div>
            </>
          )}

          {item.item_type === 'pdf' && (
            <ChapterPdfUploader chapter={item} onChange={(next) => onSaved({ ...item, attachments: next }, { keepOpen: true })} />
          )}

          {item.item_type === 'quiz' && (
            <div>
              <label className={LABEL}>Questions</label>
              <QuizEditor item={item} />
            </div>
          )}

          {item.item_type === 'recitation' && (
            <div className="space-y-3">
              <label className="block text-sm font-medium">Passage</label>
              <SelectMenu
                ariaLabel="Sūrah"
                value={draft.recitation_sura || null}
                placeholder="Choose a sūrah"
                options={SURAH_OPTIONS}
                onChange={(s) => set({ recitation_sura: s, recitation_aya_from: 1, recitation_aya_to: Math.min(AYAH_COUNTS[s], 5) })}
              />
              {draft.recitation_sura && (
                <>
                  <div className="flex items-center gap-2">
                    <span>Āyāt</span>
                    <input type="number" min={1} max={maxAya} value={draft.recitation_aya_from || 1}
                      onChange={(e) => { const v = Math.min(Math.max(1, +e.target.value || 1), maxAya); set({ recitation_aya_from: v, recitation_aya_to: Math.max(v, draft.recitation_aya_to || v) }); }}
                      className="w-20 rounded-md border border-gray-300 px-2 py-1.5" />
                    <span>to</span>
                    <input type="number" min={draft.recitation_aya_from || 1} max={maxAya} value={draft.recitation_aya_to || 1}
                      onChange={(e) => set({ recitation_aya_to: Math.min(Math.max(draft.recitation_aya_from || 1, +e.target.value || 1), maxAya) })}
                      className="w-20 rounded-md border border-gray-300 px-2 py-1.5" />
                    <span className="text-gray-500">of {maxAya}</span>
                  </div>
                  <div className="max-h-64 overflow-y-auto rounded-md border border-gray-200 bg-gray-50 px-4 py-4">
                    <PassageView size="text-xl" rec={{ sura: draft.recitation_sura, aya_from: draft.recitation_aya_from, aya_to: draft.recitation_aya_to, passage: passageLabel(draft.recitation_sura, draft.recitation_aya_from, draft.recitation_aya_to) }} />
                  </div>
                </>
              )}
              <div>
                <label className={LABEL}>Instructions <span className="font-normal text-gray-500">· optional</span></label>
                <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={INPUT} placeholder="e.g. Focus on the ghunnah." />
              </div>
              <p className="text-xs text-gray-500">Each student records this passage from the week's list. Their teacher grades it in the usual recitation screen.</p>
            </div>
          )}

          {item.item_type === 'check' && (
            <div>
              <label className={LABEL} htmlFor="check-statements">Statements, one on each line</label>
              <textarea id="check-statements" rows={6} value={draft.content || ''} onChange={(e) => set({ content: e.target.value })} className={INPUT}
                placeholder={'I can read “an”, “in” and “un” without help.\nI can stop at the end of a verse.'} />
              <p className="mt-1.5 text-xs text-gray-500">Students answer Not yet, Almost or Yes to each one and tick the days they practised. Their teacher sees the answers.</p>
            </div>
          )}

          {item.item_type === 'play' && (
            <div>
              <label className={LABEL}>Level</label>
              <SelectMenu ariaLabel="Level" value={playLevel(draft)} options={LEVEL_OPTIONS}
                onChange={(n) => set({ content: n === draft.week_number ? '' : String(n) })} />
              <p className="mt-1.5 text-xs text-gray-500">The level follows the week, and uses only what QARI has taught by then. The game is always optional. The teacher sees each student's best result and what to practise.</p>
            </div>
          )}

          {item.is_overview ? (
            <label className="flex items-center gap-2 font-medium">
              <input type="checkbox" checked={!!draft.is_published} onChange={(e) => set({ is_published: e.target.checked })} className="rounded text-wine-700 focus:ring-wine-600" />
              Published
            </label>
          ) : (
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <label className={LABEL}>Due</label>
              <div className="space-y-1.5">
                {DUE_RULES.filter((r) => item.item_type !== 'play' || r.id === 'none').map((r) => (
                  <label key={r.id} className="flex items-center gap-2">
                    <input type="radio" name={`due-${item.id}`} checked={(draft.due_rule || 'none') === r.id} onChange={() => set({ due_rule: r.id })} className="text-wine-700 focus:ring-wine-600" />
                    {r.label}
                  </label>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-gray-500">Worked out from each student's own timetable.</p>
            </div>
            <div className="space-y-4">
              <div>
                <label className={LABEL}>Week</label>
                <SelectMenu ariaLabel="Week" value={draft.week_number || null} options={weeks} onChange={(w) => set({ week_number: w })} />
              </div>
              <label className="flex items-center gap-2 font-medium">
                <input type="checkbox" checked={!!draft.is_published} onChange={(e) => set({ is_published: e.target.checked })} className="rounded text-wine-700 focus:ring-wine-600" />
                Published
              </label>
            </div>
          </div>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-gray-200 bg-gray-50 px-6 py-4">
          <button onClick={save} disabled={saving} className="rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
          <button onClick={close} className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50">Cancel</button>
          <button onClick={remove} className="ml-auto text-sm text-red-700 hover:underline">Delete</button>
        </div>
      </div>
    </div>
  );
}
