// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AdminRoute from './AdminRoute.jsx';
import ProtectedRoute from './ProtectedRoute.jsx';
import { useAuthStore } from '../../store/useAuthStore.js';

afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null, accessToken: null, status: 'idle' });
});

function renderProtected(path = '/private') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<p>Login screen</p>} />
        <Route path="/dashboard" element={<p>Dashboard screen</p>} />
        <Route element={<ProtectedRoute />}>
          <Route path="/private" element={<p>Private screen</p>} />
          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<p>Admin screen</p>} />
          </Route>
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('route guards', () => {
  it('shows neither protected content nor a redirect while auth bootstraps', () => {
    useAuthStore.setState({ status: 'loading', user: null });
    renderProtected();
    expect(screen.queryByText('Private screen')).not.toBeInTheDocument();
    expect(screen.queryByText('Login screen')).not.toBeInTheDocument();
    expect(screen.getByText('Loading BorrowLoop...')).toBeInTheDocument();
  });

  it('redirects guests to login after bootstrap', () => {
    useAuthStore.setState({ status: 'ready', user: null });
    renderProtected();
    expect(screen.getByText('Login screen')).toBeInTheDocument();
  });

  it('allows authenticated members but blocks non-admin users from admin routes', () => {
    useAuthStore.setState({ status: 'ready', user: { _id: 'member', role: 'member' } });
    renderProtected('/admin');
    expect(screen.getByText('Dashboard screen')).toBeInTheDocument();
    expect(screen.queryByText('Admin screen')).not.toBeInTheDocument();
  });

  it('allows the admin route only for an admin', () => {
    useAuthStore.setState({ status: 'ready', user: { _id: 'admin', role: 'admin' } });
    renderProtected('/admin');
    expect(screen.getByText('Admin screen')).toBeInTheDocument();
  });
});
