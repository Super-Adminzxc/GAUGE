// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchNucleiReport, getNucleiScan, nucleiHealth, startNucleiScan } from './scannerApi';

vi.mock('./api', () => ({
  ensureCsrfCookie: vi.fn(async () => {}),
  csrfHeaders: vi.fn(() => ({ 'X-XSRF-TOKEN': 'test-token' })),
}));

describe('scannerApi (Nuclei)', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts a safe Nuclei scan and unwraps data', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            id: '01M97GCHMRRYFG9SNQKH0TDCG7',
            status: 'pending',
            progress: 0,
            message: 'Queued',
            url: 'https://example.com',
            profile: 'safe',
            report_available: false,
          },
        }),
        { status: 202, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const res = await startNucleiScan({
      url: 'https://example.com',
      profile: 'safe',
      assessment_id: 'A-1',
      confirm_authorized: true,
    });

    expect(res.id).toBe('01M97GCHMRRYFG9SNQKH0TDCG7');
    expect(res.profile).toBe('safe');

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/v1/nuclei/scans');
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.headers['X-XSRF-TOKEN']).toBe('test-token');
    expect(JSON.parse(init.body)).toEqual({
      url: 'https://example.com',
      profile: 'safe',
      assessment_id: 'A-1',
      confirm_authorized: true,
    });
  });

  it('polls scan status and unwraps data', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            id: '01M97GCHMRRYFG9SNQKH0TDCG7',
            status: 'completed',
            progress: 100,
            message: 'Scan complete',
            url: 'https://example.com',
            profile: 'safe',
            report_available: true,
            result_count: 2,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const res = await getNucleiScan('01M97GCHMRRYFG9SNQKH0TDCG7');
    expect(res.status).toBe('completed');
    expect(res.result_count).toBe(2);
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/v1/nuclei/scans/01M97GCHMRRYFG9SNQKH0TDCG7');
  });

  it('fetches the Nuclei report with NDJSON Accept header and surfaces JSON errors', async () => {
    const jsonl = '{"template-id":"tech-detect","info":{"name":"Nginx","severity":"info"},"matched-at":"https://example.com"}\n';
    fetchMock.mockResolvedValueOnce(new Response(jsonl, { status: 200, headers: { 'Content-Type': 'application/x-ndjson' } }));

    const text = await fetchNucleiReport('01M97GCHMRRYFG9SNQKH0TDCG7');
    expect(text).toBe(jsonl);
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/v1/nuclei/scans/01M97GCHMRRYFG9SNQKH0TDCG7/report');
    expect(fetchMock.mock.calls[0]![1].headers.Accept).toBe('application/x-ndjson,application/json;q=0.8,text/plain;q=0.5');

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'The scan report is not ready.' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(fetchNucleiReport('01M97GCHMRRYFG9SNQKH0TDCG7')).rejects.toThrow('The scan report is not ready.');
  });

  it('fetches Nuclei health', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          nuclei: { installed: true, version: '3.3.7', tags: 'cve,exposure,misconfig,tech' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const res = await nucleiHealth();
    expect(res.ok).toBe(true);
    expect(res.nuclei?.version).toBe('3.3.7');
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/v1/nuclei/health');
  });
});
