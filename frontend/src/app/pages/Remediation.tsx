import { useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { SeverityBadge, Badge } from '../components/badges';
import { EmptyState } from '../components/EmptyState';
import { useAppStore } from '../../store/AppStore';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { RemediationStatus } from '../../data/sample';

const REMEDIATION_STATUSES: RemediationStatus[] = ['Open', 'In progress', 'Ready for retest', 'Fixed'];

export function Remediation() {
  const { findings, setRemediation, markFixed, canMutate, canMarkFixed, role } = useAppStore();
  const [retestNote, setRetestNote] = useState<Record<string, string>>({});
  const [fixedDialog, setFixedDialog] = useState<string | null>(null);

  // Confirmed findings only. A Confirmed+Fixed finding no longer deducts.
  const confirmed = findings.filter((f) => f.status === 'Confirmed');
  const active = confirmed.filter((f) => f.remediation?.status !== 'Fixed');
  const fixed = confirmed.filter((f) => f.remediation?.status === 'Fixed');

  return (
    <div className="page">
      <PageHeader title="Remediation" description="Confirmed findings only. Track owner, due date and status." />

      {!canMutate ? <p className="muted">Viewer role cannot change data.</p> : null}
      {canMutate && !canMarkFixed ? <p className="muted">Only an Assessor can mark Fixed (current role: {role}).</p> : null}

      {active.length === 0 ? (
        <EmptyState title="Nothing to remediate" message="No confirmed findings awaiting remediation." />
      ) : (
        <div className="stack">
          {active.map((f) => {
            const rem = f.remediation ?? { owner: '', dueDate: '', status: 'Open' as RemediationStatus };
            return (
              <section className="panel" key={f.id} aria-labelledby={`rem-${f.id}`}>
                <div className="detail-head">
                  <SeverityBadge severity={f.severity} />
                  <span className="mono">{f.id}</span>
                  <Badge className="status-pending">{rem.status}</Badge>
                </div>
                <h2 id={`rem-${f.id}`} className="panel-title">
                  {f.title}
                </h2>

                <div className="remediation-grid">
                  <label className="field">
                    <span className="field-label">Owner</span>
                    <input value={rem.owner} disabled={!canMutate} onChange={(e) => setRemediation(f.id, { owner: e.target.value })} />
                  </label>
                  <label className="field">
                    <span className="field-label">Due date</span>
                    <input type="date" value={rem.dueDate} disabled={!canMutate} onChange={(e) => setRemediation(f.id, { dueDate: e.target.value })} />
                  </label>
                  <label className="field">
                    <span className="field-label">Status</span>
                    <select value={rem.status} disabled={!canMutate} onChange={(e) => setRemediation(f.id, { status: e.target.value as RemediationStatus })}>
                      {REMEDIATION_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Mark Fixed: retest note required + confirmation; only an Assessor can do this */}
                <div className="retest">
                  <button type="button" className="btn btn-primary" disabled={!canMarkFixed || !canMutate} onClick={() => setFixedDialog(f.id)}>
                    Mark Fixed
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Confirmation dialog + required retest note; only an Assessor can mark Fixed */}
      <ConfirmDialog
        open={fixedDialog !== null}
        title="Mark finding Fixed?"
        message="Marking a finding Fixed returns its weight to the posture score. A retest note is required. Only an Assessor can do this."
        confirmLabel="Mark Fixed"
        confirmDisabled={!(retestNote[fixedDialog ?? ''] ?? '').trim()}
        onCancel={() => setFixedDialog(null)}
        onConfirm={() => {
          if (fixedDialog) markFixed(fixedDialog, retestNote[fixedDialog] ?? '');
          setFixedDialog(null);
          setRetestNote((p) => ({ ...p, [fixedDialog ?? '']: '' }));
        }}
      >
        <label className="field" htmlFor="retest-note">
          <span className="field-label">Retest note (required)</span>
          <input
            id="retest-note"
            value={retestNote[fixedDialog ?? ''] ?? ''}
            onChange={(e) => setRetestNote((p) => ({ ...p, [fixedDialog ?? '']: e.target.value }))}
            placeholder="Describe the retest…"
          />
        </label>
      </ConfirmDialog>

      {/* Fixed findings no longer deduct from the score */}
      {fixed.length > 0 ? (
        <section className="panel" aria-labelledby="fixed-title">
          <h2 id="fixed-title" className="panel-title">
            Fixed (no deduction)
          </h2>
          <ul className="recent-list">
            {fixed.map((f) => (
              <li key={f.id} className="recent-item">
                <span className="mono">{f.id}</span> {f.title} <Badge className="status-confirmed">Fixed</Badge>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
