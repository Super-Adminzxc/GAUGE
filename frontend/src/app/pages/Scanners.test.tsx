// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SessionProvider } from '../../auth/SessionContext';
import type { AuthSession } from '../../auth/types';
import { AppStoreProvider, useAppStore } from '../../store/AppStore';
import { repository } from '../../data/repository';
import { Scanners } from './Scanners';

vi.mock('../../data/repository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../data/repository')>();
  const { createMemoryRepository } = await import('../../test/memoryRepository');
  return { ...actual, repository: createMemoryRepository() };
});

vi.mock('../../lib/scannerApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/scannerApi')>();
  return {
    ...actual,
    nucleiHealth: vi.fn(async () => ({ ok: false, nuclei: { installed: false } })),
  };
});

const ADMIN_SESSION: AuthSession = {
  user: {
    id: 'user-1',
    name: 'Admin User',
    email: 'admin@gauge.test',
    status: 'active',
    email_verified_at: null,
    last_login_at: null,
    created_at: null,
  },
  memberships: [
    {
      workspace: { id: 'ws-1', name: 'Test WS', slug: 'test-ws' },
      role: { key: 'admin', name: 'Admin', level: 100 },
      joined_at: null,
    },
  ],
  active_workspace: {
    id: 'ws-1',
    name: 'Test WS',
    slug: 'test-ws',
    role: { key: 'admin', name: 'Admin', level: 100 },
    permissions: [
      'workspace.view',
      'assessments.view',
      'assessments.create',
      'targets.create',
      'scans.view',
      'scans.run',
      'findings.view',
      'findings.create',
      'reports.view',
    ],
  },
};

function SeedHelper() {
  const store = useAppStore();
  return (
    <button
      type="button"
      data-testid="seed-assessment"
      onClick={() => {
        store.createAssessment({ name: 'RM ERP Audit', assessor: 'Assessor' });
      }}
    >
      seed
    </button>
  );
}

async function renderScanners() {
  const utils = render(
    <MemoryRouter>
      <SessionProvider initialSession={ADMIN_SESSION}>
        <AppStoreProvider>
          <SeedHelper />
          <Scanners />
        </AppStoreProvider>
      </SessionProvider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.getByRole('heading', { name: 'OWASP ZAP' })).toBeTruthy());
  return utils;
}

describe('Scanners page (Nuclei integration)', () => {
  beforeEach(async () => {
    cleanup();
    await repository.clear();
  });

  afterEach(cleanup);

  it('renders OWASP ZAP and Nmap first, then Nuclei in the next row of .tool-grid', async () => {
    const { container } = await renderScanners();
    const grid = container.querySelector('.tool-grid');
    expect(grid).toBeTruthy();

    const cards = Array.from(grid!.querySelectorAll(':scope > section.tool-card'));
    expect(cards.map((c) => c.getAttribute('aria-labelledby'))).toEqual(['zap-card', 'nmap-card', 'nuclei-card']);

    // Empty state mentions Nuclei, and tool filter contains Nuclei
    expect(screen.getByText(/Import a ZAP, Nmap, or Nuclei report/i)).toBeTruthy();
    const select = screen.getByLabelText(/Filter by tool/i) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['', 'OWASP ZAP', 'Nmap', 'Nuclei']);
  });

  it('opens the LiveNucleiDialog from the Nuclei card Run scan button', async () => {
    await renderScanners();
    fireEvent.click(screen.getByTestId('seed-assessment'));

    const nucleiCard = screen.getByRole('region', { name: 'Nuclei' });
    fireEvent.click(within(nucleiCard).getByRole('button', { name: /Run scan/i }));

    await waitFor(() => expect(screen.getByRole('heading', { name: /Run Nuclei scan/i })).toBeTruthy());
  });

  it('opens the Nuclei import modal, validates input, previews, imports, and filters scan history', async () => {
    await renderScanners();
    fireEvent.click(screen.getByTestId('seed-assessment'));

    const nucleiCard = screen.getByRole('region', { name: 'Nuclei' });
    fireEvent.click(within(nucleiCard).getByRole('button', { name: /Import Nuclei JSONL/i }));

    expect(screen.getByRole('heading', { name: 'Import Nuclei JSONL' })).toBeTruthy();
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput.accept).toBe('.json,.jsonl,application/json,application/x-ndjson');

    const jsonl = JSON.stringify({
      'template-id': 'git-config',
      info: { name: 'Git Config Exposure', severity: 'medium' },
      host: 'https://example.com',
      'matched-at': 'https://example.com/.git/config',
    });

    const file = new File([jsonl], 'report.jsonl', { type: 'application/x-ndjson' });
    Object.defineProperty(file, 'text', { value: async () => jsonl });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => expect(screen.getByText(/1 result found, 0 duplicates/i)).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Import' }));

    await waitFor(() => expect(screen.getByText('1 results · 1 findings')).toBeTruthy());

    // Clicking the scan row opens detail dialog linking to Findings
    fireEvent.click(screen.getByText('report.jsonl'));
    await waitFor(() => expect(screen.getByRole('link', { name: /View findings/i })).toBeTruthy());
  });
});
