/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Top-level responsive navigation bar rendering authenticated route links,
 *    role-guarded Admin Portal navigation, active user badge, and sign-out action.
 * 2. Why This Design Is Optimal:
 *    Derives navigation visibility directly from `useAuth()` so standard users
 *    never see Admin Portal controls while mobile users get a collapsible drawer.
 * 3. Invariants & Trade-offs:
 *    Hidden on unauthenticated auth pages; route-level `AdminRoute` still backs
 *    nav-level hiding as defense-in-depth.
 */
import { Calendar, LogOut, Menu, ShieldCheck, Ticket, X } from 'lucide-react';
import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/context/AuthContext';
import { Badge } from './Badge';
import { Button } from './Button';

export function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!user) {
    return null;
  }

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition ${
      isActive
        ? 'bg-brand-50 text-brand-700'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-8">
          <NavLink to="/events" className="flex items-center gap-2.5 text-slate-900">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
              <Ticket className="h-5 w-5" />
            </span>
            <span className="text-lg font-extrabold tracking-tight">StagePass</span>
          </NavLink>

          <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
            <NavLink to="/events" className={navLinkClass}>
              <Calendar className="h-4 w-4" />
              Events
            </NavLink>
            <NavLink to="/bookings" className={navLinkClass}>
              <Ticket className="h-4 w-4" />
              My Bookings
            </NavLink>
            {user.role === 'ADMIN' && (
              <NavLink to="/admin" className={navLinkClass}>
                <ShieldCheck className="h-4 w-4" />
                Admin Portal
              </NavLink>
            )}
          </nav>
        </div>

        <div className="hidden items-center gap-3 md:flex">
          <div className="flex items-center gap-2 rounded-full bg-slate-100 py-1 pl-3 pr-2">
            <span className="text-xs font-medium text-slate-700">{user.name}</span>
            <Badge variant={user.role === 'ADMIN' ? 'indigo' : 'slate'}>{user.role}</Badge>
          </div>
          <Button variant="ghost" size="sm" onClick={handleLogout} aria-label="Sign out">
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
          <div className="flex flex-col space-y-1">
            <NavLink
              to="/events"
              onClick={() => setMobileOpen(false)}
              className={navLinkClass}
            >
              <Calendar className="h-4 w-4" />
              Events
            </NavLink>
            <NavLink
              to="/bookings"
              onClick={() => setMobileOpen(false)}
              className={navLinkClass}
            >
              <Ticket className="h-4 w-4" />
              My Bookings
            </NavLink>
            {user.role === 'ADMIN' && (
              <NavLink
                to="/admin"
                onClick={() => setMobileOpen(false)}
                className={navLinkClass}
              >
                <ShieldCheck className="h-4 w-4" />
                Admin Portal
              </NavLink>
            )}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-800">{user.name}</span>
              <Badge variant={user.role === 'ADMIN' ? 'indigo' : 'slate'}>{user.role}</Badge>
            </div>
            <Button variant="secondary" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
              Sign out
            </Button>
          </div>
        </div>
      )}
    </header>
  );
}
