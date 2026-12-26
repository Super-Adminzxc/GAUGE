import type { Finding, Severity, Status } from '../types';

/** Prototype placeholder weights (§5). Keep in one config object. */
export const SEVERITY_WEIGHTS: Record<Severity, number> = {
  Critical: 25,
  High: 15,
  Medium: 8,
  Low: 3,
  Informational: 0,
};

/** Only human-confirmed findings deduct. Pending and Rejected deduct nothing. */
export const DEDUCTING_STATUS: Status = 'Confirmed';

/** A Confirmed finding that has been remediated to "Fixed" no longer deducts. */
export const FIXED_REMEDIATION = 'Fixed' as const;

export const MAX_SCORE = 100;
export const STARTING_SCORE = MAX_SCORE;

type Scorable = Pick<Finding, 'severity' | 'status'> & { remediation?: Finding['remediation'] };

/**
 * score = max(0, 100 - sum of weights of CONFIRMED findings that are not Fixed).
 * GAUGE App Instructions §3. Core rule: AI analysis never confirms a vulnerability;
 * only a human verdict changes a finding's status, and only an assessor marks Fixed.
 */
export function computeScore(findings: readonly Scorable[]): number {
  const deducted = findings.reduce((sum, finding) => {
    if (finding.status !== DEDUCTING_STATUS) return sum;
    if (finding.remediation?.status === FIXED_REMEDIATION) return sum;
    return sum + (SEVERITY_WEIGHTS[finding.severity] ?? 0);
  }, 0);
  return Math.max(0, MAX_SCORE - deducted);
}

export type ScoreBand = 'Strong' | 'Needs attention' | 'At risk';

/** §4 bands: 90–100 Strong, 70–89 Needs attention, 0–69 At risk. */
export function scoreBand(score: number): ScoreBand {
  if (score >= 90) return 'Strong';
  if (score >= 70) return 'Needs attention';
  return 'At risk';
}

/** Band colors matching the gauge's value-based tone (<70 danger, 70-89 medium, 90-100 good). */
export const BAND_TONES: Record<ScoreBand, string> = {
  Strong: 'var(--good)',
  'Needs attention': 'var(--medium)',
  'At risk': 'var(--danger)',
};

export type ScoreTone = 'good' | 'accent' | 'danger';

export function scoreTone(score: number): ScoreTone {
  if (score >= 90) return 'good';
  if (score >= 70) return 'accent';
  return 'danger';
}

export const TONE_COLORS: Record<ScoreTone, string> = {
  good: 'var(--good)',
  accent: 'var(--accent)',
  danger: 'var(--danger)',
};
