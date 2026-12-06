import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { Header } from './components/Header';
import { SessionProvider } from './auth/SessionContext';
import { AppStoreProvider } from './store/AppStore';
import { AppShell } from './app/AppShell';
import { Landing } from './pages/Landing';
import { Login } from './pages/Login';
// App pages (GAUGE App Instructions §2)
import { Overview } from './app/pages/Overview';
import { Analytics } from './app/pages/Analytics';
import { Assessments } from './app/pages/Assessments';
import { AssessmentDetail } from './app/pages/AssessmentDetail';
import { Targets } from './app/pages/Targets';
import { Recon } from './app/pages/Recon';
import { Scans } from './app/pages/Scans';
import { Checklists } from './app/pages/Checklists';
import { Findings } from './app/pages/Findings';
import { Analysis } from './app/pages/Analysis';
import { Verification } from './app/pages/Verification';
import { Remediation } from './app/pages/Remediation';
import { Reports } from './app/pages/Reports';
import { Activity } from './app/pages/Activity';
import { Users } from './app/pages/Users';
import { Tools } from './app/pages/Tools';
import { Settings } from './app/pages/Settings';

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

export function App() {
  return (
    <SessionProvider>
      <AppStoreProvider>
        <BrowserRouter>
          <Routes>
            {/* Public: Landing + Sign In */}
            <Route element={<LandingLayout />}>
              <Route path="/" element={<Landing />} />
            </Route>
            <Route element={<PublicLayout />}>
              <Route path="/login" element={<Login />} />
            </Route>

            {/* In-app system (no authentication yet) */}
            <Route path="/app" element={<AppShell />}>
              <Route index element={<Navigate to="/app/overview" replace />} />
              <Route path="overview" element={<Overview />} />
              <Route path="analytics" element={<Analytics />} />
              <Route path="assessments" element={<Assessments />} />
              <Route path="assessments/:id" element={<AssessmentDetail />} />
              <Route path="targets" element={<Targets />} />
              <Route path="recon" element={<Recon />} />
              <Route path="scans" element={<Scans />} />
              <Route path="checklists" element={<Checklists />} />
              <Route path="findings" element={<Findings />} />
              <Route path="analysis" element={<Analysis />} />
              <Route path="verification" element={<Verification />} />
              <Route path="remediation" element={<Remediation />} />
              <Route path="reports" element={<Reports />} />
              <Route path="activity" element={<Activity />} />
              <Route path="users" element={<Users />} />
              <Route path="tools" element={<Tools />} />
              <Route path="settings" element={<Settings />} />
            </Route>

            {/* Frontend Instructions §7.3 replaced (app instructions §0): /workspace → /app/findings */}
            <Route path="/workspace" element={<Navigate to="/app/findings" replace />} />
          </Routes>
        </BrowserRouter>
      </AppStoreProvider>
    </SessionProvider>
  );
}
