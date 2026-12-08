/**
 * Client-side scanners parsers.
 *
 * Manual imports and live-scan reports (fetched from the backend) share these
 * parsers:
 * - OWASP ZAP: traditional JSON report (`site[].alerts[]`).
 * - Nmap: XML output from `nmap -oX`.
 *
 * Both parse in the browser using native `JSON.parse` / `DOMParser`, and throw
 * friendly `Error`s for wrong or corrupt files so callers never crash.
 */

import type { Finding, Severity } from '../types';

/* ----------------------------- OWASP ZAP ----------------------------- */

export interface ZapAlert {
  pluginId: string;
  title: string;
  risk: Severity;
  riskdesc: string;
  confidence: string;
  description: string;
  solution: string;
  reference: string;
  endpoint: string;
  evidence: string;
  cweid: string;
  method: string;
  url: string;
  param: string;
  instanceCount: number;
}

export interface ZapReport {
  alerts: ZapAlert[];
}

interface ZapInstance {
  uri?: string;
  method?: string;
  param?: string;
  evidence?: string;
}

interface ZapRawAlert {
  pluginid?: string;
  alert?: string;
  riskcode?: string | number;
  riskdesc?: string;
  confidence?: string | number;
  confidencedesc?: string;
  desc?: string;
  solution?: string;
  reference?: string;
  cweid?: string;
  instances?: ZapInstance[];
}

/** Map ZAP riskcode 3/2/1/0 → High/Medium/Low/Informational. ZAP has no Critical. */
function mapRisk(code: string | number): Severity {
  const c = String(code).trim();
  switch (c) {
    case '3':
      return 'High';
    case '2':
      return 'Medium';
    case '1':
      return 'Low';
    case '0':
    default:
      return 'Informational';
  }
}

const CONFIDENCE_LABELS: Record<string, string> = {
  '0': 'False Positive',
  '1': 'Low',
  '2': 'Medium',
  '3': 'High',
};

/** ZAP reports confidence as a code plus a label; keep the label when present. */
function mapConfidence(raw: ZapRawAlert): string {
  const desc = String(raw.confidencedesc ?? '').trim();
  if (desc) return desc;
  const code = String(raw.confidence ?? '').trim();
  return CONFIDENCE_LABELS[code] ?? '';
}

/** Parse a ZAP traditional JSON report. Throws a friendly Error on bad input. */
export function parseZapReport(text: string): ZapReport {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON. Export the ZAP report as traditional JSON.');
  }

  const sites = (data as { site?: unknown })?.site;
  if (!Array.isArray(sites) || sites.length === 0) {
    throw new Error('No "site" entries found. This does not look like a ZAP traditional JSON report.');
  }

  const alerts: ZapAlert[] = [];
  for (const site of sites) {
    const siteAlerts = (site as { alerts?: unknown })?.alerts;
    if (!Array.isArray(siteAlerts)) continue;
    for (const raw of siteAlerts as ZapRawAlert[]) {
      const pluginId = String(raw.pluginid ?? '');
      const instances = Array.isArray(raw.instances) ? raw.instances : [];
      const first = instances[0];
      const method = (first?.method ?? '').trim();
      const uri = (first?.uri ?? '').trim();
      const endpoint = method ? `${method} ${uri}` : uri;

      // Evidence is built from the instances, preserving line breaks.
      const evidence = instances
        .map((inst) => {
          const parts = [inst.method, inst.uri].filter((p) => typeof p === 'string' && p.trim()).join(' ');
          const param = inst.param ? `  param: ${inst.param}` : '';
          const ev = inst.evidence ? `  evidence: ${inst.evidence}` : '';
          return [parts, param, ev].filter(Boolean).join('\n');
        })
        .filter(Boolean)
        .join('\n\n');

      alerts.push({
        pluginId,
        title: String(raw.alert ?? pluginId),
        risk: mapRisk(raw.riskcode ?? '0'),
        riskdesc: String(raw.riskdesc ?? ''),
        confidence: mapConfidence(raw),
        description: String(raw.desc ?? ''),
        solution: String(raw.solution ?? ''),
        reference: String(raw.reference ?? ''),
        endpoint,
        evidence,
        cweid: String(raw.cweid ?? ''),
        method,
        url: uri,
        param: String(first?.param ?? ''),
        instanceCount: instances.length,
      });
    }
  }

  if (alerts.length === 0) {
    throw new Error('The report contains no alerts to import.');
  }

  return { alerts };
}

/** De-duplicate: same pluginid + endpoint within the same assessment. */
export function dedupeZapAlerts(existing: readonly Finding[], alerts: ZapAlert[]): { fresh: ZapAlert[]; duplicates: number } {
  const seen = new Set(existing.map((f) => `${f.pluginId ?? ''}::${f.endpoint}`));
  const fresh: ZapAlert[] = [];
  let duplicates = 0;
  for (const alert of alerts) {
    const key = `${alert.pluginId}::${alert.endpoint}`;
    if (seen.has(key)) {
      duplicates += 1;
    } else {
      seen.add(key);
      fresh.push(alert);
    }
  }
  return { fresh, duplicates };
}

/* ------------------------------- Nmap -------------------------------- */

export interface NmapHost {
  address: string;
  hostnames: string[];
}

export interface NmapPort {
  host: string;
  port: string;
  protocol: string;
  state: string;
  service: string;
  product: string;
  version: string;
}

export interface NmapReport {
  hosts: NmapHost[];
  ports: NmapPort[];
  dns: string[];
}

/** Parse Nmap XML (`nmap -oX`). Throws a friendly Error on bad input. */
export function parseNmapReport(text: string): NmapReport {
  if (!/<\s*nmaprun\b/i.test(text)) {
    throw new Error('This is not Nmap XML output. Export with `nmap -oX results.xml`.');
  }

  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(text, 'text/xml');
  } catch {
    throw new Error('Could not parse this Nmap XML file.');
  }
  if (doc.querySelector('parsererror')) {
    throw new Error('This Nmap XML file is corrupt or malformed.');
  }

  const hosts: NmapHost[] = [];
  const ports: NmapPort[] = [];
  const dns: string[] = [];

  const hostEls = Array.from(doc.getElementsByTagName('host'));
  for (const hostEl of hostEls) {
    const addressEls = Array.from(hostEl.getElementsByTagName('address'));
    const ipv4 = addressEls.find((a) => a.getAttribute('addrtype') === 'ipv4' || !a.getAttribute('addrtype'));
    const address = ipv4?.getAttribute('addr') ?? addressEls[0]?.getAttribute('addr') ?? '';
    if (!address) continue;

    const hostnames: string[] = [];
    for (const hn of Array.from(hostEl.getElementsByTagName('hostname'))) {
      const name = hn.getAttribute('name');
      if (name && !hostnames.includes(name)) hostnames.push(name);
    }
    hosts.push({ address, hostnames });

    // DNS rows only where hostnames exist.
    for (const name of hostnames) {
      dns.push(`${name} → ${address} (A)`);
    }

    for (const portEl of Array.from(hostEl.getElementsByTagName('port'))) {
      const state = portEl.getElementsByTagName('state')[0]?.getAttribute('state') ?? '';
      const service = portEl.getElementsByTagName('service')[0];
      const serviceName = service?.getAttribute('name') ?? '';
      ports.push({
        host: address,
        port: portEl.getAttribute('portid') ?? '',
        protocol: portEl.getAttribute('protocol') ?? '',
        state,
        service: serviceName,
        product: service?.getAttribute('product') ?? '',
        version: service?.getAttribute('version') ?? '',
      });
    }
  }

  if (hosts.length === 0 && ports.length === 0) {
    throw new Error('No hosts or ports found in this Nmap report.');
  }

  return { hosts, ports, dns };
}
