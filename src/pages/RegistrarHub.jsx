import { Navigate } from 'react-router-dom';

// The registrar's pages now live in the staff sidebar.
export default function RegistrarHub() {
  return <Navigate to="/admin?tab=applications" replace />;
}
