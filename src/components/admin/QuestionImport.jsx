import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Segmented } from '../common/Picker';
import { readQuestionFile, questionIssues, downloadTemplate, blankImported, LETTERS } from '../../utils/questionImport';

// Upload a file of questions, review and fix them, then save them all at once.
// Used by lesson quizzes (multiple choice and true/false) and the test banks
// (all three types). The caller saves: onSave(questions, replace).

const INPUT = 'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none';
const BTN = 'rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-50';
const BTN_2 = 'rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50';
const TYPES = { mcq: 'Multiple choice', true_false: 'True / false', short_answer: 'Short answer' };

export default function QuestionImport({ existingCount = 0, types = ['mcq', 'true_false', 'short_answer'], onSave, onClose, templateName }) {
  const [file, setFile] = useState(null);
  const [items, setItems] = useState(null); // parsed questions
  const [reading, setReading] = useState(false);
  const [drag, setDrag] = useState(false);
  const [replace, setReplace] = useState(false);
  const [editing, setEditing] = useState(null); // { index, q }
  const [saving, setSaving] = useState(false);

  const read = async (f) => {
    if (!f) return;
    setReading(true);
    try {
      const qs = await readQuestionFile(f);
      if (!qs.length) { toast.error('No questions found. Check the file follows the layout shown.'); return; }
      setFile(f.name);
      setItems(qs);
    } catch (e) {
      console.error(e);
      toast.error(e.message || 'Could not read the file');
    } finally {
      setReading(false);
    }
  };

  if (editing) {
    return <EditOne item={editing} types={types} onDone={(q) => { setItems((xs) => (editing.index == null ? [...xs, q] : xs.map((x, i) => (i === editing.index ? q : x)))); setEditing(null); }} onCancel={() => setEditing(null)} />;
  }

  if (!items) {
    return (
      <div>
        <div className="flex items-center justify-between">
          <h3 className="font-medium">Import questions</h3>
          <button onClick={onClose} className="text-sm text-gray-500 hover:text-gray-900">Cancel</button>
        </div>
        <label
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); read(e.dataTransfer.files?.[0]); }}
          className={`mt-4 flex cursor-pointer flex-col items-center rounded-lg border-2 border-dashed px-6 py-10 text-center ${drag ? 'border-wine-600 bg-wine-50/40' : 'border-gray-300 bg-gray-50 hover:border-gray-400'}`}
        >
          <input type="file" className="sr-only" accept=".docx,.pdf,.xlsx,.xls,.ods,.csv,.txt" onChange={(e) => { read(e.target.files?.[0]); e.target.value = ''; }} />
          <p className="text-sm font-medium">{reading ? 'Reading the file…' : <>Drop a file here or <span className="text-wine-700 underline">choose one</span></>}</p>
          <p className="mt-1 text-xs text-gray-500">Word (.docx), PDF, Excel (.xlsx), CSV or text (.txt)</p>
        </label>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="rounded-md border border-gray-200 p-4 text-sm">
            <p className="font-medium">Word, PDF or text</p>
            <p className="mt-1 text-xs text-gray-500">Number each question. Letter the options. Mark the answer with * or an &ldquo;Answer:&rdquo; line.{types.includes('true_false') ? ' For true/false, write "Answer: True".' : ''}{types.includes('short_answer') ? ' For short answer, give no options and an "Answer:" line.' : ''}</p>
            <pre className="mt-3 overflow-x-auto rounded bg-gray-50 p-3 text-xs leading-5 text-gray-700" dir="auto">{`1. Which of these is definite?
A. كِتَابٌ
B. الْكِتَابُ *
C. قَلَمٌ
Explanation: It has al-.

2. ما علامة النكرة؟
A. التنوين
B. أل
Answer: A`}</pre>
          </div>
          <div className="rounded-md border border-gray-200 p-4 text-sm">
            <p className="font-medium">Excel or CSV</p>
            <p className="mt-1 text-xs text-gray-500">One question per row. First row is the column names.</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-gray-50 text-left text-gray-500"><tr>{['question', 'A', 'B', 'C', 'D', 'answer', 'explanation'].map((h) => <th key={h} className="px-2 py-1 font-medium">{h}</th>)}</tr></thead>
                <tbody className="text-gray-700"><tr className="border-t border-gray-100"><td className="px-2 py-1">Which is definite?</td><td className="px-2">كتاب</td><td className="px-2">الكتاب</td><td className="px-2">قلم</td><td className="px-2" /><td className="px-2">B</td><td className="px-2">Has al-</td></tr></tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-gray-500">
              <button onClick={() => downloadTemplate(templateName)} className="text-wine-700 underline">Download the template</button> · optional columns: difficulty, section{types.length > 1 ? ', type' : ''}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const checked = items.map((q) => questionIssues(q, types));
  const good = items.filter((_, i) => !checked[i].length);
  const bad = items.length - good.length;

  const save = async () => {
    if (!good.length) return;
    if (replace && existingCount && !confirm(`Delete the ${existingCount} existing question${existingCount === 1 ? '' : 's'} and save ${good.length} new?`)) return;
    setSaving(true);
    try {
      await onSave(good, replace);
      toast.success(`${good.length} question${good.length === 1 ? '' : 's'} saved`);
      onClose();
    } catch (e) {
      console.error(e);
      toast.error(e.message || 'Could not save the questions');
    } finally {
      setSaving(false);
    }
  };

  // Number each saveable question as it will be saved.
  const base = replace ? 0 : existingCount;
  const numbers = checked.map((issues, i) => (issues.length ? null : base + checked.slice(0, i + 1).filter((x) => !x.length).length));

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-medium">Review import · {file}</h3>
          <p className="text-xs text-gray-500">
            {items.length} question{items.length === 1 ? '' : 's'} found{bad ? <> · <span className="text-amber-700">{bad} need{bad === 1 ? 's' : ''} attention</span></> : ''}
          </p>
        </div>
        {existingCount > 0 && (
          <Segmented size="sm" value={replace ? 'replace' : 'add'} onChange={(v) => setReplace(v === 'replace')} ariaLabel="Existing questions"
            options={[{ value: 'add', label: `Add after the ${existingCount} existing` }, { value: 'replace', label: 'Replace existing' }]} />
        )}
      </div>

      <ol className="mt-4 space-y-2 text-sm">
        {items.map((q, i) => {
          const issues = checked[i];
          return (
            <li key={i} className={`rounded-md border px-4 py-3 ${issues.length ? 'border-amber-300 bg-amber-50/50' : 'border-gray-200'}`}>
              <div className="flex items-start gap-3">
                <span className="w-6 shrink-0 text-right text-gray-400">{numbers[i] ?? '–'}</span>
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-line" dir="auto">{q.text || <span className="text-gray-400">(no question text)</span>}</p>
                  {q.type === 'short_answer' ? (
                    <p className="mt-1.5 text-gray-600">Answer: <span className="font-medium text-green-700" dir="auto">{q.correct || '–'}</span></p>
                  ) : (
                    <ul className="mt-1.5 grid gap-x-6 gap-y-1 text-gray-600 sm:grid-cols-2">
                      {q.options.map((o, j) => (
                        <li key={j} dir="auto" className={q.correct === LETTERS[j] ? 'font-medium text-green-700' : ''}>{LETTERS[j]}. {o}{q.correct === LETTERS[j] ? ' ✓' : ''}</li>
                      ))}
                    </ul>
                  )}
                  {q.explanation && <p className="mt-1.5 text-xs text-gray-500" dir="auto">Explanation: {q.explanation}</p>}
                  <p className="mt-1 text-xs text-gray-400">{types.length > 1 ? `${TYPES[q.type]} · ` : ''}{q.difficulty}{q.section ? ` · ${q.section}` : ''}</p>
                  {issues.length > 0 && <p className="mt-1.5 text-xs font-medium text-amber-700">{issues.join(' · ')}</p>}
                </div>
                <div className="flex shrink-0 gap-3 text-xs">
                  <button onClick={() => setEditing({ index: i, q })} className="text-gray-600 hover:text-gray-900">Edit</button>
                  <button onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))} className="text-gray-400 hover:text-red-600">Remove</button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <button onClick={() => setEditing({ index: null, q: blankImported() })} className="mt-2 text-sm text-wine-700 hover:underline">Add a question</button>

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4">
        <button onClick={save} disabled={!good.length || saving} className={BTN}>
          {saving ? 'Saving…' : `Save ${good.length} question${good.length === 1 ? '' : 's'}`}
        </button>
        <button onClick={onClose} className={BTN_2}>Discard import</button>
        <button onClick={() => { setItems(null); setFile(null); }} className="text-sm text-gray-500 hover:text-gray-900">Choose another file</button>
        {bad > 0 && <p className="text-xs text-gray-500">Questions that need attention are skipped unless you fix them.</p>}
      </div>
    </div>
  );
}

function EditOne({ item, types, onDone, onCancel }) {
  const [q, setQ] = useState(() => ({ ...item.q, options: item.q.type === 'mcq' && item.q.options.length < 2 ? [...item.q.options, '', ''].slice(0, Math.max(2, item.q.options.length)) : [...item.q.options] }));
  const set = (u) => setQ((x) => ({ ...x, ...u }));
  const issues = questionIssues(q, types);

  const setType = (type) => {
    if (type === 'true_false') set({ type, options: ['True', 'False'], correct: ['A', 'B'].includes(q.correct) ? q.correct : '' });
    else if (type === 'short_answer') set({ type, options: [], correct: LETTERS.includes(q.correct) ? '' : q.correct });
    else set({ type, options: q.type === 'mcq' ? q.options : ['', '', '', ''], correct: LETTERS.includes(q.correct) && q.type === 'mcq' ? q.correct : '' });
  };

  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">{item.index == null ? 'New question' : 'Imported question'}</h3>
        <button onClick={onCancel} className="text-gray-500 hover:text-gray-900">Back to review</button>
      </div>
      {types.length > 1 && (
        <Segmented size="sm" value={q.type} onChange={setType} ariaLabel="Type" options={types.map((t) => ({ value: t, label: TYPES[t] }))} />
      )}
      <div>
        <label className="mb-1.5 block font-medium">Question</label>
        <textarea rows={2} dir="auto" value={q.text} onChange={(e) => set({ text: e.target.value })} className={INPUT} />
      </div>
      {q.type === 'mcq' && (
        <div>
          <label className="mb-1.5 block font-medium">Options <span className="font-normal text-gray-500">· select the correct one</span></label>
          <div className="space-y-2">
            {q.options.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <button type="button" onClick={() => set({ correct: LETTERS[i] })} aria-label={`Mark ${LETTERS[i]} correct`}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${q.correct === LETTERS[i] ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                  {LETTERS[i]}
                </button>
                <input dir="auto" value={o} onChange={(e) => set({ options: q.options.map((x, j) => (j === i ? e.target.value : x)) })} className={INPUT} />
                {q.options.length > 2 && (
                  <button type="button" aria-label="Remove option" className="p-1 text-gray-400 hover:text-red-600"
                    onClick={() => set({ options: q.options.filter((_, j) => j !== i), correct: q.correct === LETTERS[i] ? '' : LETTERS.indexOf(q.correct) > i ? LETTERS[LETTERS.indexOf(q.correct) - 1] : q.correct })}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
          {q.options.length < LETTERS.length && <button type="button" onClick={() => set({ options: [...q.options, ''] })} className="mt-2 text-wine-700 hover:underline">Add option</button>}
        </div>
      )}
      {q.type === 'true_false' && (
        <div>
          <label className="mb-1.5 block font-medium">Correct answer</label>
          <Segmented size="sm" value={q.correct} onChange={(v) => set({ correct: v })} ariaLabel="Correct answer" options={[{ value: 'A', label: 'True' }, { value: 'B', label: 'False' }]} />
        </div>
      )}
      {q.type === 'short_answer' && (
        <div>
          <label className="mb-1.5 block font-medium">Correct answer</label>
          <input dir="auto" value={q.correct} onChange={(e) => set({ correct: e.target.value })} className={INPUT} />
        </div>
      )}
      <div>
        <label className="mb-1.5 block font-medium">Explanation <span className="font-normal text-gray-500">· optional</span></label>
        <textarea rows={2} dir="auto" value={q.explanation} onChange={(e) => set({ explanation: e.target.value })} className={INPUT} />
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <label className="mb-1.5 block font-medium">Difficulty</label>
          <Segmented size="sm" value={q.difficulty} onChange={(v) => set({ difficulty: v })} ariaLabel="Difficulty"
            options={[{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }]} />
        </div>
        <div className="min-w-[12rem] flex-1">
          <label className="mb-1.5 block font-medium">Section <span className="font-normal text-gray-500">· optional</span></label>
          <input value={q.section} onChange={(e) => set({ section: e.target.value })} className={INPUT} />
        </div>
      </div>
      {issues.length > 0 && <p className="text-xs font-medium text-amber-700">{issues.join(' · ')}</p>}
      <div className="flex gap-2">
        <button onClick={() => onDone({ ...q, options: q.type === 'mcq' ? q.options.map((o) => o.trim()) : q.options })} className={BTN}>Done</button>
        <button onClick={onCancel} className={BTN_2}>Cancel</button>
      </div>
    </div>
  );
}
