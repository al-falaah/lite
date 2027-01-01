import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../services/supabase';
import { PROGRAMS } from '../../config/programs';
import useCourseItems from '../../hooks/useCourseItems';
import { QUIZ_ATTEMPTS, QUIZ_PASS_PCT } from '../../services/courseItems';
import CertificateTemplate from './CertificateTemplate';
import { myOralTests } from '../../services/oralTests';
import { LIVE, useLive } from '../../services/live';
import { PASS_PERCENT } from '../../services/liveTests';

// Assessment tab: milestone tests and final exam (count towards the result),
// lesson quizzes (practice, 3 attempts, 80%) and the certificate, for one program.

const CARD = 'overflow-hidden rounded-lg border border-gray-200 bg-white';
const THEAD = 'bg-gray-50 text-left text-xs font-medium text-gray-500';
const BTN = 'inline-flex items-center rounded-md bg-wine-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-wine-800 whitespace-nowrap';
const BTN_2 = 'inline-flex items-center rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 whitespace-nowrap';
const PILL = { green: 'bg-green-50 text-green-700', red: 'bg-red-50 text-red-700', amber: 'bg-amber-50 text-amber-700', gray: 'bg-gray-100 text-gray-600' };
const Pill = ({ tone, children }) => <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${PILL[tone]}`}>{children}</span>;
const pct = (n) => (n == null ? '–' : `${Math.round(Number(n))}%`);
const day = (s) => (s ? new Date(s).toLocaleDateString('en-NZ', { day: 'numeric', month: 'long' }) : '');

function Stat({ label, value, sub, faint }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${faint ? 'text-gray-400' : 'text-gray-900'}`}>{value}</p>
      {sub && <p className="text-xs text-gray-500">{sub}</p>}
    </div>
  );
}

function SectionHead({ title, note }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="text-base font-semibold text-gray-900">{title}</h2>
      {note && <p className="text-xs text-gray-500">{note}</p>}
    </div>
  );
}

export default function StudentAssessment({ programId, currentWeek, studentId }) {
  const program = PROGRAMS[programId];
  const milestones = program?.milestones || [];
  const [data, setData] = useState(null); // { settings, results, attempts, certificate }
  const [failed, setFailed] = useState(false);
  const [key, setKey] = useState(0);
  const [open, setOpen] = useState({}); // breakdowns shown, by attempt id
  const [allQuizzes, setAllQuizzes] = useState(false);
  const [showCert, setShowCert] = useState(false);
  const lessons = useCourseItems(programId, { studentId });
  const reloadLessons = lessons.reload;
  useLive(LIVE.tests, () => setKey((k) => k + 1));

  useEffect(() => {
    if (!programId) return undefined;
    let live = true;
    (async () => {
      setFailed(false);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const [s, r, a, c, o] = await Promise.all([
        supabase.from('program_test_settings').select('*').eq('program_id', programId).maybeSingle(),
        supabase.from('student_program_results').select('*').eq('student_id', user.id).eq('program_id', programId).maybeSingle(),
        supabase.from('test_attempts').select('id, type, milestone_index, percentage, status, is_oral, answers, oral_notes, completed_at')
          .eq('student_id', user.id).eq('program_id', programId).in('status', ['completed', 'timed_out']).order('completed_at', { ascending: false }),
        // Issues the certificate if every lesson item is done and the tests are passed.
        supabase.rpc('claim_certificate', { p_program: programId }),
        myOralTests(programId).catch(() => []),
      ]);
      const err = s.error || r.error || a.error;
      if (err) { console.error('Could not load assessment:', err); if (live) setFailed(true); return; }
      if (live) setData({ settings: s.data, results: r.data, attempts: a.data || [], certificate: c.data?.certificate || null, progress: c.data || null, oral: o || [] });
    })();
    return () => { live = false; };
  }, [programId, key]);

  // Quizzes open in a new tab; refresh when the student comes back.
  useEffect(() => {
    const onFocus = () => { reloadLessons(); setKey((k) => k + 1); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [reloadLessons]);

  if (!program) return null;
  if (failed) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-6 text-center text-sm text-gray-600">
        Could not load your assessment.
        <button onClick={() => setKey((k) => k + 1)} className={`${BTN_2} ml-3`}>Try again</button>
      </div>
    );
  }
  if (!data) return <p className="py-10 text-center text-sm text-gray-500">Loading…</p>;

  const { settings, results, attempts, certificate, progress: certProgress, oral } = data;
  // An oral test started or waiting for the teacher (not yet in test_attempts).
  const openOral = (t, i) => oral.find((x) => x.type === t && (t === 'final_exam' || x.milestone_index === i) && x.status !== 'graded');
  const oralLink = (t, i) => `/student/oral/${programId}/${t}${t === 'milestone' ? `/${i}` : ''}`;
  const oralAction = (t, i, label) => {
    const o = openOral(t, i);
    if (o?.status === 'submitted') return <Link to={oralLink(t, i)} className="text-xs font-medium text-amber-700 underline">Waiting for teacher · see answers</Link>;
    return <Link to={oralLink(t, i)} className={BTN}>{o ? 'Continue' : label}</Link>;
  };
  const modes = settings?.milestone_test_modes || {};
  const passMark = settings?.pass_mark || 50;
  const mWeight = settings?.milestone_test_weight || 50;
  const eWeight = settings?.final_exam_weight || 50;

  // Best attempt per milestone.
  const best = {};
  attempts.filter((a) => a.type === 'milestone').forEach((a) => {
    if (!best[a.milestone_index] || a.percentage > best[a.milestone_index].percentage) best[a.milestone_index] = a;
  });
  const doneCount = milestones.filter((_, i) => best[i]?.status === 'completed').length;
  const doneScores = milestones.map((_, i) => best[i]).filter((a) => a?.status === 'completed');
  const mAvg = results?.milestone_average ?? (doneScores.length ? doneScores.reduce((s, a) => s + Number(a.percentage), 0) / doneScores.length : null);

  const exams = attempts.filter((a) => a.type === 'final_exam');
  const bestExam = exams.reduce((b, a) => (!b || a.percentage > b.percentage ? a : b), null);
  const examOpen = milestones.length > 0 && doneCount === milestones.length;
  const examOral = modes.final_exam === 'oral';
  const examLive = modes.final_exam === 'live';
  const maxExams = settings?.allow_exam_retake ? 1 + (settings?.max_exam_retakes || 1) : 1;
  const canRetake = exams.length < maxExams && results?.status === 'failed';

  // Lesson quizzes, in week order.
  const progress = lessons.progress;
  const quizzes = (lessons.items || []).filter((i) => i.item_type === 'quiz' && progress?.quizByItem?.[i.id])
    .map((i) => ({ item: i, quizId: progress.quizByItem[i.id], att: progress.attempts[progress.quizByItem[i.id]] }));
  const quizPassed = quizzes.filter((q) => q.att?.passed).length;
  const shownQuizzes = allQuizzes ? quizzes : quizzes.slice(0, 8);

  const breakdown = (a) => {
    const rubric = a?.is_oral && Array.isArray(a?.answers?.rubric) ? a.answers.rubric : null;
    if (!rubric?.length || !open[a.id]) return null;
    return (
      <tr><td colSpan={4} className="bg-gray-50 px-5 py-3">
        <ul className="divide-y divide-gray-200 text-sm">
          {rubric.map((r, i) => (
            <li key={i} className="py-1.5">
              <div className="flex justify-between gap-3"><span>{r.text || '(no text)'}</span><span className="tabular-nums text-gray-600">{r.score}/{r.max}{r.weight > 1 ? ` ×${r.weight}` : ''}</span></div>
              {r.words?.length > 0 && (
                <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-gray-500">To practise:
                  {r.words.map((x, k) => <bdi key={k} dir="rtl" lang="ar" className="font-quran text-2xl leading-[1.8] text-gray-900">{x.w}</bdi>)}
                </p>
              )}
              {r.notes && <p className="text-xs text-gray-500">{r.notes}</p>}
            </li>
          ))}
        </ul>
        {a.oral_notes && <p className="mt-2 text-xs text-gray-600">Teacher: {a.oral_notes}</p>}
      </td></tr>
    );
  };
  const breakdownLink = (a) => (a?.answers?.oral_test_attempt_id
    ? <> · <Link to={`${oralLink(a.type, a.milestone_index)}?id=${a.answers.oral_test_attempt_id}`} className="text-wine-700 underline">see answers and feedback</Link></>
    : a?.is_oral && a?.answers?.rubric?.length
      ? <> · <button onClick={() => setOpen((o) => ({ ...o, [a.id]: !o[a.id] }))} className="text-wine-700 underline">{open[a.id] ? 'hide breakdown' : 'see breakdown'}</button></>
      : null);

  const startQuiz = (id) => window.open(`/student/quiz/${id}`, '_blank');

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Overall" value={pct(results?.weighted_total)} faint={results?.weighted_total == null}
          sub={`${results?.status === 'passed' ? 'passed' : results?.status === 'failed' ? 'not passed' : 'so far'} · pass mark ${passMark}%`} />
        <Stat label="Milestones" value={`${doneCount} of ${milestones.length}`} sub={mAvg != null ? `average ${pct(mAvg)}` : 'none taken yet'} />
        <Stat label="Final exam" value={pct(bestExam?.percentage)} faint={!bestExam} sub={bestExam ? `${exams.length} of ${maxExams} attempts` : 'after all milestones'} />
        <Stat label="Lesson quizzes" value={lessons.loading ? '…' : `${quizPassed} of ${quizzes.length}`} sub={`passed at ${QUIZ_PASS_PCT}%`} />
      </div>

      <section>
        <SectionHead title="Tests" note={`Milestones ${mWeight}% · final exam ${eWeight}% of your result`} />
        <div className={`mt-3 ${CARD} overflow-x-auto`}>
          <table className="w-full min-w-[560px] text-sm">
            <thead className={THEAD}><tr><th className="px-5 py-2.5">Test</th><th className="px-3">Opens</th><th className="px-3">Score</th><th className="px-5" /></tr></thead>
            <tbody className="divide-y divide-gray-100">
              {milestones.map((m, i) => {
                const a = best[i];
                const done = a?.status === 'completed';
                const unlocked = currentWeek >= m.weekEnd;
                const oral = modes[String(i)] === 'oral';
                const withTeacher = modes[String(i)] === 'live';
                const below = withTeacher && done && Number(a.percentage) < (a.answers?.pass_percent ?? PASS_PERCENT);
                const wait = m.weekEnd - (currentWeek || 0);
                return [
                  <tr key={i} className={unlocked && !done ? 'bg-amber-50/40' : ''}>
                    <td className="px-5 py-3">
                      <p className={`font-medium ${unlocked || done ? '' : 'text-gray-500'}`}>Milestone {i + 1} · {m.name}</p>
                      <p className="text-xs text-gray-500">{withTeacher ? `Reading · read to your teacher in class · pass mark ${PASS_PERCENT}%` : oral ? 'Recitation · read and record' : 'Theory'}{done && a.completed_at ? ` · taken ${day(a.completed_at)}` : ''}{done && breakdownLink(a)}</p>
                    </td>
                    <td className="px-3 text-gray-600">Week {m.weekEnd}</td>
                    <td className={`px-3 tabular-nums ${done ? 'font-medium' : 'text-gray-400'}`}>{done ? pct(a.percentage) : '–'}</td>
                    <td className="px-5 text-right">
                      {below ? <Pill tone="amber">Practise, then read again</Pill>
                        : done ? <Pill tone="green">{withTeacher ? 'Passed' : 'Done'}</Pill>
                        : withTeacher && unlocked ? <span className="text-xs text-gray-600">In your next class</span>
                        : unlocked ? (oral ? oralAction('milestone', i, 'Take test')
                          : <Link to={`/student/test/${programId}/milestone/${i}`} className={BTN}>Take test</Link>)
                        : <span className="text-xs text-gray-500">{wait === 1 ? 'Opens next week' : `Opens in ${wait} weeks`}</span>}
                    </td>
                  </tr>,
                  done && <Fragment key={`b${i}`}>{breakdown(a)}</Fragment>,
                ];
              })}
              <tr className={examOpen && !bestExam ? 'bg-amber-50/40' : ''}>
                <td className="px-5 py-3">
                  <p className={`font-medium ${examOpen || bestExam ? '' : 'text-gray-500'}`}>Final exam</p>
                  <p className="text-xs text-gray-500">{examLive ? 'Reading · read aloud in a live session' : examOral ? 'Recitation · read and record' : 'Theory'}{maxExams > 1 ? ` · ${maxExams - 1 === 1 ? 'one retake' : `${maxExams - 1} retakes`} allowed` : ''}{bestExam?.completed_at ? ` · taken ${day(bestExam.completed_at)}` : ''}{bestExam && breakdownLink(bestExam)}</p>
                </td>
                <td className="px-3 text-gray-600">After milestones</td>
                <td className={`px-3 tabular-nums ${bestExam ? 'font-medium' : 'text-gray-400'}`}>{pct(bestExam?.percentage)}</td>
                <td className="px-5 text-right">
                  {examLive && !bestExam && examOpen ? <span className="text-xs text-gray-600">Your teacher will give you the date</span>
                    : canRetake && !examLive ? (examOral ? oralAction('final_exam', null, 'Retake') : <Link to={`/student/test/${programId}/final_exam`} className={BTN}>Retake</Link>)
                    : bestExam ? <Pill tone={results?.status === 'failed' ? 'red' : 'green'}>{results?.status === 'failed' ? 'Not passed' : 'Done'}</Pill>
                    : examOpen ? (examOral ? oralAction('final_exam', null, 'Start exam')
                      : <Link to={`/student/test/${programId}/final_exam`} className={BTN}>Start exam</Link>)
                    : <span className="text-xs text-gray-500">Locked</span>}
                </td>
              </tr>
              {bestExam && breakdown(bestExam)}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <SectionHead title="Lesson quizzes" note={`Pass mark ${QUIZ_PASS_PCT}% · ${QUIZ_ATTEMPTS} attempts, then study the lesson again for ${QUIZ_ATTEMPTS} more · needed for your certificate`} />
        {lessons.loading ? <p className="mt-3 text-sm text-gray-500">Loading…</p> : !quizzes.length ? (
          <p className="mt-3 rounded-lg border border-gray-200 bg-white px-5 py-4 text-sm text-gray-500">No quizzes in this program yet.</p>
        ) : (
          <div className={`mt-3 ${CARD} overflow-x-auto`}>
            <table className="w-full min-w-[520px] text-sm">
              <thead className={THEAD}><tr><th className="px-5 py-2.5">Quiz</th><th className="px-3">Best</th><th className="px-3">Attempts</th><th className="px-5" /></tr></thead>
              <tbody className="divide-y divide-gray-100">
                {shownQuizzes.map(({ item, quizId, att }) => {
                  const used = att?.used || 0;
                  const left = Math.max(0, QUIZ_ATTEMPTS - used);
                  return (
                    <tr key={item.id}>
                      <td className="px-5 py-3">
                        <p className={`font-medium ${att ? '' : 'text-gray-500'}`}>{item.title}</p>
                        {item.week_number && <p className="text-xs text-gray-500">Week {item.week_number}</p>}
                      </td>
                      <td className={`px-3 tabular-nums ${att ? '' : 'text-gray-400'}`}>{att ? `${att.score}/${att.total}` : '–'}</td>
                      <td className={`px-3 ${att ? 'text-gray-600' : 'text-gray-400'}`}>{used} of {QUIZ_ATTEMPTS}</td>
                      <td className="px-5 text-right">
                        {att?.passed ? <Pill tone="green">Passed</Pill>
                          : !left && !progress?.locks?.[quizId]?.ready ? <Pill tone="amber">Study the lesson again</Pill>
                          : <button onClick={() => startQuiz(quizId)} className={BTN_2}>{used ? 'Try again' : 'Start'}</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {quizzes.length > 8 && (
              <div className="border-t border-gray-100 px-5 py-2.5 text-xs text-gray-500">
                {allQuizzes ? `Showing all ${quizzes.length}` : `Showing 8 of ${quizzes.length}`} · <button onClick={() => setAllQuizzes((v) => !v)} className="text-wine-700">{allQuizzes ? 'Show fewer' : 'Show all'}</button>
              </div>
            )}
          </div>
        )}
      </section>

      <section>
        <SectionHead title="Certificate" />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-5 py-4 text-sm">
          {certificate ? (
            <>
              <div>
                <p className="font-medium">Issued {day(certificate.issued_at)}</p>
                <p className="text-xs text-gray-500">Result {Number(certificate.weighted_total).toFixed(1)}% · verification code {certificate.verification_code}</p>
              </div>
              <div className="flex gap-2">
                <a href={`/verify?code=${certificate.verification_code}`} target="_blank" rel="noopener noreferrer" className={BTN_2}>Verify</a>
                <button onClick={() => setShowCert(true)} className={BTN}>View and download</button>
              </div>
            </>
          ) : (
            <div className="w-full">
              <p className="font-medium">Not issued yet</p>
              <p className="text-xs text-gray-500">Issued automatically when you have finished every lesson item and passed the tests.</p>
              <ul className="mt-3 space-y-1.5 text-sm">
                <li className="flex justify-between gap-4">
                  <span>Lesson items done</span>
                  <span className={`tabular-nums ${certProgress?.lessons_total && certProgress.lessons_done >= certProgress.lessons_total ? 'text-green-700' : 'text-gray-600'}`}>
                    {certProgress?.lessons_total != null ? `${certProgress.lessons_done} of ${certProgress.lessons_total}` : '–'}
                  </span>
                </li>
                <li className="flex justify-between gap-4">
                  <span>Tests (overall {passMark}% or more)</span>
                  <span className={results?.status === 'passed' ? 'text-green-700' : results?.status === 'failed' ? 'text-red-700' : 'text-gray-600'}>
                    {results?.status === 'passed' ? 'Passed' : results?.status === 'failed' ? 'Not passed' : 'Not finished'}
                  </span>
                </li>
              </ul>
            </div>
          )}
        </div>
      </section>

      {showCert && certificate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowCert(false)}>
          <div className="max-h-[90vh] w-full max-w-[1200px] overflow-auto rounded-lg bg-white p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-semibold">Your certificate</h3>
              <button onClick={() => setShowCert(false)} className="text-sm text-gray-500 hover:text-gray-900">Close</button>
            </div>
            <div className="overflow-x-auto"><CertificateTemplate certificate={certificate} settings={settings} /></div>
          </div>
        </div>
      )}
    </div>
  );
}
