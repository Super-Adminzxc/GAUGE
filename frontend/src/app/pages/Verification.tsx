import { useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { SeverityBadge } from '../components/badges';
import { EmptyState, LoadingState, ErrorState } from '../components/EmptyState';
import { EvidenceViewer } from '../components/EvidenceViewer';
import { useAppStore } from '../../store/AppStore';

/**
 * Verification queue: pending findings one at a time, evidence beside AI analysis.
 * Only a human verdict changes status. Confirm records the note (required for Reject).
 */
export function Verification() {
  const { loading, error, findings, setVerdict, addNote, resetToPending, canMutate, toast } = useAppStore();
  const [index, setIndex] = useState(0);
  const [note, setNote] = useState('');
  const [lastAction, setLastAction] = useState<{ id: string; prevStatus: string } | null>(null);

  if (loading) {
    return (
      <div className="page">
        <PageHeader title="Verification" description="Review pending findings one at a time. Only a human verdict changes status." />
        <LoadingState label="Loading findings…" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="page">
        <PageHeader title="Verification" description="Review pending findings one at a time. Only a human verdict changes status." />
        <ErrorState message={error} />
      </div>
    );
  }

  const queue = findings.filter((f) => f.status === 'Pending');
  const total = queue.length;

  function undo() {
    if (!lastAction) return;
    if (lastAction.prevStatus === 'Rejected' || lastAction.prevStatus === 'Confirmed') {
      setVerdict(lastAction.id, lastAction.prevStatus as 'Rejected' | 'Confirmed');
    } else {
      resetToPending(lastAction.id);
    }
    setLastAction(null);
  }

  if (total === 0) {
    return (
      <div className="page">
        <PageHeader title="Verification" description="Review pending findings one at a time. Only a human verdict changes status." />
        {lastAction ? (
          <p className="muted">
            Queue clear.{' '}
            <button type="button" className="btn btn-text" onClick={undo}>
              Undo last action
            </button>
          </p>
        ) : null}
        <EmptyState title="Queue is clear" message="No pending findings to verify." />
      </div>
    );
  }

  const safeIndex = Math.min(index, total - 1);
  const current = queue[safeIndex];

  function advance() {
    setIndex((i) => (i >= total - 1 ? 0 : i + 1));
    setNote('');
  }

  function confirm() {
    if (!canMutate) return;
    const prev = current.status;
    // The note is saved on any verdict (fixed: it was previously dropped for Confirm).
    if (setVerdict(current.id, 'Confirmed', note)) {
      setLastAction({ id: current.id, prevStatus: prev });
      setNote('');
    }
  }

  function reject() {
    if (!canMutate) return;
    if (!note.trim()) {
      toast('Rejecting requires a note.', 'error');
      return;
    }
    const prev = current.status;
    if (setVerdict(current.id, 'Rejected', note)) {
      setLastAction({ id: current.id, prevStatus: prev });
      setNote('');
    }
  }

  function addNoteForCurrent() {
    if (!canMutate) return;
    if (!note.trim()) {
      toast('Enter a note first.', 'error');
      return;
    }
    addNote(current.id, note);
    setNote('');
  }

  return (
    <div className="page">
      <PageHeader title="Verification" description="Review pending findings one at a time. Only a human verdict changes status." />

      <div className="verify-progress">
        <span className="mono">
          {safeIndex + 1} of {total}
        </span>
        <div className="progress-track" aria-hidden="true">
          <span className="progress-fill" style={{ width: `${((safeIndex + 1) / total) * 100}%` }} />
        </div>
        <button type="button" className="btn btn-outlined" onClick={advance}>
          Skip
        </button>
        {lastAction ? (
          <button type="button" className="btn btn-text" onClick={undo}>
            Undo
          </button>
        ) : null}
      </div>

      <div className="verify-grid">
        <section className="panel" aria-labelledby="verify-evidence-title">
          <h2 id="verify-evidence-title" className="panel-title">Evidence</h2>
          <div className="detail-head">
            <SeverityBadge severity={current.severity} />
            <span className="mono">{current.id}</span>
          </div>
          <h3 className="detail-title">{current.title}</h3>
          <p className="mono detail-endpoint">{current.endpoint}</p>
          <EvidenceViewer source={current.source} evidence={current.evidence} />
        </section>

        <section className="panel" aria-labelledby="verify-ai-title">
          <h2 id="verify-ai-title" className="panel-title">AI analysis · not verified</h2>
          {current.ai ? (
            <>
              <p className="ai-body">{current.ai}</p>
              {current.fix ? (
                <p className="ai-fix">
                  <strong>Suggested fix:</strong> {current.fix}
                </p>
              ) : null}
              <p className="muted mono">AI-generated · never changes status or score</p>
            </>
          ) : (
            <p className="ai-body">No AI analysis yet. AI runs server-side once the backend is connected.</p>
          )}
        </section>
      </div>

      <section className="panel verdict" role="group" aria-label="Your verdict">
        <h3 className="block-label">Your verdict</h3>
        {!canMutate ? <p className="muted">Viewer role cannot change data.</p> : null}
        <label className="field-label" htmlFor="verify-note">
          Note (required to reject; recorded for Confirm)
        </label>
        <input id="verify-note" value={note} onChange={(e) => setNote(e.target.value)} disabled={!canMutate} placeholder="Add a note…" />
        <div className="verdict-actions">
          <button type="button" className="btn btn-primary" disabled={!canMutate} onClick={confirm}>
            Confirm
          </button>
          <button type="button" className="btn btn-outlined" disabled={!canMutate} onClick={reject}>
            Reject
          </button>
          <button type="button" className="btn btn-outlined" disabled={!canMutate} onClick={addNoteForCurrent}>
            Add note
          </button>
        </div>
      </section>
    </div>
  );
}
