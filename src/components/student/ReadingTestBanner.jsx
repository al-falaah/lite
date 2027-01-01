import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { myOpenTest } from '../../services/liveTests';
import { useLive } from '../../services/live';

/** Shown across the portal while the teacher has a reading test open for this student. */
export default function ReadingTestBanner() {
  const [test, setTest] = useState(null);
  const load = useCallback(() => { myOpenTest().then((t) => setTest(t || null)).catch(() => {}); }, []);
  useEffect(load, [load]);
  useLive(['live_tests'], load);
  if (!test) return null;
  return (
    <div role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-wine-200 bg-wine-50 px-4 py-3">
      <p className="text-sm text-gray-900"><b className="font-semibold">Your {test.exam ? 'final reading exam' : 'reading test'} is open.</b>{test.exam ? '' : ` Milestone ${test.milestone + 1} · ${test.title}`}</p>
      <Link to="/student/reading-test" className="inline-flex min-h-[40px] items-center rounded-md bg-wine-700 px-4 text-sm font-medium text-white hover:bg-wine-800">Open the {test.exam ? 'exam' : 'test'}</Link>
    </div>
  );
}
