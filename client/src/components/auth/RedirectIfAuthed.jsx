import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/useAuthStore.js';
import LoadingSpinner from '../common/LoadingSpinner.jsx';

// Keeps signed-in users away from /login and /register.
export default function RedirectIfAuthed({ children }) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const location = useLocation();

  if (status !== 'ready') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <LoadingSpinner label="Loading BorrowLoop..." />
      </div>
    );
  }

  if (user) {
    const from = location.state?.from || '/dashboard';
    return <Navigate to={from} replace />;
  }

  return children;
}
