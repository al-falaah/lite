import { Helmet } from 'react-helmet-async';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { supabase } from '../services/supabase';
import { PROGRAMS } from '../config/programs';
import StaffShell from '../components/layout/StaffShell';
import { Segmented } from '../components/common/Picker';
import CourseList from '../components/admin/course/CourseList';
import CourseBuilder from '../components/admin/course/CourseBuilder';
import TestSettingsPanel from '../components/admin/TestSettingsPanel';
import TestQuestionManager from '../components/admin/TestQuestionManager';
import TajweedBankReview from '../components/admin/TajweedBankReview';
import TestResultsDashboard from '../components/admin/TestResultsDashboard';
import FeedbackDashboard from '../components/admin/FeedbackDashboard';
import { LessonPlansPanel } from '../components/admin/LessonAdminExtras';

const PROGRAM_OPTIONS = Object.values(PROGRAMS).map((p) => ({ value: p.id, label: p.shortName }));

function Courses() {
  const [params, setParams] = useSearchParams();
  const courseId = params.get('course');
  const [course, setCourse] = useState(null);

  useEffect(() => {
    if (!courseId) { setCourse(null); return; }
    if (course?.id === courseId) return;
    supabase.from('lesson_courses').select('*').eq('id', courseId).maybeSingle().then(({ data }) => {
      if (data) setCourse(data); else setParams({});
    });
  }, [courseId, course?.id, setParams]);

  if (courseId) {
    return course ? <CourseBuilder key={course.id} course={course} onBack={() => setParams({})} /> : <p className="text-sm text-gray-500">Loading…</p>;
  }
  return <CourseList onOpen={(c) => { setCourse(c); setParams({ course: c.id }); }} />;
}

function Tests() {
  const [view, setView] = useState('questions');
  const [program, setProgram] = useState(PROGRAM_OPTIONS[0]?.value);
  const [settings, setSettings] = useState([]);

  useEffect(() => {
    supabase.from('program_test_settings').select('*').order('program_id').then(({ data, error }) => {
      if (error) toast.error('Could not load test settings');
      setSettings(data || []);
    });
  }, []);

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Tests</h1>
      <p className="mt-1 text-sm text-gray-500">Milestone tests and final exams: theory questions, the tajweed questions for recitation tests, and settings.</p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Segmented size="sm" value={view} onChange={setView} options={[{ value: 'questions', label: 'Theory questions' }, { value: 'bank', label: 'Tajweed questions' }, { value: 'settings', label: 'Settings' }]} />
        {view === 'questions' && <Segmented size="sm" value={program} onChange={setProgram} options={PROGRAM_OPTIONS} ariaLabel="Program" />}
      </div>
      <div className="mt-5">
        {view === 'settings' ? <TestSettingsPanel settings={settings} onSettingsUpdate={setSettings} />
          : view === 'bank' ? <TajweedBankReview />
            : <TestQuestionManager selectedProgram={program} settings={settings} />}
      </div>
    </>
  );
}

function Plans() {
  const [courses, setCourses] = useState([]);
  const [program, setProgram] = useState(PROGRAM_OPTIONS[0]?.value);
  useEffect(() => {
    supabase.from('lesson_courses').select('id, title, program_id, display_order').order('display_order').then(({ data }) => setCourses(data || []));
  }, []);
  const p = PROGRAMS[program];
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Lesson plans</h1>
      <p className="mt-1 text-sm text-gray-500">A plan is a group of a program's courses. Each student follows one plan; with no plans, students see every course of their program.</p>
      <div className="mt-6"><Segmented size="sm" value={program} onChange={setProgram} options={PROGRAM_OPTIONS} ariaLabel="Program" /></div>
      {p && <LessonPlansPanel key={p.id} program={p.id} programName={p.shortName} courses={courses.filter((c) => c.program_id === p.id)} />}
    </>
  );
}

function Results() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Results</h1>
      <p className="mt-1 mb-6 text-sm text-gray-500">Milestone test results across programs.</p>
      <TestResultsDashboard />
    </>
  );
}

function Feedback() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Feedback</h1>
      <p className="mt-1 mb-6 text-sm text-gray-500">Students' weekly star ratings and comments. Teachers see their own students' feedback.</p>
      <FeedbackDashboard />
    </>
  );
}

const SECTIONS = { courses: Courses, tests: Tests, plans: Plans, results: Results, feedback: Feedback };
const TITLES = { courses: 'Courses', tests: 'Tests', plans: 'Lesson plans', results: 'Results', feedback: 'Feedback' };

export default function ResearchAdmin() {
  const [params] = useSearchParams();
  const s = SECTIONS[params.get('s')] ? params.get('s') : 'courses';
  const Section = SECTIONS[s];
  return (
    <StaffShell>
      <Helmet><title>{TITLES[s]} | The FastTrack Madrasah</title></Helmet>
      <Section />
    </StaffShell>
  );
}
