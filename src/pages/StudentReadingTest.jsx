import { useCallback, useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import TestText from '../features/readingTest/TestText';
import { rowsOf } from '../features/readingTest/score';
import { myOpenTest } from '../services/liveTests';
import { useLive } from '../services/live';

// The student's side of a live reading test: only the text. The teacher listens and marks.
export default function StudentReadingTest() {
  const { user, loading: signingIn } = useAuth();
  const [test, setTest] = useState(undefined); // undefined while loading, null when none is open
  const [failed, setFailed] = useState(false);
  const had = useRef(false);
  const load = useCallback(async () => {
    try {
      const t = await myOpenTest();
      if (t) had.current = true;
      setTest(t || null);
      setFailed(false);
    } catch (e) { console.error('Could not load the test:', e); setFailed(true); }
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(load, 10000); // in case a live update is missed
    return () => clearInterval(id);
  }, [load]);
  useLive(['live_tests', 'test_attempts'], load);

  if (!signingIn && !user) return <Navigate to="/login" replace />;
  return (
    <div className="min-h-screen bg-gray-50">
      <Helmet><title>Reading test | The FastTrack Madrasah</title><meta name="robots" content="noindex" /></Helmet>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <h1 className="text-base font-semibold text-gray-900">{!test ? 'Reading test' : test.exam ? test.title : `Milestone ${test.milestone + 1} · ${test.title}`}</h1>
          <Link to="/student?tab=assessment" className="text-sm text-wine-700 underline">{test ? 'Leave' : 'My tests'}</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl p-4">
        {test ? (
          <>
            <p className="text-sm text-gray-600">Read each line to your teacher. Take your time. If you make a mistake, go back and correct it.</p>
            {test.sections.map((s) => (
              <section key={s.id} className="mt-4 rounded-lg border border-gray-200 bg-white p-4">
                <h2 className="text-sm font-semibold text-gray-900">{s.title}</h2>
                {s.note && <p className="text-xs text-gray-500">{s.note}</p>}
                {rowsOf(s).length ? <div className="mt-2"><TestText section={s} /></div> : <p className="mt-2 text-sm text-gray-500">Your teacher will choose a sūrah from Weeks 37 to 39.</p>}
              </section>
            ))}
          </>
        ) : (
          <div className="rounded-lg border border-gray-200 bg-white p-6 text-center text-sm text-gray-700">
            {failed ? <>Could not load the test. <button onClick={load} className="font-medium text-wine-700 underline">Try again</button></>
              : test === undefined ? 'Loading…'
                : had.current ? 'Your teacher has closed the test. Your result appears under My tests once it is sent.'
                  : 'No test is open. Your teacher opens it in class, and it appears here.'}
          </div>
        )}
      </main>
    </div>
  );
}
