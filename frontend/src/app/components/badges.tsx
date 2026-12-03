import type { Severity, Status } from '../../data/sample';

const SEV_CLASS: Record<Severity, string> = {
  Critical: 'sev-critical',
  High: 'sev-high',
  Medium: 'sev-medium',
  Low: 'sev-low',
  Informational: 'sev-informational',
};

const STATUS_CLASS: Record<Status, string> = {
  Pending: 'status-pending',
  Confirmed: 'status-confirmed',
  Rejected: 'status-rejected',
};

/** Always show the severity word, never color alone. */
export function SeverityBadge({ severity }: { severity: Severity }) {
  return <span className={`chip ${SEV_CLASS[severity]}`}>{severity}</span>;
}

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`chip ${STATUS_CLASS[status]}`}>{status}</span>;
}

export function Badge({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={`chip ${className ?? ''}`}>{children}</span>;
}
