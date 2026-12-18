import { Helmet } from 'react-helmet-async';
import { useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import useIdleTimeout from '../hooks/useIdleTimeout';
import { useAuth } from '../context/AuthContext';
import StaffShell from '../components/layout/StaffShell';
import CalendarPage from '../components/schedule/CalendarPage';
import { TimeAwayPage } from '../components/schedule/TimeAway';
import ApplicationsView from '../components/admin/ApplicationsView';
import AdminStudentsList from './AdminStudentsList';
import ClassScheduler from '../components/admin/ClassScheduler';
import AdminTeachersList from './AdminTeachersList';
import CertificateManager from '../components/admin/CertificateManager';

// School office: applications, students, teachers, scheduling, calendar and
// certificates. The section comes from ?tab= so the sidebar can link to it.
const TABS = ['applications', 'students', 'availability', 'teachers', 'calendar', 'leave', 'certificates'];

export default function AdminDashboard() {
  const navigate = useNavigate();
  const { user, profile, signOut } = useAuth();
  const [params] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'applications';

  // Sign out after 15 minutes without activity.
  const onIdle = useCallback(async () => {
    toast.error('Signed out after 15 minutes without activity.');
    try { await signOut(); } finally { navigate('/login'); }
  }, [signOut, navigate]);
  const onWarning = useCallback(() => toast.warning('You will be signed out in 1 minute.'), []);
  useIdleTimeout({
    onIdle,
    onWarning,
    idleTime: 15 * 60 * 1000,
    warningTime: 60 * 1000,
    enabled: !!(user && profile?.is_admin),
  });

  return (
    <StaffShell>
      <Helmet><title>School office | The FastTrack Madrasah</title></Helmet>
      {tab === 'applications' && <ApplicationsView />}
      {tab === 'students' && <AdminStudentsList />}
      {tab === 'availability' && <ClassScheduler />}
      {tab === 'teachers' && <AdminTeachersList />}
      {tab === 'calendar' && <CalendarPage />}
      {tab === 'leave' && <TimeAwayPage />}
      {tab === 'certificates' && <CertificateManager />}
    </StaffShell>
  );
}
