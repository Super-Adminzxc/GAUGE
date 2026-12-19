// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildNucleiEvidence,
  dedupeNucleiResults,
  dedupeZapAlerts,
  parseNmapReport,
  parseNucleiReport,
  parseZapReport,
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
