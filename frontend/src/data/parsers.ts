/**
 * Client-side scanners parsers.
 *
 * Manual imports and live-scan reports (fetched from the backend) share these
 * parsers:
 * - OWASP ZAP: traditional JSON report (`site[].alerts[]`).
 * - Nmap: XML output from `nmap -oX`.
 * - Nuclei: JSONL or JSON array output from `nuclei -jsonl`.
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

/* ------------------------------ Nuclei ------------------------------- */

export interface NucleiResult {
  templateId: string;
  name: string;
  severity: Severity;
  host: string;
  matchedAt: string;
  matcherName?: string;
  extractedResults: string[];
  description?: string;
  reference?: string;
  remediation?: string;
  curlCommand?: string;
  timestamp?: string;
}

export interface NucleiReport {
  results: NucleiResult[];
  duplicates: number;
}

const MAX_NUCLEI_EVIDENCE_BYTES = 4096;

function mapNucleiSeverity(raw: string): Severity {
  switch (raw.trim().toLowerCase()) {
    case 'critical':
      return 'Critical';
    case 'high':
      return 'High';
    case 'medium':
      return 'Medium';
    case 'low':
      return 'Low';
    case 'info':
    case 'unknown':
    default:
      return 'Informational';
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeNucleiReference(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    const joined = value
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim())
      .join('\n');
    return joined || undefined;
  }
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  return undefined;
}

function parseNucleiRecord(raw: unknown, lineNumber: number): NucleiResult {
  if (!isPlainObject(raw)) {
    throw new Error(`That file is not valid Nuclei JSONL (line ${lineNumber}): expected a JSON object.`);
  }

  const templateId = typeof raw['template-id'] === 'string' ? raw['template-id'].trim() : '';
  if (!templateId) {
    throw new Error(`Nuclei record on line ${lineNumber} is missing "template-id".`);
  }

  const info = raw.info;
  if (!isPlainObject(info)) {
    throw new Error(`Nuclei record on line ${lineNumber} is missing "info" metadata.`);
  }

  const name = typeof info.name === 'string' ? info.name.trim() : '';
  if (!name) {
    throw new Error(`Nuclei record on line ${lineNumber} is missing "info.name".`);
  }

  if (typeof info.severity !== 'string') {
    throw new Error(`Nuclei record on line ${lineNumber} is missing "info.severity".`);
  }

  const rawHost = typeof raw.host === 'string' ? raw.host.trim() : '';
  const rawMatchedAt = typeof raw['matched-at'] === 'string' ? raw['matched-at'].trim() : '';
  const matchedAt = rawMatchedAt || rawHost;
  if (!matchedAt) {
    throw new Error(`Nuclei record on line ${lineNumber} is missing "matched-at" or "host".`);
  }

  const matcherName = typeof raw['matcher-name'] === 'string' && raw['matcher-name'].trim() ? raw['matcher-name'].trim() : undefined;
  const extractedResults = Array.isArray(raw['extracted-results'])
    ? raw['extracted-results'].filter((item): item is string => typeof item === 'string')
    : [];
  const description = typeof info.description === 'string' && info.description.trim() ? info.description.trim() : undefined;
  const reference = normalizeNucleiReference(info.reference);
  const remediation = typeof info.remediation === 'string' && info.remediation.trim() ? info.remediation.trim() : undefined;
  const curlCommand = typeof raw['curl-command'] === 'string' && raw['curl-command'].trim() ? raw['curl-command'].trim() : undefined;
  const timestamp = typeof raw.timestamp === 'string' && raw.timestamp.trim() ? raw.timestamp.trim() : undefined;

  return {
    templateId,
    name,
    severity: mapNucleiSeverity(info.severity),
    host: rawHost || matchedAt,
    matchedAt,
    matcherName,
    extractedResults,
    description,
    reference,
    remediation,
    curlCommand,
    timestamp,
  };
}

/** Parse Nuclei JSONL (or JSON array) output. Throws a friendly Error on bad input. */
export function parseNucleiReport(text: string): NucleiReport {
  const trimmed = text.trim();
  if (!trimmed) {
    return { results: [], duplicates: 0 };
  }

  const parsedEntries: { raw: unknown; lineNumber: number }[] = [];

  if (trimmed.startsWith('[')) {
    let data: unknown;
    try {
      data = JSON.parse(trimmed);
    } catch {
      throw new Error('That file is not valid Nuclei JSONL (line 1).');
    }
    if (!Array.isArray(data)) {
      throw new Error('That file is not valid Nuclei JSONL (line 1).');
    }
    data.forEach((item, index) => {
      parsedEntries.push({ raw: item, lineNumber: index + 1 });
    });
  } else {
    const lines = text.split(/\r\n|\n|\r/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i]!.trim();
      if (!line) continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        throw new Error(`That file is not valid Nuclei JSONL (line ${i + 1}).`);
      }
      parsedEntries.push({ raw: parsed, lineNumber: i + 1 });
    }
  }

  const seen = new Set<string>();
  const results: NucleiResult[] = [];
  let duplicates = 0;

  for (const entry of parsedEntries) {
    const result = parseNucleiRecord(entry.raw, entry.lineNumber);
    const key = `${result.templateId}|${result.matchedAt}`;
    if (seen.has(key)) {
      duplicates += 1;
    } else {
      seen.add(key);
      results.push(result);
    }
  }

  return { results, duplicates };
}

function capUtf8Bytes(text: string, maxBytes: number): string {
  const encoder = new TextEncoder();
  if (encoder.encode(text).length <= maxBytes) {
    return text;
  }

  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (encoder.encode(text.slice(0, mid)).length <= maxBytes) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  return text.slice(0, low);
}

/** Build bounded plain-text evidence (capped at 4 KiB) for a Nuclei finding. */
export function buildNucleiEvidence(result: NucleiResult): string {
  const lines: string[] = [
    `Template: ${result.templateId}`,
    `Matched at: ${result.matchedAt}`,
  ];

  if (result.matcherName) {
    lines.push(`Matcher: ${result.matcherName}`);
  }
  if (result.extractedResults.length > 0) {
    lines.push(`Extracted: ${result.extractedResults.join(', ')}`);
  }
  if (result.curlCommand) {
    lines.push(`Curl: ${result.curlCommand}`);
  }

  return capUtf8Bytes(lines.join('\n'), MAX_NUCLEI_EVIDENCE_BYTES);
}

function templateIdFromFinding(finding: Finding): string {
  if (finding.pluginId && finding.pluginId.trim()) {
    return finding.pluginId.trim();
  }
  const match = /^Template:\s*(.+)$/m.exec(finding.evidence ?? '');
  return match ? match[1]!.trim() : '';
}

/** De-duplicate Nuclei results by source + template-id + matched-at within an assessment. */
export function dedupeNucleiResults(
  existing: readonly Finding[],
  results: NucleiResult[],
): { fresh: NucleiResult[]; duplicates: number } {
  const seen = new Set(
    existing
      .filter((f) => f.source === 'Nuclei')
      .map((f) => `Nuclei|${templateIdFromFinding(f)}|${f.endpoint}`),
  );

  const fresh: NucleiResult[] = [];
  let duplicates = 0;

  for (const result of results) {
    const endpoint = result.matchedAt || result.host;
    const key = `Nuclei|${result.templateId}|${endpoint}`;
    if (seen.has(key)) {
      duplicates += 1;
    } else {
      seen.add(key);
      fresh.push(result);
    }
  }

  return { fresh, duplicates };
}
