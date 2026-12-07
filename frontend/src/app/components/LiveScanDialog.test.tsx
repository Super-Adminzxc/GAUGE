// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Assessment, Target } from '../../types';
import { LiveScanDialog } from './LiveScanDialog';

const startScan = vi.fn();
const getScan = vi.fn();
const fetchScanReport = vi.fn();
const scannerHealth = vi.fn();
const sleep = vi.fn(async (_ms: number) => {});

vi.mock('../../lib/scannerApi', () => ({
  startScan: (...args: unknown[]) => startScan(...args),
  getScan: (...args: unknown[]) => getScan(...args),
  fetchScanReport: (...args: unknown[]) => fetchScanReport(...args),
  scannerHealth: () => scannerHealth(),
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
  authorizedIps: [],
  ports: '',
  includedEndpoints: [],
  exclusions: [],
  authorizationReference: 'ASSESSMENT-123',
  validFrom: '2026-01-01',
  validUntil: '2026-12-31',
};

function renderDialog(
  importZap = vi.fn((_assessmentId: string, _fileName: string, _text: string) => ({ findingsCreated: 1, skipped: 0, scanId: 'S-1' })),
) {
  return {
    importZap,
    ...render(
      <LiveScanDialog
        assessment={assessment}
        targets={[target]}
        canMutate
        previewZap={() => ({ total: 1, newCount: 1, duplicateCount: 0, alerts: [{ pluginId: '10038', title: 'CSP Header Not Set', risk: 'Medium' }] })}
        importZap={importZap}
        onClose={() => {}}
      />,
    ),
  };
}

describe('LiveScanDialog', () => {
  it('prefills an authorized target URL, scans, then imports via importZap', async () => {
    scannerHealth.mockResolvedValue({ ok: true, zap: { installed: true } });
    startScan.mockResolvedValue({ id: '01M97GCHMRRYFG9SNQKH0TDCG7', status: 'pending', progress: 0, message: 'Queued', report_available: false });
    getScan.mockResolvedValue({
      id: '01M97GCHMRRYFG9SNQKH0TDCG7',
      status: 'completed',
      progress: 100,
      message: 'Scan complete',
      report_available: true,
      alert_count: 1,
      instance_count: 1,
    });
    fetchScanReport.mockResolvedValue('{"@programName":"ZAP","site":[]}');

    const { importZap } = renderDialog();

    // An existing assessment target is prefilled.
    const urlInput = screen.getByRole('textbox', { name: /URL/i }) as HTMLInputElement;
    expect(urlInput.value).toBe('https://example.com');

    fireEvent.click(screen.getByRole('checkbox', { name: /I am authorized/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Run scan' }));

    await waitFor(() => expect(screen.getByRole('button', { name: /Import 1 finding/i })).toBeTruthy());

    // Start payload carries the existing target + confirmation, baseline by default.
    const payload = startScan.mock.calls[0][0];
    expect(payload.url).toBe('https://example.com');
    expect(payload.profile).toBe('baseline');
    expect(payload.confirm_authorized).toBe(true);
    expect(payload.assessment_id).toBe('A-1');
    expect(payload.target_id).toBe('T-1');
    expect(payload.target.domain).toBe('example.com');
    expect(payload.target.authorization_reference).toBe('ASSESSMENT-123');

    fireEvent.click(screen.getByRole('button', { name: /Import 1 finding/i }));

    expect(importZap).toHaveBeenCalledOnce();
    const [assessmentId, fileName, text] = importZap.mock.calls[0]!;
    expect(assessmentId).toBe('A-1');
    expect(fileName).toMatch(/live-zap-/);
    expect(text).toContain('@programName');
  });

  it('requires explicit authorization confirmation before starting', () => {
    scannerHealth.mockResolvedValue({ ok: true });
    renderDialog();

    const runScan = screen.getByRole('button', { name: 'Run scan' }) as HTMLButtonElement;
    expect(runScan.disabled).toBe(true);

    fireEvent.click(runScan); // disabled: no handler runs
    expect(startScan).not.toHaveBeenCalled();
  });
});
