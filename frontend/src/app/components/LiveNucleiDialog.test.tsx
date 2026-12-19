// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Assessment, Target } from '../../types';
import { LiveNucleiDialog } from './LiveNucleiDialog';

const startNucleiScan = vi.fn();
const getNucleiScan = vi.fn();
const fetchNucleiReport = vi.fn();
const sleep = vi.fn(async (_ms: number) => {});

vi.mock('../../lib/scannerApi', () => ({
  startNucleiScan: (...args: unknown[]) => startNucleiScan(...args),
  getNucleiScan: (...args: unknown[]) => getNucleiScan(...args),
  fetchNucleiReport: (...args: unknown[]) => fetchNucleiReport(...args),
  sleep: (ms: number) => sleep(ms),
}));

afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

const assessment: Assessment = {
  id: 'A-1',
  name: 'Example audit',
  targetId: 'T-1',
  status: 'Draft',
  created: '2026-12-01',
  updated: '2026-12-01',
  assessor: 'Tester',
};

const target: Target = {
  id: 'T-1',
  assessmentId: 'A-1',
  name: 'Example',
  url: 'https://example.com',
  domain: 'example.com',
  authorizedIps: ['93.184.216.34'],
  ports: '',
  includedEndpoints: [],
  exclusions: ['/logout'],
  authorizationReference: 'AUTH-2026-001',
  validFrom: '2026-01-01',
  validUntil: '2026-12-31',
};

const jsonl =
  '{"template-id":"git-config","info":{"name":"Git Config Exposure","severity":"medium"},"host":"https://example.com","matched-at":"https://example.com/.git/config"}\n';

function renderDialog(
  importNuclei = vi.fn((_assessmentId: string, _fileName: string, _text: string) => ({
    findingsCreated: 1,
    skipped: 0,
    scanId: 'S-1',
  })),
) {
  const previewNuclei = vi.fn(() => ({
    total: 1,
    newCount: 1,
    duplicateCount: 0,
    bySeverity: { Critical: 0, High: 0, Medium: 1, Low: 0, Informational: 0 },
  }));

  return {
    importNuclei,
    previewNuclei,
    ...render(
      <LiveNucleiDialog
        assessment={assessment}
        targets={[target]}
        canMutate
        previewNuclei={previewNuclei}
        importNuclei={importNuclei}
        onClose={() => {}}
      />,
    ),
  };
}

describe('LiveNucleiDialog', () => {
  it('requires authorization confirmation before starting', () => {
    renderDialog();

    const runScan = screen.getByRole('button', { name: 'Run scan' }) as HTMLButtonElement;
    expect(runScan.disabled).toBe(true);
    expect(screen.getByText(/Safe templates: CVE, exposure, misconfig, tech/i)).toBeTruthy();

    fireEvent.click(runScan);
    expect(startNucleiScan).not.toHaveBeenCalled();
  });

  it('lets the user start a scan without an upfront unavailable warning', () => {
    renderDialog();

    expect(screen.queryByText(/Nuclei is not installed or cannot run/i)).toBeNull();
    expect(screen.queryByText(/Manual Nuclei JSONL import is still available/i)).toBeNull();
    expect(startNucleiScan).not.toHaveBeenCalled();
  });

  it('shows unavailable guidance only after a scan fails because Nuclei is missing', async () => {
    startNucleiScan.mockResolvedValue({
      id: '01M97GCHMRRYFG9SNQKH0TDCG7',
      status: 'pending',
      progress: 0,
      message: 'Queued',
      profile: 'safe',
      report_available: false,
      url: 'https://example.com',
    });
    getNucleiScan.mockResolvedValue({
      id: '01M97GCHMRRYFG9SNQKH0TDCG7',
      status: 'failed',
      progress: 100,
      message: 'Scan failed',
      profile: 'safe',
      report_available: false,
      url: 'https://example.com',
      error: 'Nuclei is not installed. Set NUCLEI_PATH or install Nuclei and make nuclei available on PATH.',
    });

    renderDialog();

    fireEvent.click(screen.getByRole('checkbox', { name: /I am authorized to test this target/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Run scan' }));

    await waitFor(() =>
      expect(
        screen.getByText(/Nuclei is not installed or cannot run\. Manual Nuclei JSONL import is still available\./i),
      ).toBeTruthy(),
    );
    expect(startNucleiScan).toHaveBeenCalledTimes(1);
  });

  it('sends only safe profile fields, polls to completion, previews, and imports the JSONL report', async () => {
    startNucleiScan.mockResolvedValue({
      id: '01M97GCHMRRYFG9SNQKH0TDCG7',
      status: 'pending',
      progress: 0,
      message: 'Queued',
      profile: 'safe',
      report_available: false,
      url: 'https://example.com',
    });
    getNucleiScan.mockResolvedValue({
      id: '01M97GCHMRRYFG9SNQKH0TDCG7',
      status: 'completed',
      progress: 100,
      message: 'Scan complete',
      profile: 'safe',
      report_available: true,
      url: 'https://example.com',
      result_count: 1,
      medium_count: 1,
    });
    fetchNucleiReport.mockResolvedValue(jsonl);

    const { importNuclei, previewNuclei } = renderDialog();

    fireEvent.click(screen.getByRole('checkbox', { name: /I am authorized to test this target/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Run scan' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Import results' })).toBeTruthy());

    const payload = startNucleiScan.mock.calls[0]![0];
    expect(payload).toEqual({
      url: 'https://example.com',
      profile: 'safe',
      assessment_id: 'A-1',
      target_id: 'T-1',
      target: {
        name: 'Example',
        domain: 'example.com',
        authorized_ips: ['93.184.216.34'],
        exclusions: ['/logout'],
        authorization_reference: 'AUTH-2026-001',
        valid_from: '2026-01-01',
        valid_until: '2026-12-31',
      },
      confirm_authorized: true,
    });
    expect(fetchNucleiReport).toHaveBeenCalledWith('01M97GCHMRRYFG9SNQKH0TDCG7');
    expect(previewNuclei).toHaveBeenCalledWith('A-1', jsonl);

    fireEvent.click(screen.getByRole('button', { name: 'Import results' }));

    expect(importNuclei).toHaveBeenCalledWith('A-1', 'live-nuclei-01M97GCHMRRYFG9SNQKH0TDCG7.jsonl', jsonl);
  });

  it('handles an empty completed scan and records a zero-result scan', async () => {
    startNucleiScan.mockResolvedValue({
      id: '01M97GCHMRRYFG9SNQKH0TDCG7',
      status: 'pending',
      progress: 0,
      message: 'Queued',
      profile: 'safe',
      report_available: false,
      url: 'https://example.com',
    });
    getNucleiScan.mockResolvedValue({
      id: '01M97GCHMRRYFG9SNQKH0TDCG7',
      status: 'completed',
      progress: 100,
      message: 'Scan complete',
      profile: 'safe',
      report_available: true,
      url: 'https://example.com',
      result_count: 0,
    });
    fetchNucleiReport.mockResolvedValue('');

    const { importNuclei, previewNuclei } = renderDialog();

    fireEvent.click(screen.getByRole('checkbox', { name: /I am authorized to test this target/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Run scan' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Record scan' })).toBeTruthy());
    expect(previewNuclei).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Record scan' }));
    expect(importNuclei).toHaveBeenCalledWith('A-1', 'live-nuclei-01M97GCHMRRYFG9SNQKH0TDCG7.jsonl', '');
  });

  it('surfaces failed scans without attempting to fetch a report', async () => {
    startNucleiScan.mockResolvedValue({
      id: '01M97GCHMRRYFG9SNQKH0TDCG7',
      status: 'pending',
      progress: 0,
      message: 'Queued',
      profile: 'safe',
      report_available: false,
      url: 'https://example.com',
    });
    getNucleiScan.mockResolvedValue({
      id: '01M97GCHMRRYFG9SNQKH0TDCG7',
      status: 'failed',
      progress: 100,
      message: 'Scan failed',
      profile: 'safe',
      report_available: false,
      url: 'https://example.com',
      error: 'Another Nuclei scan is already running.',
    });

    renderDialog();

    fireEvent.click(screen.getByRole('checkbox', { name: /I am authorized to test this target/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Run scan' }));

    await waitFor(() => expect(screen.getAllByText(/Another Nuclei scan is already running/i).length).toBeGreaterThan(0));
    expect(fetchNucleiReport).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Run another scan' })).toBeTruthy();
  });
});
