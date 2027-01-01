import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import StaffShell from '../components/layout/StaffShell';
import { Select } from '../components/common/Picker';
import { PROGRAMS } from '../config/programs';
import { useAuth } from '../context/AuthContext';
import useIsPhone from '../hooks/useIsPhone';
import TestText from '../features/readingTest/TestText';
import { KINDS, RULE, rowsOf, scoreParts } from '../features/readingTest/score';
import { closeTest, loadTeacherTests, markAbsent, readingTests, saveTest, sendTest, startTest } from '../services/liveTests';
import { useLive } from '../services/live';

// Milestone reading test or final reading exam, marked while the student reads: one student, or a class one after another.
// The student's own screen shows only the text. Marks stay here until the teacher sends the result.

const CARD = 'rounded-lg border border-gray-200 bg-white';
const BTN = 'inline-flex min-h-[40px] items-center justify-center rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';
const BTN_MAIN = 'inline-flex min-h-[40px] items-center justify-center rounded-md bg-wine-700 px-4 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-50';
const first = (name) => (name || 'the student').trim().split(/\s+/)[0];

const passed = (row, test) => row.score * 100 >= (test?.pass_percent ?? 80) * row.total;

/** Marking one student's test. Keeps its own marks and saves them as they change. */
function Marking({ row, test, name, drafts, onSent, onClosed }) {
  const [d, setD] = useState(() => drafts.current[row.id] || { marks: row.marks, checks: row.checks, surah: row.surah, note: row.note || '' });
  const [sel, setSel] = useState(null);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('saved'); // saved | saving | failed
  const sent = row.status === 'sent';
  const timer = useRef(null);
  const chain = useRef(Promise.resolve());
  const latest = useRef(d);
  const alive = useRef(true);

  // One save at a time, always of the newest marks.
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = null;
    chain.current = chain.current.then(async () => {
      try {
        await saveTest(row.id, latest.current);
        if (alive.current && !timer.current) setSaved('saved');
      } catch (e) {
        console.error('Could not save the marks:', e);
        if (alive.current) setSaved('failed');
      }
    });
    return chain.current;
  }, [row.id]);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; if (timer.current) flush(); };
  }, [flush]);

  const change = (next) => {
    latest.current = next;
    drafts.current[row.id] = next;
    setD(next);
    if (sent) return; // a sent result changes only when it is sent again
    setSaved('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 500);
  };
  const setMark = (id, kinds) => {
    const marks = { ...d.marks };
    if (kinds.length) marks[id] = kinds; else delete marks[id];
    change({ ...d, marks });
  };
  // A single letter or word: tap to mark, tap again to remove. In a verse: tap, then say what went wrong.
  const tap = (id, each) => {
    const has = d.marks[id]?.length;
    if (each) { setSel(null); setMark(id, has ? [] : ['letter']); return; }
    if (has) { setMark(id, []); setSel(null); return; }
    setSel(sel === id ? null : id);
  };
  const toggleKind = (k) => {
    const now = d.marks[sel] || [];
    setMark(sel, now.includes(k) ? now.filter((x) => x !== k) : [...now, k]);
  };

  const sections = test.sections;
  const parts = scoreParts(sections, d.marks, d.checks, d.surah);
  const score = parts.reduce((n, p) => n + p.score, 0);
  const need = Math.ceil((test.total * test.pass_percent) / 100);
  const needsSurah = sections.some((s) => s.kind === 'surah') && !d.surah;
  const selWord = sel && (() => { const [s, r, w] = sel.split('.'); return rowsOf(sections.find((x) => x.id === s), d.surah)[r]?.[w]; })();

  const send = async () => {
    setBusy(true);
    clearTimeout(timer.current);
    timer.current = null;
    try {
      await chain.current;
      const r = await sendTest(row.id, latest.current);
      delete drafts.current[row.id];
      toast.success(`Result sent to ${first(name)}: ${r.score} of ${r.total}`);
      onSent();
    } catch (e) {
      console.error('Could not send the result:', e);
      toast.error(e.message || 'Could not send the result. Please try again.');
    } finally { setBusy(false); }
  };
  const close = async () => {
    if (!window.confirm(`Close this test without a result? The marks for ${first(name)} will be deleted.`)) return;
    setBusy(true);
    clearTimeout(timer.current);
    timer.current = null;
    try { await chain.current; await closeTest(row.id); delete drafts.current[row.id]; onClosed(); } catch (e) { toast.error(e.message || 'Could not close the test.'); setBusy(false); }
  };

  return (
    <div className="pb-28">
      <div className="space-y-4">
        {sections.map((s, i) => (
          <section key={s.id} className={`${CARD} p-4`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 className="text-sm font-semibold text-gray-900">{s.title}</h3>
              <span className="text-sm tabular-nums text-gray-600">{parts[i].score} of {parts[i].max}</span>
            </div>
            <p className="text-xs text-gray-500">{RULE[s.kind]}</p>
            {s.kind === 'surah' && (
              <div className="mt-3 max-w-xs">
                <Select value={d.surah || ''} aria-label="Sūrah" onChange={(e) => {
                  const marks = Object.fromEntries(Object.entries(d.marks).filter(([k]) => !k.startsWith(`${s.id}.`)));
                  setSel(null);
                  change({ ...d, marks, surah: e.target.value || null });
                }}>
                  <option value="">Choose a sūrah</option>
                  {s.options.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
                </Select>
              </div>
            )}
            {s.kind === 'checks' && (
              <div className="mt-3 flex flex-wrap gap-2">
                {s.checks.map((c, k) => {
                  const on = (d.checks[s.id] || [])[k] !== false;
                  return (
                    <button key={c} type="button" aria-pressed={on} onClick={() => change({ ...d, checks: { ...d.checks, [s.id]: s.checks.map((_, j) => (j === k ? !on : (d.checks[s.id] || [])[j] !== false)) } })}
                      className={`min-h-[40px] rounded-md border px-3 text-sm ${on ? 'border-green-300 bg-green-50 text-green-800' : 'border-red-300 bg-red-50 text-red-800'}`}>
                      {c} · {on ? 'correct' : 'not yet'}
                    </button>
                  );
                })}
              </div>
            )}
            {!['checks', 'minus'].includes(s.kind) && <div className="mt-2"><TestText section={s} surah={d.surah} marks={d.marks} onTap={tap} selected={sel} /></div>}
          </section>
        ))}
        {review && (
          <section className={`${CARD} p-4`} ref={(el) => { if (el && !el.dataset.seen) { el.dataset.seen = '1'; el.scrollIntoView({ block: 'center' }); } }}>
            <h3 className="text-sm font-semibold text-gray-900">{score} of {test.total} · {score >= need ? 'Passed' : `Below the pass mark of ${need}`}</h3>
            {score < need && <p className="mt-1 text-sm text-gray-600">Ask {first(name)} to practise the marked words for a week, then {test.exam ? 'read the exam again, if a retake is allowed' : 'test again'}. The next {test.exam ? 'exam' : 'test'} uses new lines, and the better mark counts.</p>}
            <label className="mt-3 block text-sm font-medium text-gray-700" htmlFor="note">Note to {first(name)} (optional)</label>
            <textarea id="note" rows={2} maxLength={1000} value={d.note} onChange={(e) => change({ ...d, note: e.target.value })} className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={send} disabled={busy || needsSurah} className={BTN_MAIN}>{sent ? 'Send the corrected result' : `Send result to ${first(name)}`}</button>
              <button type="button" onClick={() => setReview(false)} disabled={busy} className={BTN}>Keep marking</button>
            </div>
            {needsSurah && <p className="mt-2 text-sm text-amber-700">Choose a sūrah first.</p>}
          </section>
        )}
        {!sent && <button type="button" onClick={close} disabled={busy} className="text-sm text-gray-500 underline">Close without a result</button>}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:left-60">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
          {selWord ? (
            <>
              <bdi dir="rtl" lang="ar" className="font-quran text-2xl leading-[1.7] text-gray-900">{selWord}</bdi>
              <div className="flex gap-2" role="group" aria-label="What went wrong?">
                {KINDS.map((k) => {
                  const on = (d.marks[sel] || []).includes(k.id);
                  return <button key={k.id} type="button" title={k.hint} aria-pressed={on} onClick={() => toggleKind(k.id)} className={`min-h-[44px] rounded-md border px-3.5 text-sm font-medium ${on ? 'border-red-400 bg-red-50 text-red-800' : 'border-gray-300 bg-white text-gray-800'}`}>{k.label}</button>;
                })}
                <button type="button" onClick={() => setSel(null)} className="min-h-[44px] px-2 text-sm text-gray-500">Done</button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-gray-600"><b className="text-lg font-semibold tabular-nums text-gray-900">{score}</b> of {test.total} · pass mark {need}
                <span role="status" className={`ml-2 text-xs ${saved === 'failed' ? 'text-red-700' : 'text-gray-400'}`}>{sent ? '' : saved === 'saving' ? 'Saving…' : saved === 'failed' ? 'Not saved' : 'Saved'}</span>
                {saved === 'failed' && <button type="button" onClick={() => { setSaved('saving'); flush(); }} className="ml-2 text-xs font-medium text-wine-700 underline">Try again</button>}
              </p>
              {!review && <button type="button" onClick={() => setReview(true)} className={BTN_MAIN}>Finish</button>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function TeacherReadingTest() {
  const { program } = useParams();
  const { user, loading: signingIn } = useAuth();
  const navigate = useNavigate();
  const phone = useIsPhone();
  const [params, setParams] = useSearchParams();
  const idsKey = params.get('students') || '';
  const ids = useMemo(() => [...new Set(idsKey.split(',').filter(Boolean))], [idsKey]);
  const milestones = PROGRAMS[program]?.milestones || [];
  const list = readingTests(milestones);
  const m = Math.min(Math.max(0, parseInt(params.get('m'), 10) || 0), list.length - 1);
  const textOnly = params.get('text');
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [pick, setPick] = useState(null);
  const [edit, setEdit] = useState(null); // a sent result being corrected
  const [busy, setBusy] = useState(false);
  const drafts = useRef({});
  const student = ids.includes(pick) ? pick : ids.length === 1 ? ids[0] : null;

  const load = useCallback(async () => {
    if (!ids.length) return;
    try { setData(await loadTeacherTests(program, ids)); setFailed(false); } catch (e) { console.error('Could not load the tests:', e); setFailed(true); }
  }, [program, ids]);
  useEffect(() => { load(); }, [load]);
  useLive(['live_tests'], load);

  const set = (k, v) => { const p = new URLSearchParams(params); p.set(k, v); setParams(p, { replace: true }); };
  const act = async (fn) => {
    setBusy(true);
    try { await fn(); await load(); } catch (e) { console.error(e); toast.error(e.message || 'That did not work. Please try again.'); } finally { setBusy(false); }
  };
  const nameOf = (id) => data?.students.find((s) => s.id === id)?.full_name || 'Student';
  const testOf = (r) => data.tests.find((t) => t.milestone_index === r.milestone_index && t.version === r.version);

  if (!signingIn && !user) return <Navigate to="/login" replace />;

  // The text alone, for sharing the screen with a student who has no device open.
  if (textOnly) {
    const row = data?.rows.find((r) => r.id === textOnly);
    const t = row && testOf(row);
    return (
      <main className="mx-auto max-w-3xl p-6">
        <Helmet><title>Reading test</title><meta name="robots" content="noindex" /></Helmet>
        {!t ? <p className="text-sm text-gray-500">{data ? 'This test is closed.' : 'Loading…'}</p> : t.sections.filter((s) => !['checks', 'minus'].includes(s.kind) && rowsOf(s, row.surah).length > 0).map((s) => (
          <section key={s.id} className="mb-6"><h2 className="text-sm font-semibold text-gray-700">{s.title}</h2><TestText section={s} surah={row.surah} /></section>
        ))}
      </main>
    );
  }

  const latest = (id) => data.rows.find((r) => r.student_id === id && r.milestone_index === m);
  const status = (id) => {
    const r = latest(id);
    if (!r) return ['Waiting', 'text-gray-500'];
    if (r.status === 'absent') return ['Absent', 'text-gray-500'];
    if (r.status === 'open') return ['Reading', 'text-amber-700'];
    return passed(r, testOf(r)) ? [`Passed · ${r.score} of ${r.total}`, 'text-green-700'] : [`Retest · ${r.score} of ${r.total}`, 'text-red-700'];
  };
  const row = data && student ? latest(student) : null;
  const other = data && student ? data.rows.find((r) => r.student_id === student && r.status === 'open' && r.milestone_index !== m) : null;
  const marking = row && (row.status === 'open' || edit === row.id);

  const back = ids.length === 1 ? `/teacher/students/${ids[0]}?program=${program}` : '/teacher';
  return (
    <StaffShell role="teacher" phoneBack={phone ? { title: 'Reading test', onBack: () => navigate(back) } : null}>
      <Helmet><title>Reading test | The FastTrack Madrasah</title><meta name="robots" content="noindex" /></Helmet>
      <div className="mx-auto max-w-3xl">
        {!phone && (
          <>
            <Link to={back} className="text-sm text-gray-500 hover:text-gray-800">Back</Link>
            <h1 className="mt-1 text-2xl font-semibold text-gray-900">Reading test</h1>
          </>
        )}
        {!ids.length || !milestones.length ? <p className="mt-4 text-sm text-gray-600">Open a reading test from today’s classes or from a student’s page.</p>
          : failed ? <p className="mt-4 text-sm text-gray-600">Could not load the test. <button onClick={load} className="font-medium text-wine-700 underline">Try again</button></p>
            : !data ? <p className="mt-4 text-sm text-gray-500">Loading…</p> : (
              <>
                <div className="mt-3 max-w-sm">
                  <Select value={String(m)} aria-label="Milestone" onChange={(e) => { setEdit(null); set('m', e.target.value); }}>
                    {list.map((x, i) => <option key={x.id} value={String(i)}>{x.label} · {x.when}</option>)}
                  </Select>
                </div>
                {ids.length > 1 && (
                  <section className="mt-4">
                    <p className="text-sm text-gray-600">Choose the student who is reading. Each student gets different lines. The others can play this week’s Letter Match while they wait.</p>
                    <ul className={`${CARD} mt-2 divide-y divide-gray-100`}>
                      {ids.map((id) => {
                        const [text, tone] = status(id);
                        return (
                          <li key={id}>
                            <button type="button" aria-current={student === id ? 'true' : undefined} onClick={() => { setPick(id); setEdit(null); }}
                              className={`flex min-h-[48px] w-full items-center justify-between gap-3 px-4 text-left text-sm ${student === id ? 'bg-wine-50 font-medium' : 'hover:bg-gray-50'}`}>
                              <span className="truncate">{nameOf(id)}</span><span className={`flex-none text-xs ${tone}`}>{text}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}
                {student && (
                  <section className="mt-6">
                    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <h2 className="text-lg font-semibold text-gray-900">{nameOf(student)}</h2>
                      {row?.status === 'open' && <a href={`?${new URLSearchParams({ students: student, m: String(m), text: row.id })}`} target="_blank" rel="noreferrer" className="text-sm text-wine-700 underline">Text only, to share your screen</a>}
                    </div>
                    {marking ? (
                      <>
                        {row.status === 'open' && <p className="mb-3 text-sm text-gray-600">The test is open on {first(nameOf(student))}’s portal. Tap a word only when there is a mistake. If {first(nameOf(student))} corrects it alone, tap the word again to remove the mark.</p>}
                        <Marking key={row.id} row={row} test={testOf(row)} name={nameOf(student)} drafts={drafts} onSent={() => { setEdit(null); load(); }} onClosed={load} />
                      </>
                    ) : other ? (
                      <div className={`${CARD} p-4 text-sm text-gray-700`}>{list[other.milestone_index]?.label} is still open for this student.
                        <button type="button" onClick={() => set('m', String(other.milestone_index))} className={`${BTN} ml-3`}>Go to it</button>
                      </div>
                    ) : (
                      <div className={`${CARD} p-4`}>
                        {row?.status === 'sent' ? <p className="text-sm text-gray-700">Result sent: <b>{row.score} of {row.total}</b> · {passed(row, testOf(row)) ? 'Passed' : 'Below the pass mark'}</p>
                          : <p className="text-sm text-gray-700">{row?.status === 'absent' ? 'Marked absent.' : 'When you start, the lines appear on the student’s portal. Your marks stay private until you send the result.'}</p>}
                        <div className="mt-3 flex flex-wrap gap-2">
                          {!(list[m].exam && row?.status === 'sent' && passed(row, testOf(row))) && <button type="button" disabled={busy} onClick={() => act(() => startTest(student, program, m))} className={row?.status === 'sent' ? BTN : BTN_MAIN}>{row?.status === 'sent' ? 'Test again on new lines' : list[m].exam ? 'Start the exam' : 'Start the test'}</button>}
                          {row?.status === 'sent' && <button type="button" onClick={() => setEdit(row.id)} className={BTN}>Correct the marks</button>}
                          {!row && <button type="button" disabled={busy} onClick={() => act(() => markAbsent(student, program, m))} className={BTN}>Absent</button>}
                        </div>
                      </div>
                    )}
                  </section>
                )}
              </>
            )}
      </div>
    </StaffShell>
  );
}
