import ChangeClassButton from '../components/schedule/ChangeClassButton';
import { Helmet } from 'react-helmet-async';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, Navigate, useSearchParams, Link } from 'react-router-dom';
import { toast } from 'sonner';
import { MessageCircle, X, Settings } from 'lucide-react';
import { supabase, teachers, teacherAssignments, classSchedules } from '../services/supabase';
import useIsPhone from '../hooks/useIsPhone';
import { TeacherMe, GradeScreen } from '../components/teacher/phone/TeacherMe';
import ChatView from '../components/chat/ChatView';
import { useChatUnread } from '../services/chat';
import { usePullToRefresh, PullIndicator } from '../hooks/usePullToRefresh.jsx';
import StaffShell from '../components/layout/StaffShell';
import TeacherLessons from '../components/teacher/TeacherLessons';
import { Segmented } from '../components/common/Picker';
import { PROGRAMS } from '../config/programs';
import { loadTeacherOverview, loadTeacherRecitations, recordingLabel } from '../services/teacherOverview';
import RecordingReview from '../components/teacher/RecordingReview';
import { fmtDue, isFinished } from '../services/courseItems';
import ClassCalendar, { ClassLinkCard, SubscribeButton } from '../components/schedule/ClassCalendar';
import TeacherHours from '../components/schedule/TeacherHours';
import TeacherClassChanges, { TeacherRequests } from '../components/schedule/TeacherClassChanges';
import { LIVE, useLive } from '../services/live';
import { hasReadingTests, testDue, testLink } from '../services/liveTests';
import SignatureCard from '../components/common/SignaturePad';

// Greet by given name, not by a leading honorific: "Dr Abdulquadri Alaka"
// greets "Abdulquadri". Falls back to the full name.
const HONORIFICS = new Set(['dr', 'dr.', 'sh', 'sh.', 'shaykh', 'sheikh', 'ustadh', 'ustaadh', 'ustadha', 'imam', 'mr', 'mr.', 'mrs', 'mrs.', 'ms', 'ms.', 'prof', 'prof.', 'hafiz', 'qari', 'mufti', 'mawlana', 'maulana']);
function greetingName(fullName) {
  const parts = (fullName || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  const first = parts[0].toLowerCase().replace(/[.,]/g, '');
  if (HONORIFICS.has(first) && parts.length > 1) return parts[1];
  return parts[0];
}

const TABS = ['home', 'students', 'messages', 'recitations', 'lessons', 'calendar', 'leave', 'me'];
const short = (p) => PROGRAMS[p]?.shortName || p;
const fmtTime = (d) => d.toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit', hour12: true });
const fmtDate = (s) => (s ? new Date(s).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const ago = (s) => {
  const d = Math.floor((Date.now() - new Date(s)) / 86400000);
  return d <= 0 ? 'Today' : `${d} d`;
};
/** The reading test for a class in a test week: one link for everyone in that class, on its first row. */
function classTest(c, today) {
  if (!hasReadingTests(c.program) || c.status === 'cancelled') return null;
  const m = testDue(PROGRAMS[c.program].milestones, c.overall_week);
  if (m < 0) return null;
  const group = today.filter((x) => x.program === c.program && +x.start === +c.start && x.status !== 'cancelled' && testDue(PROGRAMS[x.program].milestones, x.overall_week) === m);
  return group[0].id === c.id ? testLink(c.program, m, [...new Set(group.map((x) => x.student_id))]) : null;
}
const initials = (n) => (n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const link = (l) => (l && !/^https?:\/\//.test(l) ? `https://${l}` : l);

const CARD = 'rounded-lg border border-gray-200 bg-white';

// Link to the Makhārij Explorer (teachers and enrolled students; the page checks access itself).
function ExplorerLink({ className = '' }) {
  return (
    <Link to="/student/makharij" state={{ from: '/teacher' }} className={`flex items-center gap-4 ${CARD} p-4 hover:bg-gray-50 ${className}`}>
      <span className="w-10 flex-none text-center font-arabic text-3xl leading-none text-wine-700" aria-hidden="true">ض</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-sm font-medium text-gray-900">Makhārij Explorer <span className="rounded-full bg-wine-700 px-2 py-0.5 text-[11px] font-semibold leading-none text-white">New</span></span>
        <span className="block text-sm text-gray-500">See where each letter comes from, drawn from at-Tajwīd al-Muṣawwar.</span>
      </span>
      <span className="flex-none text-gray-300" aria-hidden="true">›</span>
    </Link>
  );
}
const BTN = 'inline-flex items-center justify-center rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50';
const BTN_PRIMARY = 'inline-flex items-center justify-center rounded-md bg-wine-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-wine-800';
const INPUT = 'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none focus:ring-2 focus:ring-wine-600/20';

export default function TeacherPortal() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'home';
  const phone = useIsPhone();

  const [teacher, setTeacher] = useState(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [shouldRedirect, setShouldRedirect] = useState(false);
  const [loading, setLoading] = useState(false);
  const [assigned, setAssigned] = useState([]);
  const [removed, setRemoved] = useState([]);
  const [overview, setOverview] = useState({ today: [], perAssignment: {}, loaded: false });
  const [recs, setRecs] = useState({ waiting: [], graded: [], loaded: false });

  const [showSettings, setShowSettings] = useState(false);
  const [settingsForm, setSettingsForm] = useState({ full_name: '', phone: '' });
  const [savingProfile, setSavingProfile] = useState(false);

  // Old links used sessionStorage for the tab; the URL holds it now.
  useEffect(() => { try { sessionStorage.removeItem('teacherTab'); } catch { /* ignore */ } }, []);

  const cacheKey = (id, suffix) => `teacher.${id}.${suffix}`;

  const loadRecitations = useCallback(async (teacherId) => {
    try {
      const r = await loadTeacherRecitations(teacherId);
      setRecs({ ...r, loaded: true });
    } catch (e) {
      console.error('Could not load recitations:', e);
      setRecs((s) => ({ ...s, loaded: true }));
    }
  }, []);

  const loadTeacherData = useCallback(async (teacherId, { silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [a, r] = await Promise.all([
        teacherAssignments.getByTeacher(teacherId, 'assigned'),
        teacherAssignments.getByTeacher(teacherId, 'removed'),
      ]);
      const live = (a.data || []).filter((x) => x.student);
      setAssigned(live);
      setRemoved((r.data || []).filter((x) => x.student));
      try {
        sessionStorage.setItem(cacheKey(teacherId, 'assigned'), JSON.stringify(live));
        sessionStorage.setItem(cacheKey(teacherId, 'removed'), JSON.stringify((r.data || []).filter((x) => x.student)));
      } catch { /* quota */ }
      loadRecitations(teacherId);
      const ov = await loadTeacherOverview(live);
      setOverview({ ...ov, loaded: true });
    } catch (err) {
      console.error('Error loading teacher data:', err);
      if (!silent) toast.error('Could not load your students');
      setOverview((s) => ({ ...s, loaded: true }));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [loadRecitations]);

  const { pullDistance, isPulling } = usePullToRefresh(() => {
    if (teacher?.id) { loadTeacherData(teacher.id); toast('Refreshed', { duration: 1500 }); }
  });

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user) { if (mounted) setShouldRedirect(true); return; }
        let { data: record } = await teachers.getByAuthUserId(session.user.id);
        if (!record) {
          const { data: byEmail } = await supabase.from('teachers').select('*').eq('email', session.user.email).maybeSingle();
          record = byEmail;
        }
        if (!record) { if (mounted) setShouldRedirect(true); return; }
        if (!record.is_active) {
          toast.error('Your account is inactive. Please contact the office.');
          await supabase.auth.signOut({ scope: 'local' });
          if (mounted) setShouldRedirect(true);
          return;
        }
        if (!mounted) return;
        setTeacher(record);
        let cached = false;
        try {
          const a = sessionStorage.getItem(cacheKey(record.id, 'assigned'));
          const r = sessionStorage.getItem(cacheKey(record.id, 'removed'));
          if (a) { setAssigned(JSON.parse(a)); cached = true; }
          if (r) setRemoved(JSON.parse(r));
        } catch { /* ignore */ }
        setInitialLoading(false);
        await loadTeacherData(record.id, { silent: cached });
      } catch (error) {
        console.error('Session restore error:', error);
        if (mounted) setShouldRedirect(true);
      } finally {
        if (mounted) setInitialLoading(false);
      }
    })();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (mounted && event === 'SIGNED_OUT') setShouldRedirect(true);
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, [loadTeacherData]);

  // Classes, requests, tests and assignments change live (services/live.js).
  useLive([...LIVE.classes, ...LIVE.tests, ...LIVE.feedback], () => { if (teacher?.id) loadTeacherData(teacher.id, { silent: true }); }, !!teacher?.id);

  // Recitations update live when a student submits.
  useEffect(() => {
    if (!teacher?.id) return undefined;
    const channel = supabase
      .channel(`rec-pending-${teacher.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'recitations', filter: `teacher_id=eq.${teacher.id}` }, () => loadRecitations(teacher.id))
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [teacher?.id, loadRecitations]);

  const handleLogout = async () => {
    try { await supabase.auth.signOut(); } catch (e) { console.error('Logout error:', e); }
    try {
      if (teacher?.id) {
        sessionStorage.removeItem(cacheKey(teacher.id, 'assigned'));
        sessionStorage.removeItem(cacheKey(teacher.id, 'removed'));
      }
    } catch { /* ignore */ }
    navigate('/login', { replace: true });
  };

  const openStudent = (studentId, program, section) =>
    navigate(`/teacher/students/${studentId}${program ? `?program=${encodeURIComponent(program)}` : ''}${section ? `#${section}` : ''}`);
  const setTab = (t) => setParams(t === 'home' ? {} : { tab: t });
  const openChat = (a) => setParams({ tab: 'messages', student: a.student.id });
  const unread = useChatUnread(!!teacher);

  const saveProfile = async (form = settingsForm) => {
    if (!form.full_name.trim()) { toast.error('Full name is required'); return false; }
    setSavingProfile(true);
    try {
      const { error } = await teachers.update(teacher.id, { full_name: form.full_name, phone: form.phone });
      if (error) throw error;
      setTeacher({ ...teacher, ...form });
      toast.success('Profile saved');
      setShowSettings(false);
      return true;
    } catch (e) {
      console.error(e);
      toast.error('Could not save your profile');
      return false;
    } finally {
      setSavingProfile(false);
    }
  };

  // Phone: mark a past class done from Today, with Undo.
  const markDone = async (c) => {
    const { error } = await classSchedules.update(c.id, { status: 'completed', completed_at: new Date().toISOString() });
    if (error) { toast.error('Could not mark it done'); return; }
    loadTeacherData(teacher.id, { silent: true });
    toast.success('Marked done', {
      action: {
        label: 'Undo',
        onClick: async () => {
          await classSchedules.update(c.id, { status: 'scheduled', completed_at: null });
          loadTeacherData(teacher.id, { silent: true });
        },
      },
    });
  };

  // Me is a phone tab; on a wide screen go to Home.
  useEffect(() => { if (!phone && tab === 'me') setParams({}); }, [phone, tab, setParams]);

  if (shouldRedirect) return <Navigate to="/login" replace />;
  // Students badge: students with something to see to, as in Home's "Needs attention" (overdue items,
  // past classes not marked done, no timetable).
  const needAttention = new Set(assigned.filter((a) => {
    const s = overview.perAssignment[a.id];
    return s && (s.overdue.length || s.unmarked || !s.hasTimetable);
  }).map((a) => a.student.id)).size;

  if (initialLoading || !teacher) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-wine-600 border-t-transparent" />
      </div>
    );
  }

  return (
    <StaffShell role="teacher" name={teacher.full_name} onSignOut={handleLogout} badges={{ '/teacher?tab=students': needAttention, '/teacher?tab=messages': unread.count, '/teacher?tab=recitations': recs.waiting.length }}>
      <Helmet><title>Teacher Portal | The FastTrack Madrasah</title></Helmet>
      <PullIndicator pullDistance={pullDistance} isPulling={isPulling} />

      {tab === 'home' && (
        <Home
          teacher={teacher}
          assigned={assigned}
          overview={overview}
          recs={recs}
          onOpenStudent={openStudent}
          onMessage={openChat}
          onTab={setTab}
          phone={phone}
          onMarkDone={markDone}
          onChanged={() => loadTeacherData(teacher.id, { silent: true })}
          onSettings={() => { setSettingsForm({ full_name: teacher.full_name || '', phone: teacher.phone || '' }); setShowSettings(true); }}
        />
      )}
      {tab === 'students' && (
        <Students
          assigned={assigned}
          removed={removed}
          overview={overview}
          recs={recs}
          loading={loading && !assigned.length}
          onOpenStudent={openStudent}
          onMessage={openChat}
          phone={phone}
        />
      )}
      {tab === 'recitations' && <Recitations recs={recs} phone={phone} teacherId={teacher.id} />}
      {tab === 'me' && phone && (
        <TeacherMe
          teacher={teacher}
          programs={[...new Set(assigned.map((a) => a.program).filter(Boolean))]}
          assigned={assigned}
          onTeacher={(v) => setTeacher((t) => ({ ...t, ...v }))}
          onSaveProfile={saveProfile}
          onLogout={handleLogout}
        />
      )}
      {tab === 'lessons' && (
        <>
          <PageTitle title="Lessons" sub="The weeks and items your students see, for the programs you teach." />
          <div className="mt-6">
            <TeacherLessons programs={[...new Set(assigned.map((a) => a.program).filter(Boolean))]} students={assigned} />
          </div>
        </>
      )}
      {tab === 'messages' && (
        <>
          {!phone && <h1 className="mb-4 text-2xl font-semibold tracking-tight">Chat</h1>}
          <ChatView side="teacher" openStudentId={params.get('student')} onRead={unread.refresh} phoneFull
            className={phone ? '-mx-4 -mt-6 !rounded-none !border-0 h-auto' : undefined} />
        </>
      )}
      {tab === 'leave' && (
        <>
          <PageTitle title="Class changes" sub="Requests from your students, moving a class, and your leave." />
          <div className="mt-6"><TeacherClassChanges teacher={teacher} /></div>
        </>
      )}
      {tab === 'calendar' && <TeacherCalendar teacher={teacher} onLink={(l) => setTeacher((t) => ({ ...t, meeting_link: l }))} onTeacher={(v) => setTeacher((t) => ({ ...t, ...v }))} />}

      {showSettings && (
        <Dialog title="Your profile" onClose={() => setShowSettings(false)}
          footer={(
            <>
              <button onClick={() => setShowSettings(false)} className={BTN}>Cancel</button>
              <button onClick={saveProfile} disabled={savingProfile} className={`${BTN_PRIMARY} disabled:opacity-50`}>{savingProfile ? 'Saving…' : 'Save'}</button>
            </>
          )}
        >
          <div className="space-y-4">
            <label className="block text-sm"><span className="mb-1.5 block font-medium">Full name</span>
              <input value={settingsForm.full_name} onChange={(e) => setSettingsForm({ ...settingsForm, full_name: e.target.value })} className={INPUT} />
            </label>
            <label className="block text-sm"><span className="mb-1.5 block font-medium">Phone</span>
              <input type="tel" value={settingsForm.phone} onChange={(e) => setSettingsForm({ ...settingsForm, phone: e.target.value })} className={INPUT} />
            </label>
            <dl className="grid grid-cols-3 gap-y-1.5 rounded-md bg-gray-50 px-3 py-2.5 text-sm">
              <dt className="text-gray-500">Email</dt><dd className="col-span-2 truncate">{teacher.email}</dd>
              <dt className="text-gray-500">Staff ID</dt><dd className="col-span-2">{teacher.staff_id}</dd>
            </dl>
            <div className="border-t border-gray-100 pt-4">
              <span className="block text-sm font-medium">Signature for certificates</span>
              <div className="mt-1"><SignatureCard /></div>
            </div>
          </div>
        </Dialog>
      )}
    </StaffShell>
  );
}

function TeacherCalendar({ teacher, onLink, onTeacher }) {
  return (
    <>
      <PageTitle title="Calendar" sub="Your classes, class link and weekly hours." right={(
        <SubscribeButton />
      )} />
      <div className="mt-6 space-y-5">
        <ClassLinkCard value={teacher.meeting_link} onSaved={onLink} />
        <TeacherHours teacher={teacher} onSaved={onTeacher} />
        <ClassCalendar scope="teacher" />
      </div>
    </>
  );
}

function PageTitle({ title, sub, right }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-gray-500">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

function Home({ teacher, assigned, overview, recs, onOpenStudent, onMessage, onTab, onSettings, phone, onMarkDone, onChanged }) {
  const movable = (c, mins) => c.status === 'scheduled' && mins > 0 && (c.class_type === 'main' || c.class_type === 'short');
  const now = new Date();
  const name = greetingName(teacher.full_name);
  const byStudent = Object.fromEntries(assigned.map((a) => [a.student.id, a]));
  const nextIdx = overview.today.findIndex((c) => c.start > new Date(now - 60 * 60000) && !isFinished(c));

  const attention = useMemo(() => {
    const out = [];
    assigned.forEach((a) => {
      const s = overview.perAssignment[a.id];
      if (!s) return;
      if (s.overdue.length) {
        out.push({
          key: `o${a.id}`, level: 2, a,
          text: <><b className="font-medium">{a.student.full_name}</b> has {s.overdue.length} overdue item{s.overdue.length === 1 ? '' : 's'} <span className="text-gray-500">({s.overdue.slice(0, 2).map((x) => x.item.title).join(', ')}{s.overdue.length > 2 ? ', …' : ''})</span></>,
          action: 'View', onClick: () => onOpenStudent(a.student.id, a.program, 'lessons-and-tasks'),
        });
      }
      if (s.unmarked) {
        out.push({
          key: `u${a.id}`, level: 1, a,
          text: <><b className="font-medium">{a.student.full_name}</b>: {s.unmarked} past class{s.unmarked === 1 ? '' : 'es'} not marked done</>,
          action: 'Open', onClick: () => onOpenStudent(a.student.id, a.program),
        });
      }
      if (!s.hasTimetable) {
        out.push({
          key: `n${a.id}`, level: 1, a,
          text: <><b className="font-medium">{a.student.full_name}</b> has no class timetable set up</>,
          action: 'Chat', onClick: () => onMessage(a),
        });
      }
    });
    return out.sort((x, y) => y.level - x.level);
  }, [assigned, overview, onOpenStudent, onMessage]);

  if (phone) {
    const CAP = 'px-4 pb-1.5 pt-5 text-[11px] font-semibold uppercase tracking-wider text-gray-500';
    return (
      <div className="-mx-4 -mt-2">
        <div className="px-4">
          <p className="text-sm text-gray-500">Assalāmu ʿalaykum</p>
          <h1 className="text-2xl font-semibold leading-tight tracking-tight">{name || teacher.full_name}</h1>
          <p className="mt-1 text-sm text-gray-500">{now.toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'short' })} · {overview.today.length} class{overview.today.length === 1 ? '' : 'es'} · {assigned.length} student{assigned.length === 1 ? '' : 's'}</p>
        </div>
        <div className="px-4 pt-4"><ExplorerLink /></div>
        <div className="px-4 pt-4 empty:hidden"><TeacherRequests teacher={teacher} /></div>
        <p className={CAP}>Classes today</p>
        <ul className="divide-y divide-gray-200 border-y border-gray-200 bg-white">
          {!overview.loaded ? <li className="px-4 py-3 text-sm text-gray-500">Loading…</li>
            : overview.today.length === 0 ? <li className="px-4 py-3 text-sm text-gray-500">No classes today.</li>
              : overview.today.map((c, i) => {
                const mins = Math.round((c.start - now) / 60000);
                const a = byStudent[c.student_id];
                const finished = isFinished(c);
                const test = classTest(c, overview.today);
                return (
                  <li key={c.id} className="flex items-center gap-3 px-4 py-3">
                    <span className={`w-[4.5rem] flex-none text-[15px] font-semibold tabular-nums ${finished ? 'text-gray-400' : ''}`}>{fmtTime(c.start)}</span>
                    <button onClick={() => onOpenStudent(c.student_id, a?.program || c.program)} className="min-w-0 flex-1 text-left">
                      <span className={`block truncate text-[15px] ${finished ? 'text-gray-500' : ''}`}>{c.student?.full_name || 'Student'}</span>
                      <span className="block truncate text-xs text-gray-500">
                        {short(c.program)} · Week {c.overall_week} · {c.class_type === 'main' ? 'Main' : 'Short'}
                        {!finished && mins > 0 && mins <= 60 ? ` · in ${mins} min` : ''}
                      </span>
                    </button>
                    {test && <Link to={test} className="flex-none rounded-lg border border-wine-300 px-3 py-1.5 text-sm font-medium text-wine-700">Test</Link>}
                    {c.status === 'cancelled' ? <span className="text-xs text-red-700">Cancelled</span>
                      : c.status === 'completed' ? <span className="text-xs text-gray-500">Done</span>
                        : i === nextIdx && c.meeting_link && mins > -60 ? (
                          <a href={link(c.meeting_link)} target="_blank" rel="noreferrer" className="rounded-lg bg-wine-700 px-3 py-1.5 text-sm font-semibold text-white">Start</a>
                        ) : mins < 0 ? (
                          <button onClick={() => onMarkDone(c)} className="text-sm font-medium text-wine-700">Mark done</button>
                        ) : null}
                    {movable(c, mins) && !(i === nextIdx && c.meeting_link && mins > -60) && (
                      <ChangeClassButton mode="move" studentId={c.student_id} program={c.program} scheduleId={c.id} label="Move" icon={false}
                        className="text-sm font-medium text-wine-700" onDone={onChanged} />
                    )}
                  </li>
                );
              })}
        </ul>
        <p className={CAP}>Needs attention</p>
        <ul className="divide-y divide-gray-200 border-y border-gray-200 bg-white">
          {!overview.loaded ? <li className="px-4 py-3 text-sm text-gray-500">Loading…</li>
            : attention.length === 0 ? <li className="px-4 py-3 text-sm text-gray-500">Nothing needs attention.</li>
              : attention.slice(0, 8).map((x) => (
                <li key={x.key}>
                  <button onClick={x.onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm active:bg-gray-50">
                    <span className={`h-2 w-2 flex-none rounded-full ${x.level === 2 ? 'bg-red-500' : 'bg-amber-500'}`} />
                    <span className="min-w-0 flex-1">{x.text}</span>
                    <span className="flex-none text-gray-300">›</span>
                  </button>
                </li>
              ))}
        </ul>
      </div>
    );
  }

  return (
    <>
      <PageTitle
        title={name ? `Assalāmu ʿalaykum, ${name}` : 'Assalāmu ʿalaykum'}
        sub={`${now.toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long' })} · ${overview.today.length} class${overview.today.length === 1 ? '' : 'es'} today · ${assigned.length} student${assigned.length === 1 ? '' : 's'}`}
        right={<button onClick={onSettings} className={BTN}><Settings className="mr-1.5 h-3.5 w-3.5" />Profile</button>}
      />

      <ExplorerLink className="mt-6" />
      <TeacherRequests teacher={teacher} className="mt-5" />

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <section className={`${CARD} lg:col-span-2`}>
          <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3.5">
            <h2 className="font-medium">Today</h2>
            <button onClick={() => onTab('students')} className="text-sm font-medium text-wine-700 hover:text-wine-800">All students</button>
          </div>
          {!overview.loaded ? (
            <p className="px-5 py-6 text-sm text-gray-500">Loading…</p>
          ) : overview.today.length === 0 ? (
            <p className="px-5 py-6 text-sm text-gray-500">No classes today.</p>
          ) : (
            <ul className="divide-y divide-gray-100 text-sm">
              {overview.today.map((c, i) => {
                const mins = Math.round((c.start - now) / 60000);
                const a = byStudent[c.student_id];
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                    <span className="w-16 font-medium tabular-nums">{fmtTime(c.start)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{c.student?.full_name || 'Student'}</div>
                      <div className="text-xs text-gray-500">{short(c.program)} · Week {c.overall_week} · {c.class_type === 'main' ? 'Main class' : 'Short class'}</div>
                    </div>
                    {c.status === 'cancelled' ? (
                      <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">Cancelled</span>
                    ) : c.status === 'completed' ? (
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">Done</span>
                    ) : mins > 0 && mins <= 60 ? (
                      <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-800">In {mins} min</span>
                    ) : mins <= 0 && mins > -60 ? (
                      <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-800">Now</span>
                    ) : null}
                    {classTest(c, overview.today) && <Link to={classTest(c, overview.today)} className={BTN}>Reading test</Link>}
                    {movable(c, mins) && (
                      <ChangeClassButton mode="move" studentId={c.student_id} program={c.program} scheduleId={c.id} label="Move" className={BTN} onDone={onChanged} />
                    )}
                    {i === nextIdx && c.meeting_link ? (
                      <a href={link(c.meeting_link)} target="_blank" rel="noreferrer" className={BTN_PRIMARY}>Start class</a>
                    ) : (
                      <button onClick={() => onOpenStudent(c.student_id, a?.program || c.program)} className={BTN}>Open</button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className={`${CARD} p-5`}>
          <h2 className="font-medium">To grade</h2>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{recs.waiting.length}</p>
          <p className="text-sm text-gray-500">recitation{recs.waiting.length === 1 ? '' : 's'} waiting</p>
          {recs.waiting.length > 0 && (
            <ul className="mt-4 space-y-2 text-sm">
              {recs.waiting.slice(0, 4).map((r) => {
                const days = Math.floor((Date.now() - new Date(r.submitted_at)) / 86400000);
                return (
                  <li key={r.id}>
                    <button onClick={() => onOpenStudent(r.student_id, r.program_id)} className="flex w-full justify-between gap-3 text-left hover:text-wine-700">
                      <span className="truncate">{r.student?.full_name} · {recordingLabel(r)}</span>
                      <span className={days >= 4 ? 'text-red-700' : 'text-gray-500'}>{ago(r.submitted_at)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <button onClick={() => onTab('recitations')} className="mt-4 w-full rounded-md border border-gray-300 py-2 text-sm font-medium hover:bg-gray-50">Grade recitations</button>
        </section>
      </div>

      <section className={`${CARD} mt-5`}>
        <div className="border-b border-gray-100 px-5 py-3.5"><h2 className="font-medium">Needs attention</h2></div>
        {!overview.loaded ? (
          <p className="px-5 py-6 text-sm text-gray-500">Loading…</p>
        ) : attention.length === 0 ? (
          <p className="px-5 py-6 text-sm text-gray-500">Nothing needs attention.</p>
        ) : (
          <ul className="divide-y divide-gray-100 text-sm">
            {attention.slice(0, 8).map((x) => (
              <li key={x.key} className="flex items-center gap-3 px-5 py-3">
                <span className={`h-2 w-2 flex-none rounded-full ${x.level === 2 ? 'bg-red-500' : 'bg-amber-500'}`} />
                <span className="min-w-0 flex-1">{x.text}</span>
                <button onClick={x.onClick} className="font-medium text-wine-700 hover:text-wine-800">{x.action}</button>
              </li>
            ))}
          </ul>
        )}
      </section>

    </>
  );
}

function Students({ assigned, removed, overview, recs, loading, onOpenStudent, onMessage, phone }) {
  const [view, setView] = useState('assigned');
  const [program, setProgram] = useState('all');
  const [q, setQ] = useState('');
  const programs = [...new Set(assigned.map((a) => a.program).filter(Boolean))];
  const waitingBy = new Set(recs.waiting.map((r) => r.student_id));
  const list = (view === 'assigned' ? assigned : removed)
    .filter((a) => program === 'all' || a.program === program)
    .filter((a) => !q.trim() || a.student.full_name?.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (a.student.full_name || '').localeCompare(b.student.full_name || ''));

  if (phone) {
    return (
      <div className="-mx-4 -mt-2">
        <div className="px-4"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students" className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-[15px] focus:border-wine-600 focus:outline-none" /></div>
        {programs.length > 1 && (
          <div className="mx-4 mt-3 flex rounded-lg bg-gray-100 p-0.5 text-sm" role="radiogroup" aria-label="Program">
            {[['all', `All ${assigned.length}`], ...programs.map((p) => [p, short(p)])].map(([v, l]) => (
              <button key={v} type="button" role="radio" aria-checked={program === v} onClick={() => setProgram(v)}
                className={`flex-1 rounded-md py-1.5 ${program === v ? 'bg-white font-semibold shadow-sm' : 'text-gray-600'}`}>{l}</button>
            ))}
          </div>
        )}
        {view === 'removed' && <p className="px-4 pt-4 text-[11px] font-semibold uppercase tracking-wider text-gray-500">Removed</p>}
        {loading ? <p className="px-4 py-6 text-sm text-gray-500">Loading students…</p> : (
          <ul className="mt-3 divide-y divide-gray-200 border-y border-gray-200 bg-white">
            {list.length === 0 && <li className="px-4 py-6 text-center text-sm text-gray-500">{view === 'assigned' ? 'No students match.' : 'No removed students.'}</li>}
            {list.map((a) => {
              const s = overview.perAssignment[a.id];
              const flag = view !== 'assigned' ? null
                : s?.overdue.length ? <span className="text-xs font-medium text-red-700">{s.overdue.length} overdue</span>
                  : s?.unmarked ? <span className="text-xs font-medium text-amber-700">{s.unmarked} not marked</span>
                    : s && !s.hasTimetable ? <span className="text-xs font-medium text-amber-700">No timetable</span>
                      : waitingBy.has(a.student.id) ? <span className="text-xs font-medium text-wine-700">Grade</span>
                        : null;
              return (
                <li key={a.id}>
                  <button onClick={() => onOpenStudent(a.student.id, a.program)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-gray-50">
                    <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-wine-50 text-xs font-semibold text-wine-700">{initials(a.student.full_name)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px]">{a.student.full_name}</span>
                      <span className="block truncate text-xs text-gray-500">
                        {short(a.program)}
                        {view === 'assigned' ? <>{s?.week ? ` · Week ${s.week} of ${s.totalWeeks}` : ''} · {s?.next ? nextLabel(s.next) : <span className="text-amber-700">No timetable</span>}</> : ` · removed ${fmtDate(a.removed_at)}`}
                      </span>
                    </span>
                    {flag || <span className="flex-none text-gray-300">›</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <button onClick={() => setView(view === 'assigned' ? 'removed' : 'assigned')} className="px-4 pt-4 text-sm text-gray-500">
          {view === 'assigned' ? `Removed students (${removed.length}) ›` : '‹ Back to assigned students'}
        </button>
      </div>
    );
  }

  return (
    <>
      <PageTitle
        title="Students"
        sub={`${assigned.length} student${assigned.length === 1 ? '' : 's'}${programs.length > 1 ? ` across ${programs.length} programs` : ''}`}
        right={<Segmented size="sm" value={view} onChange={setView} ariaLabel="Assigned or removed" options={[{ value: 'assigned', label: `Assigned (${assigned.length})` }, { value: 'removed', label: `Removed (${removed.length})` }]} />}
      />
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" className="w-full max-w-xs rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-wine-600 focus:outline-none" />
        {programs.length > 1 && (
          <Segmented size="sm" value={program} onChange={setProgram} ariaLabel="Program" options={[{ value: 'all', label: 'All' }, ...programs.map((p) => ({ value: p, label: short(p) }))]} />
        )}
      </div>

      {loading ? (
        <p className="mt-6 text-sm text-gray-500">Loading students…</p>
      ) : list.length === 0 ? (
        <div className={`${CARD} mt-4 px-5 py-10 text-center text-sm text-gray-500`}>
          {view === 'assigned' ? 'No students match.' : 'No removed students.'}
        </div>
      ) : (
        <div className={`${CARD} mt-4 overflow-x-auto`}>
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs font-medium text-gray-500">
              <tr>
                <th className="px-5 py-2.5">Student</th>
                <th className="px-3">Program</th>
                {view === 'assigned' ? (
                  <>
                    <th className="px-3">Week</th>
                    <th className="px-3">This week</th>
                    <th className="px-3">Overdue</th>
                    <th className="px-3">Next class</th>
                  </>
                ) : <th className="px-3">Removed</th>}
                <th className="px-5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {list.map((a) => {
                const s = overview.perAssignment[a.id];
                return (
                  <tr key={a.id} onClick={() => onOpenStudent(a.student.id, a.program)} className="cursor-pointer hover:bg-gray-50">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-wine-50 text-xs font-semibold text-wine-700">{initials(a.student.full_name)}</span>
                        <div className="min-w-0">
                          <div className="truncate font-medium">{a.student.full_name}</div>
                          {waitingBy.has(a.student.id) && <div className="text-xs font-medium text-wine-700">Recitation to grade</div>}
                          {/* Same as Home's "Needs attention" and the Students badge. */}
                          {s?.unmarked > 0 && <div className="text-xs font-medium text-amber-700">{s.unmarked} past class{s.unmarked === 1 ? '' : 'es'} not marked done</div>}
                          {s && !s.hasTimetable && <div className="text-xs font-medium text-amber-700">No timetable set up</div>}
                        </div>
                      </div>
                    </td>
                    <td className="px-3">{short(a.program)}</td>
                    {view === 'assigned' ? (
                      <>
                        <td className="px-3 tabular-nums">{s?.week ? `${s.week} of ${s.totalWeeks}` : <span className="text-gray-400">–</span>}</td>
                        <td className="px-3">
                          {s?.weekTotal && s.progressKnown ? (
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 w-20 rounded-full bg-gray-200"><div className="h-1.5 rounded-full bg-wine-700" style={{ width: `${(s.weekDone / s.weekTotal) * 100}%` }} /></div>
                              <span className="text-xs text-gray-500 tabular-nums">{s.weekDone}/{s.weekTotal}</span>
                            </div>
                          ) : <span className="text-gray-400">–</span>}
                        </td>
                        <td className="px-3">
                          {s?.overdue.length ? (
                            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.overdue.length > 1 ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>{s.overdue.length}</span>
                          ) : <span className="text-gray-400">–</span>}
                        </td>
                        <td className="px-3 text-gray-600">{s?.next ? nextLabel(s.next) : <span className={s && !s.hasTimetable ? 'font-medium text-amber-700' : 'text-gray-400'}>{s && !s.hasTimetable ? 'No timetable' : '–'}</span>}</td>
                      </>
                    ) : <td className="px-3 text-gray-600">{fmtDate(a.removed_at)}</td>}
                    <td className="px-5 text-right">
                      <button
                        onClick={(e) => { e.stopPropagation(); onMessage(a); }}
                        className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                        aria-label={`Chat with ${a.student.full_name}`}
                        title="Chat"
                      >
                        <MessageCircle className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-gray-500">Open a student for their timetable, recitations and tests.</p>
    </>
  );
}

function nextLabel(s) {
  const d = s.start;
  const today = new Date();
  const same = d.toDateString() === today.toDateString();
  const tomorrow = new Date(today.getTime() + 86400000).toDateString() === d.toDateString();
  const day = same ? 'Today' : tomorrow ? 'Tomorrow' : fmtDue(d);
  return `${day} ${fmtTime(d)}`;
}

const GRADE = { excellent: 'Excellent', good: 'Good', fair: 'Fair', needs_improvement: 'Needs work' };
const gradeText = (r) => (r.kind === 'oral' ? `${Math.round(r.percentage)}%` : GRADE[r.grade] || 'Graded');

function Recitations({ recs, phone, teacherId }) {
  const [grading, setGrading] = useState(null);
  if (phone) {
    const CAP = 'px-4 pb-1.5 pt-5 text-[11px] font-semibold uppercase tracking-wider text-gray-500';
    const waiting = [...recs.waiting].sort((a, b) => new Date(a.submitted_at) - new Date(b.submitted_at));
    const PRow = ({ r, right, onClick }) => (
      <li>
        <button onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-gray-50">
          <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-wine-50 text-xs font-semibold text-wine-700">{initials(r.student?.full_name)}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px]">{r.student?.full_name || 'Student'}</span>
            <span className="block truncate text-xs text-gray-500">{short(r.program_id)} · {recordingLabel(r)}</span>
          </span>
          {right}
        </button>
      </li>
    );
    return (
      <div className="-mx-4 -mt-6">
        <p className={CAP}>Waiting · {waiting.length}</p>
        <ul className="divide-y divide-gray-200 border-y border-gray-200 bg-white">
          {!recs.loaded ? <li className="px-4 py-3 text-sm text-gray-500">Loading…</li>
            : waiting.length === 0 ? <li className="px-4 py-3 text-sm text-gray-500">Nothing to grade.</li>
              : waiting.map((r) => {
                const days = Math.floor((Date.now() - new Date(r.submitted_at)) / 86400000);
                return <PRow key={r.id} r={r} onClick={() => setGrading(r)} right={<span className={`flex-none text-xs ${days >= 4 ? 'font-medium text-red-700' : 'text-gray-500'}`}>{days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days`}</span>} />;
              })}
        </ul>
        <p className={CAP}>Recently graded</p>
        <ul className="divide-y divide-gray-200 border-y border-gray-200 bg-white">
          {recs.graded.length === 0 ? <li className="px-4 py-3 text-sm text-gray-500">None yet.</li>
            : recs.graded.map((r) => <PRow key={r.id} r={r} onClick={() => setGrading(r)} right={<span className="flex-none text-xs text-gray-500">{gradeText(r)}</span>} />)}
        </ul>
        {grading && <GradeScreen rec={grading} waiting={waiting} teacherId={teacherId} onOpen={setGrading} onBack={() => setGrading(null)} />}
      </div>
    );
  }
  const Row = ({ r, right }) => (
    <li>
      <button onClick={() => setGrading(r)} className="flex w-full items-center gap-4 px-5 py-3 text-left hover:bg-gray-50">
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{r.student?.full_name || 'Student'}</div>
          <div className="truncate text-xs text-gray-500">{short(r.program_id)} · {recordingLabel(r)}</div>
        </div>
        {right}
      </button>
    </li>
  );
  return (
    <>
      <PageTitle title="Recitations" sub="Recordings from weekly tasks and recitation tests. Open one to listen and grade." />
      <section className={`${CARD} mt-6`}>
        <h2 className="border-b border-gray-100 px-5 py-3.5 font-medium">Waiting ({recs.waiting.length})</h2>
        {!recs.loaded ? <p className="px-5 py-6 text-sm text-gray-500">Loading…</p>
          : recs.waiting.length === 0 ? <p className="px-5 py-6 text-sm text-gray-500">Nothing to grade.</p>
            : (
              <ul className="divide-y divide-gray-100 text-sm">
                {recs.waiting.map((r) => (
                  <Row key={r.id} r={r} right={<span className="text-xs text-gray-500">Sent {fmtDate(r.submitted_at)}</span>} />
                ))}
              </ul>
            )}
      </section>
      <section className={`${CARD} mt-5`}>
        <h2 className="border-b border-gray-100 px-5 py-3.5 font-medium">Recently graded</h2>
        {recs.graded.length === 0 ? <p className="px-5 py-6 text-sm text-gray-500">None yet.</p> : (
          <ul className="divide-y divide-gray-100 text-sm">
            {recs.graded.map((r) => (
              <Row key={r.id} r={r} right={<span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">{gradeText(r)}</span>} />
            ))}
          </ul>
        )}
      </section>
      {grading && (
        <Dialog title={grading.student?.full_name || 'Student'} sub={`${short(grading.program_id)} · ${recordingLabel(grading)}`} onClose={() => setGrading(null)}
          footer={<button onClick={() => setGrading(null)} className={BTN}>Close</button>}>
          <RecordingReview recId={grading.id} kind={grading.kind} teacherId={teacherId} showTitle={false} />
        </Dialog>
      )}
    </>
  );
}

function Dialog({ title, sub, onClose, footer, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-gray-900/40 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-xl bg-white shadow-xl sm:max-w-lg sm:rounded-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div className="min-w-0"><h2 className="font-semibold">{title}</h2>{sub && <p className="truncate text-sm text-gray-500">{sub}</p>}</div>
          <button onClick={onClose} aria-label="Close" className="-mr-1.5 rounded p-1.5 text-gray-400 hover:text-gray-700"><X className="h-5 w-5" /></button>
        </div>
        <div className="px-5 py-5">{children}</div>
        <div className="flex justify-end gap-2 border-t border-gray-100 bg-gray-50 px-5 py-3">{footer}</div>
      </div>
    </div>
  );
}
