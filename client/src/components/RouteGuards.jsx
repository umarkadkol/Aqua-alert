import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function ProtectedRoute({ children }) {
  const { loading, authenticated } = useAuth();
  const location = useLocation();

  if (loading) {
    return null;
  }

  if (!authenticated) {
    const nextPath = `${location.pathname}${location.search || ''}`;
    return <Navigate to={`/login?next=${encodeURIComponent(nextPath)}`} replace />;
  }

  return children;
}

export function GuestRoute({ children }) {
  const { loading, authenticated } = useAuth();

  if (loading) {
    return null;
  }

  if (authenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
