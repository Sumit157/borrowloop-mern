import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar.jsx';
import Topbar from './Topbar.jsx';
import MobileNav from './MobileNav.jsx';
import { useUiStore } from '../../store/useUiStore.js';
import { useAuthStore } from '../../store/useAuthStore.js';
import { useNotificationsStore } from '../../store/useNotificationsStore.js';
import VisiProvider from '../visi/VisiProvider.jsx';

export default function AppShell() {
  const mobileNavOpen = useUiStore((state) => state.mobileNavOpen);
  const closeMobileNav = useUiStore((state) => state.closeMobileNav);
  const user = useAuthStore((state) => state.user);
  const refreshUnread = useNotificationsStore((state) => state.refresh);
  const { pathname } = useLocation();

  // Close the drawer on navigation so it never covers the target page.
  useEffect(() => {
    closeMobileNav();
  }, [pathname, closeMobileNav]);

  // Seed the Topbar unread badge once the session is known (and again when
  // the notifications page opens, which resyncs from its own fetch).
  useEffect(() => {
    if (user) refreshUnread();
  }, [user, pathname, refreshUnread]);

  return (
    <div className="min-h-screen bg-background text-text">
      <Sidebar />

      <div className="lg:pl-64">
        <Topbar />
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>

      {mobileNavOpen ? <MobileNav /> : null}

      {/* Companion: bottom-right, z-30 so the z-40 mobile nav always wins. */}
      <VisiProvider />
    </div>
  );
}
