// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildNucleiEvidence,
  dedupeNucleiResults,
  dedupeSslyzeResults,
  dedupeZapAlerts,
  parseNmapReport,
  parseNucleiReport,
  parseSslyzeReport,
  parseZapReport,
  type SslyzeResult,
} from './parsers';
import type { Finding } from '../types';

const ZAP_JSON = JSON.stringify({
  site: [
    {
      '@name': 'https://example.com',
      alerts: [
        {
          pluginid: '10016',
          alert: 'Content Security Policy (CSP) Header Not Set',
          riskcode: '2',
          confidence: '3',
          riskdesc: 'Medium (High)',
          confidencedesc: 'High',
          desc: 'CSP is an added layer of security.',
          solution: 'Ensure the CSP header is set.',
          reference: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP',
          cweid: '693',
          instances: [{ uri: 'https://example.com/', method: 'GET', param: '', evidence: 'Content-Security-Policy: (absent)' }],
        },
        {
          pluginid: '10017',
          alert: 'Cross-Domain JavaScript Source File Inclusion',
          riskcode: '1',
          riskdesc: 'Low (Medium)',
          desc: 'A script includes content from another domain.',
          solution: 'Host scripts locally.',
          cweid: '829',
          instances: [{ uri: 'https://example.com/app.js', method: 'GET', param: 'src', evidence: '<script src="https://other.example/x.js">' }],
        },
      ],
    },
  ],
});

const NMAP_XML = `<?xml version="1.0"?>
<nmaprun scanner="nmap" args="nmap -oX">
  <host>
    <address addr="192.0.2.10" addrtype="ipv4"/>
    <hostnames><hostname name="example.com" type="PTR"/></hostnames>
    <ports>
      <port protocol="tcp" portid="80"><state state="open"/><service name="http" product="Apache" version="2.4.41"/></port>
      <port protocol="tcp" portid="22"><state state="filtered"/><service name="ssh"/></port>
    </ports>
  </host>
</nmaprun>`;

describe('parseZapReport', () => {
  it('parses alerts and maps riskcode 3/2/1/0', () => {
    const report = parseZapReport(ZAP_JSON);
    expect(report.alerts).toHaveLength(2);
    expect(report.alerts[0].risk).toBe('Medium');
    expect(report.alerts[1].risk).toBe('Low');
    expect(report.alerts[0].title).toBe('Content Security Policy (CSP) Header Not Set');
    expect(report.alerts[0].endpoint).toBe('GET https://example.com/');
    expect(report.alerts[0].solution).toBe('Ensure the CSP header is set.');
    expect(report.alerts[0].cweid).toBe('693');
    expect(report.alerts[0].confidence).toBe('High');
    expect(report.alerts[0].reference).toContain('developer.mozilla.org');
  });

  it('falls back to the confidence code when no label is supplied', () => {
    const report = parseZapReport(
      JSON.stringify({
        site: [{ alerts: [{ pluginid: '1', alert: 'a', riskcode: '2', confidence: '1' }] }],
      }),
    );
    expect(report.alerts[0].confidence).toBe('Low');
  });

  it('maps riskcode 0 to Informational and 3 to High (no Critical)', () => {
    const report = parseZapReport(
      JSON.stringify({
        site: [{ alerts: [{ pluginid: '1', alert: 'a', riskcode: '3' }, { pluginid: '2', alert: 'b', riskcode: '0' }] }],
      }),
    );
    expect(report.alerts.map((a) => a.risk)).toEqual(['High', 'Informational']);
  });

  it('throws a friendly error for non-JSON', () => {
    expect(() => parseZapReport('not json')).toThrow(/not valid JSON/);
  });

  it('throws when there are no site entries', () => {
    expect(() => parseZapReport('{"foo": 1}')).toThrow(/site/);
  });

  it('the bundled sample fixture is a valid ZAP report', () => {
    const text = readFileSync('public/samples/owasp-zap-sample.json', 'utf8');
    const report = parseZapReport(text);
    expect(report.alerts.length).toBeGreaterThan(0);
    expect(report.alerts.some((a) => a.risk === 'High')).toBe(true);
    expect(report.alerts.every((a) => a.endpoint.length > 0)).toBe(true);
  });
});

describe('dedupeZapAlerts', () => {
  it('deduplicates by pluginid + endpoint within an assessment', () => {
    const report = parseZapReport(ZAP_JSON);
    const existing: Finding[] = [
      { id: 'F-001', assessmentId: 'A-001', severity: 'Medium', status: 'Pending', title: 'x', endpoint: 'GET https://example.com/', source: 'OWASP ZAP', date: '2026-12-01', evidence: '', ai: '', fix: '', pluginId: '10016' },
    ];
    const { fresh, duplicates } = dedupeZapAlerts(existing, report.alerts);
    expect(duplicates).toBe(1);
    expect(fresh).toHaveLength(1);
    expect(fresh[0].pluginId).toBe('10017');
  });
});

describe('parseNmapReport', () => {
  it('parses hosts, hostnames, ports and services', () => {
    const report = parseNmapReport(NMAP_XML);
    expect(report.hosts).toHaveLength(1);
    expect(report.hosts[0].address).toBe('192.0.2.10');
    expect(report.hosts[0].hostnames).toEqual(['example.com']);
    expect(report.ports).toHaveLength(2);
    expect(report.ports[0]).toMatchObject({ host: '192.0.2.10', port: '80', protocol: 'tcp', state: 'open', service: 'http', product: 'Apache', version: '2.4.41' });
    expect(report.ports.filter((p) => p.state === 'open')).toHaveLength(1);
    expect(report.dns).toEqual(['example.com → 192.0.2.10 (A)']);
  });

  it('throws a friendly error for non-Nmap XML', () => {
    expect(() => parseNmapReport('<notnmap></notnmap>')).toThrow(/Nmap XML/);
  });
});

describe('parseNucleiReport', () => {
  const LINE_1 = JSON.stringify({
    'template-id': 'git-config',
    info: {
      name: 'Git Config Exposure',
      severity: 'medium',
      description: 'Exposed <b>.git/config</b> file.',
      reference: ['https://owasp.org/', 'https://example.org/ref'],
      remediation: 'Deny access to .git.',
    },
    host: 'https://example.com',
    'matched-at': 'https://example.com/.git/config',
    'matcher-name': 'body',
    'extracted-results': ['[core]', 123, null, 'bare = false'],
    'curl-command': 'curl -X GET https://example.com/.git/config',
    timestamp: '2026-12-19T10:00:00Z',
  });

  const LINE_2 = JSON.stringify({
    'template-id': 'cve-2024-9999',
    info: { name: 'Critical Issue', severity: 'CRITICAL', reference: 'https://nvd.nist.gov/' },
    host: 'https://example.com',
    'matched-at': 'https://example.com/api',
  });

  it('parses JSONL with blank lines, severity mapping, and plain-text preservation', () => {
    const lineHigh = JSON.stringify({ 'template-id': 'h1', info: { name: 'High', severity: 'high' }, host: 'https://example.com' });
    const lineLow = JSON.stringify({ 'template-id': 'l1', info: { name: 'Low', severity: 'low' }, 'matched-at': 'https://example.com/l' });
    const lineInfo = JSON.stringify({ 'template-id': 'i1', info: { name: 'Info', severity: 'info' }, 'matched-at': 'https://example.com/i' });
    const lineUnknown = JSON.stringify({ 'template-id': 'u1', info: { name: 'Unknown', severity: 'unknown' }, 'matched-at': 'https://example.com/u' });

    const text = `\n${LINE_1}\r\n\r\n${LINE_2}\n${lineHigh}\n${lineLow}\n${lineInfo}\n${lineUnknown}\n`;
    const report = parseNucleiReport(text);

    expect(report.duplicates).toBe(0);
    expect(report.results).toHaveLength(6);
    expect(report.results.map((r) => r.severity)).toEqual(['Medium', 'Critical', 'High', 'Low', 'Informational', 'Informational']);
    expect(report.results[0]).toMatchObject({
      templateId: 'git-config',
      name: 'Git Config Exposure',
      host: 'https://example.com',
      matchedAt: 'https://example.com/.git/config',
      matcherName: 'body',
      extractedResults: ['[core]', 'bare = false'],
      description: 'Exposed <b>.git/config</b> file.',
      reference: 'https://owasp.org/\nhttps://example.org/ref',
      remediation: 'Deny access to .git.',
      curlCommand: 'curl -X GET https://example.com/.git/config',
      timestamp: '2026-12-19T10:00:00Z',
    });
    // Falls back to host when matched-at is absent.
    expect(report.results[2]!.matchedAt).toBe('https://example.com');
  });

  it('parses JSON array format and deduplicates within the report', () => {
    const jsonArray = JSON.stringify([JSON.parse(LINE_1), JSON.parse(LINE_1), JSON.parse(LINE_2)]);
    const report = parseNucleiReport(jsonArray);
    expect(report.results).toHaveLength(2);
    expect(report.duplicates).toBe(1);
    expect(report.results[0]!.templateId).toBe('git-config');
  });

  it('returns an empty report for empty or whitespace text', () => {
    expect(parseNucleiReport('')).toEqual({ results: [], duplicates: 0 });
    expect(parseNucleiReport('   \n\t  ')).toEqual({ results: [], duplicates: 0 });
  });

  it('throws a line-numbered error on malformed JSONL, non-objects, and missing required fields', () => {
    expect(() => parseNucleiReport(`${LINE_1}\n{not valid json}`)).toThrow('That file is not valid Nuclei JSONL (line 2).');
    expect(() => parseNucleiReport('"a string"')).toThrow(/line 1/i);
    expect(() => parseNucleiReport(JSON.stringify({ info: { name: 'X', severity: 'low' }, 'matched-at': 'https://example.com' }))).toThrow(/template-id/i);
    expect(() => parseNucleiReport(JSON.stringify({ 'template-id': 't1', info: { severity: 'low' }, 'matched-at': 'https://example.com' }))).toThrow(/info\.name/i);
    expect(() => parseNucleiReport(JSON.stringify({ 'template-id': 't1', info: { name: 'X' }, 'matched-at': 'https://example.com' }))).toThrow(/info\.severity/i);
    expect(() => parseNucleiReport(JSON.stringify({ 'template-id': 't1', info: { name: 'X', severity: 'low' } }))).toThrow(/matched-at/i);
  });

  it('caps built evidence at 4 KiB', () => {
    const big = parseNucleiReport(
      JSON.stringify({
        'template-id': 'big-template',
        info: { name: 'Big', severity: 'low' },
        'matched-at': 'https://example.com/big',
        'extracted-results': ['x'.repeat(8000)],
      }),
    );
    const evidence = buildNucleiEvidence(big.results[0]!);
    expect(new TextEncoder().encode(evidence).length).toBeLessThanOrEqual(4096);
    expect(evidence).toContain('Template: big-template');
    expect(evidence).toContain('Matched at: https://example.com/big');
  });

  it('deduplicates against existing Nuclei findings by source + templateId + matchedAt', () => {
    const report = parseNucleiReport(`${LINE_1}\n${LINE_2}`);
    const existing: Finding[] = [
      {
        id: 'F-001',
        assessmentId: 'A-001',
        severity: 'Medium',
        status: 'Pending',
        title: 'Git Config Exposure',
        endpoint: 'https://example.com/.git/config',
        source: 'Nuclei',
        date: '2026-12-19',
        evidence: 'Template: git-config\nMatched at: https://example.com/.git/config',
        ai: '',
        fix: '',
      },
    ];
    const { fresh, duplicates } = dedupeNucleiResults(existing, report.results);
    expect(duplicates).toBe(1);
    expect(fresh).toHaveLength(1);
    expect(fresh[0]!.templateId).toBe('cve-2024-9999');
  });
});

describe('parseSslyzeReport', () => {
  const cipher = (name: string, isAnonymous = false) => ({
    cipher_suite: { name, is_anonymous: isAnonymous, key_size: 128, openssl_name: name },
    ephemeral_key: null,
  });
  const check = (result: unknown, status = 'COMPLETED') => ({ status, error_reason: null, error_trace: null, result });
  const server = (
    scanResult: Record<string, unknown>,
    location: Record<string, unknown> = { hostname: 'example.com', port: 443 },
  ) => ({
    server_location: location,
    connectivity_status: 'COMPLETED',
    connectivity_error_trace: null,
    scan_result: scanResult,
  });
  const report = (...servers: unknown[]) => JSON.stringify({ server_scan_results: servers });
  const scan = (scanResult: Record<string, unknown>, location?: Record<string, unknown>) =>
    report(server(scanResult, location));

  it('parses a real-schema SSLyze JSON fixture into mapped TLS findings', () => {
    const text = readFileSync('src/test/fixtures/sslyze-report.json', 'utf8');
    const parsed = parseSslyzeReport(text);

    expect(parsed.duplicates).toBe(0);
    expect(parsed.results).toHaveLength(9);

    const byKey = new Map(parsed.results.map((r) => [`${r.endpoint}|${r.ruleId}`, r]));
    const first = 'tls.example.com:443';

    expect(
      [...byKey.keys()]
        .filter((k) => k.startsWith(`${first}|`))
        .map((k) => k.split('|')[1]!)
        .sort(),
    ).toEqual([
      'certificate-validation',
      'heartbleed',
      'openssl-ccs-injection',
      'robot-attack',
      'ssl-3-supported',
      'tls-1-0-supported',
      'tls-compression',
      'weak-cipher-suites',
    ]);

    const cert = byKey.get(`${first}|certificate-validation`)!;
    expect(cert).toMatchObject({
      title: 'TLS certificate validation failed',
      severity: 'High',
      host: 'tls.example.com',
      port: 443,
      endpoint: first,
    });
    expect(cert.evidence).toContain('Target: tls.example.com:443');
    expect(cert.evidence).toContain('Check: certificate_info');
    expect(cert.evidence).toContain('Android: unable to get local issuer certificate');
    expect(cert.evidence).toContain('Apple: unable to get local issuer certificate');

    expect(byKey.get(`${first}|ssl-3-supported`)).toMatchObject({ title: 'SSL 3.0 is enabled', severity: 'High' });
    expect(byKey.get(`${first}|tls-1-0-supported`)).toMatchObject({ title: 'TLS 1.0 is enabled', severity: 'Medium' });

    const weak = byKey.get(`${first}|weak-cipher-suites`)!;
    expect(weak.title).toBe('Weak TLS cipher suites accepted');
    expect(weak.severity).toBe('High');
    expect(weak.evidence).toContain('SSL 3.0: TLS_RSA_EXPORT_WITH_RC4_40_MD5');
    expect(weak.evidence).toContain('TLS 1.0: TLS_RSA_WITH_3DES_EDE_CBC_SHA');
    expect(weak.evidence).not.toContain('TLS_RSA_WITH_AES_256_CBC_SHA');

    expect(byKey.get(`${first}|tls-compression`)).toMatchObject({
      title: 'TLS compression is enabled',
      severity: 'Medium',
    });
    const heartbleed = byKey.get(`${first}|heartbleed`)!;
    expect(heartbleed).toMatchObject({ title: 'Heartbleed vulnerability detected', severity: 'Critical' });
    expect(heartbleed.evidence).toContain('Check: heartbleed');
    expect(byKey.get(`${first}|robot-attack`)).toMatchObject({
      title: 'ROBOT attack vulnerability detected',
      severity: 'High',
    });
    expect(byKey.get(`${first}|openssl-ccs-injection`)).toMatchObject({
      title: 'OpenSSL CCS injection vulnerability detected',
      severity: 'High',
    });

    const mismatch = byKey.get('mismatch.example.com:8443|certificate-hostname-mismatch')!;
    expect(mismatch).toMatchObject({
      title: 'TLS certificate hostname mismatch',
      severity: 'High',
      host: 'mismatch.example.com',
      port: 8443,
    });
    expect(mismatch.evidence).toContain('Check: certificate_info');
    expect(mismatch.evidence).toContain(
      'Mozilla: leaf certificate has no matching subjectAltName for mismatch.example.com',
    );

    expect(
      parsed.results.some(
        (r) =>
          r.endpoint === 'mismatch.example.com:8443' &&
          (r.ruleId !== 'certificate-hostname-mismatch' || r.severity !== 'High'),
      ),
    ).toBe(false);
    expect(
      parsed.results.some(
        (r) => r.ruleId === 'ssl-2-supported' || r.ruleId === 'tls-1-1-supported',
      ),
    ).toBe(false);
  });

  it('returns an empty report for valid completed zero-finding scans and empty input', () => {
    const clean = scan({
      certificate_info: check({
        certificate_deployments: [
          {
            path_validation_results: [
              { trust_store: { name: 'Mozilla' }, was_validation_successful: true, validation_error: null },
            ],
          },
        ],
      }),
      ssl_2_0_cipher_suites: check({ is_tls_version_supported: false, accepted_cipher_suites: [] }),
      ssl_3_0_cipher_suites: check({ is_tls_version_supported: false, accepted_cipher_suites: [] }),
      tls_1_0_cipher_suites: check({ is_tls_version_supported: false, accepted_cipher_suites: [] }),
      tls_1_1_cipher_suites: check({ is_tls_version_supported: false, accepted_cipher_suites: [] }),
      tls_1_2_cipher_suites: check({
        is_tls_version_supported: true,
        accepted_cipher_suites: [cipher('TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384')],
      }),
      tls_1_3_cipher_suites: check({
        is_tls_version_supported: true,
        accepted_cipher_suites: [cipher('TLS_AES_256_GCM_SHA384')],
      }),
      tls_compression: check({ supports_compression: false }),
      heartbleed: check({ is_vulnerable_to_heartbleed: false }),
      openssl_ccs_injection: check({ is_vulnerable_to_ccs_injection: false }),
      robot: check({ robot_result: 'NOT_VULNERABLE_NO_ORACLE' }),
      tls_1_3_early_data: check(null, 'NOT_SCHEDULED'),
    });

    expect(parseSslyzeReport(clean)).toEqual({ results: [], duplicates: 0 });
    expect(parseSslyzeReport(scan({}))).toEqual({ results: [], duplicates: 0 });
    expect(parseSslyzeReport('')).toEqual({ results: [], duplicates: 0 });
    expect(parseSslyzeReport('  \n\t ')).toEqual({ results: [], duplicates: 0 });
  });

  it('skips non-completed checks and unknown robot outcomes without inventing findings', () => {
    const skipped = scan({
      certificate_info: { status: 'ERROR', error_reason: 'x', error_trace: null, result: null },
      ssl_2_0_cipher_suites: check(null, 'NOT_SCHEDULED'),
      heartbleed: check('not-used', 'ERROR'),
      robot: check({ robot_result: 'SOME_FUTURE_OUTCOME' }),
    });

    expect(parseSslyzeReport(skipped)).toEqual({ results: [], duplicates: 0 });
  });

  it('rejects invalid JSON and reports without server scan results', () => {
    expect(() => parseSslyzeReport('{not json')).toThrow('That file is not valid SSLyze JSON.');
    expect(() => parseSslyzeReport('[]')).toThrow('That file does not contain an SSLyze server scan result.');
    expect(() => parseSslyzeReport('"nope"')).toThrow('That file does not contain an SSLyze server scan result.');
    expect(() => parseSslyzeReport('{"foo":1}')).toThrow('That file does not contain an SSLyze server scan result.');
    expect(() => parseSslyzeReport('{"server_scan_results":[]}')).toThrow(
      'That file does not contain an SSLyze server scan result.',
    );
    expect(() => parseSslyzeReport('{"server_scan_results":{}}')).toThrow(
      'That file does not contain an SSLyze server scan result.',
    );
  });

  it('requires at least one completed server scan result and skips failed connections', () => {
    const failed = {
      server_location: { hostname: 'example.com', port: 443 },
      connectivity_status: 'ERROR',
      connectivity_error_trace: 'Traceback: Server rejected the connection.',
      scan_result: null,
    };

    expect(() => parseSslyzeReport(report(failed))).toThrow(
      'That file does not contain a completed SSLyze server scan result.',
    );
    expect(() =>
      parseSslyzeReport(
        report({
          ...failed,
          connectivity_status: 'COMPLETED',
          scan_result: {},
        }),
      ),
    ).toThrow('That file does not contain a completed SSLyze server scan result.');

    const mixed = parseSslyzeReport(
      report(failed, server({ heartbleed: check({ is_vulnerable_to_heartbleed: true }) })),
    );
    expect(mixed.results.map((r) => r.ruleId)).toEqual(['heartbleed']);
    expect(mixed.duplicates).toBe(0);
  });

  it('rejects malformed server result structures', () => {
    const badServers: Array<[string, unknown[]]> = [
      ['non-object entry', [1]],
      ['missing server_location', [{ connectivity_status: 'COMPLETED', scan_result: {} }]],
      ['missing host', [{ server_location: { port: 443 }, connectivity_status: 'COMPLETED', scan_result: {} }]],
      [
        'blank hostname',
        [{ server_location: { hostname: '   ', port: 443 }, connectivity_status: 'COMPLETED', scan_result: {} }],
      ],
      ['zero port', [server({}, { hostname: 'example.com', port: 0 })]],
      ['too large port', [server({}, { hostname: 'example.com', port: 65536 })]],
      ['fractional port', [server({}, { hostname: 'example.com', port: 44.5 })]],
      ['non-numeric port', [server({}, { hostname: 'example.com', port: 'https' })]],
      ['blank port', [server({}, { hostname: 'example.com', port: '  ' })]],
      [
        'missing connectivity_status',
        [{ server_location: { hostname: 'example.com', port: 443 }, scan_result: {} }],
      ],
      [
        'non-string connectivity_status',
        [{ server_location: { hostname: 'example.com', port: 443 }, connectivity_status: 200, scan_result: {} }],
      ],
      [
        'missing scan_result',
        [{ server_location: { hostname: 'example.com', port: 443 }, connectivity_status: 'COMPLETED' }],
      ],
      [
        'null scan_result',
        [{ server_location: { hostname: 'example.com', port: 443 }, connectivity_status: 'COMPLETED', scan_result: null }],
      ],
      ['list scan_result', [server([] as unknown as Record<string, unknown>)]],
    ];

    for (const [label, entries] of badServers) {
      expect(() => parseSslyzeReport(JSON.stringify({ server_scan_results: entries })), label).toThrow(/SSLyze/);
    }
  });

  it('rejects malformed check structures and invalid cipher metadata', () => {
    const badChecks: Array<[string, Record<string, unknown>]> = [
      ['non-object check', { heartbleed: 'yes' }],
      ['null check', { heartbleed: null }],
      ['missing status', { heartbleed: { result: { is_vulnerable_to_heartbleed: true } } }],
      ['non-string status', { heartbleed: { status: 1, result: {} } }],
      ['completed with non-object result', { heartbleed: check('yes') }],
      ['completed with null result', { heartbleed: check(null) }],
      ['non-boolean heartbleed result', { heartbleed: check({ is_vulnerable_to_heartbleed: 'true' }) }],
      ['missing boolean result', { heartbleed: check({}) }],
      ['non-boolean compression result', { tls_compression: check({ supports_compression: 1 }) }],
      ['non-boolean ccs result', { openssl_ccs_injection: check({ is_vulnerable_to_ccs_injection: 'no' }) }],
      ['non-string robot result', { robot: check({ robot_result: true }) }],
      ['blank robot result', { robot: check({ robot_result: '  ' }) }],
      [
        'non-array ciphers',
        { tls_1_0_cipher_suites: check({ is_tls_version_supported: false, accepted_cipher_suites: 'none' }) },
      ],
      ['supported tls without ciphers', { tls_1_0_cipher_suites: check({ is_tls_version_supported: true }) }],
      [
        'non-boolean supported flag',
        { tls_1_0_cipher_suites: check({ is_tls_version_supported: 'yes', accepted_cipher_suites: [] }) },
      ],
      [
        'non-object cipher entry',
        {
          tls_1_2_cipher_suites: check({
            is_tls_version_supported: true,
            accepted_cipher_suites: ['TLS_RSA_WITH_AES_128_CBC_SHA'],
          }),
        },
      ],
      [
        'invalid cipher name',
        {
          tls_1_2_cipher_suites: check({
            is_tls_version_supported: true,
            accepted_cipher_suites: [cipher('TLS BAD NAME')],
          }),
        },
      ],
      [
        'blank cipher name',
        {
          tls_1_2_cipher_suites: check({
            is_tls_version_supported: true,
            accepted_cipher_suites: [cipher('')],
          }),
        },
      ],
      [
        'non-boolean anon flag',
        {
          tls_1_2_cipher_suites: check({
            is_tls_version_supported: true,
            accepted_cipher_suites: [
              { cipher_suite: { name: 'TLS_RSA_WITH_AES_128_CBC_SHA', is_anonymous: 'no' } },
            ],
          }),
        },
      ],
      ['non-array deployments', { certificate_info: check({ certificate_deployments: {} }) }],
      ['non-object deployment', { certificate_info: check({ certificate_deployments: ['x'] }) }],
      [
        'non-array path results',
        { certificate_info: check({ certificate_deployments: [{ path_validation_results: {} }] }) },
      ],
      [
        'non-object path result',
        { certificate_info: check({ certificate_deployments: [{ path_validation_results: ['x'] }] }) },
      ],
      [
        'non-boolean validation success',
        {
          certificate_info: check({
            certificate_deployments: [
              { path_validation_results: [{ was_validation_successful: 'yes' }] },
            ],
          }),
        },
      ],
      [
        'non-string validation error',
        {
          certificate_info: check({
            certificate_deployments: [{ path_validation_results: [{ validation_error: 500 }] }],
          }),
        },
      ],
      [
        'non-object trust store',
        {
          certificate_info: check({
            certificate_deployments: [{ path_validation_results: [{ trust_store: 'Mozilla' }] }],
          }),
        },
      ],
      [
        'non-boolean legacy hostname match',
        { certificate_info: check({ certificate_deployments: [{ leaf_certificate_subject_matches_hostname: 'no' }] }) },
      ],
    ];

    for (const [label, scanResult] of badChecks) {
      expect(() => parseSslyzeReport(scan(scanResult)), label).toThrow(/SSLyze/);
    }
  });

  it('maps protocol versions to conservative severities and ignores TLS 1.2 and 1.3', () => {
    const protocols = parseSslyzeReport(
      scan({
        ssl_2_0_cipher_suites: check({
          is_tls_version_supported: true,
          accepted_cipher_suites: [cipher('TLS_RSA_WITH_AES_128_CBC_SHA')],
        }),
        ssl_3_0_cipher_suites: check({
          is_tls_version_supported: true,
          accepted_cipher_suites: [cipher('TLS_RSA_WITH_AES_128_CBC_SHA')],
        }),
        tls_1_0_cipher_suites: check({
          accepted_cipher_suites: [cipher('TLS_RSA_WITH_AES_128_CBC_SHA')],
        }),
        tls_1_1_cipher_suites: check({
          is_tls_version_supported: true,
          accepted_cipher_suites: [cipher('TLS_RSA_WITH_AES_128_CBC_SHA')],
        }),
        tls_1_2_cipher_suites: check({
          is_tls_version_supported: true,
          accepted_cipher_suites: [cipher('TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384')],
        }),
        tls_1_3_cipher_suites: check({
          is_tls_version_supported: true,
          accepted_cipher_suites: [cipher('TLS_AES_256_GCM_SHA384')],
        }),
      }),
    );

    expect(protocols.results.map((r) => [r.ruleId, r.title, r.severity])).toEqual([
      ['ssl-2-supported', 'SSL 2.0 is enabled', 'High'],
      ['ssl-3-supported', 'SSL 3.0 is enabled', 'High'],
      ['tls-1-0-supported', 'TLS 1.0 is enabled', 'Medium'],
      ['tls-1-1-supported', 'TLS 1.1 is enabled', 'Medium'],
    ]);
    expect(protocols.results.every((r) => r.evidence.includes('accepted cipher suites: TLS_RSA_WITH_AES_128_CBC_SHA'))).toBe(true);
  });

  it('maps weak cipher suites to rule IDs and severities and merges per endpoint', () => {
    const cases: Array<[string, 'High' | 'Medium' | null, boolean?]> = [
      ['TLS_RSA_WITH_NULL_SHA', 'High'],
      ['TLS_RSA_WITH_NULL_SHA256', 'High'],
      ['TLS_RSA_EXPORT_WITH_RC4_40_MD5', 'High'],
      ['TLS_DH_anon_WITH_AES_256_CBC_SHA', 'High'],
      ['TLS_RSA_WITH_AES_128_CBC_SHA', 'High', true],
      ['TLS_RSA_WITH_RC4_128_SHA', 'Medium'],
      ['TLS_RSA_WITH_3DES_EDE_CBC_SHA', 'Medium'],
      ['TLS_RSA_WITH_DES_CBC_SHA', 'Medium'],
      ['TLS_RSA_WITH_RC4_128_MD5', 'Medium'],
      ['TLS_RSA_WITH_AES_128_CBC_SHA', null],
      ['TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384', null],
      ['TLS_AES_256_GCM_SHA384', null],
      ['TLS_CHACHA20_POLY1305_SHA256', null],
    ];

    for (const [name, severity, anonymous = false] of cases) {
      const parsed = parseSslyzeReport(
        scan({
          tls_1_2_cipher_suites: check({
            is_tls_version_supported: true,
            accepted_cipher_suites: [cipher(name, anonymous)],
          }),
        }),
      );

      if (severity === null) {
        expect(parsed.results, name).toEqual([]);
        continue;
      }

      expect(parsed.results, name).toHaveLength(1);
      expect(parsed.results[0]).toMatchObject({
        ruleId: 'weak-cipher-suites',
        title: 'Weak TLS cipher suites accepted',
        severity,
      });
      expect(parsed.results[0]!.evidence).toContain(
        `TLS 1.2: ${name}${anonymous ? ' (anonymous)' : ''}`,
      );
    }

    const merged = parseSslyzeReport(
      scan({
        tls_1_0_cipher_suites: check({
          is_tls_version_supported: true,
          accepted_cipher_suites: [cipher('TLS_RSA_WITH_3DES_EDE_CBC_SHA')],
        }),
        tls_1_2_cipher_suites: check({
          is_tls_version_supported: true,
          accepted_cipher_suites: [cipher('TLS_RSA_WITH_NULL_SHA')],
        }),
      }),
    );
    const weak = merged.results.filter((r) => r.ruleId === 'weak-cipher-suites');
    expect(weak).toHaveLength(1);
    expect(weak[0]!.severity).toBe('High');
    expect(weak[0]!.evidence).toContain('TLS 1.0: TLS_RSA_WITH_3DES_EDE_CBC_SHA');
    expect(weak[0]!.evidence).toContain('TLS 1.2: TLS_RSA_WITH_NULL_SHA');
    expect(merged.results.find((r) => r.ruleId === 'tls-1-0-supported')?.severity).toBe('Medium');
  });

  it('maps compression, Heartbleed, ROBOT, CCS injection, and certificate mismatches', () => {
    const vulns = parseSslyzeReport(
      scan({
        certificate_info: check({
          certificate_deployments: [{ leaf_certificate_subject_matches_hostname: false }],
        }),
        tls_compression: check({ supports_compression: true }),
        heartbleed: check({ is_vulnerable_to_heartbleed: true }),
        robot: check({ robot_result: 'VULNERABLE_WEAK_ORACLE' }),
        openssl_ccs_injection: check({ is_vulnerable_to_ccs_injection: true }),
      }),
    );

    expect(vulns.results.map((r) => [r.ruleId, r.title, r.severity])).toEqual([
      ['certificate-hostname-mismatch', 'TLS certificate hostname mismatch', 'High'],
      ['tls-compression', 'TLS compression is enabled', 'Medium'],
      ['heartbleed', 'Heartbleed vulnerability detected', 'Critical'],
      ['robot-attack', 'ROBOT attack vulnerability detected', 'High'],
      ['openssl-ccs-injection', 'OpenSSL CCS injection vulnerability detected', 'High'],
    ]);

    const hostnameError = parseSslyzeReport(
      scan({
        certificate_info: check({
          certificate_deployments: [
            {
              path_validation_results: [
                {
                  trust_store: { name: 'Mozilla' },
                  was_validation_successful: false,
                  validation_error: "certificate is not valid for 'other.example.com'",
                },
              ],
            },
          ],
        }),
      }),
    );
    expect(hostnameError.results.map((r) => r.ruleId)).toEqual(['certificate-hostname-mismatch']);
    expect(hostnameError.results[0]!.evidence).toContain("Mozilla: certificate is not valid for 'other.example.com'");
  });

  it('deduplicates within a report by ruleId + endpoint and keeps the first result', () => {
    const first = server({
      ssl_2_0_cipher_suites: check({
        is_tls_version_supported: true,
        accepted_cipher_suites: [cipher('TLS_RSA_WITH_NULL_SHA')],
      }),
    });
    const second = server({
      ssl_2_0_cipher_suites: check({
        is_tls_version_supported: true,
        accepted_cipher_suites: [cipher('TLS_RSA_WITH_RC4_128_SHA')],
      }),
      heartbleed: check({ is_vulnerable_to_heartbleed: true }),
    });
    const otherPort = server(
      { ssl_2_0_cipher_suites: check({ is_tls_version_supported: true, accepted_cipher_suites: [] }) },
      { hostname: 'example.com', port: 8443 },
    );

    const parsed = parseSslyzeReport(report(first, second, otherPort));

    expect(parsed.duplicates).toBe(2);
    expect(parsed.results.map((r) => `${r.endpoint}|${r.ruleId}`)).toEqual([
      'example.com:443|ssl-2-supported',
      'example.com:443|weak-cipher-suites',
      'example.com:443|heartbleed',
      'example.com:8443|ssl-2-supported',
    ]);
    const weak = parsed.results.find((r) => r.ruleId === 'weak-cipher-suites')!;
    expect(weak.evidence).toContain('TLS_RSA_WITH_NULL_SHA');
    expect(weak.evidence).not.toContain('TLS_RSA_WITH_RC4_128_SHA');
  });

  it('supports host fallback, numeric string ports, and bracketed IPv6 endpoints', () => {
    const fallback = parseSslyzeReport(
      scan({ heartbleed: check({ is_vulnerable_to_heartbleed: true }) }, { host: 'fallback.example.com', port: '8443' }),
    );
    expect(fallback.results[0]).toMatchObject({
      host: 'fallback.example.com',
      port: 8443,
      endpoint: 'fallback.example.com:8443',
    });

    const bracketed = parseSslyzeReport(
      scan({ heartbleed: check({ is_vulnerable_to_heartbleed: true }) }, { hostname: '[2001:db8::1]', port: 443 }),
    );
    expect(bracketed.results[0]).toMatchObject({
      host: '2001:db8::1',
      port: 443,
      endpoint: '[2001:db8::1]:443',
    });
    expect(bracketed.results[0]!.evidence).toContain('Target: [2001:db8::1]:443');

    const bare = parseSslyzeReport(
      scan({ heartbleed: check({ is_vulnerable_to_heartbleed: true }) }, { host: '2001:db8::2', port: 8443 }),
    );
    expect(bare.results[0]).toMatchObject({ host: '2001:db8::2', port: 8443, endpoint: '[2001:db8::2]:8443' });
  });

  it('treats report fields as plain text and caps evidence at 4 KiB', () => {
    const stores = Array.from({ length: 30 }, (_, i) => ({
      trust_store: { name: `Store ${i}` },
      was_validation_successful: false,
      validation_error: `<script>alert(1)</script> error ${i}`,
    }));
    const capped = parseSslyzeReport(
      scan({
        certificate_info: check({
          certificate_deployments: [{ path_validation_results: stores }],
        }),
      }),
    );
    const evidence = capped.results[0]!.evidence;
    expect(evidence.startsWith('Target: example.com:443\nCheck: certificate_info\nDetail: ')).toBe(true);
    expect(evidence).toContain('<script>alert(1)</script>');
    expect(evidence).toContain('Store 24:');
    expect(evidence).not.toContain('Store 25:');
    expect(evidence).toContain('(+5 more)');
    expect(typeof capped.results[0]!.evidence).toBe('string');

    const huge = Array.from({ length: 20 }, (_, i) => ({
      trust_store: { name: `Store ${i}` },
      was_validation_successful: false,
      validation_error: '😀'.repeat(600),
    }));
    const oversized = parseSslyzeReport(
      scan({
        certificate_info: check({
          certificate_deployments: [{ path_validation_results: huge }],
        }),
      }),
    );
    const bigEvidence = oversized.results[0]!.evidence;
    expect(new TextEncoder().encode(bigEvidence).length).toBeLessThanOrEqual(4096);
    expect(new TextEncoder().encode(bigEvidence).length).toBeGreaterThan(3900);
    expect(encodeURIComponent(bigEvidence)).toBeTypeOf('string');
  });

  it('deduplicates against existing SSLyze findings by source + ruleId + endpoint', () => {
    const parsed = parseSslyzeReport(
      scan({
        heartbleed: check({ is_vulnerable_to_heartbleed: true }),
        robot: check({ robot_result: 'VULNERABLE_STRONG_ORACLE' }),
      }),
    );

    const existing: Finding[] = [
      {
        id: 'F-001',
        assessmentId: 'A-001',
        severity: 'Critical',
        status: 'Confirmed',
        title: 'Heartbleed vulnerability detected',
        endpoint: 'example.com:443',
        source: 'SSLyze',
        date: '2026-12-20',
        evidence: 'Target: example.com:443',
        ai: '',
        fix: '',
        pluginId: 'heartbleed',
      },
      {
        id: 'F-002',
        assessmentId: 'A-001',
        severity: 'High',
        status: 'Pending',
        title: 'Same rule from another source',
        endpoint: 'example.com:443',
        source: 'Nuclei',
        date: '2026-12-20',
        evidence: '',
        ai: '',
        fix: '',
        pluginId: 'robot-attack',
      },
    ];

    const { fresh, duplicates } = dedupeSslyzeResults(existing, parsed.results);
    expect(duplicates).toBe(1);
    expect(fresh.map((r: SslyzeResult) => r.ruleId)).toEqual(['robot-attack']);

    const none = dedupeSslyzeResults([], parsed.results);
    expect(none.duplicates).toBe(0);
    expect(none.fresh).toHaveLength(2);
  });
});
