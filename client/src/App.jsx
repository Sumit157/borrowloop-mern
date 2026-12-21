import { useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import AppShell from './components/layout/AppShell.jsx';
import ProtectedRoute from './components/auth/ProtectedRoute.jsx';
import RedirectIfAuthed from './components/auth/RedirectIfAuthed.jsx';
import { useAuthStore } from './store/useAuthStore.js';
import Dashboard from './pages/Dashboard.jsx';
import Explore from './pages/Explore.jsx';
import MyListings from './pages/MyListings.jsx';
import ItemDetail from './pages/ItemDetail.jsx';
import ListingForm from './pages/ListingForm.jsx';
import Borrowing from './pages/Borrowing.jsx';
import BorrowRequestDetail from './pages/BorrowRequestDetail.jsx';
import Communities from './pages/Communities.jsx';
import CommunityDetail from './pages/CommunityDetail.jsx';
import Notifications from './pages/Notifications.jsx';
import Profile from './pages/Profile.jsx';
import Admin from './pages/Admin.jsx';
import AdminRoute from './components/auth/AdminRoute.jsx';
import UserProfile from './pages/UserProfile.jsx';
import Onboarding from './pages/Onboarding.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';

export default function App() {
  const bootstrap = useAuthStore((state) => state.bootstrap);

  // Restore the session from the HttpOnly refresh cookie before routing decisions.
  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/my-listings" element={<MyListings />} />
          <Route path="/items/new" element={<ListingForm />} />
          <Route path="/items/:id" element={<ItemDetail />} />
          <Route path="/items/:id/edit" element={<ListingForm />} />
          <Route path="/borrowing" element={<Borrowing />} />
          <Route path="/borrowing/:id" element={<BorrowRequestDetail />} />
          <Route path="/communities" element={<Communities />} />
          <Route path="/communities/:id" element={<CommunityDetail />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/users/:id" element={<UserProfile />} />
          <Route element={<AdminRoute />}><Route path="/admin" element={<Admin />} /></Route>
          <Route path="/onboarding" element={<Onboarding />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
      </Route>

      <Route
        path="/login"
        element={
          <RedirectIfAuthed>
            <Login />
          </RedirectIfAuthed>
        }
      />
      <Route
        path="/register"
        element={
          <RedirectIfAuthed>
            <Register />
          </RedirectIfAuthed>
        }
      />
    </Routes>
  );
}
