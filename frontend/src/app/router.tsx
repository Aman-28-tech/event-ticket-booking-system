/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Declares client-side SPA routes and enforces authenticated (`ProtectedRoute`)
 *    and role-scoped (`AdminRoute`) navigation guards.
 * 2. Why This Design Is Optimal:
 *    Exporting `AppRoutes` separately from `BrowserRouter` enables isolated
 *    React Testing Library route-guard specs using `MemoryRouter` while keeping
 *    production routing declarative and clean.
 * 3. Invariants & Trade-offs:
 *    Unauthenticated users are redirected to `/login`; non-admin users navigating
 *    to `/admin` are redirected back to `/events` without rendering admin UI.
 */
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AdminEventsPage } from '../features/admin/pages/AdminEventsPage';
import { useAuth } from '../features/auth/context/AuthContext';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { RegisterPage } from '../features/auth/pages/RegisterPage';
import { MyBookingsPage } from '../features/bookings/pages/MyBookingsPage';
import { EventsDashboardPage } from '../features/events/pages/EventsDashboardPage';
import { Navbar } from '../shared/components/Navbar';

function ProtectedLayout() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <Outlet />
    </div>
  );
}

function AdminRoute() {
  const { user } = useAuth();
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role !== 'ADMIN') {
    return <Navigate to="/events" replace />;
  }
  return <Outlet />;
}

function PublicOnlyRoute() {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) {
    return <Navigate to="/events" replace />;
  }
  return <Outlet />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      <Route element={<ProtectedLayout />}>
        <Route path="/events" element={<EventsDashboardPage />} />
        <Route path="/bookings" element={<MyBookingsPage />} />

        <Route element={<AdminRoute />}>
          <Route path="/admin" element={<AdminEventsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/events" replace />} />
    </Routes>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
