// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Assessment, Target } from '../../types';
import { LiveNmapDialog } from './LiveNmapDialog';

const startNmapScan = vi.fn();
const getNmapScan = vi.fn();
const fetchNmapReport = vi.fn();
const nmapHealth = vi.fn();
const sleep = vi.fn(async (_ms: number) => {});

vi.mock('../../lib/scannerApi', () => ({
  startNmapScan: (...args: unknown[]) => startNmapScan(...args),
  getNmapScan: (...args: unknown[]) => getNmapScan(...args),
  fetchNmapReport: (...args: unknown[]) => fetchNmapReport(...args),
  nmapHealth: () => nmapHealth(),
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

const xml = '<nmaprun><host><address addr="93.184.216.34" addrtype="ipv4"/><hostname name="example.com"/><ports><port protocol="tcp" portid="80"><state state="open"/><service name="http"/></port></ports></host></nmaprun>';

function renderDialog(
  importNmap = vi.fn((_assessmentId: string, _fileName: string, _text: string, _createFindings: boolean) => ({ findingsCreated: 0, skipped: 0, scanId: 'S-1' })),
) {
  return {
    importNmap,
    ...render(
      <LiveNmapDialog
        assessment={assessment}
        targets={[target]}
        canMutate
        previewNmap={() => ({ hosts: 1, ports: 1, openPorts: 1, dns: 1 })}
        importNmap={importNmap}
        onClose={() => {}}
      />,
    ),
  };
}

describe('LiveNmapDialog', () => {
  it('prefills an authorized target URL, scans, then imports the XML report', async () => {
    nmapHealth.mockResolvedValue({ installed: true });
    startNmapScan.mockResolvedValue({ id: '01M97GCHMRRYFG9SNQKH0TDCG7', status: 'pending', progress: 0, message: 'Queued', report_available: false, url: 'https://example.com' });
    getNmapScan.mockResolvedValue({
      id: '01M97GCHMRRYFG9SNQKH0TDCG7',
      status: 'completed',
      progress: 100,
      message: 'Scan complete',
      report_available: true,
      url: 'https://example.com',
      host_count: 1,
      port_count: 1,
      open_port_count: 1,
    });
    fetchNmapReport.mockResolvedValue(xml);

    const { importNmap } = renderDialog();

    const urlInput = screen.getByRole('textbox', { name: /URL/i }) as HTMLInputElement;
    expect(urlInput.value).toBe('https://example.com');

    fireEvent.click(screen.getByRole('checkbox', { name: /I am authorized/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Run scan' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Import results' })).toBeTruthy());

    const payload = startNmapScan.mock.calls[0][0];
    expect(payload.url).toBe('https://example.com');
    expect(payload.confirm_authorized).toBe(true);
    expect(payload.assessment_id).toBe('A-1');
    expect(payload.target_id).toBe('T-1');
    expect(payload.target.domain).toBe('example.com');
    expect(payload.target.authorization_reference).toBe('ASSESSMENT-123');
    expect(payload.profile).toBeUndefined();
    expect(payload.confirm_active).toBeUndefined();
    expect(fetchNmapReport).toHaveBeenCalledWith('01M97GCHMRRYFG9SNQKH0TDCG7');

    fireEvent.click(screen.getByRole('button', { name: 'Import results' }));

    expect(importNmap).toHaveBeenCalledOnce();
    const [assessmentId, fileName, text, createFindings] = importNmap.mock.calls[0]!;
    expect(assessmentId).toBe('A-1');
    expect(fileName).toMatch(/live-nmap-.*\.xml$/);
    expect(text).toBe(xml);
    expect(createFindings).toBe(false);
  });

  it('requires explicit authorization confirmation before starting', () => {
    nmapHealth.mockResolvedValue({ installed: true });
    renderDialog();

    const runScan = screen.getByRole('button', { name: 'Run scan' }) as HTMLButtonElement;
    expect(runScan.disabled).toBe(true);

    fireEvent.click(runScan);
    expect(startNmapScan).not.toHaveBeenCalled();
  });

  it('shows no results without fetching a report for an empty completed scan', async () => {
    nmapHealth.mockResolvedValue({ installed: true });
    startNmapScan.mockResolvedValue({ id: '01M97GCHMRRYFG9SNQKH0TDCG7', status: 'pending', progress: 0, message: 'Queued', report_available: false, url: 'https://example.com' });
    getNmapScan.mockResolvedValue({
      id: '01M97GCHMRRYFG9SNQKH0TDCG7',
      status: 'completed',
      progress: 100,
      message: 'Scan complete',
      report_available: true,
      url: 'https://example.com',
      host_count: 0,
      port_count: 0,
      open_port_count: 0,
    });

    renderDialog();

    fireEvent.click(screen.getByRole('checkbox', { name: /I am authorized/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Run scan' }));

    await waitFor(() => expect(screen.getByText(/no hosts or ports were reported/i)).toBeTruthy());
    expect(fetchNmapReport).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Run another scan' }));

    expect(screen.queryByText('Scan complete')).toBeNull();
    expect(screen.queryByText(/no hosts or ports were reported/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Run scan' })).toBeTruthy();
  });
});
