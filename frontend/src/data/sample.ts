/**
 * Sample data (mock). Frontend prototype only — no real scanning, authentication
 * or AI calls. Everything here is labeled "sample data" in the UI.
 */

export type Severity = 'Critical' | 'High' | 'Medium' | 'Low' | 'Informational';
export type Status = 'Pending' | 'Confirmed' | 'Rejected';

/** Remediation workflow for Confirmed findings (GAUGE App Instructions §Remediation). */
export type RemediationStatus = 'Open' | 'In progress' | 'Ready for retest' | 'Fixed';

export interface Remediation {
  owner: string;
  dueDate: string;
  status: RemediationStatus;
  /** Required when marking Fixed. */
  retestNote?: string;
}

export interface Finding {
  id: string;
  severity: Severity;
  status: Status;
  title: string;
  endpoint: string;
  source: string;
  /** Created date (ISO yyyy-mm-dd). */
  date: string;
  evidence: string;
  /** AI analysis is always unverified; it never changes status or score. */
  ai: string;
  fix: string;
  impact?: string;
  /** Note recorded by an assessor; required when Rejecting. */
  verdictNote?: string;
  remediation?: Remediation;
}

export const SAMPLE_DATA_LABEL = 'sample data';

/** Sample set from Frontend Instructions §8 (+ remediation fields, app instructions). */
export const findings: Finding[] = [
  {
    id: 'F-001',
    severity: 'High',
    status: 'Confirmed',
    title: 'Session cookie lacks Secure flag',
    endpoint: 'POST /login',
    source: 'OWASP ZAP',
    date: '2026-11-28',
    evidence: 'Set-Cookie: session=<redacted>; Path=/; HttpOnly',
    ai: 'The cookie could be sent over an unencrypted connection and intercepted.',
    fix: 'Add the Secure and SameSite attributes.',
    impact: 'Session tokens could be exposed on unencrypted connections.',
    remediation: { owner: 'R. Young', dueDate: '2026-12-15', status: 'Open' },
  },
  {
    id: 'F-002',
    severity: 'Medium',
    status: 'Pending',
    title: 'Missing Content-Security-Policy',
    endpoint: 'GET /',
    source: 'OWASP ZAP',
    date: '2026-11-29',
    evidence: 'HTTP/1.1 200 OK\ncontent-security-policy: (absent)',
    ai: 'Without this policy, an injected script faces fewer browser-side restrictions. This alone does not prove an injection flaw.',
    fix: 'Define a restrictive policy and test it in report-only mode first.',
    impact: 'Reduced browser-side protection against injected scripts.',
  },
  {
    id: 'F-003',
    severity: 'Low',
    status: 'Pending',
    title: 'Server version disclosed',
    endpoint: 'GET /',
    source: 'Nmap',
    date: '2026-11-30',
    evidence: '443/tcp open https\nServer: <product>/<version>',
    ai: 'Version details can help an attacker look up known weaknesses.',
    fix: 'Suppress version information in server responses.',
    impact: 'Easier fingerprinting of known vulnerable versions.',
  },
  {
    id: 'F-004',
    severity: 'Medium',
    status: 'Pending',
    title: 'No rate limit observed on login',
    endpoint: 'POST /login',
    source: 'Assessor test',
    date: '2026-12-01',
    evidence: '20 requests, 20 × HTTP 401, no 429 returned',
    ai: 'Repeated password guessing may be possible. Check for lockout controls elsewhere.',
    fix: 'Throttle by account and source address.',
    impact: 'Online password guessing may be possible.',
  },
];

/** Initial score with the sample set: one Human-Confirmed High (not Fixed) → 100 − 15 = 85. */
export const SAMPLE_ORG_NAME = 'RM Woodworks';
export const SAMPLE_ASSESSMENT_NAME = 'Assessment #001';

/* ------------------------------------------------------------------ */
/* App-level sample data                                               */
/* ------------------------------------------------------------------ */

export const SAMPLE_ASSESSMENT_ID = 'A-001';
export const SAMPLE_TARGET_ID = 'T-001';

export type AssessmentStatus = 'Draft' | 'Queued' | 'Running' | 'Completed' | 'Failed';

export interface Assessment {
  id: string;
  name: string;
  target: string;
  status: AssessmentStatus;
  findings: number;
  created: string;
  updated: string;
  assessor: string;
  dates?: string;
}

export const assessments: Assessment[] = [
  {
    id: 'A-001',
    name: 'Assessment #001',
    target: 'RM Woodworks',
    status: 'Completed',
    findings: 4,
    created: '2026-11-28',
    updated: '2026-12-01',
    assessor: 'R. Young',
  },
  {
    id: 'A-002',
    name: 'Assessment #002',
    target: 'RM Woodworks staging',
    status: 'Running',
    findings: 0,
    created: '2026-12-02',
    updated: '2026-12-04',
    assessor: 'R. Young',
  },
  {
    id: 'A-003',
    name: 'Assessment #003',
    target: 'example.com',
    status: 'Draft',
    findings: 0,
    created: '2026-12-03',
    updated: '2026-12-03',
    assessor: 'A. Lee',
  },
];

export interface Target {
  id: string;
  name: string;
  url: string;
  domain: string;
  authorizedIps: string[];
  ports: string;
  includedEndpoints: string[];
  exclusions: string[];
  authorizationReference: string;
  validFrom: string;
  validUntil: string;
}

export const targets: Target[] = [
  {
    id: 'T-001',
    name: 'RM Woodworks',
    url: 'https://example.com',
    domain: 'example.com',
    authorizedIps: ['192.0.2.10'],
    ports: '80, 443',
    includedEndpoints: ['/', '/login', '/api'],
    exclusions: ['/admin', '192.0.2.10:3306'],
    authorizationReference: 'RM-WOODWORKS-AUTH-001',
    validFrom: '2026-11-01',
    validUntil: '2026-12-31',
  },
  {
    id: 'T-002',
    name: 'RM Woodworks staging',
    url: 'https://staging.example.com',
    domain: 'staging.example.com',
    authorizedIps: ['192.0.2.20'],
    ports: '443',
    includedEndpoints: ['/'],
    exclusions: [],
    authorizationReference: 'RM-WOODWORKS-AUTH-002',
    validFrom: '2026-12-01',
    validUntil: '2026-12-31',
  },
];

export type ScanStatus = 'pending' | 'running' | 'completed' | 'failed';
export type ScanTool = 'OWASP ZAP' | 'Nmap';

export interface Scan {
  id: string;
  assessment: string;
  target: string;
  tool: ScanTool;
  profile: string;
  status: ScanStatus;
  duration: string;
  alerts: number;
}

export const scans: Scan[] = [
  { id: 'S-001', assessment: 'Assessment #001', target: 'RM Woodworks', tool: 'OWASP ZAP', profile: 'baseline', status: 'completed', duration: '4m 12s', alerts: 3 },
  { id: 'S-002', assessment: 'Assessment #001', target: 'RM Woodworks', tool: 'Nmap', profile: 'service scan', status: 'completed', duration: '1m 03s', alerts: 1 },
  { id: 'S-003', assessment: 'Assessment #002', target: 'RM Woodworks staging', tool: 'OWASP ZAP', profile: 'full', status: 'running', duration: '—', alerts: 0 },
];

export interface ReconRow {
  host: string;
  port: string;
  service: string;
  state: string;
  source: string;
  collectedAt: string;
}

export const reconHosts = ['example.com', '192.0.2.10'];
export const reconDns = ['example.com → 192.0.2.10 (A)', 'www.example.com → example.com (CNAME)', 'example.com MX → mail.example.com'];
export const reconPorts: ReconRow[] = [
  { host: 'example.com', port: '443', service: 'https', state: 'open', source: 'Nmap', collectedAt: '2026-11-30' },
  { host: 'example.com', port: '80', service: 'http', state: 'open', source: 'Nmap', collectedAt: '2026-11-30' },
  { host: '192.0.2.10', port: '443', service: 'https', state: 'open', source: 'Nmap', collectedAt: '2026-11-30' },
  { host: '192.0.2.10', port: '22', service: 'ssh', state: 'filtered', source: 'Nmap', collectedAt: '2026-11-30' },
];
export const reconEndpoints = ['GET /', 'POST /login', 'GET /api', 'GET /robots.txt', 'GET /favicon.svg'];

/* Checklists (do not change score) */
export type ChecklistItemStatus = 'Not tested' | 'Passed' | 'Failed' | 'Not applicable';
export interface ChecklistItem { id: string; label: string; status: ChecklistItemStatus; note: string; }
export interface Checklist { id: string; name: string; items: ChecklistItem[]; }

function items(list: string[]): ChecklistItem[] {
  return list.map((label, i) => ({ id: `${i + 1}`, label, status: 'Not tested', note: '' }));
}

export const checklists: Checklist[] = [
  { id: 'CL-1', name: 'Authentication', items: items(['Password policy enforced', 'MFA available', 'Session expiry', 'Lockout after failed attempts']) },
  { id: 'CL-2', name: 'Session handling', items: items(['Secure + HttpOnly + SameSite cookie', 'Session invalidated on logout', 'No session fixation']) },
  { id: 'CL-3', name: 'Access control', items: items(['Role checks server-side', 'No horizontal privilege escalation', 'No insecure direct object references']) },
  { id: 'CL-4', name: 'Input validation', items: items(['Server-side validation', 'Output encoding', 'Parameterized queries']) },
  { id: 'CL-5', name: 'Configuration', items: items(['Debug disabled in production', 'Security headers present', 'No default credentials']) },
];

/* AI analyses (always "not verified") */
export interface Analysis {
  id: string;
  linkedTo: string;
  linkedKind: 'Finding' | 'Scan';
  interpretation: string;
  impact: string;
  suggestedPriority: string;
  remediation: string;
  timestamp: string;
}

export const analyses: Analysis[] = [
  {
    id: 'AI-001', linkedTo: 'F-001', linkedKind: 'Finding',
    interpretation: 'The session cookie is set without the Secure flag, so it can travel over unencrypted HTTP.',
    impact: 'Session tokens could be intercepted on the network.', suggestedPriority: 'High',
    remediation: 'Add Secure and SameSite attributes.', timestamp: '2026-11-28',
  },
  {
    id: 'AI-002', linkedTo: 'F-002', linkedKind: 'Finding',
    interpretation: 'No Content-Security-Policy header is returned.',
    impact: 'Fewer browser-side restrictions on injected scripts.', suggestedPriority: 'Medium',
    remediation: 'Define a restrictive policy; test in report-only mode first.', timestamp: '2026-11-29',
  },
  {
    id: 'AI-003', linkedTo: 'S-001', linkedKind: 'Scan',
    interpretation: 'OWASP ZAP baseline produced three alerts on RM Woodworks.',
    impact: 'Review alerts; unverified until an assessor confirms.', suggestedPriority: 'Medium',
    remediation: 'Triage alerts into findings.', timestamp: '2026-11-30',
  },
];

/* Activity log (this prototype session; not a real audit trail) */
export interface ActivityEntry { id: string; time: string; user: string; action: string; object: string; }
export const activitySeed: ActivityEntry[] = [
  { id: 'E-1', time: '2026-12-01 10:02', user: 'R. Young', action: 'Confirmed', object: 'F-001' },
  { id: 'E-2', time: '2026-12-01 10:05', user: 'R. Young', action: 'Started scan', object: 'S-001' },
  { id: 'E-3', time: '2026-12-01 10:09', user: 'R. Young', action: 'Scan completed', object: 'S-001' },
];

/* Users + roles */
export type Role = 'Admin' | 'Assessor' | 'Viewer';
export interface AppUser { id: string; name: string; email: string; role: Role; status: string; }
export const users: AppUser[] = [
  { id: 'U-1', name: 'R. Young', email: 'ryan@example.com', role: 'Admin', status: 'Active' },
  { id: 'U-2', name: 'A. Lee', email: 'alee@example.com', role: 'Assessor', status: 'Active' },
  { id: 'U-3', name: 'V. Guest', email: 'viewer@example.com', role: 'Viewer', status: 'Active' },
];

export const CURRENT_USER = { name: 'R. Young', role: 'Admin' as Role };

/* Severity distribution + lifecycle + recent activity for Overview */
export const LIFECYCLE_STEPS = ['Scope', 'Recon', 'Scanning', 'AI Analysis', 'Verification', 'Report'];
