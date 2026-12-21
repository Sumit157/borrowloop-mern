import { NavLink } from 'react-router-dom';
import { X } from 'lucide-react';
import { navItems } from './navItems.js';
import { useUiStore } from '../../store/useUiStore.js';
import logo from '../../assets/borrowloop-logo-reversed.svg';
import { useAuthStore } from '../../store/useAuthStore.js';

export default function MobileNav() {
  const closeMobileNav = useUiStore((state) => state.closeMobileNav);
  const role = useAuthStore((state) => state.user?.role);
  const visibleItems = navItems.filter((item) => !item.adminOnly || role === 'admin');

  return (
    <div className="fixed inset-0 z-40 lg:hidden">
      <div
        role="presentation"
        className="absolute inset-0 bg-black/60"
        onClick={closeMobileNav}
      />

      <div className="absolute inset-y-0 left-0 flex w-64 flex-col border-r border-border bg-surface">
        <div className="flex h-16 items-center justify-between border-b border-border px-5">
          <img src={logo} alt="BorrowLoop" className="h-8 w-auto" />
          <button
            type="button"
            onClick={closeMobileNav}
            aria-label="Close navigation menu"
            className="rounded-lg p-2 text-muted transition-colors hover:bg-background hover:text-text"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Mobile navigation">
          <ul className="flex flex-col gap-1">
            {visibleItems.map(({ label, to, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  onClick={closeMobileNav}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-primary/15 text-text'
                        : 'text-muted hover:bg-background hover:text-text'
                    }`
                  }
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
