import { Navigate } from 'react-router-dom';

// The academic dean's pages now live in the staff sidebar.
export default function AcademicDeanHub() {
  return <Navigate to="/research/admin" replace />;
}
