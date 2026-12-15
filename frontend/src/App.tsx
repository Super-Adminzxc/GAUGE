import { useEffect } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Header } from './components/Header';
import { SessionProvider, useSession } from './auth/SessionContext';
import { roleOf } from './auth/types';
import { AppStoreProvider, useAppStore } from './store/AppStore';
import { AppShell } from './app/AppShell';
import { Landing } from './pages/Landing';
import { Login } from './pages/Login';
import { ForgotPassword } from './pages/ForgotPassword';
import { ResetPassword } from './pages/ResetPassword';
import { AcceptInvitation } from './pages/AcceptInvitation';
// App pages
import { Overview } from './app/pages/Overview';
import { Assessments } from './app/pages/Assessments';
import { AssessmentDetail } from './app/pages/AssessmentDetail';
import { Scanners } from './app/pages/Scanners';
import { Findings } from './app/pages/Findings';
import { Verification } from './app/pages/Verification';
import { Reports } from './app/pages/Reports';
import { Settings } from './app/pages/Settings';
import { NotFound } from './app/pages/NotFound';

/** Landing brings its own sticky navbar + footer, so it skips the shared §6 header. */
function LandingLayout() {
  return (
    <div className="app-shell">
      <Outlet />
    </div>
  );
}

/** Public routes keep the shared §6 header. */
function PublicLayout() {
  return (
    <div className="app-shell">
      <Header />
      <Outlet />
    </div>
  );
}

/** Real route guard: the server session decides access, not the UI. */
function RequireAuth() {
  const { status } = useSession();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="login-page">
        <p className="mono">Checking session…</p>
      </div>
    );
  }

  if (status === 'guest') {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }

  return <Outlet />;
}

/** Mirrors the authenticated user + workspace role into the existing UI store. */
function SessionIdentityBridge() {
  const { session } = useSession();
  const { setIdentity } = useAppStore();

  const name = session?.user.name;
  const role = roleOf(session);

  useEffect(() => {
    if (!name) return;
    setIdentity(name, role);
    // setIdentity is intentionally omitted: it is recreated per render and the
    // store call is a no-op when the identity already matches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, role]);

  return null;
}

export function App() {
  return (
    <SessionProvider>
      <AppStoreProvider>
        <SessionIdentityBridge />
        <BrowserRouter>
          <Routes>
            {/* Public: Landing + sign-in / account recovery / invitations */}
            <Route element={<LandingLayout />}>
              <Route path="/" element={<Landing />} />
            </Route>
            <Route element={<PublicLayout />}>
              <Route path="/login" element={<Login />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/invitations/:token" element={<AcceptInvitation />} />
            </Route>

            {/* Authenticated app */}
            <Route element={<RequireAuth />}>
              <Route path="/app" element={<AppShell />}>
                <Route index element={<Navigate to="/app/overview" replace />} />
                <Route path="overview" element={<Overview />} />
                <Route path="assessments" element={<Assessments />} />
                <Route path="assessments/:id" element={<AssessmentDetail />} />
                <Route path="scanners" element={<Scanners />} />
                <Route path="findings" element={<Findings />} />
                <Route path="verification" element={<Verification />} />
                <Route path="reports" element={<Reports />} />
                <Route path="settings" element={<Settings />} />

                {/* Redirects from the old page structure so no bookmarks break. */}
                <Route path="analytics" element={<Navigate to="/app/overview" replace />} />
                <Route path="targets" element={<Navigate to="/app/assessments" replace />} />
                <Route path="recon" element={<Navigate to="/app/assessments" replace />} />
                <Route path="scans" element={<Navigate to="/app/scanners" replace />} />
                <Route path="checklists" element={<Navigate to="/app/assessments" replace />} />
                <Route path="analysis" element={<Navigate to="/app/findings" replace />} />
                <Route path="remediation" element={<Navigate to="/app/findings" replace />} />
                <Route path="activity" element={<Navigate to="/app/settings" replace />} />
                <Route path="users" element={<Navigate to="/app/settings" replace />} />
                <Route path="tools" element={<Navigate to="/app/scanners" replace />} />

                <Route path="*" element={<NotFound />} />
              </Route>
            </Route>

            {/* Frontend Instructions §7.3 replaced: /workspace → /app/findings */}
            <Route path="/workspace" element={<Navigate to="/app/findings" replace />} />
          </Routes>
        </BrowserRouter>
      </AppStoreProvider>
    </SessionProvider>
  );
}
