import { Navigate, Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import FocusLayout from '../layout/FocusLayout';

/**
 * Role-based route guard for staff areas (not the student/teacher portals).
 * Roles: director (everything), registrar, academic_dean.
 */

const HOME_FOR = { registrar: '/registrar', academic_dean: '/academic-dean', director: '/director' };

function Message({ title, children, to = '/', label = 'Home' }) {
  return (
    <FocusLayout>
      <div className="rounded-xl border border-gray-200 bg-white p-6 sm:p-8">
        <h1 className="text-xl font-semibold text-gray-900">{title}</h1>
        <div className="mt-2 text-gray-600">{children}</div>
        <Link to={to} className="mt-6 block rounded-lg bg-wine-700 px-4 py-3 text-center text-sm font-medium text-white hover:bg-wine-800">{label}</Link>
      </div>
    </FocusLayout>
  );
}

const RoleRoute = ({ children, allowedRoles = [] }) => {
  const { user, profile, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50" role="status" aria-label="Loading">
        <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  if (!profile) return <Navigate to="/" replace />;

  if (!profile.is_admin) {
    return <Message title="No access">Your account does not have access to this area.</Message>;
  }

  if (profile.role === 'director') return children;

  if (allowedRoles.length > 0 && !allowedRoles.includes(profile.role)) {
    return (
      <Message title="No access" to={HOME_FOR[profile.role] || '/'} label="Go to your dashboard">
        This area is for {allowedRoles.filter((r) => r !== 'director').map((r) => r.replace('_', ' ')).join(' or ') || 'directors'}.
        Your role: {profile.role ? profile.role.replace('_', ' ') : 'none'}.
      </Message>
    );
  }

  return children;
};

export default RoleRoute;
