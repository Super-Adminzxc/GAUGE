/**
 * GAUGE domain types. No sample/seed data lives here — the app starts empty
 * and only holds real data once a user imports scans or records findings.
 */

export type Severity = 'Critical' | 'High' | 'Medium' | 'Low' | 'Informational';
export type Status = 'Pending' | 'Confirmed' | 'Rejected';

/** Remediation workflow for Confirmed findings. */
export type RemediationStatus = 'Open' | 'In progress' | 'Ready for retest' | 'Fixed';

export interface Remediation {
  owner: string;
  dueDate: string;
  status: RemediationStatus;
  /** Required when marking Fixed (Assessor/Admin only). */
  retestNote?: string;
}

/** AI interpretation of one scanner finding. Advisory only — never changes status. */
export interface AiInterpretation {
  explanation: string;
  technical: string;
  impact: string;
  whyItMatters: string;
  verificationSteps: string[];
  limitations: string;
}

/** AI remediation guidance for one scanner finding. Advisory only. */
export interface AiRemediation {
  actions: string[];
  approach: string;
  improvements: string[];
  priority: string;
  priorityReason: string;
  verificationSteps: string[];
}

export interface Finding {
  id: string;
  assessmentId: string;
  severity: Severity;
  status: Status;
  title: string;
  /** e.g. "POST /login" */
  endpoint: string;
  /** "OWASP ZAP" | "Nmap" | "Nuclei" | "SSLyze" | "Assessor test" | … */
  source: string;
  /** Created date (YYYY-MM-DD). */
  date: string;
  /** Preserved raw evidence; parsed data is stored separately from it. */
  evidence: string;
  /** Human/scanner description of the issue (e.g. ZAP `desc`). */
  description?: string;
  /** Scanner-reported confidence (e.g. ZAP `confidencedesc`), when present. */
  confidence?: string;
  /** Original scanner reference text (e.g. ZAP `reference`), when present. */
  reference?: string;
  /** Legacy free-text AI analysis. Structured results live in aiAnalysis/aiRemediation. */
  ai: string;
  /** Structured AI interpretation. Always labeled "not verified" in the UI. */
  aiAnalysis?: AiInterpretation;
  /** Structured AI remediation. Always labeled "not verified" in the UI. */
  aiRemediation?: AiRemediation;
  /** Model that produced the AI content. */
  aiModel?: string;
  /** Timestamp of the last AI generation (YYYY-MM-DD HH:mm). */
  aiGeneratedAt?: string;
  /** Suggested fix. For ZAP imports this is the scanner's own solution, not AI. */
  fix: string;
  impact?: string;
  /** Note recorded by an assessor; required when Rejecting, stored for any verdict. */
  verdictNote?: string;
  remediation?: Remediation;
  /** Scanner rule identifier: ZAP pluginid, Nuclei template-id, or SSLyze rule ID. */
  pluginId?: string;
  cweid?: string;
  method?: string;
  url?: string;
  param?: string;
}

export type AssessmentStatus = 'Draft' | 'Queued' | 'Running' | 'Completed' | 'Failed';

export interface Assessment {
  id: string;
  name: string;
  /** Reference to the assessment's scope target (see Target). */
  targetId: string | null;
  status: AssessmentStatus;
  created: string;
  updated: string;
  assessor: string;
  dates?: string;
}

export interface Target {
  id: string;
  assessmentId: string;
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

export type ScanStatus = 'pending' | 'running' | 'completed' | 'failed';
export type ScanTool = 'OWASP ZAP' | 'Nmap' | 'Nuclei' | 'SSLyze';

export interface Scan {
  id: string;
  assessmentId: string;
  /** Display name of the target at import time (targets may be edited later). */
  targetName: string;
  tool: ScanTool;
  status: ScanStatus;
  /** Original file name the user imported. */
  sourceFile: string;
  /** Import timestamp (YYYY-MM-DD HH:mm). */
  importedAt: string;
  alertCount: number;
  findingCount: number;
  hostCount: number;
  openPortCount: number;
  /** Number of unique results/issues imported from issue-based tools (e.g. Nuclei, SSLyze). */
  issueCount?: number;
  /** Preserved raw scanner output, untouched. */
  rawOutput: string;
}

export type ReconKind = 'host' | 'dns' | 'port';

export interface ReconEntry {
  id: string;
  assessmentId: string;
  kind: ReconKind;
  /** Host/address (for host + port rows). */
  host?: string;
  port?: string;
  protocol?: string;
  state?: string;
  service?: string;
  product?: string;
  version?: string;
  /** Display line for host + dns rows. */
  value: string;
  source: string;
  collectedAt: string;
}

export type ChecklistItemStatus = 'Not tested' | 'Passed' | 'Failed' | 'Not applicable';
export interface ChecklistItem {
  id: string;
  label: string;
  status: ChecklistItemStatus;
  note: string;
}
export interface Checklist {
  id: string;
  assessmentId: string;
  name: string;
  items: ChecklistItem[];
}

export interface ActivityEntry {
  id: string;
  time: string;
  user: string;
  action: string;
  object: string;
}

export type Role = 'Admin' | 'Assessor' | 'Viewer';

export interface ScoreSnapshot {
  id: string;
  assessmentId: string;
  date: string;
  time: string;
  score: number;
}

export interface WorkspaceProfile {
  userName: string;
  role: Role;
}

/** The whole persisted workspace. */
export interface Workspace {
  assessments: Assessment[];
  targets: Target[];
  scans: Scan[];
  recon: ReconEntry[];
  findings: Finding[];
  checklists: Checklist[];
  activity: ActivityEntry[];
  snapshots: ScoreSnapshot[];
  profile: WorkspaceProfile;
}

/** Known finding sources (used by the source filter). */
export const SOURCES = ['OWASP ZAP', 'Nmap', 'Nuclei', 'SSLyze', 'Assessor test'] as const;

export const SEVERITIES: Severity[] = ['Critical', 'High', 'Medium', 'Low', 'Informational'];
export const STATUSES: Status[] = ['Pending', 'Confirmed', 'Rejected'];
export const ROLES: Role[] = ['Admin', 'Assessor', 'Viewer'];

export const DEFAULT_PROFILE: WorkspaceProfile = { userName: 'Assessor', role: 'Admin' };
