import { Link, useNavigate } from 'react-router-dom';
import { Menu, LogOut, Bell } from 'lucide-react';
import { useUiStore } from '../../store/useUiStore.js';
import { useAuthStore } from '../../store/useAuthStore.js';
import { useNotificationsStore } from '../../store/useNotificationsStore.js';
import logo from '../../assets/borrowloop-logo-reversed.svg';

export default function Topbar() {
  const openMobileNav = useUiStore((state) => state.openMobileNav);
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const unreadCount = useNotificationsStore((state) => state.unreadCount);
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-surface/95 px-4 backdrop-blur sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={openMobileNav}
          aria-label="Open navigation menu"
          className="rounded-lg p-2 text-muted transition-colors hover:bg-background hover:text-text lg:hidden"
        >
          <Menu className="size-5" aria-hidden="true" />
        </button>
        <img src={logo} alt="BorrowLoop" className="h-7 w-auto lg:hidden" />
        <span className="hidden text-sm text-muted lg:inline">BorrowLoop</span>
      </div>

      {user ? (
        <div className="flex items-center gap-3">
          <Link
            to="/notifications"
            aria-label={`Notifications (${unreadCount} unread)`}
            className="relative rounded-lg p-2 text-muted transition-colors hover:bg-background hover:text-text"
          >
            <Bell className="size-5" aria-hidden="true" />
            {unreadCount > 0 ? (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white"
              >
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            ) : null}
          </Link>
          <Link to="/profile" className="max-w-40 truncate text-sm text-text hover:text-primary">
            {user.name}
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-muted transition-colors hover:bg-background hover:text-text"
          >
            <LogOut className="size-4" aria-hidden="true" />
            Log out
          </button>
        </div>
      ) : (
        <Link to="/login" className="text-sm text-primary hover:underline">
          Log in
        </Link>
      )}
    </header>
  );
}
