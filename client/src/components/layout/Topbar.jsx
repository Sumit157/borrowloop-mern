import { Menu } from 'lucide-react';
import { useUiStore } from '../../store/useUiStore.js';
import logo from '../../assets/borrowloop-logo-reversed.svg';

export default function Topbar() {
  const openMobileNav = useUiStore((state) => state.openMobileNav);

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

      <span className="text-xs text-muted">Not signed in</span>
    </header>
  );
}
