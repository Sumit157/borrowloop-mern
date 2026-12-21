import { Navigate, Outlet } from 'react-router-dom';
import { useAuthStore } from '../../store/useAuthStore.js';

export default function AdminRoute() {
  const user = useAuthStore((state) => state.user);
  return user?.role === 'admin' ? <Outlet /> : <Navigate to="/dashboard" replace />;
}
