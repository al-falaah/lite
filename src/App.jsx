import { useState, useCallback } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { AuthProvider } from './context/AuthContext';
import { Toaster } from 'sonner';
import { Analytics } from '@vercel/analytics/react';

// Pages
import LandingPage from './pages/LandingPage';
import Programs from './pages/Programs';
import ApplicationPage from './pages/ApplicationPage';
import StripePaymentPage from './pages/StripePaymentPage';
import PaymentSuccessPage from './pages/PaymentSuccessPage';
import PaymentCancelPage from './pages/PaymentCancelPage';
import StudentPortal from './pages/StudentPortal';
import AdminDashboard from './pages/AdminDashboard';
import VacanciesPage from './pages/VacanciesPage';
import TeacherPortal from './pages/TeacherPortal';
import TeacherStudentDetail from './pages/TeacherStudentDetail';
import Blog from './pages/Blog';
import BlogPost from './pages/BlogPost';
import BlogAdmin from './pages/BlogAdmin';
import FAQs from './pages/FAQs';
import ReferralTerms from './pages/ReferralTerms';
import Unsubscribe from './pages/Unsubscribe';
import StorePage from './pages/StorePage';
import StoreOrderPage from './pages/StoreOrderPage';
import StoreOrderConfirmation from './pages/StoreOrderConfirmation';
import StoreAdmin from './pages/StoreAdmin';
import AdminRoles from './pages/AdminRoles';
import DirectorDashboard from './pages/DirectorDashboard';
import ResearchAdmin from './pages/ResearchAdmin';
import MilestoneTest from './pages/MilestoneTest';
import OralTest from './pages/OralTest';
import Login from './pages/Login';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import VerifyCertificate from './pages/VerifyCertificate';
import OurMission from './pages/OurMission';
import RegistrarHub from './pages/RegistrarHub';
import AcademicDeanHub from './pages/AcademicDeanHub';
import BrandStudio from './pages/BrandStudio';
import NotFoundPage from './pages/NotFoundPage';
import QuizPage from './pages/QuizPage';

// Tools (public, no auth)
import ToolsLayout from './components/tools/ToolsLayout';
import ToolsHome from './pages/tools/ToolsHome';
import ExamplesFinder from './pages/tools/ExamplesFinder';
import RootExplorer from './pages/tools/RootExplorer';
import ArabiyyahWorkbench from './pages/tools/ArabiyyahWorkbench';
import PageInsights from './pages/tools/PageInsights';
import TajweedTest from './pages/tools/TajweedTest';
import HadithEncyclopedia from './pages/tools/HadithEncyclopedia';
import MeaningMatch from './pages/tools/MeaningMatch';
import TranslatorsLens from './pages/tools/TranslatorsLens';
import ListenMeaning from './pages/tools/ListenMeaning';
import Collocations from './pages/tools/Collocations';
import MakharijExplorer from './pages/MakharijExplorer';
import MakharijRecordings from './pages/MakharijRecordings';
import RequireEnrolment from './features/makharij/RequireEnrolment';

// Components
import FloatingWhatsApp from './components/FloatingWhatsApp';
import UpdatePrompt from './components/common/UpdatePrompt';
import SplashScreen from './components/SplashScreen';

// Layout
import AdminRoute from './components/common/AdminRoute';
import RoleRoute from './components/common/RoleRoute';
import ScrollToTop from './components/common/ScrollToTop';
import PublicLayout from './components/layout/PublicLayout';

// Detect PWA standalone mode
const isStandalone = window.matchMedia('(display-mode: standalone)').matches
  || window.navigator.standalone === true;

// Old links to the drill game open the quiz.
function DrillRedirect() {
  const { quizId } = useParams();
  return <Navigate to={`/student/quiz/${quizId}`} replace />;
}

function App() {
  const [showSplash, setShowSplash] = useState(() => {
    if (!isStandalone) return false;
    const shown = sessionStorage.getItem('splashShown');
    return !shown;
  });

  const handleSplashFinish = useCallback(() => {
    setShowSplash(false);
    sessionStorage.setItem('splashShown', '1');
  }, []);

  return (
    <HelmetProvider>
      <AuthProvider>
        <Router>
          <ScrollToTop />
          {showSplash && <SplashScreen onFinish={handleSplashFinish} />}
          <AppRoutes />
        </Router>
      </AuthProvider>
    </HelmetProvider>
  );
}

function AppRoutes() {
  const location = useLocation();
  const isToolsRoute = location.pathname.startsWith('/tools');
  // Full-screen work surfaces where a marketing WhatsApp FAB has no place and
  // would overlap the controls.
  const hideWhatsApp = isToolsRoute || location.pathname.startsWith('/academic-dean/studio') || location.pathname.startsWith('/student/makharij') || location.pathname.startsWith('/e2e/');

  return (
    <div className="min-h-screen bg-gray-50">
      <Routes>
        {/* Public Routes */}
        {/* Public pages: shared header and footer */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/mission" element={<OurMission />} />
          <Route path="/programs" element={<Programs />} />
          <Route path="/vacancies" element={<VacanciesPage />} />
          <Route path="/blog" element={<Blog />} />
          <Route path="/blog/:slug" element={<BlogPost />} />
          <Route path="/faqs" element={<FAQs />} />
          <Route path="/referral-terms" element={<ReferralTerms />} />
          <Route path="/store" element={<StorePage />} />
          <Route path="/verify" element={<VerifyCertificate />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        <Route path="/apply" element={<ApplicationPage />} />
        <Route path="/payment" element={<StripePaymentPage />} />
        <Route path="/payment-success" element={<PaymentSuccessPage />} />
        <Route path="/payment-cancel" element={<PaymentCancelPage />} />
        <Route path="/student" element={<StudentPortal />} />
        <Route path="/student/test/:programId/:type/:milestoneIndex?" element={<MilestoneTest />} />
        <Route path="/student/oral/:programId/:type/:milestoneIndex?" element={<OralTest />} />
        <Route path="/student/quiz/:quizId" element={<QuizPage />} />
        <Route path="/student/makharij" element={<RequireEnrolment><MakharijExplorer /></RequireEnrolment>} />
        {/* Makhārij Explorer recordings: academic dean or director (uploads are admin-only in storage) */}
        <Route path="/student/makharij/recordings" element={<RoleRoute allowedRoles={['academic_dean', 'director']}><MakharijRecordings /></RoleRoute>} />
        {/* Parity test only: exists in `vite build --mode e2e`, stripped from production builds. */}
        {import.meta.env.MODE === 'e2e' && <Route path="/e2e/makharij" element={<MakharijExplorer />} />}
        {import.meta.env.MODE === 'e2e' && <Route path="/e2e/makharij-recordings" element={<MakharijRecordings offline />} />}
        <Route path="/student/drill/:quizId" element={<DrillRedirect />} />
        <Route path="/enroll-additional" element={<Navigate to="/student" replace />} />
        <Route path="/teacher" element={<TeacherPortal />} />
        <Route path="/teacher/students/:studentId" element={<TeacherStudentDetail />} />
        <Route path="/resources" element={<Navigate to="/blog" replace />} />
        <Route path="/resources/*" element={<Navigate to="/blog" replace />} />
        <Route path="/store/order" element={<StoreOrderPage />} />
        <Route path="/store/order-confirmation" element={<StoreOrderConfirmation />} />
        <Route path="/unsubscribe" element={<Unsubscribe />} />

        {/* Auth Routes */}
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        {/* Legacy route redirects */}
        <Route path="/student-portal" element={<Navigate to="/login" replace />} />
        <Route path="/teacher-portal" element={<Navigate to="/login" replace />} />

        {/* Registrar Hub - registrar or director */}
        <Route
          path="/registrar"
          element={
            <RoleRoute allowedRoles={['registrar', 'director']}>
              <RegistrarHub />
            </RoleRoute>
          }
        />

        {/* Academic Dean Hub - academic_dean or director */}
        <Route
          path="/academic-dean"
          element={
            <RoleRoute allowedRoles={['academic_dean', 'director']}>
              <AcademicDeanHub />
            </RoleRoute>
          }
        />

        {/* Brand Studio (marketing image generator) - academic_dean or director */}
        <Route
          path="/academic-dean/studio"
          element={
            <RoleRoute allowedRoles={['academic_dean', 'director']}>
              <BrandStudio />
            </RoleRoute>
          }
        />

        {/* Protected Blog Admin Route - academic_dean or director */}
        <Route
          path="/blog/admin"
          element={
            <RoleRoute allowedRoles={['academic_dean', 'director']}>
              <BlogAdmin />
            </RoleRoute>
          }
        />

        {/* Director Dashboard - director only */}
        <Route
          path="/director"
          element={
            <RoleRoute allowedRoles={['director']}>
              <DirectorDashboard />
            </RoleRoute>
          }
        />

        {/* Admin Route - registrar or director */}
        <Route
          path="/admin"
          element={
            <RoleRoute allowedRoles={['registrar', 'director']}>
              <AdminDashboard />
            </RoleRoute>
          }
        />

        {/* Store Admin Route - registrar or director */}
        <Route
          path="/store/admin"
          element={
            <RoleRoute allowedRoles={['registrar', 'director']}>
              <StoreAdmin />
            </RoleRoute>
          }
        />

        {/* Admin Roles Management - director only */}
        <Route
          path="/admin/roles"
          element={
            <RoleRoute allowedRoles={['director']}>
              <AdminRoles />
            </RoleRoute>
          }
        />

        {/* Research Admin Route - academic_dean or director */}
        <Route
          path="/research/admin"
          element={
            <RoleRoute allowedRoles={['academic_dean', 'director']}>
              <ResearchAdmin />
            </RoleRoute>
          }
        />

        {/* Public Tools (no auth, own layout) */}
        <Route path="/tools" element={<ToolsLayout />}>
          <Route index element={<ToolsHome />} />
          <Route path="examples" element={<ExamplesFinder />} />
          <Route path="roots" element={<RootExplorer />} />
          <Route path="arabiyyah" element={<ArabiyyahWorkbench />} />
          <Route path="pages" element={<PageInsights />} />
          <Route path="hadith" element={<HadithEncyclopedia />} />
          <Route path="meaning-match" element={<MeaningMatch />} />
          <Route path="lens" element={<TranslatorsLens />} />
          <Route path="listen" element={<ListenMeaning />} />
          <Route path="collocations" element={<Collocations />} />
          <Route path="tajweed-test/*" element={<TajweedTest />} />
        </Route>

      </Routes>

      <Toaster position="top-right" duration={3000} closeButton />
      <UpdatePrompt />
      <Analytics />
      {!hideWhatsApp && <FloatingWhatsApp />}
    </div>
  );
}

export default App;