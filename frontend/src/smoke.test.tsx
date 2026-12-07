// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SessionProvider } from './auth/SessionContext';
import { AppStoreProvider } from './store/AppStore';
import { repository } from './data/repository';
import { AppShell } from './app/AppShell';
import { Overview } from './app/pages/Overview';
import { Assessments } from './app/pages/Assessments';
import { AssessmentDetail } from './app/pages/AssessmentDetail';
import { Scanners } from './app/pages/Scanners';
import { Findings } from './app/pages/Findings';
import { Verification } from './app/pages/Verification';
import { Reports } from './app/pages/Reports';
import { Settings } from './app/pages/Settings';
import { NotFound } from './app/pages/NotFound';

/** Mirror the /app route tree from App.tsx so smoke tests cover every route. */
function ShellRoutes() {
  return (
    <Routes>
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
        <Route path="analytics" element={<Navigate to="/app/overview" replace />} />
        <Route path="scans" element={<Navigate to="/app/scanners" replace />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

async function renderRoute(route: string) {
  const utils = render(
    <SessionProvider>
      <AppStoreProvider>
        <MemoryRouter initialEntries={[route]}>
          <ShellRoutes />
        </MemoryRouter>
      </AppStoreProvider>
    </SessionProvider>,
  );
  await waitFor(() => expect(screen.queryByText(/Loading/)).toBeNull());
  return utils;
}

describe('smoke: every route renders', () => {
  beforeEach(async () => {
    cleanup();
    await repository.clear();
  });

  const cases: [string, string][] = [
    ['/app/overview', 'Overview'],
    ['/app/assessments', 'Assessments'],
    ['/app/scanners', 'Scanners'],
    ['/app/findings', 'Findings'],
    ['/app/verification', 'Verification'],
    ['/app/reports', 'Reports'],
    ['/app/settings', 'Settings'],
  ];

  for (const [route, heading] of cases) {
    it(`${route} renders`, async () => {
      const { container } = await renderRoute(route);
      expect(container.textContent).toBeTruthy();
      expect(screen.getByRole('heading', { level: 1, name: heading })).toBeTruthy();
    });
  }

  it('/app/assessments/:id renders (not found without data)', async () => {
    const { container } = await renderRoute('/app/assessments/A-001');
    expect(container.textContent).toContain('not found');
  });

  it('/app/* renders a real 404 inside the shell', async () => {
    const { container } = await renderRoute('/app/does-not-exist');
    expect(container.textContent).toContain('Page not found');
  });

  it('old routes redirect', async () => {
    await renderRoute('/app/scans');
    expect(screen.getByRole('heading', { level: 1, name: 'Scanners' })).toBeTruthy();
  });
});
