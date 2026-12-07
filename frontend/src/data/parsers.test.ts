// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseZapReport, dedupeZapAlerts, parseNmapReport } from './parsers';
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
          riskdesc: 'Medium (Medium)',
          desc: 'CSP is an added layer of security.',
          solution: 'Ensure the CSP header is set.',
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
