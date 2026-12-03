import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import { analyses, type Analysis } from '../../data/sample';

export function Analysis() {
  const [items, setItems] = useState<Analysis[]>(analyses);
  const [reanalyzing, setReanalyzing] = useState<string | null>(null);

  function reanalyze(id: string) {
    // Simulated loading state. No real AI calls.
    setReanalyzing(id);
    window.setTimeout(() => {
      setItems((prev) => prev.map((a) => (a.id === id ? { ...a, timestamp: '2026-12-04' } : a)));
      setReanalyzing(null);
    }, 1000);
  }

  return (
    <div className="page">
      <PageHeader title="AI Analysis" description="AI explains alerts. Always marked not verified. No chatbot. sample data" />

      {items.length === 0 ? (
        <EmptyState title="No analyses" />
      ) : (
        <div className="stack">
          {items.map((a) => (
            <section className="panel" key={a.id} aria-labelledby={`ai-${a.id}`}>
              <div className="panel-head-row">
                <div className="detail-head">
                  <span className="chip ai-chip">AI · not verified</span>
                  <span className="mono">{a.id}</span>
                </div>
                <button type="button" className="btn btn-outlined" disabled={reanalyzing === a.id} onClick={() => reanalyze(a.id)}>
                  {reanalyzing === a.id ? 'Re-analyzing…' : 'Re-analyze'}
                </button>
              </div>
              <h2 id={`ai-${a.id}`} className="panel-title">
                Linked to{' '}
                {a.linkedKind === 'Finding' ? (
                  <Link to="/app/findings">{a.linkedTo}</Link>
                ) : (
                  <Link to="/app/scans">{a.linkedTo}</Link>
                )}{' '}
                <span className="muted">({a.linkedKind})</span>
              </h2>
              <dl className="side-list">
                <div><dt>Interpretation</dt><dd>{a.interpretation}</dd></div>
                <div><dt>Impact</dt><dd>{a.impact}</dd></div>
                <div><dt>Suggested priority</dt><dd>{a.suggestedPriority}</dd></div>
                <div><dt>Remediation</dt><dd>{a.remediation}</dd></div>
                <div><dt>Timestamp</dt><dd className="mono">{a.timestamp}</dd></div>
              </dl>
              <p className="muted mono">AI-generated · sample data · never confirms a finding; only a human verdict changes status</p>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
