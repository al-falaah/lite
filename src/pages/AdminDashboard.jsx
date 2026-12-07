import { Helmet } from 'react-helmet-async';
import { useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import useIdleTimeout from '../hooks/useIdleTimeout';
import { useAuth } from '../context/AuthContext';
import StaffShell from '../components/layout/StaffShell';
import ApplicationsView from '../components/admin/ApplicationsView';
import AdminStudentsList from './AdminStudentsList';
import ClassScheduler from '../components/admin/ClassScheduler';
import AdminTeachersList from './AdminTeachersList';
import CertificateManager from '../components/admin/CertificateManager';

// School office: applications, students, teachers, scheduling, calendar and
// certificates. The section comes from ?tab= so the sidebar can link to it.
const TABS = ['applications', 'students', 'availability', 'teachers', 'calendar', 'certificates'];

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
      {tab === 'calendar' && (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">Calendar</h1>
          <div className="mt-6 overflow-hidden rounded-lg border border-gray-200 bg-white">
            <iframe
              src="https://calendar.google.com/calendar/embed?height=600&wkst=1&ctz=Pacific%2FAuckland&src=ZDQ2NjdiMDUxMWI1ZDZiNTIzZmE4OGE2Y2RmZjc4MmFhYTllMTQyODlkYzc2M2QyZWE1N2U5NTRlODI4NWYwN0Bncm91cC5jYWxlbmRhci5nb29nbGUuY29t&src=ZW4ubmV3X3plYWxhbmQjaG9saWRheUBncm91cC52LmNhbGVuZGFyLmdvb2dsZS5jb20&color=%23f4511e&color=%230b8043"
              className="h-[640px] w-full border-0"
              title="School calendar"
            />
          </div>
        </>
      )}
      {tab === 'certificates' && (
        <>
          <h1 className="mb-6 text-2xl font-semibold tracking-tight">Certificates</h1>
          <CertificateManager />
        </>
      )}
    </StaffShell>
  );
}
