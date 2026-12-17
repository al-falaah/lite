import { cloneElement, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '../../services/supabase';
import { isActiveTeacher, isDirector } from './access';

// Enrolled students, active teachers and directors (handover rule 11; teachers added by the owner,
// 2026-12-16; directors 2026-12-17).
// Students are enrolled after payment, so any active enrolment unlocks the page. Logged-out visitors
// sign in and come back; everyone else sees the "enrol to access" screen.
export default function RequireEnrolment({ children }) {
  const location = useLocation();
  const [access, setAccess] = useState('checking'); // checking | login | none | ok
  const [home, setHome] = useState('/student'); // where the explorer's Back goes if it doesn't know the page before

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user) { if (live) setAccess('login'); return; }
        if (await isDirector(session.user)) { if (live) { setHome('/director'); setAccess('ok'); } return; }
        if (await isActiveTeacher(session.user)) { if (live) { setHome('/teacher'); setAccess('ok'); } return; }
        const { data: student } = await supabase.from('students').select('id').eq('email', session.user.email).maybeSingle();
        if (!student) { if (live) setAccess('none'); return; }
        const { count } = await supabase.from('enrollments').select('id', { count: 'exact', head: true })
          .eq('student_id', student.id).eq('status', 'active');
        if (live) setAccess(count > 0 ? 'ok' : 'none');
      } catch {
        if (live) setAccess('none');
      }
    })();
    return () => { live = false; };
  }, []);

  if (access === 'ok') return cloneElement(children, { home });
  if (access === 'login') return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (access === 'checking') {
    return <div className="fixed inset-0 z-40 flex items-center justify-center bg-white text-sm text-gray-500">Loading…</div>;
  }
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-gray-50 font-sans text-gray-900">
      <Helmet><title>Makhārij Explorer</title></Helmet>
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-gray-200 bg-white px-3 sm:px-5">
        <Link to="/" className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100">
          <ArrowLeft className="h-4 w-4" /> Home
        </Link>
        <span className="h-5 w-px bg-gray-200" />
        <p className="text-sm text-gray-500">Tajwīd · <span className="font-medium text-gray-900">Makhārij Explorer</span></p>
      </header>
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-lg border border-gray-200 bg-white p-6">
          <h1 className="text-lg font-semibold">Enrol to access the Makhārij Explorer</h1>
          <p className="mt-2 text-sm leading-6 text-gray-600">
            The Makhārij Explorer is for enrolled students. Apply for a program, and it opens in your student portal once you are enrolled.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link to="/apply" className="rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800">Apply to enrol</Link>
            <Link to="/programs" className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">See the programs</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
