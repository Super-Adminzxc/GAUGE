import { useMemo, useState } from 'react';
import { PostureGauge } from '../components/PostureGauge';
import {
  findings as sampleFindings,
  SAMPLE_ASSESSMENT_NAME,
  SAMPLE_DATA_LABEL,
  SAMPLE_ORG_NAME,
  type Finding,
  type Status,
} from '../data/sample';
import { computeScore, scoreBand } from '../lib/scoring';

const SCORE_NOTE = 'Starts at 100. Confirmed findings deduct: Critical 25, High 15, Medium 8, Low 3.';

const SEVERITY_CLASS: Record<Finding['severity'], string> = {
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

export function Workspace() {
  const [items, setItems] = useState<Finding[]>(() => sampleFindings.map((f) => ({ ...f })));
  const [selectedId, setSelectedId] = useState<string>(sampleFindings[0]?.id ?? '');

  const score = useMemo(() => computeScore(items), [items]);
  const band = scoreBand(score);

  const selected = items.find((f) => f.id === selectedId) ?? items[0];

  const counts = useMemo(() => {
    return {
      Pending: items.filter((f) => f.status === 'Pending').length,
      Confirmed: items.filter((f) => f.status === 'Confirmed').length,
      Rejected: items.filter((f) => f.status === 'Rejected').length,
    };
  }, [items]);

  function setVerdict(id: string, status: Status) {
    // A verdict is a human act. It updates queue, counters, score and gauge immediately.
    setItems((prev) => prev.map((f) => (f.id === id ? { ...f, status } : f)));
  }

  return (
    <main className="page workspace">
      <div className="workspace-grid">
        {/* A. Posture */}
        <section className="panel posture" aria-labelledby="posture-title">
          <div className="posture-head">
            <h2 id="posture-title" className="posture-org">
              {SAMPLE_ORG_NAME}
            </h2>
            <p className="posture-assessment mono">
              {SAMPLE_ASSESSMENT_NAME} · {SAMPLE_DATA_LABEL}
            </p>
          </div>

          <PostureGauge score={score} />

          <div className="posture-score">
            <span className="posture-score-value" aria-live="polite" aria-atomic="true">
              {score}
            </span>
            <span className="posture-score-meta">Posture score · {band}</span>
          </div>

          <dl className="counters">
            <div className="counter">
              <dt>Pending</dt>
              <dd>{counts.Pending}</dd>
            </div>
            <div className="counter">
              <dt>Confirmed</dt>
              <dd>{counts.Confirmed}</dd>
            </div>
            <div className="counter">
              <dt>Rejected</dt>
              <dd>{counts.Rejected}</dd>
            </div>
          </dl>

          <p className="posture-note">{SCORE_NOTE}</p>
          <p className="posture-sample mono">{SAMPLE_DATA_LABEL}</p>
        </section>

        {/* B. Findings queue */}
        <section className="panel findings" aria-labelledby="findings-title">
          <h2 id="findings-title" className="panel-title">
            Findings queue
          </h2>
          <ul className="finding-list">
            {items.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  className={f.id === selected?.id ? 'finding-item is-selected' : 'finding-item'}
                  aria-pressed={f.id === selected?.id}
                  onClick={() => setSelectedId(f.id)}
                >
                  <span className="finding-row">
                    <span className={`chip ${SEVERITY_CLASS[f.severity]}`}>{f.severity}</span>
                    <span className={`chip ${STATUS_CLASS[f.status]}`}>{f.status}</span>
                  </span>
                  <span className="finding-title">{f.title}</span>
                  <span className="finding-endpoint mono">{f.endpoint}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* C. Finding detail */}
        {selected ? (
          <section className="panel detail" aria-labelledby="detail-title">
            <div className="detail-head">
              <span className={`chip ${SEVERITY_CLASS[selected.severity]}`}>{selected.severity}</span>
              <span className={`chip ${STATUS_CLASS[selected.status]}`}>{selected.status}</span>
              <span className="finding-id mono">{selected.id}</span>
            </div>
            <h2 id="detail-title" className="detail-title">
              {selected.title}
            </h2>
            <p className="detail-endpoint mono">{selected.endpoint}</p>

            <div className="evidence">
              <h3 className="block-label mono">
                Evidence · {selected.source}
              </h3>
              <pre className="evidence-block">{selected.evidence}</pre>
            </div>

            <div className="ai-panel">
              <h3 className="ai-title">AI analysis · not verified</h3>
              <p className="ai-body">{selected.ai}</p>
              <p className="ai-fix">
                <strong>Suggested fix:</strong> {selected.fix}
              </p>
              <p className="ai-note mono">
                AI-generated · sample data · never changes status or score; a human verdict does
              </p>
            </div>

            <div className="verdict" role="group" aria-label="Your verdict">
              <h3 className="block-label">Your verdict</h3>
              <div className="verdict-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setVerdict(selected.id, 'Confirmed')}
                  disabled={selected.status === 'Confirmed'}
                >
                  Confirm finding
                </button>
                <button
                  type="button"
                  className="btn btn-outlined"
                  onClick={() => setVerdict(selected.id, 'Rejected')}
                  disabled={selected.status === 'Rejected'}
                >
                  Reject
                </button>
                <button
                  type="button"
                  className="btn btn-text"
                  onClick={() => setVerdict(selected.id, 'Pending')}
                  disabled={selected.status === 'Pending'}
                >
                  Reset to pending
                </button>
              </div>
              <p className="verdict-current mono">Current status: {selected.status}</p>
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
