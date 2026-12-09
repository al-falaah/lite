import { useAuth } from '../../context/AuthContext';
import Brand from './Brand';

const AdminRoute = ({ children }) => {
  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-wine-50 to-wine-50">
        <div className="text-center">
          <div className="mb-4">
            <Brand size="lg" />
          </div>
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-wine-600 mx-auto"></div>
          <p className="text-sm text-gray-500 mt-4">Loading...</p>
        </div>
      </div>
    );
  }

  // AdminDashboard will handle its own authentication UI
  return children;
};

export default AdminRoute;