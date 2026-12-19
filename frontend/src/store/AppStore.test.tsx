// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { SessionProvider } from '../auth/SessionContext';
import type { AuthSession } from '../auth/types';
import { AppStoreProvider, useAppStore } from './AppStore';
import { repository } from '../data/repository';

vi.mock('../data/repository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../data/repository')>();
  const { createMemoryRepository } = await import('../test/memoryRepository');

  return { ...actual, repository: createMemoryRepository() };
});

const ADMIN_PERMISSIONS = [
  'workspace.view',
  'workspace.update',
  'assessments.view',
  'assessments.create',
  'assessments.update',
  'assessments.delete',
  'targets.create',
  'targets.update',
  'targets.delete',
  'scans.view',
  'scans.run',
  'scans.delete',
  'recon.import',
  'findings.view',
  'findings.create',
  'findings.update',
  'findings.delete',
  'findings.verify',
  'findings.remediate',
  'findings.mark_fixed',
  'ai.run',
  'checklists.manage',
  'reports.view',
  'reports.generate',
  'data.import',
  'settings.update',
];

const VIEWER_PERMISSIONS = [
  'workspace.view',
  'assessments.view',
  'scans.view',
  'findings.view',
  'reports.view',
  'reports.export',
];

function sessionFor(role: 'admin' | 'viewer'): AuthSession {
  return {
    user: {
      id: `user-${role}`,
      name: role === 'admin' ? 'Admin User' : 'Viewer User',
      email: `${role}@gauge.test`,
      status: 'active',
      email_verified_at: null,
      last_login_at: null,
      created_at: null,
    },
    memberships: [
      {
        workspace: { id: 'workspace-1', name: 'Test Workspace', slug: 'test' },
        role: { key: role, name: role === 'admin' ? 'Admin' : 'Viewer', level: role === 'admin' ? 100 : 10 },
        joined_at: null,
      },
    ],
    active_workspace: {
      id: 'workspace-1',
      name: 'Test Workspace',
      slug: 'test',
      role: { key: role, name: role === 'admin' ? 'Admin' : 'Viewer', level: role === 'admin' ? 100 : 10 },
      permissions: role === 'admin' ? ADMIN_PERMISSIONS : VIEWER_PERMISSIONS,
    },
  };
}

function Harness() {
  const s = useAppStore();
  const [findingId, setFindingId] = useState<string | null>(null);
  return (
    <div>
      <span data-testid="loading">{String(s.loading)}</span>
      <span data-testid="saveError">{s.saveError ?? ''}</span>
      <span data-testid="saving">{String(s.saving)}</span>
      <span data-testid="score">{s.score}</span>
      <span data-testid="band">{s.band}</span>
      <span data-testid="pending">{s.pendingCount}</span>
      <span data-testid="hasFindings">{String(s.hasFindings)}</span>
      <span data-testid="scansJson">{JSON.stringify(s.scans)}</span>
      <span data-testid="findingsJson">{JSON.stringify(s.findings)}</span>
      <span data-testid="reconCount">{s.recon.length}</span>
      <span data-testid="snapshotCount">{s.snapshots.length}</span>
      <span data-testid="activityJson">{JSON.stringify(s.activity.map((a) => a.action))}</span>
      <button
        data-testid="setup"
        onClick={() => {
          const a = s.createAssessment({ name: 'Test assessment', assessor: 'Assessor' });
          if (a) {
            const f = s.createFinding(a.id, { severity: 'High', title: 'Test finding', endpoint: 'GET /' });
            if (f) setFindingId(f.id);
          }
        }}
      >
        setup
      </button>
      <button data-testid="confirm" onClick={() => { if (findingId) s.setVerdict(findingId, 'Confirmed'); }}>confirm</button>
      <button data-testid="fix" onClick={() => { if (findingId) s.markFixed(findingId, 'retested ok'); }}>fix</button>
      <button data-testid="fix-no-note" onClick={() => { if (findingId) s.markFixed(findingId, ''); }}>fix-no-note</button>
      <button data-testid="reject-no-note" onClick={() => { if (findingId) s.setVerdict(findingId, 'Rejected'); }}>reject-no-note</button>
      <button data-testid="retry-save" onClick={() => void s.retrySave()}>retry-save</button>
      <button
        data-testid="nuclei-workflow"
        onClick={() => {
          const a = s.createAssessment({ name: 'Nuclei audit', assessor: 'Assessor' });
          if (!a) return;
          const jsonl = [
            JSON.stringify({
              'template-id': 'git-config',
              info: { name: 'Git Config Exposure', severity: 'medium', remediation: 'Block .git' },
              host: 'https://example.com',
              'matched-at': 'https://example.com/.git/config',
            }),
            JSON.stringify({
              'template-id': 'tech-detect',
              info: { name: 'Nginx Detected', severity: 'info' },
              host: 'https://example.com',
              'matched-at': 'https://example.com/',
            }),
          ].join('\n');
          const preview1 = s.previewNuclei(a.id, jsonl);
          const import1 = s.importNuclei(a.id, 'report.jsonl', jsonl);
          const preview2 = s.previewNuclei(a.id, jsonl);
          const import2 = s.importNuclei(a.id, 'report-dup.jsonl', jsonl);
          const importEmpty = s.importNuclei(a.id, 'empty.jsonl', '');
          (window as unknown as Record<string, unknown>).__nucleiTest = {
            preview1,
            import1,
            preview2,
            import2,
            importEmpty,
            jsonl,
          };
        }}
      >
        nuclei-workflow
      </button>
    </div>
  );
}

async function renderHarness(role: 'admin' | 'viewer' = 'admin') {
  const utils = render(
    <SessionProvider initialSession={sessionFor(role)}>
      <AppStoreProvider>
        <Harness />
      </AppStoreProvider>
    </SessionProvider>,
  );
  await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
  return utils;
}

describe('AppStore (empty start, scoring, Fixed rule, permissions)', () => {
  beforeEach(async () => {
    cleanup();
    await repository.clear();
  });

  it('starts empty: score 100, no findings, no pending', async () => {
    await renderHarness();
    expect(screen.getByTestId('score').textContent).toBe('100');
    expect(screen.getByTestId('band').textContent).toBe('Strong');
    expect(screen.getByTestId('hasFindings').textContent).toBe('false');
    expect(screen.getByTestId('pending').textContent).toBe('0');
  });

  it('a Pending High finding does not deduct', async () => {
    await renderHarness();
    fireEvent.click(screen.getByTestId('setup'));
    expect(screen.getByTestId('hasFindings').textContent).toBe('true');
    expect(screen.getByTestId('score').textContent).toBe('100');
  });

  it('confirming a High finding deducts 15; marking Fixed returns it', async () => {
    await renderHarness();
    fireEvent.click(screen.getByTestId('setup'));
    fireEvent.click(screen.getByTestId('confirm'));
    expect(screen.getByTestId('score').textContent).toBe('85');
    fireEvent.click(screen.getByTestId('fix'));
    expect(screen.getByTestId('score').textContent).toBe('100');
  });

  it('marking Fixed requires a retest note (rule enforced)', async () => {
    await renderHarness();
    fireEvent.click(screen.getByTestId('setup'));
    fireEvent.click(screen.getByTestId('confirm'));
    fireEvent.click(screen.getByTestId('fix-no-note'));
    expect(screen.getByTestId('score').textContent).toBe('85'); // still deducting
  });

  it('rejecting requires a note', async () => {
    await renderHarness();
    fireEvent.click(screen.getByTestId('setup'));
    fireEvent.click(screen.getByTestId('reject-no-note'));
    expect(screen.getByTestId('pending').textContent).toBe('1'); // still pending
  });

  it('a user without findings.verify cannot change findings', async () => {
    await renderHarness('viewer');
    fireEvent.click(screen.getByTestId('setup'));
    fireEvent.click(screen.getByTestId('confirm'));
    expect(screen.getByTestId('score').textContent).toBe('100'); // unchanged
    expect(screen.getByTestId('pending').textContent).toBe('1');
  });

  it('does not load workspace data before authentication', async () => {
    const loadSpy = vi.spyOn(repository, 'loadWorkspace');
    try {
      render(
        <SessionProvider initialSession={null}>
          <AppStoreProvider>
            <Harness />
          </AppStoreProvider>
        </SessionProvider>,
      );
      await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
      expect(loadSpy).not.toHaveBeenCalled();
      expect(screen.getByTestId('saveError').textContent).toBe('');
    } finally {
      loadSpy.mockRestore();
    }
  });

  it('surfaces a failed save and retries the current workspace', async () => {
    const saveSpy = vi.spyOn(repository, 'saveWorkspace').mockRejectedValue(new Error('offline'));
    try {
      await renderHarness();
      fireEvent.click(screen.getByTestId('setup'));
      await waitFor(() => expect(screen.getByTestId('saveError').textContent).toContain('offline'));

      saveSpy.mockRestore();
      fireEvent.click(screen.getByTestId('retry-save'));
      await waitFor(() => expect(screen.getByTestId('saveError').textContent).toBe(''));
    } finally {
      if (vi.isMockFunction(repository.saveWorkspace)) {
        saveSpy.mockRestore();
      }
    }
  });

  it('previews and imports Nuclei JSONL as Pending findings, deduplicates, preserves raw output, and handles empty reports', async () => {
    await renderHarness();
    fireEvent.click(screen.getByTestId('nuclei-workflow'));

    const results = (window as unknown as Record<string, unknown>).__nucleiTest as {
      preview1: { total: number; newCount: number; duplicateCount: number; bySeverity: Record<string, number> };
      import1: { findingsCreated: number; skipped: number; scanId: string };
      preview2: { total: number; newCount: number; duplicateCount: number };
      import2: { findingsCreated: number; skipped: number; scanId: string };
      importEmpty: { findingsCreated: number; skipped: number; scanId: string };
      jsonl: string;
    };

    expect(results.preview1).toEqual({
      total: 2,
      newCount: 2,
      duplicateCount: 0,
      bySeverity: { Critical: 0, High: 0, Medium: 1, Low: 0, Informational: 1 },
    });
    expect(results.import1.findingsCreated).toBe(2);
    expect(results.import1.skipped).toBe(0);

    expect(results.preview2.newCount).toBe(0);
    expect(results.preview2.duplicateCount).toBe(2);
    expect(results.import2.findingsCreated).toBe(0);
    expect(results.import2.skipped).toBe(2);

    expect(results.importEmpty.findingsCreated).toBe(0);
    expect(results.importEmpty.skipped).toBe(0);

    const findings = JSON.parse(screen.getByTestId('findingsJson').textContent ?? '[]') as {
      status: string;
      source: string;
      severity: string;
      fix: string;
    }[];
    expect(findings).toHaveLength(2);
    expect(findings.every((f) => f.status === 'Pending')).toBe(true);
    expect(findings.every((f) => f.source === 'Nuclei')).toBe(true);
    expect(findings[0]!.fix).toBe('Block .git');
    expect(findings[1]!.fix).toContain('Review the matched Nuclei template');

    const scans = JSON.parse(screen.getByTestId('scansJson').textContent ?? '[]') as {
      tool: string;
      sourceFile: string;
      issueCount?: number;
      findingCount: number;
      alertCount: number;
      hostCount: number;
      openPortCount: number;
      rawOutput: string;
    }[];
    expect(scans).toHaveLength(3);
    const firstScan = scans.find((s) => s.sourceFile === 'report.jsonl')!;
    expect(firstScan.tool).toBe('Nuclei');
    expect(firstScan.issueCount).toBe(2);
    expect(firstScan.findingCount).toBe(2);
    expect(firstScan.alertCount).toBe(0);
    expect(firstScan.hostCount).toBe(0);
    expect(firstScan.openPortCount).toBe(0);
    expect(firstScan.rawOutput).toBe(results.jsonl);

    const emptyScan = scans.find((s) => s.sourceFile === 'empty.jsonl')!;
    expect(emptyScan.tool).toBe('Nuclei');
    expect(emptyScan.issueCount).toBe(0);
    expect(emptyScan.findingCount).toBe(0);
    expect(emptyScan.rawOutput).toBe('');

    expect(screen.getByTestId('reconCount').textContent).toBe('0');
    expect(Number(screen.getByTestId('snapshotCount').textContent)).toBe(1);
    expect(screen.getByTestId('activityJson').textContent).toContain('Imported Nuclei report');
  });
});
