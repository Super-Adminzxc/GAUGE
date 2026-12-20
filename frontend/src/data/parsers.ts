/**
 * Client-side scanners parsers.
 *
 * Manual imports and live-scan reports (fetched from the backend) share these
 * parsers:
 * - OWASP ZAP: traditional JSON report (`site[].alerts[]`).
 * - Nmap: XML output from `nmap -oX`.
 * - Nuclei: JSONL or JSON array output from `nuclei -jsonl`.
 * - SSLyze: JSON output from `sslyze --json_out`.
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

  let end = low;
  if (end > 0 && end < text.length) {
    const last = text.charCodeAt(end - 1);
    if (last >= 0xd800 && last <= 0xdbff) {
      end -= 1;
    }
  }

  return text.slice(0, end);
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

/* ------------------------------ SSLyze ------------------------------- */

export interface SslyzeResult {
  ruleId: string;
  title: string;
  severity: Severity;
  host: string;
  port: number;
  endpoint: string;
  description?: string;
  evidence: string;
  reference?: string;
  fix?: string;
}

export interface SslyzeReport {
  results: SslyzeResult[];
  duplicates: number;
}

const MAX_SSLYZE_EVIDENCE_BYTES = 4096;
const MAX_SSLYZE_DETAIL_ITEMS = 25;
const MAX_SSLYZE_DETAIL_LENGTH = 500;
const SSLYZE_CIPHER_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{1,127}$/;
const SSLYZE_HOSTNAME_MISMATCH_PATTERN =
  /hostname|doesn'?t match|does not match|not valid for|subject ?alt ?name|no matching subject|name mismatch/i;

const SSLYZE_SEVERITY_RANK: Record<Severity, number> = {
  Informational: 0,
  Low: 1,
  Medium: 2,
  High: 3,
  Critical: 4,
};

interface SslyzeFindingDraft {
  ruleId: string;
  title: string;
  severity: Severity;
  check: string;
  description: string;
  details: string[];
  seenDetails: Set<string>;
}

interface SslyzeCipherEntry {
  name: string;
  anonymous: boolean;
}

interface SslyzeProtocolCheck {
  key: string;
  label: string;
  ruleId: string | null;
  title: string | null;
  severity: Severity | null;
}

const SSLYZE_PROTOCOL_CHECKS: readonly SslyzeProtocolCheck[] = [
  {
    key: 'ssl_2_0_cipher_suites',
    label: 'SSL 2.0',
    ruleId: 'ssl-2-supported',
    title: 'SSL 2.0 is enabled',
    severity: 'High',
  },
  {
    key: 'ssl_3_0_cipher_suites',
    label: 'SSL 3.0',
    ruleId: 'ssl-3-supported',
    title: 'SSL 3.0 is enabled',
    severity: 'High',
  },
  {
    key: 'tls_1_0_cipher_suites',
    label: 'TLS 1.0',
    ruleId: 'tls-1-0-supported',
    title: 'TLS 1.0 is enabled',
    severity: 'Medium',
  },
  {
    key: 'tls_1_1_cipher_suites',
    label: 'TLS 1.1',
    ruleId: 'tls-1-1-supported',
    title: 'TLS 1.1 is enabled',
    severity: 'Medium',
  },
  {
    key: 'tls_1_2_cipher_suites',
    label: 'TLS 1.2',
    ruleId: null,
    title: null,
    severity: null,
  },
  {
    key: 'tls_1_3_cipher_suites',
    label: 'TLS 1.3',
    ruleId: null,
    title: null,
    severity: null,
  },
];

function addSslyzeFinding(
  findings: Map<string, SslyzeFindingDraft>,
  params: {
    ruleId: string;
    title: string;
    severity: Severity;
    check: string;
    description: string;
    detail: string;
  },
): void {
  const trimmedDetail = params.detail.trim();
  if (!trimmedDetail) return;

  let detail = trimmedDetail;
  if (detail.length > MAX_SSLYZE_DETAIL_LENGTH) {
    let end = MAX_SSLYZE_DETAIL_LENGTH;
    const last = detail.charCodeAt(end - 1);
    if (last >= 0xd800 && last <= 0xdbff) {
      end -= 1;
    }
    detail = `${detail.slice(0, end)}…`;
  }

  let draft = findings.get(params.ruleId);
  if (!draft) {
    draft = {
      ruleId: params.ruleId,
      title: params.title,
      severity: params.severity,
      check: params.check,
      description: params.description,
      details: [],
      seenDetails: new Set(),
    };
    findings.set(params.ruleId, draft);
  } else if (SSLYZE_SEVERITY_RANK[params.severity] > SSLYZE_SEVERITY_RANK[draft.severity]) {
    draft.severity = params.severity;
  }

  if (!draft.seenDetails.has(detail)) {
    draft.seenDetails.add(detail);
    draft.details.push(detail);
  }
}

function buildSslyzeEvidence(endpoint: string, check: string, details: string[]): string {
  const shown = details.slice(0, MAX_SSLYZE_DETAIL_ITEMS);
  let detail = shown.join('; ');
  if (details.length > shown.length) {
    detail += `; (+${details.length - shown.length} more)`;
  }

  return capUtf8Bytes(`Target: ${endpoint}\nCheck: ${check}\nDetail: ${detail}`, MAX_SSLYZE_EVIDENCE_BYTES);
}

function sslyzeCheckObject(scanResult: Record<string, unknown>, key: string): Record<string, unknown> | null {
  if (!Object.prototype.hasOwnProperty.call(scanResult, key) || scanResult[key] === undefined) {
    return null;
  }

  const raw = scanResult[key];
  if (!isPlainObject(raw)) {
    throw new Error(`That file contains an invalid SSLyze ${key} check result.`);
  }

  return raw;
}

function completedSslyzeCheckResult(check: Record<string, unknown>, key: string): Record<string, unknown> | null {
  if (typeof check.status !== 'string' || !check.status.trim()) {
    throw new Error(`That file contains an invalid SSLyze ${key} check result.`);
  }

  if (check.status !== 'COMPLETED') {
    return null;
  }

  if (!isPlainObject(check.result)) {
    throw new Error(`That file contains an invalid SSLyze ${key} result.`);
  }

  return check.result;
}

function parseSslyzeAcceptedCiphers(value: unknown, checkKey: string): SslyzeCipherEntry[] {
  if (!Array.isArray(value)) {
    throw new Error(`That file contains an invalid SSLyze ${checkKey} cipher suite list.`);
  }

  const entries: SslyzeCipherEntry[] = [];

  for (const item of value) {
    if (!isPlainObject(item) || !isPlainObject(item.cipher_suite)) {
      throw new Error('That file contains an invalid SSLyze cipher suite entry.');
    }

    const suite = item.cipher_suite;
    const name = typeof suite.name === 'string' ? suite.name.trim() : '';
    if (!name || !SSLYZE_CIPHER_NAME_PATTERN.test(name)) {
      throw new Error('That file contains an invalid SSLyze cipher suite name.');
    }

    if (suite.is_anonymous !== undefined && typeof suite.is_anonymous !== 'boolean') {
      throw new Error('That file contains an invalid SSLyze cipher suite entry.');
    }

    entries.push({ name, anonymous: suite.is_anonymous === true });
  }

  return entries;
}

function weakSslyzeCipherSeverity(name: string, anonymous: boolean): Severity | null {
  const upper = name.toUpperCase();
  const hasNull = /(?:^|_)NULL(?:_|$)/.test(upper);
  const hasExport = upper.includes('EXPORT');
  const hasAnon = anonymous || /(?:^|_)ANON(?:_|$)/.test(upper);

  if (hasNull || hasExport || hasAnon) {
    return 'High';
  }

  const hasRc4 = upper.includes('RC4');
  const has3Des = upper.includes('3DES');
  const hasDes = /(?:^|_)DES(?:_|$|[0-9])/.test(upper);
  const hasMd5 = upper.includes('MD5');

  if (hasRc4 || has3Des || hasDes || hasMd5) {
    return 'Medium';
  }

  return null;
}

function processSslyzeCertificateInfo(
  result: Record<string, unknown>,
  host: string,
  findings: Map<string, SslyzeFindingDraft>,
): void {
  const deploymentsRaw = result.certificate_deployments;
  if (deploymentsRaw === undefined) {
    return;
  }

  if (!Array.isArray(deploymentsRaw)) {
    throw new Error('That file contains an invalid SSLyze certificate_info result.');
  }

  for (const deploymentRaw of deploymentsRaw) {
    if (!isPlainObject(deploymentRaw)) {
      throw new Error('That file contains an invalid SSLyze certificate deployment.');
    }

    // SSLyze 5.x exposes this boolean directly; SSLyze 7.x reports hostname
    // mismatches through the trust-store path validation results below.
    if (deploymentRaw.leaf_certificate_subject_matches_hostname !== undefined) {
      if (typeof deploymentRaw.leaf_certificate_subject_matches_hostname !== 'boolean') {
        throw new Error('That file contains an invalid SSLyze certificate deployment.');
      }

      if (deploymentRaw.leaf_certificate_subject_matches_hostname === false) {
        addSslyzeFinding(findings, {
          ruleId: 'certificate-hostname-mismatch',
          title: 'TLS certificate hostname mismatch',
          severity: 'High',
          check: 'certificate_info',
          description: 'The server certificate is not valid for the hostname that was scanned.',
          detail: `Leaf certificate subject does not match hostname ${host}.`,
        });
      }
    }

    const pathResultsRaw = deploymentRaw.path_validation_results;
    if (pathResultsRaw === undefined) {
      continue;
    }

    if (!Array.isArray(pathResultsRaw)) {
      throw new Error('That file contains an invalid SSLyze certificate validation result.');
    }

    for (const pathRaw of pathResultsRaw) {
      if (!isPlainObject(pathRaw)) {
        throw new Error('That file contains an invalid SSLyze certificate validation result.');
      }

      let storeName = 'Trust store';
      const storeRaw = pathRaw.trust_store;
      if (storeRaw !== undefined && storeRaw !== null) {
        if (!isPlainObject(storeRaw)) {
          throw new Error('That file contains an invalid SSLyze trust store entry.');
        }

        if (storeRaw.name !== undefined) {
          if (typeof storeRaw.name !== 'string' || !storeRaw.name.trim()) {
            throw new Error('That file contains an invalid SSLyze trust store entry.');
          }

          storeName = storeRaw.name.trim();
        }
      }

      const successRaw = pathRaw.was_validation_successful;
      if (successRaw !== undefined && typeof successRaw !== 'boolean') {
        throw new Error('That file contains an invalid SSLyze certificate validation result.');
      }

      const errorRaw = pathRaw.validation_error;
      if (errorRaw !== undefined && errorRaw !== null && typeof errorRaw !== 'string') {
        throw new Error('That file contains an invalid SSLyze certificate validation result.');
      }

      const validationError = typeof errorRaw === 'string' ? errorRaw.trim() : '';
      const failed = successRaw === false || (successRaw !== true && validationError !== '');
      if (!failed) {
        continue;
      }

      const detail = `${storeName}: ${validationError || 'Certificate chain validation failed'}`;

      if (SSLYZE_HOSTNAME_MISMATCH_PATTERN.test(validationError)) {
        addSslyzeFinding(findings, {
          ruleId: 'certificate-hostname-mismatch',
          title: 'TLS certificate hostname mismatch',
          severity: 'High',
          check: 'certificate_info',
          description: 'The server certificate is not valid for the hostname that was scanned.',
          detail,
        });
      } else {
        addSslyzeFinding(findings, {
          ruleId: 'certificate-validation',
          title: 'TLS certificate validation failed',
          severity: 'High',
          check: 'certificate_info',
          description: 'The server certificate chain could not be validated as trusted, complete, and valid.',
          detail,
        });
      }
    }
  }
}

function processSslyzeProtocolChecks(
  scanResult: Record<string, unknown>,
  findings: Map<string, SslyzeFindingDraft>,
): void {
  for (const protocol of SSLYZE_PROTOCOL_CHECKS) {
    const check = sslyzeCheckObject(scanResult, protocol.key);
    if (!check) {
      continue;
    }

    const result = completedSslyzeCheckResult(check, protocol.key);
    if (!result) {
      continue;
    }

    const supportedRaw = result.is_tls_version_supported;
    if (supportedRaw !== undefined && typeof supportedRaw !== 'boolean') {
      throw new Error(`That file contains an invalid SSLyze ${protocol.key} result.`);
    }

    const acceptedRaw = result.accepted_cipher_suites;
    let accepted: SslyzeCipherEntry[] = [];

    if (acceptedRaw !== undefined) {
      accepted = parseSslyzeAcceptedCiphers(acceptedRaw, protocol.key);
    } else if (supportedRaw === true) {
      throw new Error(`That file contains an invalid SSLyze ${protocol.key} cipher suite list.`);
    }

    const supported = supportedRaw === true || (supportedRaw === undefined && accepted.length > 0);

    if (supported && protocol.ruleId && protocol.title && protocol.severity) {
      const names = accepted.map((cipher) => cipher.name);
      const shown = names.slice(0, MAX_SSLYZE_DETAIL_ITEMS);
      const nameList = shown.length
        ? `${shown.join(', ')}${names.length > shown.length ? ` (+${names.length - shown.length} more)` : ''}`
        : '(no cipher suites listed)';

      addSslyzeFinding(findings, {
        ruleId: protocol.ruleId,
        title: protocol.title,
        severity: protocol.severity,
        check: protocol.key,
        description: `The server accepts connections using ${protocol.label}.`,
        detail: `${protocol.label} accepted cipher suites: ${nameList}`,
      });
    }

    for (const cipher of accepted) {
      const weakSeverity = weakSslyzeCipherSeverity(cipher.name, cipher.anonymous);
      if (!weakSeverity) {
        continue;
      }

      addSslyzeFinding(findings, {
        ruleId: 'weak-cipher-suites',
        title: 'Weak TLS cipher suites accepted',
        severity: weakSeverity,
        check: protocol.key,
        description: 'The server accepts weak TLS cipher suites that should be disabled.',
        detail: `${protocol.label}: ${cipher.name}${cipher.anonymous ? ' (anonymous)' : ''}`,
      });
    }
  }
}

function processSslyzeBooleanCheck(
  scanResult: Record<string, unknown>,
  key: string,
  field: string,
  onTrue: () => void,
): void {
  const check = sslyzeCheckObject(scanResult, key);
  if (!check) {
    return;
  }

  const result = completedSslyzeCheckResult(check, key);
  if (!result) {
    return;
  }

  const value = result[field];
  if (typeof value !== 'boolean') {
    throw new Error(`That file contains an invalid SSLyze ${key} result.`);
  }

  if (value) {
    onTrue();
  }
}

function processSslyzeRobotCheck(
  scanResult: Record<string, unknown>,
  findings: Map<string, SslyzeFindingDraft>,
): void {
  const check = sslyzeCheckObject(scanResult, 'robot');
  if (!check) {
    return;
  }

  const result = completedSslyzeCheckResult(check, 'robot');
  if (!result) {
    return;
  }

  const robotResult = result.robot_result;
  if (typeof robotResult !== 'string' || !robotResult.trim()) {
    throw new Error('That file contains an invalid SSLyze robot result.');
  }

  const normalized = robotResult.trim().toUpperCase();
  if (normalized !== 'VULNERABLE_WEAK_ORACLE' && normalized !== 'VULNERABLE_STRONG_ORACLE') {
    return;
  }

  addSslyzeFinding(findings, {
    ruleId: 'robot-attack',
    title: 'ROBOT attack vulnerability detected',
    severity: 'High',
    check: 'robot',
    description: 'The server appears vulnerable to the ROBOT RSA padding oracle attack.',
    detail: `SSLyze ROBOT result: ${robotResult.trim()}.`,
  });
}

function processSslyzeScanResult(
  scanResult: Record<string, unknown>,
  host: string,
): SslyzeFindingDraft[] {
  const findings = new Map<string, SslyzeFindingDraft>();

  const certificateCheck = sslyzeCheckObject(scanResult, 'certificate_info');
  if (certificateCheck) {
    const certificateResult = completedSslyzeCheckResult(certificateCheck, 'certificate_info');
    if (certificateResult) {
      processSslyzeCertificateInfo(certificateResult, host, findings);
    }
  }

  processSslyzeProtocolChecks(scanResult, findings);

  processSslyzeBooleanCheck(scanResult, 'tls_compression', 'supports_compression', () => {
    addSslyzeFinding(findings, {
      ruleId: 'tls-compression',
      title: 'TLS compression is enabled',
      severity: 'Medium',
      check: 'tls_compression',
      description: 'The server supports TLS compression, which can weaken encrypted traffic.',
      detail: 'The server supports TLS compression (supports_compression: true).',
    });
  });

  processSslyzeBooleanCheck(scanResult, 'heartbleed', 'is_vulnerable_to_heartbleed', () => {
    addSslyzeFinding(findings, {
      ruleId: 'heartbleed',
      title: 'Heartbleed vulnerability detected',
      severity: 'Critical',
      check: 'heartbleed',
      description: 'The server appears vulnerable to the Heartbleed TLS heartbeat read overrun.',
      detail: 'The server is vulnerable to Heartbleed (is_vulnerable_to_heartbleed: true).',
    });
  });

  processSslyzeRobotCheck(scanResult, findings);

  processSslyzeBooleanCheck(scanResult, 'openssl_ccs_injection', 'is_vulnerable_to_ccs_injection', () => {
    addSslyzeFinding(findings, {
      ruleId: 'openssl-ccs-injection',
      title: 'OpenSSL CCS injection vulnerability detected',
      severity: 'High',
      check: 'openssl_ccs_injection',
      description: 'The server appears vulnerable to OpenSSL ChangeCipherSpec injection.',
      detail: 'The server is vulnerable to OpenSSL CCS injection (is_vulnerable_to_ccs_injection: true).',
    });
  });

  return Array.from(findings.values());
}

/** Parse SSLyze JSON (`sslyze --json_out`). Throws a friendly Error on bad input. */
export function parseSslyzeReport(text: string): SslyzeReport {
  const trimmed = text.trim();
  if (!trimmed) {
    return { results: [], duplicates: 0 };
  }

  let data: unknown;
  try {
    data = JSON.parse(trimmed);
  } catch {
    throw new Error('That file is not valid SSLyze JSON.');
  }

  if (!isPlainObject(data)) {
    throw new Error('That file does not contain an SSLyze server scan result.');
  }

  const serverResults = data.server_scan_results;
  if (!Array.isArray(serverResults) || serverResults.length === 0) {
    throw new Error('That file does not contain an SSLyze server scan result.');
  }

  const seen = new Set<string>();
  const results: SslyzeResult[] = [];
  let duplicates = 0;
  let completedScans = 0;

  for (const serverRaw of serverResults) {
    if (!isPlainObject(serverRaw)) {
      throw new Error('That file contains an invalid SSLyze server scan result.');
    }

    const locationRaw = serverRaw.server_location;
    if (!isPlainObject(locationRaw)) {
      throw new Error('That file contains an SSLyze server scan result with an invalid server location.');
    }

    const rawHost =
      typeof locationRaw.hostname === 'string' && locationRaw.hostname.trim()
        ? locationRaw.hostname.trim()
        : typeof locationRaw.host === 'string'
          ? locationRaw.host.trim()
          : '';

    if (!rawHost) {
      throw new Error('That file contains an SSLyze server scan result with an invalid hostname.');
    }

    const host = rawHost.replace(/^\[|\]$/g, '');
    if (!host) {
      throw new Error('That file contains an SSLyze server scan result with an invalid hostname.');
    }

    const portRaw = locationRaw.port;
    let port: number;
    if (typeof portRaw === 'number' && Number.isInteger(portRaw) && portRaw >= 1 && portRaw <= 65535) {
      port = portRaw;
    } else if (typeof portRaw === 'string' && /^\d{1,5}$/.test(portRaw.trim())) {
      const parsedPort = Number(portRaw.trim());
      if (parsedPort < 1 || parsedPort > 65535) {
        throw new Error('That file contains an SSLyze server scan result with an invalid port.');
      }
      port = parsedPort;
    } else {
      throw new Error('That file contains an SSLyze server scan result with an invalid port.');
    }

    const endpoint = host.includes(':') ? `[${host}]:${port}` : `${host}:${port}`;

    const connectivityStatus = serverRaw.connectivity_status;
    if (typeof connectivityStatus !== 'string' || !connectivityStatus.trim()) {
      throw new Error('That file contains an SSLyze server scan result with an invalid connectivity status.');
    }

    if (connectivityStatus !== 'COMPLETED') {
      continue;
    }

    const errorTrace = serverRaw.connectivity_error_trace;
    if (errorTrace !== undefined && errorTrace !== null && typeof errorTrace !== 'string') {
      throw new Error('That file contains an invalid SSLyze connectivity error trace.');
    }

    if (typeof errorTrace === 'string' && errorTrace.trim() !== '') {
      continue;
    }

    completedScans += 1;

    const scanResultRaw = serverRaw.scan_result;
    if (!isPlainObject(scanResultRaw)) {
      throw new Error('That file does not contain a complete SSLyze scan result.');
    }

    const drafts = processSslyzeScanResult(scanResultRaw, host);

    for (const draft of drafts) {
      const key = `${draft.ruleId}|${endpoint}`;
      if (seen.has(key)) {
        duplicates += 1;
        continue;
      }

      seen.add(key);
      results.push({
        ruleId: draft.ruleId,
        title: draft.title,
        severity: draft.severity,
        host,
        port,
        endpoint,
        description: draft.description,
        evidence: buildSslyzeEvidence(endpoint, draft.check, draft.details),
      });
    }
  }

  if (completedScans === 0) {
    throw new Error('That file does not contain a completed SSLyze server scan result.');
  }

  return { results, duplicates };
}

function sslyzeRuleIdFromFinding(finding: Finding): string {
  return finding.pluginId && finding.pluginId.trim() ? finding.pluginId.trim() : '';
}

/** De-duplicate SSLyze results by source + ruleId + endpoint within an assessment. */
export function dedupeSslyzeResults(
  existing: readonly Finding[],
  results: SslyzeResult[],
): { fresh: SslyzeResult[]; duplicates: number } {
  const seen = new Set(
    existing
      .filter((f) => f.source === 'SSLyze')
      .map((f) => `SSLyze|${sslyzeRuleIdFromFinding(f)}|${f.endpoint}`),
  );

  const fresh: SslyzeResult[] = [];
  let duplicates = 0;

  for (const result of results) {
    const key = `SSLyze|${result.ruleId}|${result.endpoint}`;
    if (seen.has(key)) {
      duplicates += 1;
    } else {
      seen.add(key);
      fresh.push(result);
    }
  }

  return { fresh, duplicates };
}
