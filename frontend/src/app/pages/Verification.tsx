import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { SeverityBadge } from '../components/badges';
import { EmptyState, LoadingState, ErrorState } from '../components/EmptyState';
import { EvidenceViewer } from '../components/EvidenceViewer';
import { AiProviderSelect } from '../components/AiProviderSelect';
import { useAppStore } from '../../store/AppStore';
import { plainText } from '../../lib/text';

/**
 * Verification queue: pending findings one at a time, evidence beside AI analysis.
 * Only a human verdict changes status. Confirm records the note (required for Reject).
 */
export function Verification() {
  const { loading, error, findings, setVerdict, addNote, resetToPending, runAiInterpretation, canMutate, toast, ai } = useAppStore();
  const [index, setIndex] = useState(0);
  const [note, setNote] = useState('');
  const [lastAction, setLastAction] = useState<{ id: string; prevStatus: string } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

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

  async function analyzeCurrent() {
    setAiBusy(true);
    try {
      await runAiInterpretation(current.id);
    } finally {
      setAiBusy(false);
    }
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
          {current.fix ? (
            <>
              <h3 className="block-label">{current.source === 'OWASP ZAP' ? 'Scanner solution (ZAP)' : 'Scanner solution'}</h3>
              <p className="detail-text">{plainText(current.fix)}</p>
            </>
          ) : null}
        </section>

        <section className="panel" aria-labelledby="verify-ai-title">
          <div className="panel-head-row">
            <h2 id="verify-ai-title" className="panel-title">AI analysis · not verified</h2>
            <AiProviderSelect />
          </div>
          {current.aiAnalysis ? (
            <>
              <p className="ai-body">{current.aiAnalysis.explanation}</p>
              {current.aiAnalysis.technical ? <p className="ai-body"><strong>Technical:</strong> {current.aiAnalysis.technical}</p> : null}
              {current.aiAnalysis.impact ? <p className="ai-body"><strong>Potential impact:</strong> {current.aiAnalysis.impact}</p> : null}
              {current.aiAnalysis.verificationSteps.length ? (
                <>
                  <p className="ai-body"><strong>Checks a human should perform:</strong></p>
                  <ul className="ai-list">
                    {current.aiAnalysis.verificationSteps.map((step, i) => <li key={i}>{step}</li>)}
                  </ul>
                </>
              ) : null}
              {current.aiAnalysis.limitations ? <p className="ai-body"><strong>Limitations:</strong> {current.aiAnalysis.limitations}</p> : null}
            </>
          ) : (
            <p className="ai-body">No AI interpretation yet. Use “Run AI analysis” below to generate one — AI explains scanner evidence and never confirms a finding.</p>
          )}
          {current.aiRemediation ? (
            <p className="ai-body">
              <strong>AI remediation priority:</strong> {current.aiRemediation.priority}
              {current.aiRemediation.priorityReason ? ` — ${current.aiRemediation.priorityReason}` : ''}
            </p>
          ) : null}
          <div className="verdict-actions">
            <button type="button" className="btn btn-outlined" disabled={!canMutate || !ai.configured || aiBusy} onClick={analyzeCurrent}>
              <Sparkles size={16} aria-hidden="true" /> {aiBusy ? 'Analyzing…' : current.aiAnalysis ? 'Re-run AI analysis' : 'Run AI analysis'}
            </button>
          </div>
          {!ai.configured ? <p className="muted mono ai-config-hint">AI is not configured. Set VITE_AI_ENDPOINT (backend proxy) or VITE_AI_PROVIDER + the matching VITE_*_API_KEY (local demo) in frontend/.env.</p> : null}
          <p className="muted mono">AI-generated · never changes status or score</p>
        </section>
      </div>

      <section className="panel verdict" role="group" aria-label="Your verdict">
        <h3 className="block-label">Your verdict</h3>
        {!canMutate ? <p className="muted">You do not have permission to change findings.</p> : null}
        <label className="field" htmlFor="verify-note">
          <span className="field-label">Note (required to reject; recorded for Confirm)</span>
          <input id="verify-note" value={note} onChange={(e) => setNote(e.target.value)} disabled={!canMutate} placeholder="Add a note…" />
        </label>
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
