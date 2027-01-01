import { Helmet } from 'react-helmet-async';
import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, Link, Navigate } from 'react-router-dom';
import { supabase, supabaseUrl, authHeaders } from '../services/supabase';
import ChatView from '../components/chat/ChatView';
import { useChatUnread } from '../services/chat';
import { SubscribeButton } from '../components/schedule/ClassCalendar';
import ClassTimesModal from '../components/schedule/ClassTimesModal';
import { toast } from 'sonner';
import { usePullToRefresh, PullIndicator } from '../hooks/usePullToRefresh.jsx';
import {
  Clock, Video, CheckCircle, BookOpen,
  User, LogOut, ExternalLink, CreditCard,
  DollarSign, AlertCircle, GraduationCap, X, UserCheck, Mail, Send, Settings, Gamepad2,
  Home, CalendarDays, BookMarked, ClipboardCheck, ArrowRight, ChevronDown, Mic, Gift, MessageCircle, ScrollText, CalendarX
} from 'lucide-react';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import { EmptyState, Spinner } from '../components/common/DataStates';
import AdabGuide from '../components/common/AdabGuide';
import ErrorBoundary from '../components/common/ErrorBoundary';
import StudentLessons from '../components/student/StudentLessons';
import StudentAssessment from '../components/student/StudentAssessment';
import useCourseItems from '../hooks/useCourseItems';
import { classDatesByWeek, dueSoon, isFinished } from '../services/courseItems';
import StudentReferrals from '../components/student/StudentReferrals';
import { isAdult } from '../services/referrals';
import * as M from '../design/mashq';
import ChangeClassButton from '../components/schedule/ChangeClassButton';
import StudentHome from '../components/student/StudentHome';
import PhoneClasses from '../components/student/phone/PhoneClasses';
import StudentClassChanges from '../components/student/StudentClassChanges';
import useTimeAwayBadge from '../hooks/useTimeAwayBadge';
import PhoneScreen from '../components/student/phone/PhoneScreen';
import { MeList, SettingsPage, ProgramsPage, CertificatesPage, InstallPage } from '../components/student/phone/PhoneMe';
import useKeyboardOpen from '../hooks/useKeyboardOpen';
import Brand from '../components/common/Brand';
import { RequestProgramModal, RequestList } from '../components/student/ProgramRequests';
import { openRequests } from '../utils/programRequests';
import { Sheet, SpecLabel } from '../components/student/mashq/Sheet';
import {
  CONTEXT_STRIP,
  CONTEXT_STRIP_LABEL,
  CONTEXT_STRIP_TEXT,
  CONTEXT_PROGRAM_PILL,
  CONTEXT_PROGRAM_PILL_ACTIVE,
  HEADING_LG_DARK,
  TEXT_MUTED_DARK,
  TABLE_HEADER_CELL,
  TABLE_BODY_CELL,
  TABLE_ROW,
} from '../design/lms';
import {
  PROGRAMS,
  PROGRAM_IDS,
  getProgramName as getConfigProgramName
} from '../config/programs';
import { timeAwayReady } from '../services/timeAway';
import { LIVE, useLive } from '../services/live';
import { hasReadingTests } from '../services/liveTests';
import ReadingTestBanner from '../components/student/ReadingTestBanner';

// Get milestones from centralized config
const TAJWEED_MILESTONES = PROGRAMS[PROGRAM_IDS.TAJWEED].milestones;
const EAIS_MILESTONES = PROGRAMS[PROGRAM_IDS.ESSENTIALS].milestones;

// Helper to compute program context info for the context strip
const getProgramContextInfo = (enrollment, schedules) => {
  if (!enrollment) return null;

  const isTajweed = enrollment.program === PROGRAM_IDS.TAJWEED;
  const programConfig = PROGRAMS[enrollment.program];
  const totalYears = programConfig?.duration.years || (isTajweed ? 1 : 2);
  const totalWeeks = programConfig?.duration.weeks || (isTajweed ? 24 : 104);

  // Find the active week by checking schedules for this program
  const programSchedules = schedules.filter(s => s.program === enrollment.program);
  if (programSchedules.length === 0) {
    return {
      programName: getConfigProgramName(enrollment.program),
      currentWeek: 1,
      totalWeeks,
      milestoneName: TAJWEED_MILESTONES[0]?.name || 'Getting Started',
    };
  }

  // week_number is within the academic year; milestones span overall weeks
  // (EASI: 1–104 across 2 years), so convert to the overall week.
  const weeksPerYear = Math.ceil(totalWeeks / totalYears);
  let currentWeek = 1;
  for (const schedule of programSchedules) {
    if (!isFinished(schedule)) {
      currentWeek = ((schedule.academic_year || 1) - 1) * weeksPerYear + schedule.week_number;
      break;
    }
  }

  const milestone = getCurrentMilestone(currentWeek, isTajweed);

  return {
    programName: getConfigProgramName(enrollment.program),
    currentWeek,
    totalWeeks,
    milestoneName: milestone?.name || 'In Progress',
  };
};

// Calculate current milestone based on week number
const getCurrentMilestone = (currentWeek, isTajweed) => {
  const milestones = isTajweed ? TAJWEED_MILESTONES : EAIS_MILESTONES;

  // Find milestone that contains the current week
  const milestone = milestones.find(
    m => currentWeek >= m.weekStart && currentWeek <= m.weekEnd
  );

  if (!milestone) {
    // If week is beyond last milestone, return last milestone as "completed"
    return {
      ...milestones[milestones.length - 1],
      isCompleted: true,
      weeksInMilestone: 0,
      weeksCompleted: 0,
      milestoneProgress: 100
    };
  }

  // Calculate progress within this milestone
  const weeksInMilestone = milestone.weekEnd - milestone.weekStart + 1;
  const weeksCompleted = currentWeek - milestone.weekStart;
  const milestoneProgress = Math.round((weeksCompleted / weeksInMilestone) * 100);

  return {
    ...milestone,
    weeksInMilestone,
    weeksCompleted,
    milestoneProgress,
    isCompleted: false
  };
};

const StudentPortal = () => {
  const navigate = useNavigate();
  const [loadError, setLoadError] = useState(false); // data-load failure → in-world error sheet
  const [student, setStudent] = useState(null);
  const [enrollments, setEnrollments] = useState([]);
  const [schedules, setSchedules] = useState([]);
  // Best milestone-test % per program (auth-user keyed). Feeds the blended
  // "mastery" the hero glyph shows — graded standing, not just attendance.
  const [testMasteryByProgram, setTestMasteryByProgram] = useState({});
  const [milestonesDone, setMilestonesDone] = useState(null); // `${program}:${milestone}` completed
  const [certificates, setCertificates] = useState([]);
  const [processingPayment, setProcessingPayment] = useState(null);
  const [assignedTeachers, setAssignedTeachers] = useState({});

  // Tab state
  const [activeTab, setActiveTab] = useState(() => {
    // Restore the last tab only on a genuine in-session revisit — a reload or a
    // back/forward navigation. A fresh entry (logging in and landing on
    // /student) always starts on Home, never a tab left over from before.
    try {
      // Links from chat emails open the chat; the oral test links back to Tests.
      const asked = new URLSearchParams(window.location.search).get('tab');
      if (asked === 'messages' || asked === 'assessment') return asked;
      const navType = performance.getEntriesByType?.('navigation')?.[0]?.type;
      const isRevisit = navType === 'reload' || navType === 'back_forward';
      if (!isRevisit) return 'home';
      let saved = sessionStorage.getItem('studentTab');
      // Retired tab names (practice, results, progress) now open Assessment.
      if (saved === 'practice' || saved === 'results' || saved === 'progress') saved = 'assessment';
      if (saved && ['home', 'classes', 'messages', 'lessons', 'assessment', 'referrals'].includes(saved)) return saved;
    } catch { /* ignore */ }
    return 'home';
  });
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const chatUnread = useChatUnread(!!student);
  const accountMenuRef = useRef(null);
  // True while a lesson chapter is open in the reader — the portal hides its
  // chrome (nav, tab bars, context strip) for an immersive course-player view.
  const [readerOpen, setReaderOpen] = useState(false);
  // Bumped by Home's "Continue learning" — tells StudentLessons to open the
  // student's resume point. The Lessons tab itself is browse-first.
  const [resumeSignal, setResumeSignal] = useState(0);

  // Multi-enrollment program scoping: track the active program for Classes/Lessons/Results tabs
  const [activeProgram, setActiveProgram] = useState(null); // Set on mount to first active enrollment


  // Settings modal state
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showClassTimes, setShowClassTimes] = useState(false);
  const [programRequests, setProgramRequests] = useState([]);
  const [showRequest, setShowRequest] = useState(false);
  const [showAdab, setShowAdab] = useState(false);
  // Phone: a full-screen page opened from Me (settings, programs, …)
  const [phonePage, setPhonePage] = useState(null);
  const [chatThreadOpen, setChatThreadOpen] = useState(false);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsFormData, setSettingsFormData] = useState({
    full_name: '',
    phone: '',
  });

  // Session loading
  const [initialLoading, setInitialLoading] = useState(true);
  const [shouldRedirect, setShouldRedirect] = useState(false);

  // Pull-to-refresh: reload student data
  const { pullDistance, isPulling } = usePullToRefresh(() => {
    if (student?.id) {
      loadStudentData(student.id);
      toast('Refreshed', { duration: 1500 });
    }
  });

  // Persist active tab to sessionStorage on change
  useEffect(() => {
    try { sessionStorage.setItem('studentTab', activeTab); } catch { /* ignore */ }
  }, [activeTab]);

  // Close the account menu on outside click or Escape
  useEffect(() => {
    if (!accountMenuOpen) return;
    const onDown = (e) => { if (accountMenuRef.current && !accountMenuRef.current.contains(e.target)) setAccountMenuOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setAccountMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [accountMenuOpen]);

  useEffect(() => {
    const restoreSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user) {
          setShouldRedirect(true);
          return;
        }

        const role = session.user.user_metadata?.role;
        if (role !== 'student') {
          setShouldRedirect(true);
          return;
        }

        // Look up student by email
        const { data: studentData } = await supabase
          .from('students')
          .select('*')
          .eq('email', session.user.email)
          .single();

        if (!studentData) {
          toast.error('Student record not found');
          setShouldRedirect(true);
          return;
        }

        setStudent(studentData);
        await loadStudentData(studentData.id);
      } catch (error) {
        console.error('Session restore error:', error);
        setShouldRedirect(true);
      } finally {
        setInitialLoading(false);
      }
    };

    restoreSession();
  }, []);

  const loadProgramRequests = async (studentId) => {
    const { data } = await supabase
      .from('applications')
      .select('id, program, status, submitted_at, created_at, reviewed_at, rejection_reason')
      .eq('student_id', studentId)
      .order('created_at', { ascending: false });
    setProgramRequests(data || []);
  };

  // keepProgram: a live update reloads without switching the program the student is looking at.
  // Classes, requests, tests and certificates change live (services/live.js).
  useLive([...LIVE.classes, ...LIVE.tests, 'enrollments'], () => { if (student?.id) loadStudentData(student.id, { keepProgram: true }); }, !!student?.id);

  const loadStudentData = async (studentId, { keepProgram = false } = {}) => {
    console.log('Loading student data for ID:', studentId);
    setLoadError(false);
    try {
      // Load enrollments (only active ones)
      const { data: enrollmentsData, error: enrollmentsError } = await supabase
        .from('enrollments')
        .select('*')
        .eq('student_id', studentId)
        .eq('status', 'active') // Only show active enrollments
        .order('created_at', { ascending: false });

      if (enrollmentsError) {
        console.error('Enrollments error:', enrollmentsError);
        throw enrollmentsError;
      }
      console.log('Enrollments loaded:', enrollmentsData?.length || 0);
      setEnrollments(enrollmentsData || []);
      loadProgramRequests(studentId);

      // Set activeProgram to the first enrollment's program (for multi-enrollment scoping)
      if (!keepProgram && enrollmentsData?.length > 0) {
        setActiveProgram(enrollmentsData[0].program);
      }

      // Get the programs for active enrollments
      const activePrograms = (enrollmentsData || []).map(e => e.program);

      // Load schedules only for active enrollments
      // Only show schedules if student has active enrollment in that program
      let schedulesData = [];
      if (activePrograms.length > 0) {
        await timeAwayReady(); // leave and absences move classes (services/timeAway.js)
        const { data, error: schedulesError } = await supabase
          .from('class_schedules')
          .select('*')
          .eq('student_id', studentId)
          .in('program', activePrograms)
          .order('academic_year', { ascending: true })
          .order('week_number', { ascending: true });

        if (schedulesError) {
          console.error('Schedules error:', schedulesError);
        } else {
          schedulesData = data || [];
        }
      }

      setSchedules(schedulesData);

      // Certificates (for the Home snapshot + strip). Keyed by auth user id,
      // same as the Assessment tab's per-program query.
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          // Issue any certificate now due (all lesson items done, tests passed).
          await Promise.all(activePrograms.map((p) => supabase.rpc('claim_certificate', { p_program: p })));
          const { data: certs } = await supabase
            .from('certificates')
            .select('id, program_id, verification_code, weighted_total, created_at')
            .eq('student_id', user.id);
          setCertificates(certs || []);
        }
      } catch (e) {
        console.error('Certificates fetch failed (non-fatal):', e);
      }

      // Milestone test standing per program — the best % per milestone, averaged
      // over the milestones actually attempted. Drives the blended mastery the
      // hero glyph shows, so "mastery" reflects graded work, not only attendance.
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user && activePrograms.length) {
          const { data: attempts } = await supabase
            .from('test_attempts')
            .select('program_id, milestone_index, percentage, type, status')
            .eq('student_id', user.id)
            .in('program_id', activePrograms)
            .eq('type', 'milestone');
          const bestByKey = {}; // `${program}:${milestone}` -> best %
          (attempts || []).forEach(a => {
            if (a.percentage == null) return;
            const k = `${a.program_id}:${a.milestone_index}`;
            if (!(k in bestByKey) || a.percentage > bestByKey[k]) bestByKey[k] = a.percentage;
          });
          const sums = {}; // program -> { total, n }
          Object.entries(bestByKey).forEach(([k, pct]) => {
            const program = k.split(':')[0];
            (sums[program] ||= { total: 0, n: 0 });
            sums[program].total += pct;
            sums[program].n += 1;
          });
          const map = {};
          Object.entries(sums).forEach(([program, { total, n }]) => {
            map[program] = n ? { pct: Math.round(total / n), count: n } : null;
          });
          setTestMasteryByProgram(map);
          setMilestonesDone(new Set((attempts || []).filter((a) => a.status === 'completed').map((a) => `${a.program_id}:${a.milestone_index}`)));
        } else {
          setTestMasteryByProgram({});
        }
      } catch (e) {
        console.error('Test standing fetch failed (non-fatal):', e);
      }

      // Load assigned teachers
      const { data: teacherAssignments, error: teacherError } = await supabase
        .from('teacher_student_assignments')
        .select(`
          program,
          teacher:teachers(id, full_name, staff_id, email)
        `)
        .eq('student_id', studentId)
        .eq('status', 'assigned');

      if (teacherError) {
        console.error('Teacher assignments error:', teacherError);
      } else {
        // Group by program
        const teachersByProgram = {};
        (teacherAssignments || []).forEach(assignment => {
          if (assignment.program && assignment.teacher) {
            teachersByProgram[assignment.program] = assignment.teacher;
          }
        });
        setAssignedTeachers(teachersByProgram);
      }
    } catch (error) {
      console.error('Error loading student data:', error);
      setLoadError(true);
    }
  };

  const handleBillingPortal = async () => {
    setProcessingPayment(true);
    try {
      const response = await fetch(
        `${supabaseUrl}/functions/v1/create-billing-portal`,
        {
          method: 'POST',
          headers: await authHeaders(),
          body: JSON.stringify({}),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Failed to access billing portal');
      }

      // Open Stripe Billing Portal in new tab
      window.open(result.url, '_blank', 'noopener,noreferrer');
    } catch (error) {
      console.error('Billing portal error:', error);
      toast.error(error.message || 'Failed to access billing portal');
    } finally {
      setProcessingPayment(false);
    }
  };

  const isEnrolledInAllPrograms = () => {
    const availablePrograms = Object.values(PROGRAM_IDS);
    const enrolledPrograms = enrollments.map(e => e.program);
    return availablePrograms.every(program => enrolledPrograms.includes(program));
  };


  const handleOpenSettings = () => {
    setSettingsFormData({
      full_name: student.full_name || '',
      phone: student.phone || '',
    });
    if (isDesktop) setShowSettingsModal(true);
    else setPhonePage('settings');
  };

  const handleUpdateProfile = async () => {
    if (!settingsFormData.full_name.trim()) {
      toast.error('Full name is required');
      return;
    }

    setSettingsLoading(true);
    try {
      const { error } = await supabase
        .from('students')
        .update({
          full_name: settingsFormData.full_name,
          phone: settingsFormData.phone,
        })
        .eq('id', student.id);

      if (error) {
        toast.error('Failed to update profile');
        console.error(error);
        setSettingsLoading(false);
        return;
      }

      // Update local state
      const updatedStudent = {
        ...student,
        full_name: settingsFormData.full_name,
        phone: settingsFormData.phone,
      };
      setStudent(updatedStudent);

      toast.success('Profile updated');
      setShowSettingsModal(false);
      setPhonePage(null);
      setSettingsLoading(false);
    } catch (err) {
      console.error('Error updating profile:', err);
      toast.error('An error occurred');
      setSettingsLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      setStudent(null);
      setEnrollments([]);
      setSchedules([]);
      setTestMasteryByProgram({});
      setCertificates([]);
      navigate('/login', { replace: true });
    }
  };

  // Use centralized config functions
  const getProgramName = (program) => getConfigProgramName(program);

  // Compute active week for a given enrollment (reused across tabs)
  const getActiveWeekForEnrollment = (enrollment) => {
    const programSchedules = schedules.filter(s => s.program === enrollment.program);
    const isTajweed = enrollment.program === PROGRAM_IDS.TAJWEED;
    const programConfig = PROGRAMS[enrollment.program];
    const totalYears = programConfig?.duration.years || (isTajweed ? 1 : 2);
    const totalWeeks = programConfig?.duration.weeks || (isTajweed ? 24 : 104);
    const weeksPerYear = Math.ceil(totalWeeks / totalYears);

    if (programSchedules.length === 0) return { year: 1, week: 1, weeksPerYear, totalWeeks, totalYears, programSchedules };

    const weekMap = {};
    programSchedules.forEach(schedule => {
      const key = `${schedule.academic_year}-${schedule.week_number}`;
      if (!weekMap[key]) weekMap[key] = [];
      weekMap[key].push(schedule);
    });

    for (let year = 1; year <= totalYears; year++) {
      for (let weekNum = 1; weekNum <= weeksPerYear; weekNum++) {
        const weekClasses = weekMap[`${year}-${weekNum}`];
        if (!weekClasses || weekClasses.length === 0) {
          return { year, week: weekNum, weeksPerYear, totalWeeks, totalYears, programSchedules };
        }
        if (!weekClasses.every(isFinished)) {
          return { year, week: weekNum, weeksPerYear, totalWeeks, totalYears, programSchedules };
        }
      }
    }

    return { year: totalYears, week: weeksPerYear, weeksPerYear, totalWeeks, totalYears, programSchedules };
  };

  // "Due this week" on Home, for the program Home shows.
  const homeProgram = useMemo(() => {
    const active = enrollments.filter(e => e.status === 'active');
    return (active.find(e => e.program === activeProgram) || active[0])?.program || null;
  }, [enrollments, activeProgram]);
  const homeCourse = useCourseItems(homeProgram, { studentId: student?.id });
  const homeDue = useMemo(
    () => dueSoon(homeCourse.items, homeCourse.progress, classDatesByWeek(schedules, homeProgram)),
    [homeCourse.items, homeCourse.progress, schedules, homeProgram]
  );

  // Redirect to login if not authenticated
  // Teacher-marked class progress per program — same calculation the Classes
  // tab cards use, so the reader footer and Classes tab always agree.
  // (Hook — must stay above the early returns below.)
  const classProgressByProgram = useMemo(() => {
    const map = {};
    enrollments.filter(e => e.status === 'active').forEach(enrollment => {
      const programSchedules = schedules.filter(s => s.program === enrollment.program);
      const programConfig = PROGRAMS[enrollment.program];
      const isTajweed = enrollment.program === PROGRAM_IDS.TAJWEED;
      const totalWeeks = programConfig?.duration.weeks || (isTajweed ? 24 : 104);
      const completed = programSchedules.filter(s => s.status === 'completed').length;
      const total = totalWeeks * 2;
      map[enrollment.program] = { completed, total, pct: total ? Math.round((completed / total) * 100) : 0 };
    });
    return map;
  }, [enrollments, schedules]);

  // Blended "mastery" per program — what the hero glyph actually claims.
  // Where the student has sat milestone tests, mastery weights graded work and
  // attendance equally; before any test is taken it falls back to attendance so
  // early-weeks students aren't pinned at 0. Attendance alone lives (honestly
  // labelled) in the strip; the glyph shows this blended standing.
  const masteryByProgram = useMemo(() => {
    const map = {};
    Object.entries(classProgressByProgram).forEach(([program, attend]) => {
      const test = testMasteryByProgram[program];
      const pct = test && test.count
        ? Math.round(0.5 * attend.pct + 0.5 * test.pct)
        : attend.pct;
      map[program] = { pct, hasTest: !!(test && test.count) };
    });
    return map;
  }, [classProgressByProgram, testMasteryByProgram]);

  // Desktop (sidebar) vs phone (top bar + bottom tabs). The account menu is
  // rendered in only one place so its click-outside ref stays correct.
  const [isDesktop, setIsDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const on = () => setIsDesktop(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const keyboardOpen = useKeyboardOpen();
  const absenceNews = useTimeAwayBadge(student ? 'student' : null);

  // Phone has a Me tab and keeps Refer under it; desktop has neither change.
  useEffect(() => {
    if (isDesktop && activeTab === 'me') setActiveTab('home');
    if (isDesktop) setPhonePage(null);
    if (!isDesktop && activeTab === 'referrals') { setActiveTab('me'); setPhonePage('referrals'); }
    if (!isDesktop && activeTab === 'absences') { setActiveTab('me'); setPhonePage('absences'); }
  }, [isDesktop, activeTab]);

  if (shouldRedirect) {
    return <Navigate to="/login" replace />;
  }

  if (initialLoading || !student) {
    return (
      <div className={`${M.MASHQ_ROOT} min-h-screen flex items-center justify-center`}>
        <div className="text-center">
          <img src="/favicon-wine.svg" alt="The FastTrack Madrasah" className="h-11 w-11 mx-auto mb-4" />
          <Spinner className="mx-auto" />
          <p className="mt-3 text-xs text-[var(--mq-ink-faint)]">Loading…</p>
        </div>
      </div>
    );
  }

  // Immersive course-player: while a chapter is open on the Lessons tab, the
  // reader's own top bar is the only chrome (DeepLearning.AI-style).
  const immersive = readerOpen && activeTab === 'lessons';

  const activeEnrollments = enrollments.filter((e) => e.status === 'active');
  // Assessment badge: milestone tests that are open (their last week reached) and not yet taken.
  const testsDue = milestonesDone ? activeEnrollments.reduce((n, e) => {
    const week = getProgramContextInfo(e, schedules)?.currentWeek || 0;
    return n + (PROGRAMS[e.program]?.milestones || []).filter((m, i) => week >= m.weekEnd && !milestonesDone.has(`${e.program}:${i}`)).length;
  }, 0) : 0;

  const TABS = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'classes', label: 'Classes', icon: CalendarDays },
    { id: 'absences', label: 'Class changes', icon: CalendarX, badge: absenceNews },
    { id: 'messages', label: 'Chat', icon: MessageCircle, badge: chatUnread.count },
    { id: 'lessons', label: 'Lessons', icon: BookMarked },
    { id: 'assessment', label: 'Assessment', icon: ClipboardCheck, badge: testsDue },
    // Referral program: hidden until the student turns 18.
    ...(isAdult(student?.date_of_birth) ? [{ id: 'referrals', label: 'Refer', icon: Gift }] : []),
  ];

  // Phone: five tabs. Tests live inside Lessons; Refer, settings and the
  // rest live under Me.
  const PHONE_TABS = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'classes', label: 'Classes', icon: CalendarDays },
    { id: 'lessons', label: 'Lessons', icon: BookMarked, also: ['assessment'], badge: testsDue },
    { id: 'messages', label: 'Chat', icon: MessageCircle, badge: chatUnread.count },
    { id: 'me', label: 'Me', icon: User, also: ['referrals', 'absences'], badge: absenceNews },
  ];
  const phoneTab = PHONE_TABS.find((t) => t.id === activeTab || t.also?.includes(activeTab)) || PHONE_TABS[0];
  const showTabBar = !isDesktop && !immersive && !keyboardOpen && !phonePage && !chatThreadOpen;
  const homeEnrollment = activeEnrollments.find((e) => e.program === activeProgram) || activeEnrollments[0];

  return (
    <div className={`${M.MASHQ_ROOT} min-h-screen`}>
      {/* Student portal. Layout: sidebar on desktop, top bar + bottom tabs on phones. */}
      <Helmet><title>Student Portal | The FastTrack Madrasah</title></Helmet>
      <PullIndicator pullDistance={pullDistance} isPulling={isPulling} />

      {(() => {
        const initials = (student?.full_name || 'S').split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase();
        const accountMenu = (up) => (
          <div className="relative" ref={accountMenuRef}>
            <button
              onClick={() => setAccountMenuOpen(o => !o)}
              className={up
                ? 'w-full flex items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-[var(--mq-paper-tint)] transition-colors mashq-focus'
                : 'flex items-center rounded-full mashq-focus'}
              aria-haspopup="menu"
              aria-expanded={accountMenuOpen}
              aria-label="Account menu"
            >
              <span className="h-8 w-8 flex-none rounded-full bg-wine-50 text-[var(--mq-accent)] text-xs font-semibold flex items-center justify-center">{initials}</span>
              {up && (
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-sm font-medium text-[var(--mq-ink)]">{student?.full_name || 'Student'}</span>
                  {student?.student_id && <span className="block text-xs text-[var(--mq-ink-faint)]">ID {student.student_id}</span>}
                </span>
              )}
              {up && <ChevronDown className={`h-4 w-4 text-[var(--mq-ink-faint)] transition-transform ${accountMenuOpen ? '' : 'rotate-180'}`} />}
            </button>
            {accountMenuOpen && (
              <div role="menu" className={`absolute ${up ? 'bottom-full left-0 mb-2 w-full' : 'right-0 mt-2 w-56'} rounded-lg border border-[var(--mq-rule)] bg-white shadow-lg py-1 z-50`}>
                {!up && (
                  <div className="px-3 py-2 border-b border-[var(--mq-rule-soft)]">
                    <p className="text-sm font-medium text-[var(--mq-ink)] truncate">{student?.full_name || 'Student'}</p>
                    {student?.student_id && <p className="text-xs text-[var(--mq-ink-faint)]">ID {student.student_id}</p>}
                  </div>
                )}
                <button role="menuitem" onClick={() => { setAccountMenuOpen(false); handleOpenSettings(); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[var(--mq-ink)] hover:bg-[var(--mq-paper-tint)] mashq-focus">
                  <Settings className="h-4 w-4 text-[var(--mq-ink-faint)]" /> Settings
                </button>
                <button role="menuitem" onClick={() => { setAccountMenuOpen(false); setShowClassTimes(true); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[var(--mq-ink)] hover:bg-[var(--mq-paper-tint)] mashq-focus">
                  <Clock className="h-4 w-4 text-[var(--mq-ink-faint)]" /> Class times
                </button>
                <a role="menuitem" href="https://wa.me/message" target="_blank" rel="noopener noreferrer" onClick={() => setAccountMenuOpen(false)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[var(--mq-ink)] hover:bg-[var(--mq-paper-tint)] mashq-focus">
                  <Mail className="h-4 w-4 text-[var(--mq-ink-faint)]" /> Help
                </a>
                <div className="border-t border-[var(--mq-rule-soft)] mt-1 pt-1">
                  <button role="menuitem" onClick={() => { setAccountMenuOpen(false); handleLogout(); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[var(--mq-bad)] hover:bg-red-50 mashq-focus">
                    <LogOut className="h-4 w-4" /> Log out
                  </button>
                </div>
              </div>
            )}
          </div>
        );
        if (immersive) return null;
        return isDesktop ? (
          /* Desktop sidebar */
          <aside className="fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-[var(--mq-rule)] bg-white">
            <Link to="/" className="block px-5 py-5 mashq-focus" aria-label="The FastTrack Madrasah, home">
              <Brand />
              <span className="mt-1.5 block pl-10 text-xs text-[var(--mq-ink-faint)]">Student portal</span>
            </Link>
            <nav className="flex-1 space-y-0.5 overflow-y-auto px-3" aria-label="Sections">
              {TABS.map((tab) => {
                const on = activeTab === tab.id;
                return (
                  <button key={tab.id} onClick={() => setActiveTab(tab.id)} aria-current={on ? 'page' : undefined}
                    className={`w-full ${on ? M.NAV_ITEM_ACTIVE : M.NAV_ITEM}`}>
                    <tab.icon className={`h-5 w-5 ${on ? 'text-[var(--mq-accent)]' : 'text-[var(--mq-ink-ghost)]'}`} strokeWidth={1.8} />
                    <span className="flex-1 text-left">{tab.label}</span>
                    {tab.badge > 0 && <span className="rounded-full bg-[var(--mq-accent)] px-1.5 text-[11px] font-semibold text-white">{tab.badge}</span>}
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-[var(--mq-rule)] p-3">
              <button onClick={() => setShowAdab(true)} className="mb-1 flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-[var(--mq-ink-soft)] hover:bg-[var(--mq-paper-tint)] hover:text-[var(--mq-ink)] mashq-focus">
                <ScrollText className="h-4 w-4" /> Ādāb al-Ṭālib
              </button>
              {accountMenu(true)}
            </div>
          </aside>
        ) : (
          /* Phone top bar: the screen's name; Ādāb on Home */
          <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-[var(--mq-rule)] bg-white px-4"
            style={{ paddingTop: 'env(safe-area-inset-top, 0px)', height: 'calc(3.5rem + env(safe-area-inset-top, 0px))' }}>
            <h1 className="text-[17px] font-semibold text-[var(--mq-ink)]">{phoneTab.label}</h1>
            {phoneTab.id === 'home' && (
              <button onClick={() => setShowAdab(true)} aria-label="Ādāb al-Ṭālib: student etiquette" title="Ādāb al-Ṭālib" className="-mr-2 rounded-md p-2 text-[var(--mq-accent)] hover:bg-[var(--mq-paper-tint)] mashq-focus">
                <ScrollText className="h-5 w-5" />
              </button>
            )}
          </header>
        );
      })()}

      <div className={!immersive && isDesktop ? 'pl-64' : ''}>
      {/* Program switcher — only when enrolled in more than one program */}
      {!immersive && isDesktop && enrollments.length > 1 && (
        <div className="border-b border-[var(--mq-rule)] bg-white">
          <div className={`${M.CONTAINER} py-2.5 flex items-center gap-3 overflow-x-auto`}>
            <span className="flex-shrink-0 text-sm text-[var(--mq-ink-faint)]">Program</span>
            <div className="flex gap-1.5">
              {enrollments.map(enrollment => (
                <button
                  key={enrollment.id}
                  onClick={() => setActiveProgram(enrollment.program)}
                  className={
                    'px-3 py-1.5 rounded-md text-sm font-medium transition-colors mashq-focus ' +
                    (activeProgram === enrollment.program
                      ? 'bg-[var(--mq-paper-tint)] text-[var(--mq-ink)]'
                      : 'text-[var(--mq-ink-soft)] hover:bg-[var(--mq-paper-tint)] hover:text-[var(--mq-ink)]')
                  }
                >
                  {getConfigProgramName(enrollment.program)}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className={`${M.CONTAINER} py-6 sm:py-8 pb-28 md:pb-12`}>
        {loadError ? (
          /* A sheet that failed to load — kept in-world (pink hairline, a real
             retry), and distinct from the genuine "No active programs" empty
             state so a flaky connection never looks like an empty account. */
          <Sheet className="text-center py-14 border-red-200">
            <div className="mx-auto mb-4 h-14 w-14 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center">
              <span className="font-['Amiri',serif] text-2xl text-[var(--mq-pink)] leading-none pb-0.5">؟</span>
            </div>
            <h2 className="font-sans font-semibold text-[var(--mq-ink)] text-lg">This sheet didn’t load</h2>
            <p className="mt-1.5 text-sm text-[var(--mq-ink-soft)] max-w-sm mx-auto">
              Something interrupted the connection. Your work is safe — try loading it again.
            </p>
            <button
              onClick={() => { if (student?.id) loadStudentData(student.id); }}
              className={`${M.BTN_SECONDARY} mt-5`}
            >
              Retry
            </button>
          </Sheet>
        ) : (
        <div className="space-y-6">
          {activeTab !== 'lessons' && enrollments.some((e) => hasReadingTests(e.program)) && <ReadingTestBanner />}
          {/* === HOME TAB === */}
          <div className={activeTab !== 'home' ? 'hidden' : ''}>

            {enrollments.length === 0 ? (
              /* Enrol prompt when no programs yet — a blank sheet awaiting the first stroke */
              <Sheet className="mb-6 text-center py-12">
                <div className="mx-auto mb-4 h-16 w-16 rounded-lg bg-[var(--mq-paper-sunk)] border border-[var(--mq-rule)] flex items-center justify-center">
                  <span className="font-['Amiri',serif] text-3xl text-[var(--mq-rule-strong)] leading-none pb-1">ا</span>
                </div>
                <h2 className="font-sans font-semibold text-[var(--mq-ink)] text-lg">No active programs yet</h2>
                <p className="mt-1.5 text-sm text-[var(--mq-ink-soft)] max-w-sm mx-auto">
                  Once you're enrolled, your classes, lessons, and progress take their place on the sheet.
                </p>
                {openRequests(programRequests, []).length > 0 && (
                  <div className="mx-auto mt-6 max-w-md text-left">
                    <RequestList requests={openRequests(programRequests, [])} email={student?.email} />
                  </div>
                )}
                <button onClick={() => setShowRequest(true)} className={`${M.BTN_PRIMARY} mt-5`}>
                  Ask for a program
                </button>
              </Sheet>
            ) : (() => {
              const active = enrollments.filter(e => e.status === 'active');
              const enrollment = active.find(e => e.program === activeProgram) || active[0];
              const contextInfo = enrollment ? getProgramContextInfo(enrollment, schedules) : null;
              return (
                <div className="mb-6">
                  <StudentHome
                    firstName={student?.full_name?.split(' ')[0]}
                    studentId={student?.id}
                    enrollment={enrollment}
                    contextInfo={contextInfo}
                    schedules={schedules}
                    mastery={enrollment ? masteryByProgram[enrollment.program] : null}
                    attendance={enrollment ? classProgressByProgram[enrollment.program] : null}
                    dueItems={homeDue}
                    onOpenItem={(id) => {
                      try { localStorage.setItem(`lessonResume:${homeProgram}`, id); } catch { /* ignore */ }
                      setActiveProgram(homeProgram);
                      setActiveTab('lessons');
                      setResumeSignal(n => n + 1);
                    }}
                    onContinue={enrollment && contextInfo ? () => { setActiveTab('lessons'); setResumeSignal(n => n + 1); } : null}
                    onOpenClasses={() => setActiveTab('classes')}
                    compact={!isDesktop}
                    onSwitch={enrollments.length > 1 ? () => setPhonePage('programs') : undefined}
                  />
                </div>
              );
            })()}

            {/* Certificates — shown only once earned; sealed leaves of the sheet */}
            {isDesktop && certificates.length > 0 && (
              <Sheet className="mb-6">
                <div className="flex items-baseline justify-between mb-4">
                  <SpecLabel>Certificates earned</SpecLabel>
                  <button onClick={() => setActiveTab('assessment')} className="text-xs text-[var(--mq-accent)] hover:text-[var(--mq-accent-deep)] mashq-focus">
                    View all →
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {certificates.map(c => (
                    <div key={c.id} className="flex items-center gap-3 rounded-lg border border-wine-200 bg-wine-50/60 px-4 py-3">
                      <span className="flex-shrink-0 h-9 w-9 rounded-full bg-wine-50 flex items-center justify-center">
                        <GraduationCap className="h-4.5 w-4.5 text-[var(--mq-accent)]" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--mq-ink)] truncate">
                          {getConfigProgramName(c.program_id) || c.program_id}
                        </p>
                        <p className="text-xs text-[var(--mq-ink-faint)]">
                          {c.weighted_total != null ? `${Number(c.weighted_total).toFixed(1)}% · ` : ''}{c.verification_code}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </Sheet>
            )}

            {/* Install app — a marginal note on the sheet (phone: under Me) */}
            {isDesktop && <Sheet>
              <div className="flex items-baseline justify-between mb-3">
                <div>
                  <h2 className="font-sans font-semibold text-[var(--mq-ink)]">Get the mobile app</h2>
                  <p className="text-sm text-[var(--mq-ink-soft)] mt-0.5">Runs like a native app — add it to your home screen in seconds.</p>
                </div>
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg border border-[var(--mq-rule)] bg-[var(--mq-paper-sunk)] px-3.5 py-3">
                  <dt className={M.SPEC_LABEL}>iPhone</dt>
                  <dd className="text-[var(--mq-ink)] mt-1.5">Safari → <span className="text-[var(--mq-ink-soft)]">Share</span> → <strong className="font-semibold">Add to Home Screen</strong></dd>
                </div>
                <div className="rounded-lg border border-[var(--mq-rule)] bg-[var(--mq-paper-sunk)] px-3.5 py-3">
                  <dt className={M.SPEC_LABEL}>Android</dt>
                  <dd className="text-[var(--mq-ink)] mt-1.5">Chrome → <span className="text-[var(--mq-ink-soft)]">⋮ menu</span> → <strong className="font-semibold">Install app</strong></dd>
                </div>
              </dl>
            </Sheet>}
          </div>

          {/* === CLASSES TAB === */}
          <div className={activeTab !== 'classes' ? 'hidden' : ''}>
            {!isDesktop ? (
              homeEnrollment ? (
                <>
                  <PhoneClasses
                    studentId={student?.id}
                    schedules={schedules}
                    program={homeEnrollment.program}
                    summary={(() => { const c = getProgramContextInfo(homeEnrollment, schedules); return c ? `${c.programName} · Week ${c.currentWeek} of ${c.totalWeeks}` : null; })()}
                  />
                </>
              ) : (
                <p className="py-10 text-center text-sm text-[var(--mq-ink-faint)]">Your classes appear here once you are enrolled.</p>
              )
            ) : (<>
            <div className="flex items-baseline justify-between mb-5">
              <div>
                <SpecLabel>Timetable</SpecLabel>
                <h1 className="mt-1 text-xl sm:text-2xl font-semibold text-[var(--mq-ink)] tracking-[-0.01em]">Your classes</h1>
              </div>
              {!isEnrolledInAllPrograms() && student && (
                <button
                  onClick={() => setShowRequest(true)}
                  className="text-sm font-medium text-[var(--mq-accent)] hover:text-[var(--mq-accent-deep)] transition-colors mashq-focus"
                >
                  Ask for another program
                </button>
              )}
            </div>

            <RequestList requests={openRequests(programRequests, enrollments.map((e) => e.program))} email={student?.email} />

            <div className="space-y-5">
            {enrollments.length === 0 && (
              <EmptyState
                icon={CalendarDays}
                title="No classes yet"
                description="Your class schedule will appear here once you're enrolled in a program."
              />
            )}
            {enrollments.filter(e => enrollments.length === 1 || e.program === activeProgram).map((enrollment) => {
              const programSchedules = schedules.filter(s => s.program === enrollment.program);
              const programName = getProgramName(enrollment.program);
              const isTajweed = enrollment.program === PROGRAM_IDS.TAJWEED;
              const programConfig = PROGRAMS[enrollment.program];

              // Inactive enrolment — disabled card
              if (enrollment.status !== 'active') {
                return (
                  <div key={enrollment.id} className={`${M.SHEET} overflow-hidden`}>
                    <div className={M.SHEET_HEADER}>
                      <h2 className="text-base font-semibold text-[var(--mq-ink)]">{programName}</h2>
                      <p className="text-sm text-red-700 mt-0.5">
                        Enrollment {enrollment.status}
                      </p>
                    </div>
                    <div className="px-5 py-5 text-sm text-[var(--mq-ink-soft)]">
                      {enrollment.status === 'withdrawn'
                        ? 'Your enrollment has been withdrawn. Please contact admin for assistance.'
                        : enrollment.status === 'completed'
                        ? 'Congratulations! You have completed this program.'
                        : 'Your enrollment is not active. Please contact admin for assistance.'}
                    </div>
                  </div>
                );
              }

              // No schedule yet
              if (programSchedules.length === 0) {
                return (
                  <div key={enrollment.id} className={`${M.SHEET} overflow-hidden`}>
                    <div className={M.SHEET_HEADER}>
                      <h2 className="text-base font-semibold text-[var(--mq-ink)]">{programName}</h2>
                    </div>
                    <EmptyState
                      icon={CalendarDays}
                      title="Schedule coming soon"
                      description="Your class schedule will appear here once it's been created."
                    />
                  </div>
                );
              }

              // Active with schedule — render full card
              const totalYears = programConfig?.duration.years || (isTajweed ? 1 : 2);
              const totalWeeks = programConfig?.duration.weeks || (isTajweed ? 24 : 104);
              const weeksPerYear = Math.ceil(totalWeeks / totalYears);

              const getCurrentActiveWeekAndYear = () => {
                const weekMap = {};
                programSchedules.forEach(s => {
                  const key = `${s.academic_year}-${s.week_number}`;
                  if (!weekMap[key]) weekMap[key] = [];
                  weekMap[key].push(s);
                });
                for (let year = 1; year <= totalYears; year++) {
                  for (let weekNum = 1; weekNum <= weeksPerYear; weekNum++) {
                    const weekClasses = weekMap[`${year}-${weekNum}`];
                    if (!weekClasses || weekClasses.length === 0) return { year, week: weekNum };
                    if (!weekClasses.every(isFinished)) return { year, week: weekNum };
                  }
                }
                return { year: totalYears, week: weeksPerYear };
              };

              const currentActive = getCurrentActiveWeekAndYear();
              const completedWeeks = (currentActive.year - 1) * weeksPerYear + currentActive.week - 1;
              const progressPercent = Math.round((completedWeeks / totalWeeks) * 100);
              const currentWeekClasses = programSchedules.filter(
                s => s.academic_year === currentActive.year && s.week_number === currentActive.week
              );
              const mainClass = currentWeekClasses.find(c => c.class_type === 'main');
              const shortClass = currentWeekClasses.find(c => c.class_type === 'short');
              const currentWeekNumber = (currentActive.year - 1) * weeksPerYear + currentActive.week;
              const currentMilestone = getCurrentMilestone(currentWeekNumber, isTajweed);
              const milestones = programConfig?.milestones || (isTajweed ? TAJWEED_MILESTONES : EAIS_MILESTONES);
              const totalMilestones = milestones.length;
              const completedClasses = programSchedules.filter(s => s.status === 'completed').length;
              const totalClasses = totalWeeks * 2;
              const completionPercent = totalClasses > 0 ? Math.round((completedClasses / totalClasses) * 100) : 0;

              return (
                <div key={enrollment.id} className={`${M.SHEET} overflow-hidden`}>
                  {/* Card header */}
                  <div className="px-5 py-4 border-b border-[var(--mq-rule-soft)] flex items-baseline justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-[var(--mq-ink)]">{programName}</h2>
                      <p className="text-xs text-[var(--mq-ink-faint)] mt-0.5">
                        Week {currentWeekNumber} of {totalWeeks} · {progressPercent}% complete
                      </p>
                    </div>
                  </div>

                  {/* Milestone */}
                  <div className="px-5 py-5">
                    <div className="mb-4">
                      <div className="flex items-baseline gap-2">
                        <h3 className="text-sm font-semibold text-[var(--mq-ink)]">
                          {currentMilestone.name}
                        </h3>
                        <span className="text-xs text-[var(--mq-ink-faint)]">
                          Milestone {currentMilestone.id} of {totalMilestones}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--mq-ink-faint)] mt-0.5">
                        {currentMilestone.subtitle}
                      </p>
                    </div>

                    {/* Milestone timeline */}
                    <div className="relative mb-2">
                      <div className="absolute top-3 left-0 right-0 h-0.5 bg-[var(--mq-rule-soft)]" />
                      <div
                        className="absolute top-3 left-0 h-0.5 bg-[var(--mq-accent)] transition-all"
                        style={{ width: `${((currentMilestone.id - 1) / Math.max(totalMilestones - 1, 1)) * 100}%` }}
                      />
                      <div className="relative flex justify-between">
                        {(isTajweed ? TAJWEED_MILESTONES : EAIS_MILESTONES).map((milestone) => {
                          const isCompleted = currentMilestone.id > milestone.id;
                          const isCurrent = currentMilestone.id === milestone.id;
                          return (
                            <div key={milestone.id} className="flex flex-col items-center">
                              <div
                                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium transition-colors ${
                                  isCurrent
                                    ? 'bg-[var(--mq-now)] text-[#231a02]'
                                    : isCompleted
                                    ? 'bg-[var(--mq-accent)] text-[var(--mq-on-accent)]'
                                    : 'bg-[var(--mq-paper-raised)] border border-[var(--mq-rule-strong)] text-[var(--mq-ink-ghost)]'
                                }`}
                                title={milestone.subtitle}
                              >
                                {isCompleted ? '✓' : milestone.id}
                              </div>
                              <span className={`mt-2 text-[10px] font-medium text-center max-w-[60px] leading-tight hidden sm:block ${
                                isCurrent ? 'text-[var(--mq-now)]' : isCompleted ? 'text-[var(--mq-ink-soft)]' : 'text-[var(--mq-ink-dim)]'
                              }`}>
                                {milestone.name}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <p className="text-xs text-[var(--mq-ink-faint)] mt-3 sm:mt-4">
                      {currentMilestone.weeksCompleted} of {currentMilestone.weeksInMilestone} weeks · {currentMilestone.milestoneProgress}% through this milestone
                    </p>
                  </div>

                  {/* This week's classes */}
                  <div className="px-5 py-4 border-t border-[var(--mq-rule-soft)]">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <h3 className="text-xs font-medium text-[var(--mq-ink-faint)] uppercase tracking-wide">This week</h3>
                      <SubscribeButton className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mq-accent)] hover:underline" />
                    </div>
                    {currentWeekClasses.length === 0 ? (
                      <p className="text-sm text-[var(--mq-ink-faint)] py-2">No classes scheduled this week.</p>
                    ) : (
                      <div className="divide-y divide-[var(--mq-rule-soft)]">
                        {[mainClass, shortClass].filter(Boolean).map(cls => {
                          const isMain = cls.class_type === 'main';
                          const duration = isMain
                            ? programConfig?.schedule?.session1?.duration
                            : programConfig?.schedule?.session2?.duration;
                          const completed = cls.status === 'completed';
                          const dateLabel = cls.scheduled_date ? new Date(cls.scheduled_date).toLocaleDateString('en-NZ', {
                            weekday: 'short', month: 'short', day: 'numeric',
                          }) : null;
                          const timeLabel = cls.scheduled_date ? new Date(cls.scheduled_date).toLocaleTimeString('en-NZ', {
                            hour: '2-digit', minute: '2-digit',
                          }) : null;
                          return (
                            <div key={cls.id} className="py-3 first:pt-0 last:pb-0">
                              <div className="flex items-baseline justify-between gap-3">
                                <div>
                                  <p className="text-sm font-medium text-[var(--mq-ink)]">
                                    {isMain ? 'Main class' : 'Short class'}
                                    <span className="text-[var(--mq-ink-dim)] font-normal"> · {duration}</span>
                                  </p>
                                  {(dateLabel || timeLabel) && (
                                    <p className="text-sm text-[var(--mq-ink-soft)] mt-0.5">
                                      {dateLabel}{dateLabel && timeLabel ? ' · ' : ''}{timeLabel}
                                    </p>
                                  )}
                                </div>
                                <span className={`text-xs font-medium ${completed ? 'text-[var(--mq-accent)]' : 'text-[var(--mq-ink-faint)]'}`}>
                                  {completed ? 'Completed' : cls.status === 'cancelled' ? 'Cancelled' : 'Scheduled'}
                                </span>
                              </div>
                              {cls.status === 'scheduled' && (
                                <div className="mt-2 flex flex-wrap gap-2">
                                  {cls.meeting_link && (
                                    <a
                                      href={cls.meeting_link.startsWith('http') ? cls.meeting_link : `https://${cls.meeting_link}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className={M.BTN_PRIMARY}
                                    >
                                      <Video className="h-4 w-4" />
                                      Join class
                                    </a>
                                  )}
                                  <ChangeClassButton mode="request" studentId={student?.id} program={cls.program} scheduleId={cls.id}
                                    label="Reschedule" className={M.BTN_SECONDARY} />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Overall program progress */}
                  <div className="px-5 py-4 border-t border-[var(--mq-rule-soft)] bg-[var(--mq-paper-sunk)]">
                    <div className="flex items-baseline justify-between mb-2">
                      <h3 className="text-xs font-medium text-[var(--mq-ink-faint)] uppercase tracking-wide">Overall progress</h3>
                      <span className="text-lg font-semibold tabular-nums text-[var(--mq-ink)]">{completionPercent}%</span>
                    </div>
                    <div className="h-1.5 w-full bg-[var(--mq-rule-soft)] rounded-full overflow-hidden mb-2">
                      <div className="h-full bg-[var(--mq-accent)] rounded-full transition-all" style={{ width: `${completionPercent}%` }} />
                    </div>
                    <p className="text-xs text-[var(--mq-ink-faint)]">
                      {completedClasses} of {totalClasses} classes completed
                    </p>
                  </div>
                </div>
              );
            })}
            </div>
            </>)}
          </div>

          {/* Phone: Lessons and Tests share one tab */}
          {!isDesktop && (activeTab === 'lessons' || activeTab === 'assessment') && (
            <div className="-mt-2 flex rounded-lg bg-[var(--mq-paper-tint)] p-0.5 text-sm" role="radiogroup" aria-label="Lessons or tests">
              {[['lessons', 'Weekly work'], ['assessment', 'Tests']].map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={activeTab === v} onClick={() => setActiveTab(v)}
                  className={`flex-1 rounded-md py-1.5 mashq-focus ${activeTab === v ? 'bg-white font-semibold text-[var(--mq-ink)] shadow-sm' : 'text-[var(--mq-ink-soft)]'}`}>
                  {l}{v === 'assessment' && testsDue > 0 && <span className="ml-1.5 rounded-full bg-[var(--mq-accent)] px-1.5 text-[11px] font-semibold text-white">{testsDue}</span>}
                </button>
              ))}
            </div>
          )}

          {/* === LESSONS TAB === */}
          <div className={activeTab !== 'lessons' ? 'hidden' : ''}>
            <ErrorBoundary resetLabel="Try again">
              <StudentLessons
                enrollments={enrollments}
                schedules={schedules}
                studentId={student?.id}
                teacherIdByProgram={Object.fromEntries(Object.entries(assignedTeachers).map(([p, t]) => [p, t?.id]))}
                autoResume
                resumeSignal={resumeSignal}
                activeProgram={activeProgram}
                onReaderChange={setReaderOpen}
                currentWeekByProgram={Object.fromEntries(
                  enrollments.filter(e => e.status === 'active').map(e => {
                    const w = getActiveWeekForEnrollment(e);
                    // Overall week across years (EASI milestones span weeks 1–104)
                    return [e.program, (w.year - 1) * w.weeksPerYear + w.week];
                  })
                )}
              />
            </ErrorBoundary>
          </div>

          {/* === ASSESSMENT TAB === */}
          <div className={activeTab !== 'assessment' ? 'hidden' : ''}>
            {(() => {
              const active = enrollments.filter(e => e.status === 'active');
              const enrollment = active.length === 1 ? active[0] : active.find(e => e.program === activeProgram);
              const activeWeek = enrollment ? getActiveWeekForEnrollment(enrollment) : null;
              return (
                <div className="mx-auto max-w-4xl">
                  <div className={isDesktop ? 'mb-6' : 'hidden'}>
                    <h1 className="text-xl sm:text-2xl font-semibold text-[var(--mq-ink)] tracking-[-0.01em]">Assessment</h1>
                    <p className="text-sm text-[var(--mq-ink-faint)] mt-1">
                      {enrollment && active.length > 1 ? `${getProgramName(enrollment.program)} · ` : ''}Milestone tests, final exam, lesson quizzes and certificate.
                    </p>
                  </div>
                  {!enrollment ? (
                    <p className="text-sm text-[var(--mq-ink-faint)]">No active enrolments.</p>
                  ) : activeTab === 'assessment' && (
                    <StudentAssessment
                      key={enrollment.program}
                      programId={enrollment.program}
                      studentId={student?.id}
                      currentWeek={(activeWeek.year - 1) * activeWeek.weeksPerYear + activeWeek.week}
                    />
                  )}
                </div>
              );
            })()}
          </div>

          {/* === CHAT TAB === */}
          <div className={activeTab !== 'messages' ? 'hidden' : ''}>
            {isDesktop && (
              <div className="mb-5">
                <h1 className="text-xl sm:text-2xl font-semibold text-[var(--mq-ink)] tracking-[-0.01em]">Chat</h1>
                <p className="text-sm text-[var(--mq-ink-faint)] mt-1">Messages with your teacher.</p>
              </div>
            )}
            {activeTab === 'messages' && (
              <ChatView side="student" onRead={chatUnread.refresh} phoneFull onThreadChange={setChatThreadOpen}
                className={isDesktop ? 'h-[calc(100vh-12rem)] min-h-[380px]' : '-mx-4 -mt-6 !rounded-none !border-0 h-auto'} />
            )}
          </div>

          {/* === ABSENCES TAB (desktop; phone opens it from Me) === */}
          <div className={activeTab !== 'absences' || !isDesktop ? 'hidden' : ''}>
            <div className="mb-5">
              <h1 className="text-xl sm:text-2xl font-semibold text-[var(--mq-ink)] tracking-[-0.01em]">Class changes</h1>
              <p className="text-sm text-[var(--mq-ink-faint)] mt-1">Reschedule a class or request an absence. Your teacher approves each change.</p>
            </div>
            {activeTab === 'absences' && isDesktop && (homeEnrollment?.status === 'active'
              ? <StudentClassChanges studentId={student?.id} schedules={schedules} program={homeEnrollment.program} />
              : <p className="text-sm text-[var(--mq-ink-faint)]">You can reschedule a class or request an absence once you are enrolled in a program.</p>)}
          </div>

          {/* === REFERRALS TAB === */}
          <div className={activeTab !== 'referrals' || !isDesktop ? 'hidden' : ''}>
            <div className="mb-5">
              <h1 className="text-xl sm:text-2xl font-semibold text-[var(--mq-ink)] tracking-[-0.01em]">Referrals</h1>
              <p className="text-sm text-[var(--mq-ink-faint)] mt-1">Your code, your referrals and what you are owed.</p>
            </div>
            {activeTab === 'referrals' && isDesktop && isAdult(student?.date_of_birth) && <StudentReferrals />}
          </div>

          {/* === ME (phone) === */}
          {!isDesktop && activeTab === 'me' && (
            <MeList
              student={student}
              programLabel={activeEnrollments.length > 1 ? `${activeEnrollments.length}` : (homeEnrollment ? (PROGRAMS[homeEnrollment.program]?.shortName || getProgramName(homeEnrollment.program)) : null)}
              certCount={certificates.length}
              adult={isAdult(student?.date_of_birth)}
              onOpen={(page) => (page === 'settings' ? handleOpenSettings() : setPhonePage(page))}
              onClassTimes={() => setShowClassTimes(true)}
              onAdab={() => setShowAdab(true)}
              absenceNews={absenceNews}
              onLogout={handleLogout}
            />
          )}
        </div>
        )}
      </div>

      </div>

      {/* Phone bottom tabs */}
      <div
        className={`fixed bottom-0 left-0 right-0 bg-white border-t border-[var(--mq-rule)] z-40 ${showTabBar ? '' : 'hidden'}`}
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="flex justify-around items-stretch px-1">
          {PHONE_TABS.map((tab) => {
            const on = phoneTab.id === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                aria-current={on ? 'page' : undefined}
                className={`relative ${on ? M.BOTTOM_ITEM_ACTIVE : M.BOTTOM_ITEM_INACTIVE}`}
              >
                <tab.icon className="h-[22px] w-[22px]" strokeWidth={on ? 2 : 1.6} />
                <span>{tab.label}</span>
                {tab.badge > 0 && <span className="absolute right-1/4 top-1 rounded-full bg-[var(--mq-accent)] px-1 text-[10px] font-semibold leading-4 text-white">{tab.badge}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* Phone: full-screen pages opened from Me */}
      {!isDesktop && phonePage === 'settings' && (
        <SettingsPage student={student} form={settingsFormData} setForm={setSettingsFormData} saving={settingsLoading}
          onSave={handleUpdateProfile} onBack={() => setPhonePage(null)} onBilling={handleBillingPortal} billingBusy={processingPayment} />
      )}
      {!isDesktop && phonePage === 'programs' && (
        <ProgramsPage enrollments={enrollments} activeProgram={homeEnrollment?.program} onSwitch={setActiveProgram}
          requests={openRequests(programRequests, enrollments.map((e) => e.program))} email={student?.email}
          canAsk={!isEnrolledInAllPrograms()} onAsk={() => { setPhonePage(null); setShowRequest(true); }} onBack={() => setPhonePage(null)} />
      )}
      {!isDesktop && phonePage === 'certificates' && <CertificatesPage certificates={certificates} onBack={() => setPhonePage(null)} />}
      {!isDesktop && phonePage === 'install' && <InstallPage onBack={() => setPhonePage(null)} />}
      {!isDesktop && phonePage === 'absences' && (
        <PhoneScreen title="Class changes" onBack={() => setPhonePage(null)}>
          {homeEnrollment?.status === 'active'
            ? <div className="pt-4"><StudentClassChanges studentId={student?.id} schedules={schedules} program={homeEnrollment.program} phone /></div>
            : <p className="px-4 pt-4 text-sm text-[var(--mq-ink-faint)]">You can reschedule a class or request an absence once you are enrolled in a program.</p>}
        </PhoneScreen>
      )}
      {!isDesktop && phonePage === 'referrals' && isAdult(student?.date_of_birth) && (
        <PhoneScreen title="Refer a friend" onBack={() => { setPhonePage(null); setActiveTab('me'); }}>
          <div className="px-4 pt-4"><StudentReferrals /></div>
        </PhoneScreen>
      )}

      {/* Settings modal */}
      {showAdab && <AdabGuide who="student" onClose={() => setShowAdab(false)} />}
      {showRequest && student && (
        <RequestProgramModal
          enrolledPrograms={enrollments.map((e) => e.program)}
          requests={programRequests}
          onClose={() => setShowRequest(false)}
          onSent={() => { setShowRequest(false); loadProgramRequests(student.id); }}
        />
      )}
      {showClassTimes && student && (
        <ClassTimesModal student={student} onClose={() => setShowClassTimes(false)} onSaved={(v) => setStudent((s) => ({ ...s, ...v }))} />
      )}

      {showSettingsModal && (
        <div className={M.MODAL_SCRIM} onMouseDown={() => setShowSettingsModal(false)}>
          <div className={M.MODAL_PANEL} onMouseDown={(e) => e.stopPropagation()}>
            <div className={M.MODAL_HEADER}>
              <h2 className={M.HEADING}>Profile settings</h2>
              <button
                onClick={() => setShowSettingsModal(false)}
                className="text-[var(--mq-ink-faint)] hover:text-[var(--mq-ink)] p-1.5 -mr-1.5 rounded transition-colors mashq-focus"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="px-5 py-5 space-y-4">
              <div>
                <label className={M.LABEL}>Full name</label>
                <input
                  type="text"
                  value={settingsFormData.full_name}
                  onChange={(e) => setSettingsFormData({ ...settingsFormData, full_name: e.target.value })}
                  placeholder="Your full name"
                  className={M.INPUT}
                />
              </div>

              <div>
                <label className={M.LABEL}>Phone number</label>
                <input
                  type="tel"
                  value={settingsFormData.phone}
                  onChange={(e) => setSettingsFormData({ ...settingsFormData, phone: e.target.value })}
                  placeholder="+64 21 123 4567"
                  className={M.INPUT}
                />
              </div>

              <div className="rounded-lg border border-[var(--mq-rule)] bg-[var(--mq-paper-sunk)] px-4 py-3 text-sm">
                <p className={`${M.LABEL} mb-1`}>Note</p>
                <p className="text-[var(--mq-ink-soft)]">
                  Your email and student ID can't be changed here. Contact admin to update them.
                </p>
              </div>

              {student?.stripe_customer_id && (
                <div className="rounded-lg border border-[var(--mq-rule)] bg-[var(--mq-paper-sunk)] px-4 py-3">
                  <p className={`${M.LABEL} mb-2`}>Billing</p>
                  <p className="text-sm text-[var(--mq-ink-soft)] mb-3">
                    Manage your subscription, invoices, and payment methods.
                  </p>
                  <button
                    onClick={handleBillingPortal}
                    disabled={processingPayment}
                    className={`${M.BTN_SECONDARY} disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    {processingPayment ? 'Opening…' : 'Go to billing portal'}
                  </button>
                </div>
              )}
            </div>

            <div className={M.MODAL_FOOTER}>
              <button
                onClick={() => setShowSettingsModal(false)}
                disabled={settingsLoading}
                className={M.BTN_SECONDARY}
              >
                Cancel
              </button>
              <button
                onClick={handleUpdateProfile}
                disabled={settingsLoading}
                className={M.BTN_PRIMARY}
              >
                {settingsLoading ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default StudentPortal;
