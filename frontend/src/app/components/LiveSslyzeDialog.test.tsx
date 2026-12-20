// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Assessment, Target } from '../../types';
import { LiveSslyzeDialog } from './LiveSslyzeDialog';

const startSslyzeScan = vi.fn();
const getSslyzeScan = vi.fn();
const fetchSslyzeReport = vi.fn();
const sslyzeHealth = vi.fn();
const sleep = vi.fn(async (_ms: number) => {});

vi.mock('../../lib/scannerApi', () => ({
  startSslyzeScan: (...args: unknown[]) => startSslyzeScan(...args),
  getSslyzeScan: (...args: unknown[]) => getSslyzeScan(...args),
  fetchSslyzeReport: (...args: unknown[]) => fetchSslyzeReport(...args),
  sslyzeHealth: (...args: unknown[]) => sslyzeHealth(...args),
  sleep: (ms: number) => sleep(ms),
}));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  sslyzeHealth.mockRejectedValue(new Error('health endpoint unavailable'));
});

const SCAN_ID = '01M97GCHMRRYFG9SNQKH0TDCG7';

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

const reportText = JSON.stringify({
  server_scan_results: [
    {
      server_location: { hostname: 'example.com', port: 443 },
      connectivity_status: 'COMPLETED',
      scan_result: {
        heartbleed: { status: 'COMPLETED', result: { is_vulnerable_to_heartbleed: true } },
      },
    },
  ],
});

const cleanReportText = JSON.stringify({
  server_scan_results: [
    {
      server_location: { hostname: 'example.com', port: 443 },
      connectivity_status: 'COMPLETED',
      scan_result: {
        heartbleed: { status: 'COMPLETED', result: { is_vulnerable_to_heartbleed: false } },
      },
    },
  ],
});

const pendingScan = {
  id: SCAN_ID,
  status: 'pending',
  progress: 0,
  message: 'Queued',
  profile: 'tls',
  report_available: false,
  url: 'https://example.com',
};

const completedScan = {
  id: SCAN_ID,
  status: 'completed',
  progress: 100,
  message: 'Scan complete',
  profile: 'tls',
  report_available: true,
  url: 'https://example.com',
};

function renderDialog(
  overrides: Partial<{
    targets: Target[];
    canMutate: boolean;
    onClose: () => void;
    previewSslyze: (assessmentId: string, text: string) => {
      total: number;
      newCount: number;
      duplicateCount: number;
      bySeverity: Record<string, number>;
    };
    importSslyze: (assessmentId: string, fileName: string, text: string) => {
      findingsCreated: number;
      skipped: number;
      scanId: string;
    };
  }> = {},
) {
  const previewSslyze =
    overrides.previewSslyze ??
    vi.fn(() => ({
      total: 1,
      newCount: 1,
      duplicateCount: 0,
      bySeverity: { Critical: 1, High: 0, Medium: 0, Low: 0, Informational: 0 },
    }));
  const importSslyze =
    overrides.importSslyze ??
    vi.fn(() => ({
      findingsCreated: 1,
      skipped: 0,
      scanId: 'S-1',
    }));
  const onClose = overrides.onClose ?? vi.fn();

  return {
    previewSslyze,
    importSslyze,
    onClose,
    ...render(
      <LiveSslyzeDialog
        assessment={assessment}
        targets={overrides.targets ?? [target]}
        canMutate={overrides.canMutate ?? true}
        previewSslyze={previewSslyze}
        importSslyze={importSslyze}
        onClose={onClose}
      />,
    ),
  };
}

describe('LiveSslyzeDialog', () => {
  it('shows the fixed TLS profile and requires authorization without checking availability up front', () => {
    renderDialog();

    const runScan = screen.getByRole('button', { name: 'Run scan' }) as HTMLButtonElement;
    expect(runScan.disabled).toBe(true);

    expect(
      screen.getByText(
        'TLS configuration scan: certificate chain, protocol versions, cipher suites, and known TLS issues.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole('checkbox', {
        name: 'I am authorized to test this target and have permission to run this scan.',
      }),
    ).toBeTruthy();
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    expect(screen.queryByRole('combobox', { name: /profile/i })).toBeNull();
    expect(screen.queryByText(/SSLyze is not installed or cannot run/i)).toBeNull();
    expect(screen.queryByText(/Manual SSLyze JSON import is still available/i)).toBeNull();
    expect(sslyzeHealth).not.toHaveBeenCalled();
    expect(startSslyzeScan).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/URL/i), { target: { value: 'https://example.com' } });
    expect(runScan.disabled).toBe(true);

    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'I am authorized to test this target and have permission to run this scan.',
      }),
    );
    expect(runScan.disabled).toBe(false);
  });

  it('shows unavailable guidance only after a start request fails because SSLyze is missing', async () => {
    startSslyzeScan.mockRejectedValueOnce(
      new Error('SSLyze is not installed. Set SSLYZE_PATH or install SSLyze and make sslyze available on PATH.'),
    );

    renderDialog();
    fireEvent.change(screen.getByLabelText(/URL/i), { target: { value: 'https://example.com' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /I am authorized to test this target/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Run scan' }));

    await waitFor(() =>
      expect(
        screen.getByText(
          'SSLyze is not installed or cannot run. Manual SSLyze JSON import is still available.',
        ),
      ).toBeTruthy(),
    );
    expect(startSslyzeScan).toHaveBeenCalledTimes(1);
    expect(sslyzeHealth).not.toHaveBeenCalled();
  });

  it('maps a terminal failed scan error to the unavailable message without fetching a report', async () => {
    startSslyzeScan.mockResolvedValue(pendingScan);
    getSslyzeScan.mockResolvedValue({
      ...pendingScan,
      status: 'failed',
      progress: 100,
      message: 'Scan failed',
      error: 'SSLyze is not installed. Set SSLYZE_PATH or install SSLyze and make sslyze available on PATH.',
    });

    renderDialog();
    fireEvent.click(screen.getByRole('checkbox', { name: /I am authorized to test this target/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Run scan' }));

    await waitFor(() =>
      expect(
        screen.getByText(
          'SSLyze is not installed or cannot run. Manual SSLyze JSON import is still available.',
        ),
      ).toBeTruthy(),
    );
    expect(fetchSslyzeReport).not.toHaveBeenCalled();
    expect(sslyzeHealth).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Run another scan' })).toBeTruthy();
  });

  it('sends only the fixed tls profile fields, polls to completion, previews, and imports the report', async () => {
    startSslyzeScan.mockResolvedValue(pendingScan);
    getSslyzeScan.mockResolvedValue(completedScan);
    fetchSslyzeReport.mockResolvedValue(reportText);

    const { importSslyze, previewSslyze, onClose } = renderDialog();

    fireEvent.click(screen.getByRole('checkbox', { name: /I am authorized to test this target/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Run scan' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Import results' })).toBeTruthy());

    expect(startSslyzeScan).toHaveBeenCalledWith({
      url: 'https://example.com',
      profile: 'tls',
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
    expect(sleep).toHaveBeenCalledWith(1500);
    expect(getSslyzeScan).toHaveBeenCalledWith(SCAN_ID);
    expect(fetchSslyzeReport).toHaveBeenCalledWith(SCAN_ID);
    expect(previewSslyze).toHaveBeenCalledWith('A-1', reportText);
    expect(screen.getByText('1 finding found, 0 duplicates.')).toBeTruthy();
    expect(sslyzeHealth).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Import results' }));

    expect(importSslyze).toHaveBeenCalledWith('A-1', `live-sslyze-${SCAN_ID}.json`, reportText);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('records a zero-finding completed scan without creating findings', async () => {
    startSslyzeScan.mockResolvedValue(pendingScan);
    getSslyzeScan.mockResolvedValue(completedScan);
    fetchSslyzeReport.mockResolvedValue(cleanReportText);

    const { importSslyze, previewSslyze } = renderDialog({
      previewSslyze: vi.fn(() => ({
        total: 0,
        newCount: 0,
        duplicateCount: 0,
        bySeverity: { Critical: 0, High: 0, Medium: 0, Low: 0, Informational: 0 },
      })),
    });

    fireEvent.click(screen.getByRole('checkbox', { name: /I am authorized to test this target/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Run scan' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Record scan' })).toBeTruthy());
    expect(previewSslyze).toHaveBeenCalledWith('A-1', cleanReportText);
    expect(screen.getByText(/0 TLS findings were reported for this target/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Import results' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Record scan' }));

    expect(importSslyze).toHaveBeenCalledWith('A-1', `live-sslyze-${SCAN_ID}.json`, cleanReportText);
  });

  it('surfaces a failed scan without attempting to fetch a report', async () => {
    startSslyzeScan.mockResolvedValue(pendingScan);
    getSslyzeScan.mockResolvedValue({
      ...pendingScan,
      status: 'failed',
      progress: 100,
      message: 'Scan failed',
      error: 'Another SSLyze scan is already running.',
    });

    renderDialog();

    fireEvent.click(screen.getByRole('checkbox', { name: /I am authorized to test this target/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Run scan' }));

    await waitFor(() =>
      expect(screen.getAllByText(/Another SSLyze scan is already running/i).length).toBeGreaterThan(0),
    );
    expect(screen.queryByText(/SSLyze is not installed or cannot run/i)).toBeNull();
    expect(fetchSslyzeReport).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Run another scan' })).toBeTruthy();
  });

  it('stops polling when unmounted', async () => {
    startSslyzeScan.mockResolvedValue(pendingScan);
    let resolveSleep: (() => void) | undefined;
    sleep.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveSleep = resolve;
        }),
    );

    const { unmount } = renderDialog();
    fireEvent.click(screen.getByRole('checkbox', { name: /I am authorized to test this target/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Run scan' }));

    await waitFor(() => expect(sleep).toHaveBeenCalled());
    unmount();
    await act(async () => {
      resolveSleep?.();
    });

    expect(getSslyzeScan).not.toHaveBeenCalled();
    expect(sslyzeHealth).not.toHaveBeenCalled();
  });
});
