import { useEffect, useState } from 'react';
import { FileText, Upload, Trash2, Loader2, GitBranch } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../services/supabase';
import { stampCopyright, pdfFileName } from '../../utils/pdfStamp';
import { TRACK_LABELS } from '../../config/tracks';


// "Who sees this lesson" — lesson_chapters.track (null = everyone).
export function TrackSelect({ value, onChange }) {
  return (
    <div>
      <label className="block text-sm font-semibold text-gray-900 mb-2">Shown to</label>
      <select
        value={value || ''}
        onChange={(e) => onChange(e.target.value || null)}
        className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm"
      >
        <option value="">All students</option>
        <option value="legacy">{TRACK_LABELS.legacy} only (enrolled before the cutoff)</option>
        <option value="current">{TRACK_LABELS.current} only (enrolled on or after the cutoff)</option>
      </select>
    </div>
  );
}

// Per-program cutoff date (program_curriculum_tracks). Shown above a course's chapters.
export function TrackCutoffPanel({ program }) {
  const [row, setRow] = useState(undefined); // undefined = loading, null = no split
  const [date, setDate] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    supabase.from('program_curriculum_tracks').select('*').eq('program', program).maybeSingle()
      .then(({ data }) => {
        if (!alive) return;
        setRow(data || null);
        setDate(data?.cutoff ? data.cutoff.slice(0, 10) : '');
      });
    return () => { alive = false; };
  }, [program]);

  const save = async () => {
    if (!date) return;
    setSaving(true);
    const cutoff = new Date(`${date}T00:00:00`).toISOString();
    const { data, error } = await supabase.from('program_curriculum_tracks')
      .upsert({ program, cutoff, updated_at: new Date().toISOString() }).select().single();
    setSaving(false);
    if (error) { toast.error('Could not save the cutoff date'); return; }
    setRow(data);
    toast.success('Cutoff date saved');
  };

  const remove = async () => {
    if (!confirm('Remove the cutoff? Every student will then see the "New approach" lessons, and "Old approach" lessons will be hidden from everyone (unless a student is switched by hand).')) return;
    setSaving(true);
    const { error } = await supabase.from('program_curriculum_tracks').delete().eq('program', program);
    setSaving(false);
    if (error) { toast.error('Could not remove the cutoff'); return; }
    setRow(null);
    setDate('');
  };

  if (row === undefined) return null;
  return (
    <div className="mt-4 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <GitBranch className="h-4 w-4 text-gray-500" />
        <span className="font-semibold text-gray-800">Old / new approach cutoff</span>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="px-2 py-1 border border-gray-300 rounded text-sm"
        />
        <button type="button" onClick={save} disabled={saving || !date} className="px-3 py-1 rounded bg-slate-800 text-white text-xs font-semibold disabled:opacity-50">
          Save
        </button>
        {row && (
          <button type="button" onClick={remove} disabled={saving} className="px-3 py-1 rounded border border-gray-300 text-gray-600 text-xs">
            Remove
          </button>
        )}
      </div>
      <p className="text-xs text-gray-500 mt-1.5">
        {row
          ? `Students who enrolled before ${new Date(row.cutoff).toLocaleDateString()} see "${TRACK_LABELS.legacy}" lessons; later students see "${TRACK_LABELS.current}" lessons. "All students" lessons are seen by both. A single student can be switched in Students → enrollment.`
          : `No cutoff set: every student is on the "${TRACK_LABELS.current}". Set a date to keep earlier students on the "${TRACK_LABELS.legacy}".`}
      </p>
    </div>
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
        Uploads are saved immediately.
      </p>
    </div>
  );
}
