import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import { supabase } from '../services/supabase';
import QuranText from '../components/common/QuranText';
import { QUIZ_ATTEMPTS, QUIZ_PASS_PCT } from '../services/courseItems';

/*
 * A lesson quiz. Students get three attempts; 80% passes. Answers are shown
 * only after a pass or once all attempts are used, so they can't be carried
 * into the next attempt. Staff open it as a preview: nothing is recorded.
 *
 * Attempts are recorded by record_quiz_drill_attempt, which also refuses a
 * fourth attempt.
 */

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const letterToIndex = (l) => Math.max(0, (l || 'A').charCodeAt(0) - 65);
const stripPrefix = (s) => (s || '').replace(/^[A-F]\.\s*/, '');
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const pct = (score, total) => (total ? Math.round((score / total) * 100) : 0);

export default function QuizPage() {
  const { quizId } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState({ loading: true, error: null });
  const [phase, setPhase] = useState('intro'); // intro | answering | result | review
  const [order, setOrder] = useState([]); // questions for this attempt
  const [answers, setAnswers] = useState({}); // question id -> option index
  const [index, setIndex] = useState(0);
  const [startedAt, setStartedAt] = useState(null);
  const [result, setResult] = useState(null); // { score, total }
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { data: quiz, error } = await supabase.from('lesson_quizzes').select('*').eq('id', quizId).single();
        if (error) throw error;
        const [{ data: chapter }, { data: qs, error: qErr }, { data: { user } }] = await Promise.all([
          supabase.from('lesson_chapters').select('title, lesson_courses(program_id)').eq('id', quiz.chapter_id).maybeSingle(),
          supabase.from('quiz_questions').select('id, question_number, question, options, correct_answer, explanation').eq('quiz_id', quizId).order('question_number'),
          supabase.auth.getUser(),
        ]);
        if (qErr) throw qErr;
        let attempt = null;
        let isStudent = false;
        let lock = null;
        if (user) {
          const [{ data: a }, { data: st }] = await Promise.all([
            supabase.from('quiz_drill_attempts').select('score, best_score, total_questions, passed, attempts_count').eq('quiz_id', quizId).eq('student_id', user.id).maybeSingle(),
            supabase.from('students').select('id').eq('auth_user_id', user.id).maybeSingle(),
          ]);
          attempt = a;
          isStudent = !!st;
          // Failed 3 times: locked until the week's lesson is studied again.
          if (a && !a.passed && a.attempts_count >= QUIZ_ATTEMPTS) {
            const { data: lk } = await supabase.rpc('quiz_restudy_status', { p_quiz_id: quizId });
            lock = lk?.locked ? lk : null;
          }
        }
        const questions = (qs || []).map((r) => ({
          id: r.id,
          question: r.question,
          options: (r.options || []).map((text, i) => ({ text: stripPrefix(text), i })),
          correct: letterToIndex(r.correct_answer),
          explanation: r.explanation,
        }));
        if (live) {
          setState({
            loading: false, error: null, quiz, questions, attempt, isStudent, lock,
            title: chapter?.title || quiz.title,
            program: chapter?.lesson_courses?.program_id,
          });
        }
      } catch (e) {
        console.error('Quiz failed to load:', e);
        if (live) setState({ loading: false, error: e.message || 'Could not load the quiz' });
      }
    })();
    return () => { live = false; };
  }, [quizId]);

  const { quiz, questions = [], attempt, isStudent, title, program, lock } = state;
  // A restudied lock starts a fresh set of attempts.
  const fresh = !!lock?.ready;
  const used = fresh ? 0 : attempt?.attempts_count || 0;
  const left = Math.max(0, QUIZ_ATTEMPTS - used);
  const passed = !!attempt?.passed;
  const canAttempt = !isStudent || (!passed && left > 0);
  // Answers show only after passing, so a retake is not answered from memory.
  const canReview = !isStudent || passed;

  const start = () => {
    let list = quiz.shuffle_questions ? shuffle(questions) : questions;
    if (quiz.shuffle_options) list = list.map((q) => ({ ...q, options: shuffle(q.options) }));
    setOrder(list);
    setAnswers({});
    setIndex(0);
    setResult(null);
    setSaveError(null);
    setStartedAt(Date.now());
    setPhase('answering');
  };

  const submit = async () => {
    const score = order.filter((q) => answers[q.id] === q.correct).length;
    const total = order.length;
    setResult({ score, total });
    if (!isStudent) { setPhase('result'); return; }
    setSaving(true);
    const { error } = await supabase.rpc('record_quiz_drill_attempt', {
      p_quiz_id: quizId,
      p_program: program,
      p_score: score,
      p_total_questions: total,
      p_xp: 0,
      p_time_seconds: Math.round((Date.now() - startedAt) / 1000),
    });
    setSaving(false);
    if (error) {
      console.error('Could not record the attempt:', error);
      setSaveError(/No attempts left/.test(error.message) ? 'You have no attempts left on this quiz.'
        : /Restudy/.test(error.message) ? 'Study the lesson again before your next attempt.'
          : 'Your answers could not be saved. Check your connection and submit again.');
      return;
    }
    const nowPassed = pct(score, total) >= QUIZ_PASS_PCT;
    setState((s) => ({
      ...s,
      attempt: {
        ...(s.attempt || {}),
        score,
        total_questions: total,
        best_score: Math.max(s.attempt?.best_score ?? 0, score),
        passed: !!s.attempt?.passed || nowPassed,
        attempts_count: (s.lock?.ready ? 0 : s.attempt?.attempts_count || 0) + 1,
      },
      lock: null,
    }));
    setPhase('result');
  };

  const answered = useMemo(() => order.filter((q) => answers[q.id] != null).length, [order, answers]);

  if (state.loading) {
    return <Shell><div className="flex justify-center py-24"><div className="h-8 w-8 animate-spin rounded-full border-2 border-wine-600 border-t-transparent" /></div></Shell>;
  }
  if (state.error || !questions.length) {
    return (
      <Shell>
        <p className="py-16 text-center text-gray-600">{state.error ? 'Could not load the quiz.' : 'This quiz has no questions yet.'}</p>
        <div className="text-center"><button onClick={() => navigate(-1)} className="text-sm font-medium text-wine-700">Go back</button></div>
      </Shell>
    );
  }

  // ── Intro ─────────────────────────────────────────────
  if (phase === 'intro') {
    return (
      <Shell title={title}>
        <h1 className="text-2xl font-semibold tracking-tight">{quiz.title}</h1>
        {title !== quiz.title && <p className="mt-1 text-gray-500">{title}</p>}
        {!isStudent && <p className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Preview. Nothing you answer is recorded.</p>}
        <dl className="mt-6 grid grid-cols-3 gap-3 text-sm">
          <Fact label="Questions" value={questions.length} />
          <Fact label="Pass mark" value={`${QUIZ_PASS_PCT}%`} />
          <Fact label="Attempts" value={isStudent ? `${left} of ${QUIZ_ATTEMPTS} left` : QUIZ_ATTEMPTS} />
        </dl>
        {isStudent && attempt && (
          <p className="mt-5 text-sm text-gray-700">
            {passed
              ? <>You passed this quiz. Best score <b className="font-semibold">{pct(attempt.best_score ?? attempt.score, attempt.total_questions)}%</b>.</>
              : <>Best score so far <b className="font-semibold">{pct(attempt.best_score ?? attempt.score, attempt.total_questions)}%</b>.{fresh ? ' You studied the lesson again: 3 new attempts.' : left === 0 ? ' You have used all 3 attempts.' : ''}</>}
          </p>
        )}
        {isStudent && lock && !lock.ready && (
          <div className="mt-5 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm">
            <p className="font-medium text-amber-900">Study this week&apos;s lesson again to unlock {QUIZ_ATTEMPTS} new attempts.</p>
            <p className="mt-0.5 text-amber-800">In Lessons, open each item below and select &ldquo;Studied again&rdquo;, then come back.</p>
            <ul className="mt-3 space-y-1">
              {(lock.items || []).map((it) => (
                <li key={it.id} className="flex justify-between gap-3">
                  <span dir="auto">{it.title}</span>
                  <span className={it.restudied ? 'text-green-700' : 'text-gray-500'}>{it.restudied ? 'Studied again' : 'Not yet'}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <ul className="mt-5 list-disc space-y-1 pl-5 text-sm text-gray-600">
          <li>Answer every question, then submit. You can go back and change answers before submitting.</li>
          <li>Your best score counts. The correct answers show once you pass.</li>
          <li>After {QUIZ_ATTEMPTS} attempts without passing, study the week&apos;s lesson again to get {QUIZ_ATTEMPTS} more.</li>
        </ul>
        <div className="mt-8 flex flex-wrap gap-3">
          {canAttempt && (
            <button onClick={start} className="rounded-md bg-wine-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-wine-800">
              {!isStudent ? 'Start preview' : used ? `Start attempt ${used + 1} of ${QUIZ_ATTEMPTS}` : 'Start quiz'}
            </button>
          )}
          {canReview && isStudent && (
            <button onClick={() => { setOrder(questions); setAnswers({}); setPhase('review'); }} className="rounded-md border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium hover:bg-gray-50">Review answers</button>
          )}
        </div>
      </Shell>
    );
  }

  // ── Answering ─────────────────────────────────────────
  if (phase === 'answering') {
    const q = order[index];
    const last = index === order.length - 1;
    return (
      <Shell title={title} onQuit={() => setPhase('intro')}>
        <div className="flex items-center justify-between text-sm text-gray-500">
          <span>Question {index + 1} of {order.length}</span>
          <span>{answered} answered</span>
        </div>
        <div className="mt-2 h-1.5 rounded-full bg-gray-200"><div className="h-1.5 rounded-full bg-wine-700 transition-all" style={{ width: `${((index + 1) / order.length) * 100}%` }} /></div>

        <h2 className="mt-8 text-lg font-medium leading-relaxed" dir="auto"><QuranText text={q.question} /></h2>
        <div className="mt-5 space-y-2.5" role="radiogroup">
          {q.options.map((o, k) => {
            const on = answers[q.id] === o.i;
            return (
              <button
                key={o.i}
                role="radio"
                aria-checked={on}
                onClick={() => setAnswers((a) => ({ ...a, [q.id]: o.i }))}
                className={`flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-colors ${on ? 'border-wine-700 bg-wine-50 ring-1 ring-wine-700' : 'border-gray-300 bg-white hover:border-gray-400'}`}
              >
                <span className={`flex h-7 w-7 flex-none items-center justify-center rounded-md text-xs font-semibold ${on ? 'bg-wine-700 text-white' : 'bg-gray-100 text-gray-600'}`}>{LETTERS[k]}</span>
                <span className="flex-1" dir="auto"><QuranText text={o.text} /></span>
              </button>
            );
          })}
        </div>

        {saveError && <p className="mt-5 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{saveError}</p>}

        <div className="mt-8 flex items-center justify-between gap-3">
          <button onClick={() => setIndex((i) => i - 1)} disabled={index === 0} className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium disabled:opacity-40">
            <ArrowLeft className="h-4 w-4" />Back
          </button>
          {last ? (
            <button
              onClick={() => {
                const missing = order.length - answered;
                if (missing && !window.confirm(`${missing} question${missing === 1 ? ' is' : 's are'} unanswered and will be marked wrong. Submit anyway?`)) return;
                submit();
              }}
              disabled={saving}
              className="rounded-md bg-wine-700 px-5 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-50"
            >
              {saving ? 'Submitting…' : 'Submit'}
            </button>
          ) : (
            <button onClick={() => setIndex((i) => i + 1)} className="inline-flex items-center gap-1.5 rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800">
              Next<ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </Shell>
    );
  }

  // ── Result ────────────────────────────────────────────
  if (phase === 'result') {
    const p = pct(result.score, result.total);
    const ok = p >= QUIZ_PASS_PCT;
    return (
      <Shell title={title}>
        <div className="text-center">
          <p className={`text-6xl font-semibold tabular-nums ${ok ? 'text-green-700' : 'text-gray-900'}`}>{p}%</p>
          <p className="mt-2 text-lg font-medium">{ok ? 'Passed' : 'Not passed'}</p>
          <p className="mt-1 text-sm text-gray-500">{result.score} of {result.total} correct · pass mark {QUIZ_PASS_PCT}%</p>
          {isStudent && !ok && (
            <p className="mt-4 text-sm text-gray-700">
              {left ? `${left} ${left === 1 ? 'attempt' : 'attempts'} left. Read the lesson again before your next attempt.` : 'You have used all your attempts. Speak to your teacher.'}
            </p>
          )}
        </div>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {canAttempt && !ok && (
            <button onClick={start} className="rounded-md bg-wine-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-wine-800">
              {isStudent ? `Start attempt ${used + 1} of ${QUIZ_ATTEMPTS}` : 'Try again'}
            </button>
          )}
          {canReview && (
            <button onClick={() => setPhase('review')} className="rounded-md border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium hover:bg-gray-50">Review answers</button>
          )}
          <button onClick={() => (window.opener ? window.close() : navigate('/student'))} className="rounded-md border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium hover:bg-gray-50">Back to lessons</button>
        </div>
      </Shell>
    );
  }

  // ── Review ────────────────────────────────────────────
  return (
    <Shell title={title} onQuit={() => setPhase('intro')}>
      <h1 className="text-xl font-semibold">Answers</h1>
      <ol className="mt-6 space-y-6">
        {order.map((q, n) => {
          const mine = answers[q.id];
          return (
            <li key={q.id} className="rounded-lg border border-gray-200 bg-white p-5">
              <p className="text-sm text-gray-500">Question {n + 1}</p>
              <p className="mt-1 font-medium leading-relaxed" dir="auto"><QuranText text={q.question} /></p>
              <ul className="mt-3 space-y-1.5 text-sm">
                {q.options.map((o, k) => {
                  const right = o.i === q.correct;
                  const wrongPick = mine === o.i && !right;
                  return (
                    <li key={o.i} className={`flex items-center gap-2 rounded px-2 py-1 ${right ? 'bg-green-50 text-green-800' : wrongPick ? 'bg-red-50 text-red-700' : 'text-gray-600'}`}>
                      <span className="w-5 font-semibold">{LETTERS[k]}</span>
                      <span className="flex-1" dir="auto"><QuranText text={o.text} /></span>
                      {right && <Check className="h-4 w-4" />}
                      {wrongPick && <X className="h-4 w-4" />}
                    </li>
                  );
                })}
              </ul>
              {q.explanation && <p className="mt-3 text-sm text-gray-600" dir="auto"><QuranText text={q.explanation} /></p>}
            </li>
          );
        })}
      </ol>
    </Shell>
  );
}

function Fact({ label, value }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-4 py-3">
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="mt-0.5 font-semibold">{value}</dd>
    </div>
  );
}

function Shell({ title, onQuit, children }) {
  return (
    <div className="min-h-screen bg-gray-50 font-sans text-gray-900">
      <Helmet><title>{`${title ? `${title} · ` : ''}Quiz | The FastTrack Madrasah`}</title></Helmet>
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-3 px-4">
          <img src="/favicon-wine.svg" alt="" className="h-7 w-7" />
          <span className="truncate text-sm font-medium">{title || 'Quiz'}</span>
          {onQuit && <button onClick={onQuit} className="ml-auto text-sm text-gray-500 hover:text-gray-900">Leave</button>}
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-8">{children}</main>
    </div>
  );
}
