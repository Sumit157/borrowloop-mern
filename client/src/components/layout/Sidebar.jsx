import { NavLink } from 'react-router-dom';
import { navItems } from './navItems.js';
import Badge from '../common/Badge.jsx';
import logo from '../../assets/borrowloop-logo-reversed.svg';
import { useAuthStore } from '../../store/useAuthStore.js';

export default function Sidebar() {
  const role = useAuthStore((state) => state.user?.role);
  const visibleItems = navItems.filter((item) => !item.adminOnly || role === 'admin');
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-border bg-surface lg:flex">
      <div className="flex h-16 items-center border-b border-border px-5">
        <img src={logo} alt="BorrowLoop" className="h-8 w-auto" />
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        <ul className="flex flex-col gap-1">
          {visibleItems.map(({ label, to, icon: Icon, phase }) => (
            <li key={to}>
              <NavLink
                to={to}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-primary/15 text-text'
                      : 'text-muted hover:bg-background hover:text-text'
                  }`
                }
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex-1">{label}</span>
                {phase ? <Badge className="hidden xl:inline-flex">P{phase}</Badge> : null}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="border-t border-border px-5 py-4">
        <p className="text-xs text-muted">Phase 1 foundation build</p>
        <p className="mt-0.5 text-xs text-muted">Share more. Own less.</p>
      </div>
    </aside>
  );
}
