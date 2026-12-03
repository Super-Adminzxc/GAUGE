/**
 * Sample data (mock). Frontend prototype only — no real scanning, authentication
 * or AI calls. Everything here is labeled "sample data" in the UI.
 */

export type Severity = 'Critical' | 'High' | 'Medium' | 'Low' | 'Informational';
export type Status = 'Pending' | 'Confirmed' | 'Rejected';

export interface Finding {
  id: string;
  severity: Severity;
  status: Status;
  title: string;
  endpoint: string;
  source: string;
  evidence: string;
  /** AI analysis is always unverified; it never changes status or score. */
  ai: string;
  fix: string;
}

export const SAMPLE_DATA_LABEL = 'sample data';

/** Exactly the sample set from instructions §8. */
export const findings: Finding[] = [
  {
    id: 'F-001',
    severity: 'High',
    status: 'Confirmed',
    title: 'Session cookie lacks Secure flag',
    endpoint: 'POST /login',
    source: 'OWASP ZAP',
    evidence: 'Set-Cookie: session=<redacted>; Path=/; HttpOnly',
    ai: 'The cookie could be sent over an unencrypted connection and intercepted.',
    fix: 'Add the Secure and SameSite attributes.',
  },
  {
    id: 'F-002',
    severity: 'Medium',
    status: 'Pending',
    title: 'Missing Content-Security-Policy',
    endpoint: 'GET /',
    source: 'OWASP ZAP',
    evidence: 'HTTP/1.1 200 OK\ncontent-security-policy: (absent)',
    ai: 'Without this policy, an injected script faces fewer browser-side restrictions. This alone does not prove an injection flaw.',
    fix: 'Define a restrictive policy and test it in report-only mode first.',
  },
  {
    id: 'F-003',
    severity: 'Low',
    status: 'Pending',
    title: 'Server version disclosed',
    endpoint: 'GET /',
    source: 'Nmap',
    evidence: '443/tcp open https\nServer: <product>/<version>',
    ai: 'Version details can help an attacker look up known weaknesses.',
    fix: 'Suppress version information in server responses.',
  },
  {
    id: 'F-004',
    severity: 'Medium',
    status: 'Pending',
    title: 'No rate limit observed on login',
    endpoint: 'POST /login',
    source: 'Assessor test',
    evidence: '20 requests, 20 × HTTP 401, no 429 returned',
    ai: 'Repeated password guessing may be possible. Check for lockout controls elsewhere.',
    fix: 'Throttle by account and source address.',
  },
];

/** Initial score with the sample set: one Human-Confirmed High → 100 − 15 = 85. */
export const SAMPLE_ORG_NAME = 'RM Woodworks';
export const SAMPLE_ASSESSMENT_NAME = 'Assessment #001';
