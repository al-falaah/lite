import { useState, useEffect } from 'react';
import { supabase } from '../../services/supabase';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { PROGRAMS } from '../../config/programs';
import { Segmented } from '../common/Picker';
import QuestionImport from './QuestionImport';
import { TableCard, Pill, Modal } from '../staff/ui';
import { BTN, BTN_2, BTN_SM, CARD, INPUT, LABEL, THEAD, ROW } from '../staff/styles';

const QUESTION_TYPES = [
  { value: 'mcq', label: 'Multiple choice' },
  { value: 'true_false', label: 'True / false' },
  { value: 'short_answer', label: 'Short answer' },
];
const DIFFICULTY = { easy: ['Easy', 'gray'], medium: ['Medium', 'amber'], hard: ['Hard', 'red'] };

function blankOptions(type) {
  if (type === 'true_false') return { options: [{ letter: 'A', text: 'True' }, { letter: 'B', text: 'False' }], correct_answer: 'A' };
  if (type === 'mcq') return { options: ['A', 'B', 'C', 'D'].map((letter) => ({ letter, text: '' })), correct_answer: 'A' };
  return { options: [], correct_answer: '' };
}

export default function TestQuestionManager({ selectedProgram, settings }) {
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedType, setSelectedType] = useState('milestone'); // milestone | final_exam
  const [selectedMilestone, setSelectedMilestone] = useState(0);
  const [editingQuestion, setEditingQuestion] = useState(null);
  const [importing, setImporting] = useState(false);
  const [questionCounts, setQuestionCounts] = useState({}); // { "milestone_0": 12, "final_exam": 8 }

  const program = PROGRAMS[selectedProgram];
  const milestones = program?.milestones || [];

  useEffect(() => {
    if (selectedProgram) {
      fetchQuestionCounts();
      fetchQuestions();
    }
  }, [selectedProgram, selectedType, selectedMilestone]);

  const fetchQuestionCounts = async () => {
    try {
      const { data, error } = await supabase
        .from('test_questions')
        .select('type, milestone_index')
        .eq('program_id', selectedProgram);

      if (error) throw error;

      const counts = {};
      (data || []).forEach(q => {
        const key = q.type === 'milestone' ? `milestone_${q.milestone_index}` : 'final_exam';
        counts[key] = (counts[key] || 0) + 1;
      });
      setQuestionCounts(counts);
    } catch (error) {
      console.error('Error fetching question counts:', error);
    }
  };

  const fetchQuestions = async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('test_questions')
        .select('*')
        .eq('program_id', selectedProgram)
        .eq('type', selectedType)
        .order('created_at');

      if (selectedType === 'milestone') {
        query = query.eq('milestone_index', selectedMilestone);
      }

      const { data, error } = await query;
      if (error) throw error;
      setQuestions(data || []);
    } catch (error) {
      console.error('Error fetching questions:', error);
      toast.error('Failed to load questions');
    } finally {
      setLoading(false);
    }
  };

  const handleAddQuestion = () => {
    setEditingQuestion({
      question_text: '',
      question_type: 'mcq',
      options: [
        { letter: 'A', text: '' },
        { letter: 'B', text: '' },
        { letter: 'C', text: '' },
        { letter: 'D', text: '' },
      ],
      correct_answer: 'A',
      explanation: '',
      difficulty: 'medium',
      section_tag: '',
    });
  };

  const handleSaveQuestion = async () => {
    if (!editingQuestion) return;

    if (!editingQuestion.question_text.trim()) {
      toast.error('Question text is required');
      return;
    }

    // Validate based on question type
    if (editingQuestion.question_type === 'mcq') {
      const hasEmptyOptions = editingQuestion.options.some(o => !o.text.trim());
      if (hasEmptyOptions) {
        toast.error('All options must have text');
        return;
      }
    }

    if (editingQuestion.question_type === 'short_answer' && !editingQuestion.correct_answer.trim()) {
      toast.error('Correct answer is required for short answer questions');
      return;
    }

    try {
      const { data: { user } } = await supabase.auth.getUser();

      const questionData = {
        program_id: selectedProgram,
        type: selectedType,
        milestone_index: selectedType === 'milestone' ? selectedMilestone : null,
        question_text: editingQuestion.question_text,
        question_type: editingQuestion.question_type,
        options: editingQuestion.question_type === 'short_answer' ? [] : editingQuestion.options,
        correct_answer: editingQuestion.correct_answer,
        explanation: editingQuestion.explanation || null,
        difficulty: editingQuestion.difficulty,
        section_tag: editingQuestion.section_tag || null,
      };

      if (editingQuestion.id) {
        const { error } = await supabase
          .from('test_questions')
          .update(questionData)
          .eq('id', editingQuestion.id);
        if (error) throw error;
        toast.success('Question updated');
      } else {
        const { error } = await supabase
          .from('test_questions')
          .insert({ ...questionData, created_by: user.id });
        if (error) throw error;
        toast.success('Question added');
      }

      setEditingQuestion(null);
      fetchQuestions();
      fetchQuestionCounts();
    } catch (error) {
      console.error('Error saving question:', error);
      toast.error('Failed to save question');
    }
  };

  const handleDeleteQuestion = async (questionId) => {
    if (!confirm('Delete this question?')) return;
    try {
      const { error } = await supabase
        .from('test_questions')
        .delete()
        .eq('id', questionId);
      if (error) throw error;
      toast.success('Question deleted');
      fetchQuestions();
      fetchQuestionCounts();
    } catch (error) {
      console.error('Error deleting question:', error);
      toast.error('Failed to delete question');
    }
  };

  const getRequiredCount = () => {
    const programSettings = settings?.find(s => s.program_id === selectedProgram);
    return selectedType === 'milestone'
      ? (programSettings?.milestone_question_count || 25)
      : (programSettings?.exam_question_count || 50);
  };

  const currentKey = selectedType === 'milestone' ? `milestone_${selectedMilestone}` : 'final_exam';
  const currentCount = questionCounts[currentKey] || 0;
  const requiredCount = getRequiredCount();
  const hasEnoughQuestions = currentCount >= requiredCount;

  if (!selectedProgram || !program) return <p className="text-sm text-gray-500">Choose a program.</p>;

  const q = editingQuestion;
  const setQ = (u) => setEditingQuestion({ ...q, ...u });
  const settingsFor = settings?.find((x) => x.program_id === selectedProgram);
  const tests = [
    ...milestones.map((m, i) => ({ type: 'milestone', index: i, label: `Milestone ${i + 1}`, sub: m.name, key: `milestone_${i}`, need: settingsFor?.milestone_question_count || 25 })),
    { type: 'final_exam', index: 0, label: 'Final exam', sub: null, key: 'final_exam', need: settingsFor?.exam_question_count || 50 },
  ];
  const pick = (t) => { setSelectedType(t.type); setSelectedMilestone(t.index); setEditingQuestion(null); setImporting(false); };

  const saveImported = async (list, replace) => {
    const milestoneIndex = selectedType === 'milestone' ? selectedMilestone : null;
    if (replace) {
      let del = supabase.from('test_questions').delete().eq('program_id', selectedProgram).eq('type', selectedType);
      del = milestoneIndex == null ? del.is('milestone_index', null) : del.eq('milestone_index', milestoneIndex);
      const { error } = await del;
      if (error) throw new Error('Could not remove the existing questions');
    }
    const { data: { user } } = await supabase.auth.getUser();
    const rows = list.map((q) => ({
      program_id: selectedProgram,
      type: selectedType,
      milestone_index: milestoneIndex,
      question_text: q.text.trim(),
      question_type: q.type,
      options: q.type === 'short_answer' ? [] : q.options.map((text, i) => ({ letter: String.fromCharCode(65 + i), text: text.trim() })),
      correct_answer: q.correct.trim(),
      explanation: q.explanation || null,
      difficulty: q.difficulty,
      section_tag: q.section || null,
      created_by: user?.id,
    }));
    try {
      for (let i = 0; i < rows.length; i += 100) {
        const { error } = await supabase.from('test_questions').insert(rows.slice(i, i + 100));
        if (error) throw new Error(`Saved ${i} of ${rows.length}. ${error.message}`);
      }
    } finally {
      fetchQuestions();
      fetchQuestionCounts();
    }
  };
  const current = tests.find((t) => t.key === currentKey);

  return (
    <div className="grid gap-5 md:grid-cols-[14rem_1fr]">
      <nav className={`${CARD} self-start overflow-hidden text-sm`}>
        <p className="border-b border-gray-100 px-4 py-2.5 text-xs font-medium text-gray-500">Tests</p>
        <ul>
          {tests.map((t) => {
            const n = questionCounts[t.key] || 0;
            return (
              <li key={t.key}>
                <button onClick={() => pick(t)} className={`flex w-full items-center gap-2 px-4 py-2 text-left ${currentKey === t.key ? 'bg-gray-100 font-medium text-gray-900' : 'text-gray-600 hover:bg-gray-50'}`}>
                  <span className="min-w-0 flex-1 truncate">{t.label}{t.sub ? <span className="font-normal text-gray-400"> · {t.sub}</span> : null}</span>
                  <span className={`shrink-0 text-xs tabular-nums ${n < t.need ? 'text-amber-700' : 'text-gray-400'}`}>{n}/{t.need}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {importing ? (
        <div className={`${CARD} min-w-0 p-5`}>
          <p className="mb-3 text-xs text-gray-500">{current?.label}{current?.sub ? ` · ${current.sub}` : ''}</p>
          <QuestionImport existingCount={currentCount} onSave={saveImported} onClose={() => setImporting(false)} templateName="test-questions-template.xlsx" />
        </div>
      ) : (
      <div className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-medium">{current?.label}{current?.sub ? ` · ${current.sub}` : ''}</h2>
            <p className={`text-sm ${hasEnoughQuestions ? 'text-gray-500' : 'text-amber-700'}`}>
              {currentCount} question{currentCount === 1 ? '' : 's'} in the bank. Each test draws {requiredCount}.{!hasEnoughQuestions && ` Add ${requiredCount - currentCount} more.`}
            </p>
          </div>
          <div className="flex gap-2">
            <button className={BTN_2} onClick={() => setImporting(true)}>Import from file</button>
            <button className={BTN} onClick={handleAddQuestion}>Add question</button>
          </div>
        </div>

        <TableCard loading={loading} empty={!questions.length} emptyText="No questions yet.">
          <table className="w-full min-w-[620px] text-sm">
            <thead className={THEAD}>
              <tr><th className="px-5 py-2.5">Question</th><th className="px-3">Section</th><th className="px-3">Type</th><th className="px-3">Difficulty</th><th className="px-5" /></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {questions.map((x) => {
                const [dl, dt] = DIFFICULTY[x.difficulty] || [x.difficulty, 'gray'];
                return (
                  <tr key={x.id} onClick={() => setEditingQuestion({ ...x, options: x.options || [] })} className={ROW}>
                    <td className="px-5 py-3"><div className="line-clamp-2 font-medium" dir="auto">{x.question_text}</div></td>
                    <td className="px-3 text-gray-600">{x.section_tag || '–'}</td>
                    <td className="whitespace-nowrap px-3 text-gray-600">{QUESTION_TYPES.find((t) => t.value === x.question_type)?.label}</td>
                    <td className="px-3"><Pill tone={dt}>{dl}</Pill></td>
                    <td className="px-5 text-right" onClick={(e) => e.stopPropagation()}>
                      <button className={`${BTN_SM} border-red-200 text-red-700 hover:bg-red-50`} onClick={() => handleDeleteQuestion(x.id)}>Delete</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableCard>
      </div>
      )}

      {q && (
        <Modal wide title={q.id ? 'Edit question' : 'Add question'} sub={`${current?.label}${current?.sub ? ` · ${current.sub}` : ''}`} onClose={() => setEditingQuestion(null)}
          footer={<><button className={BTN_2} onClick={() => setEditingQuestion(null)}>Cancel</button><button className={BTN} onClick={handleSaveQuestion}>Save</button></>}>
          <div><span className={LABEL}>Type</span>
            <Segmented size="sm" value={q.question_type} onChange={(v) => setQ({ question_type: v, ...blankOptions(v) })} options={QUESTION_TYPES} ariaLabel="Type" />
          </div>
          <label className="block"><span className={LABEL}>Question</span>
            <textarea rows={3} dir="auto" className={INPUT} value={q.question_text} onChange={(e) => setQ({ question_text: e.target.value })} />
          </label>

          {q.question_type === 'mcq' && (
            <div>
              <span className={LABEL}>Options · tick the correct one</span>
              <div className="space-y-2">
                {q.options.map((o, idx) => (
                  <div key={o.letter} className="flex items-center gap-2">
                    <input type="radio" name="correct" checked={q.correct_answer === o.letter} onChange={() => setQ({ correct_answer: o.letter })} aria-label={`${o.letter} is correct`} />
                    <span className="w-5 text-gray-500">{o.letter}</span>
                    <input dir="auto" className={INPUT} value={o.text} onChange={(e) => setQ({ options: q.options.map((y, k) => (k === idx ? { ...y, text: e.target.value } : y)) })} />
                    {q.options.length > 2 && (
                      <button aria-label="Remove option" className="rounded p-1.5 text-gray-400 hover:text-red-600" onClick={() => {
                        const next = q.options.filter((_, k) => k !== idx).map((y, k) => ({ ...y, letter: String.fromCharCode(65 + k) }));
                        setQ({ options: next, ...(next.find((y) => y.letter === q.correct_answer) ? {} : { correct_answer: 'A' }) });
                      }}><X className="h-4 w-4" /></button>
                    )}
                  </div>
                ))}
              </div>
              {q.options.length < 6 && (
                <button className={`${BTN_SM} mt-2`} onClick={() => setQ({ options: [...q.options, { letter: String.fromCharCode(65 + q.options.length), text: '' }] })}>Add option</button>
              )}
            </div>
          )}
          {q.question_type === 'true_false' && (
            <div><span className={LABEL}>Correct answer</span>
              <Segmented size="sm" value={q.correct_answer} onChange={(v) => setQ({ correct_answer: v })} options={[{ value: 'A', label: 'True' }, { value: 'B', label: 'False' }]} ariaLabel="Correct answer" />
            </div>
          )}
          {q.question_type === 'short_answer' && (
            <label className="block"><span className={LABEL}>Expected answer</span>
              <input dir="auto" className={INPUT} value={q.correct_answer} onChange={(e) => setQ({ correct_answer: e.target.value })} />
            </label>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div><span className={LABEL}>Difficulty</span>
              <Segmented size="sm" value={q.difficulty} onChange={(v) => setQ({ difficulty: v })} ariaLabel="Difficulty"
                options={[{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }]} />
            </div>
            <label className="block"><span className={LABEL}>Section</span>
              <input className={INPUT} value={q.section_tag || ''} onChange={(e) => setQ({ section_tag: e.target.value })} placeholder="e.g. Letter recognition" />
            </label>
          </div>
          <label className="block"><span className={LABEL}>Explanation (optional)</span>
            <textarea rows={2} dir="auto" className={INPUT} value={q.explanation || ''} onChange={(e) => setQ({ explanation: e.target.value })} />
          </label>
        </Modal>
      )}
    </div>
  );
}
