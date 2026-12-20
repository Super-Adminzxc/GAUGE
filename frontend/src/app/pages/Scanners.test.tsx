// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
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

const SSLYZE_JSON = readFileSync('src/test/fixtures/sslyze-report.json', 'utf8');

function attachFileText(file: File, text: string): File {
  Object.defineProperty(file, 'text', { value: async () => text });
  return file;
}

describe('Scanners page (Nuclei and SSLyze integration)', () => {
  beforeEach(async () => {
    cleanup();
    await repository.clear();
  });

  afterEach(cleanup);

  it('renders OWASP ZAP, Nmap, Nuclei, then SSLyze in the .tool-grid', async () => {
    const { container } = await renderScanners();
    const grid = container.querySelector('.tool-grid');
    expect(grid).toBeTruthy();

    const cards = Array.from(grid!.querySelectorAll(':scope > section.tool-card'));
    expect(cards.map((c) => c.getAttribute('aria-labelledby'))).toEqual([
      'zap-card',
      'nmap-card',
      'nuclei-card',
      'sslyze-card',
    ]);

    // The SSLyze card is inserted immediately after the Nuclei card.
    expect(cards[2]!.nextElementSibling).toBe(cards[3]);

    // Empty state mentions SSLyze, and tool filter contains SSLyze.
    expect(screen.getByText(/Import a ZAP, Nmap, Nuclei, or SSLyze report/i)).toBeTruthy();
    const select = screen.getByLabelText(/Filter by tool/i) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual([
      '',
      'OWASP ZAP',
      'Nmap',
      'Nuclei',
      'SSLyze',
    ]);
  });

  it('opens the LiveSslyzeDialog from the SSLyze card Run scan button', async () => {
    await renderScanners();
    fireEvent.click(screen.getByTestId('seed-assessment'));

    const sslyzeCard = screen.getByRole('region', { name: 'SSLyze' });
    fireEvent.click(within(sslyzeCard).getByRole('button', { name: /Run scan/i }));

    await waitFor(() => expect(screen.getByRole('heading', { name: /Run SSLyze scan/i })).toBeTruthy());
  });

  it('opens the SSLyze JSON import modal, rejects empty files, previews, imports, and filters scan history', async () => {
    await renderScanners();
    fireEvent.click(screen.getByTestId('seed-assessment'));

    const sslyzeCard = screen.getByRole('region', { name: 'SSLyze' });
    fireEvent.click(within(sslyzeCard).getByRole('button', { name: /Import SSLyze JSON/i }));

    expect(screen.getByRole('heading', { name: 'Import SSLyze JSON' })).toBeTruthy();
    expect(within(screen.getByRole('dialog')).getByText(
      'sslyze --json_out report.json --certinfo --tlsv1_2 --tlsv1_3 <authorized host>:443',
    )).toBeTruthy();

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput.accept).toBe('.json,application/json');

    const empty = attachFileText(new File([''], 'empty.json', { type: 'application/json' }), ' \n ');
    fireEvent.change(fileInput, { target: { files: [empty] } });
    await waitFor(() => expect(screen.getByText('That file is empty.')).toBeTruthy());
    expect(screen.queryByRole('checkbox')).toBeNull();

    const file = attachFileText(new File([SSLYZE_JSON], 'sslyze-report.json', { type: 'application/json' }), SSLYZE_JSON);
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => expect(screen.getByText(/9 results found, 0 duplicates/i)).toBeTruthy());
    expect(screen.getByText(/9 new Pending findings will be created/i)).toBeTruthy();
    expect(
      screen.getByText('Critical: 1 · High: 6 · Medium: 2 · Low: 0 · Informational: 0'),
    ).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Import' }));

    await waitFor(() => expect(screen.getByText('9 results · 9 findings')).toBeTruthy());

    // The SSLyze scan row opens detail with a View findings link, not recon.
    fireEvent.click(screen.getByText('sslyze-report.json'));
    await waitFor(() => expect(screen.getByRole('link', { name: /View findings/i })).toBeTruthy());
    expect(screen.queryByRole('link', { name: /View recon/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    const filter = screen.getByLabelText(/Filter by tool/i) as HTMLSelectElement;
    expect(Array.from(filter.options).map((o) => o.value)).toEqual([
      '',
      'OWASP ZAP',
      'Nmap',
      'Nuclei',
      'SSLyze',
    ]);

    fireEvent.change(filter, { target: { value: 'Nuclei' } });
    expect(screen.queryByText('sslyze-report.json')).toBeNull();
    expect(screen.getByText(/Import a ZAP, Nmap, Nuclei, or SSLyze report/i)).toBeTruthy();

    fireEvent.change(filter, { target: { value: 'SSLyze' } });
    expect(screen.getByText('sslyze-report.json')).toBeTruthy();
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
