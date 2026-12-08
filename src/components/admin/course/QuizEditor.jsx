import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../../services/supabase';
import { Segmented } from '../../common/Picker';
import QuestionImport from '../QuestionImport';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const INPUT = 'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none';

const blankQuestion = (n) => ({
  question_number: n,
  question: '',
  options: ['', '', '', ''],
  correct_answer: 'A',
  explanation: '',
  difficulty: 'medium',
  section_tag: '',
});

// Options are stored as "A. text". Edit them without the prefix.
const stripLetter = (o) => String(o || '').replace(/^[A-F]\.\s?/, '');
const withLetters = (opts) => opts.map((o, i) => `${LETTERS[i]}. ${o.trim()}`);

/**
 * Questions and settings for a quiz item. The quiz row (lesson_quizzes) is
 * created on first open; its published state follows the item's.
 */
export default function QuizEditor({ item }) {
  const [quiz, setQuiz] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [editing, setEditing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    let { data: q } = await supabase.from('lesson_quizzes').select('*').eq('chapter_id', item.id).maybeSingle();
    if (!q) {
      const { data: { user } } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from('lesson_quizzes')
        .insert({ chapter_id: item.id, title: item.title, passing_score: 7, shuffle_questions: true, shuffle_options: true, is_published: !!item.is_published, created_by: user?.id })
        .select()
        .single();
      if (error) { toast.error('Could not create the quiz'); setLoading(false); return; }
      q = data;
    }
    setQuiz(q);
    const { data: qs } = await supabase.from('quiz_questions').select('*').eq('quiz_id', q.id).order('question_number');
    setQuestions(qs || []);
    setLoading(false);
  }, [item.id, item.title, item.is_published]);

  useEffect(() => { load(); }, [load]);

  const saveSettings = async (patch) => {
    setQuiz((q) => ({ ...q, ...patch }));
    const { error } = await supabase.from('lesson_quizzes').update(patch).eq('id', quiz.id);
    if (error) toast.error('Could not save');
  };

  const saveQuestion = async () => {
    const q = editing;
    if (!q.question.trim()) { toast.error('Write the question'); return; }
    const opts = q.options.filter((o) => o.trim());
    if (opts.length < 2) { toast.error('Give at least two options'); return; }
    const idx = LETTERS.indexOf(q.correct_answer);
    if (idx >= opts.length) { toast.error('Choose the correct option'); return; }
    const row = {
      question: q.question.trim(),
      options: withLetters(opts),
      correct_answer: q.correct_answer,
      explanation: q.explanation,
      difficulty: q.difficulty,
      section_tag: q.section_tag,
    };
    const { error } = q.id
      ? await supabase.from('quiz_questions').update(row).eq('id', q.id)
      : await supabase.from('quiz_questions').insert({ ...row, quiz_id: quiz.id, question_number: q.question_number });
    if (error) { toast.error('Could not save the question'); return; }
    setEditing(null);
    load();
  };

  const removeQuestion = async (q) => {
    if (!confirm('Delete this question?')) return;
    await supabase.from('quiz_questions').delete().eq('id', q.id);
    const rest = questions.filter((x) => x.id !== q.id);
    await Promise.all(rest.map((x, i) => (x.question_number !== i + 1
      ? supabase.from('quiz_questions').update({ question_number: i + 1 }).eq('id', x.id)
      : null)));
    load();
  };

  // Imported questions: true/false is stored as a two-option question.
  const saveImported = async (list, replace) => {
    if (replace) {
      const { error } = await supabase.from('quiz_questions').delete().eq('quiz_id', quiz.id);
      if (error) throw new Error('Could not remove the existing questions');
    }
    const from = replace ? 1 : questions.length + 1;
    const rows = list.map((q, i) => ({
      quiz_id: quiz.id,
      question_number: from + i,
      question: q.text.trim(),
      options: withLetters(q.options),
      correct_answer: q.correct,
      explanation: q.explanation || null,
      difficulty: q.difficulty,
      section_tag: q.section || null,
    }));
    for (let i = 0; i < rows.length; i += 100) {
      const { error } = await supabase.from('quiz_questions').insert(rows.slice(i, i + 100));
      if (error) { load(); throw new Error(`Saved ${i} of ${rows.length}. ${error.message}`); }
    }
    load();
  };

  if (loading || !quiz) return <p className="text-sm text-gray-500">Loading quiz…</p>;

  if (importing) {
    return <QuestionImport existingCount={questions.length} types={['mcq', 'true_false']} onSave={saveImported} onClose={() => setImporting(false)} templateName="quiz-questions-template.xlsx" />;
  }

  if (editing) {
    const opts = editing.options;
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-medium">{editing.id ? `Question ${editing.question_number}` : 'New question'}</h3>
          <button onClick={() => setEditing(null)} className="text-sm text-gray-500 hover:text-gray-900">Back to questions</button>
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-medium">Question</label>
          <textarea rows={2} value={editing.question} onChange={(e) => setEditing({ ...editing, question: e.target.value })} className={INPUT} dir="auto" />
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-medium">Options <span className="font-normal text-gray-500">· select the correct one</span></label>
          <div className="space-y-2">
            {opts.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditing({ ...editing, correct_answer: LETTERS[i] })}
                  aria-label={`Mark ${LETTERS[i]} correct`}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${editing.correct_answer === LETTERS[i] ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                >
                  {LETTERS[i]}
                </button>
                <input value={o} dir="auto" onChange={(e) => { const n = [...opts]; n[i] = e.target.value; setEditing({ ...editing, options: n }); }} className={INPUT} />
                {opts.length > 2 && (
                  <button type="button" onClick={() => setEditing({ ...editing, options: opts.filter((_, j) => j !== i), correct_answer: 'A' })} className="p-1 text-gray-400 hover:text-red-600" aria-label="Remove option"><Trash2 className="h-4 w-4" /></button>
                )}
              </div>
            ))}
          </div>
          {opts.length < LETTERS.length && (
            <button type="button" onClick={() => setEditing({ ...editing, options: [...opts, ''] })} className="mt-2 text-sm text-wine-700 hover:underline">Add option</button>
          )}
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-medium">Explanation <span className="font-normal text-gray-500">· shown after answering</span></label>
          <textarea rows={3} value={editing.explanation || ''} onChange={(e) => setEditing({ ...editing, explanation: e.target.value })} className={INPUT} dir="auto" />
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium">Difficulty</label>
            <Segmented size="sm" value={editing.difficulty} onChange={(v) => setEditing({ ...editing, difficulty: v })}
              options={[{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }]} />
          </div>
          <div className="min-w-[12rem] flex-1">
            <label className="mb-1.5 block text-sm font-medium">Section <span className="font-normal text-gray-500">· optional</span></label>
            <input value={editing.section_tag || ''} onChange={(e) => setEditing({ ...editing, section_tag: e.target.value })} className={INPUT} />
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={saveQuestion} className="rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800">Save question</button>
          <button onClick={() => setEditing(null)} className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50">Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-md bg-gray-50 px-4 py-3 text-sm">
        <span className="text-gray-600">Pass mark 80% · 3 attempts</span>
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!quiz.shuffle_questions} onChange={(e) => saveSettings({ shuffle_questions: e.target.checked })} /> Shuffle questions</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!quiz.shuffle_options} onChange={(e) => saveSettings({ shuffle_options: e.target.checked })} /> Shuffle options</label>
      </div>

      {questions.length === 0 && <p className="text-sm text-gray-500">No questions yet.</p>}
      <ol className="divide-y divide-gray-100 rounded-md border border-gray-200">
        {questions.map((q) => (
          <li key={q.id} className="flex items-start gap-3 px-3 py-2.5 text-sm">
            <span className="mt-0.5 w-5 shrink-0 text-right text-gray-400">{q.question_number}</span>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2" dir="auto">{q.question}</p>
              <p className="mt-0.5 text-xs text-gray-500">Answer {q.correct_answer} · {q.difficulty}{q.section_tag ? ` · ${q.section_tag}` : ''}</p>
            </div>
            <button onClick={() => setEditing({ ...q, options: (q.options || []).map(stripLetter) })} className="p-1 text-gray-400 hover:text-gray-900" aria-label="Edit"><Pencil className="h-4 w-4" /></button>
            <button onClick={() => removeQuestion(q)} className="p-1 text-gray-400 hover:text-red-600" aria-label="Delete"><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setEditing(blankQuestion(questions.length + 1))} className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-gray-50">
          <Plus className="h-4 w-4" /> Add question
        </button>
        <button onClick={() => setImporting(true)} className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-gray-50">
          Import from file
        </button>
      </div>
    </div>
  );
}
