// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SessionProvider } from './auth/SessionContext';
import type { AuthSession } from './auth/types';
import { AppStoreProvider } from './store/AppStore';
import { repository } from './data/repository';

vi.mock('./data/repository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./data/repository')>();
  const { createMemoryRepository } = await import('./test/memoryRepository');

  return { ...actual, repository: createMemoryRepository() };
});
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

const SESSION: AuthSession = {
  user: {
    id: '01JTESTUSER000000000000000',
    name: 'Test Admin',
    email: 'admin@gauge.test',
    status: 'active',
    email_verified_at: null,
    last_login_at: null,
    created_at: null,
  },
  memberships: [
    {
      workspace: { id: '01JTESTWORKSPACE0000000000', name: 'Test Workspace', slug: 'test' },
      role: { key: 'admin', name: 'Admin', level: 100 },
      joined_at: null,
    },
  ],
  active_workspace: {
    id: '01JTESTWORKSPACE0000000000',
    name: 'Test Workspace',
    slug: 'test',
    role: { key: 'admin', name: 'Admin', level: 100 },
    permissions: [],
  },
};

/** Mirror the /app route tree from App.tsx so smoke tests cover every route. */
function ShellRoutes() {  return (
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
    <SessionProvider initialSession={SESSION}>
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

const DETAIL_WORKSPACE = {
  assessments: [
    {
      id: 'A-001',
      name: 'Test assessment',
      targetId: null,
      status: 'Draft',
      created: '2026-12-15',
      updated: '2026-12-15',
      assessor: 'Test Assessor',
    },
  ],
  findings: [
    {
      id: 'F-001',
      assessmentId: 'A-001',
      severity: 'High',
      status: 'Pending',
      title: 'Test finding',
      endpoint: 'GET /test',
      source: 'OWASP ZAP',
      date: '2026-12-15',
      evidence: '<p>Evidence for the finding.</p>',
      ai: '',
      fix: 'Apply the fix.',
    },
  ],
  scans: [
    {
      id: 'S-001',
      assessmentId: 'A-001',
      targetName: 'Test target',
      tool: 'OWASP ZAP',
      status: 'completed',
      sourceFile: 'zap-report.json',
      importedAt: '2026-12-15 10:00',
      alertCount: 1,
      findingCount: 1,
      hostCount: 0,
      openPortCount: 0,
      rawOutput: '{"site": []}',
    },
  ],
};

describe('clickable table rows open detail dialogs', () => {
  beforeEach(async () => {
    cleanup();
    await repository.clear();
    await repository.importWorkspace(JSON.stringify(DETAIL_WORKSPACE));
  });

  it('opens a finding detail dialog instead of an inline panel', async () => {
    await renderRoute('/app/findings');

    fireEvent.click(screen.getByText('Test finding'));

    const dialog = screen.getByRole('dialog', { name: 'Test finding' });
    expect(dialog.textContent).toContain('Description (scanner)');
    expect(dialog.textContent).toContain('Evidence for the finding.');

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('opens a scan detail dialog from scan history', async () => {
    await renderRoute('/app/scanners');

    fireEvent.click(screen.getByText('zap-report.json'));

    const dialog = screen.getByRole('dialog', { name: 'Scan S-001' });
    expect(dialog.textContent).toContain('Raw output (preserved)');
    expect(dialog.textContent).toContain('View findings');
  });
});
