import { useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { EmptyState, LoadingState, ErrorState } from '../components/EmptyState';
import { useAppStore } from '../../store/AppStore';
import { computeScore, scoreBand } from '../../lib/scoring';

const SECTIONS = ['assessment info', 'target', 'scope', 'methodology', 'summary', 'findings', 'verified vulnerabilities', 'evidence', 'severity', 'impact', 'remediation'];

export function Reports() {
  const { loading, error, assessments, targets, findings, selectedAssessment, canMutate } = useAppStore();
  const [assessmentId, setAssessmentId] = useState<string>(selectedAssessment?.id ?? '');
  const [selected, setSelected] = useState<Record<string, boolean>>(Object.fromEntries(SECTIONS.map((s) => [s, true])));
  const [history, setHistory] = useState<string[]>([]);

  if (loading) {
    return (
      <div className="page">
        <PageHeader title="Reports" description="Generate, preview and print reports." />
        <LoadingState label="Loading reports…" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="page">
        <PageHeader title="Reports" description="Generate, preview and print reports." />
        <ErrorState message={error} />
      </div>
    );
  }

  const chosen = assessments.find((a) => a.id === assessmentId) ?? assessments[0] ?? null;
  const chosenId = chosen?.id ?? '';
  const assessmentFindings = findings.filter((f) => f.assessmentId === chosenId);
  const target = targets.find((t) => t.assessmentId === chosenId) ?? null;
  const score = computeScore(assessmentFindings);
  const band = scoreBand(score);

  const confirmed = assessmentFindings.filter((f) => f.status === 'Confirmed');
  const confirmedNotFixed = confirmed.filter((f) => f.remediation?.status !== 'Fixed');
  const pending = assessmentFindings.filter((f) => f.status === 'Pending');
  const rejected = assessmentFindings.filter((f) => f.status === 'Rejected');

  const on = (s: string) => selected[s];

  function generate() {
    const label = `${chosen?.name ?? 'Assessment'} · score ${score} · ${new Date().toISOString().slice(0, 10)}`;
    setHistory((p) => [label, ...p]);
  }

  async function downloadJson() {
    const doc = {
      generatedAt: new Date().toISOString(),
      assessment: chosen?.name ?? '',
      target: target?.name ?? '',
      score,
      band,
      sections: SECTIONS.filter(on),
      findings: {
        confirmed: confirmedNotFixed.map((f) => ({ id: f.id, severity: f.severity, title: f.title, endpoint: f.endpoint })),
        pending: pending.map((f) => ({ id: f.id, severity: f.severity, title: f.title })),
        rejected: rejected.map((f) => ({ id: f.id, severity: f.severity, title: f.title })),
      },
    };
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gauge-report-${chosenId || 'workspace'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!chosen || assessmentFindings.length === 0) {
    return (
      <div className="page">
        <PageHeader title="Reports" description="Generate, preview and print reports." />
        <EmptyState
          title={chosen ? 'No findings to report' : 'Select an assessment'}
          message={chosen ? 'Reports are built from an assessment’s findings. Import scanner results or add findings first.' : 'Create an assessment and add findings before generating a report.'}
        />
      </div>
    );
  }

  return (
    <div className="page report-page">
      <PageHeader title="Reports" description="Generate, preview and print. Confirmed findings are separate from pending and rejected." />

      <div className="two-col">
        <section className="panel" aria-labelledby="gen-title">
          <h2 id="gen-title" className="panel-title">Generate</h2>
          <label className="field">
            <span className="field-label">Assessment</span>
            <select value={chosenId} onChange={(e) => setAssessmentId(e.target.value)}>
              {assessments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="section-picker">
            <legend className="field-label">Sections</legend>
            {SECTIONS.map((s) => (
              <label key={s} className="check">
                <input type="checkbox" checked={on(s)} onChange={(e) => setSelected((p) => ({ ...p, [s]: e.target.checked }))} />
                {s}
              </label>
            ))}
          </fieldset>
          <div className="verdict-actions">
            <button type="button" className="btn btn-primary" disabled={!canMutate} onClick={generate}>
              Generate
            </button>
            <button type="button" className="btn btn-outlined" onClick={() => window.print()}>
              Print to PDF
            </button>
            <button type="button" className="btn btn-outlined" onClick={downloadJson}>
              Download JSON
            </button>
          </div>
          {!canMutate ? <p className="muted">Preview only. Report generation requires the reports.generate permission.</p> : null}

          <h3 className="block-label">Report history</h3>
          {history.length === 0 ? (
            <p className="muted">No generated reports yet.</p>
          ) : (
            <ul className="recent-list">
              {history.map((h, i) => (
                <li key={i} className="recent-item mono">{h}</li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel report-preview" aria-labelledby="preview-title">
          <h2 id="preview-title" className="panel-title">Preview</h2>
          <div className="report-doc" data-report-score={score}>
            {on('assessment info') ? <h3>{chosen.name}</h3> : null}
            {on('target') ? <p><strong>Target:</strong> {target?.name ?? '—'}</p> : null}
            {on('scope') ? <p><strong>Scope:</strong> {target?.includedEndpoints.join(', ') || '—'} · exclusions {target?.exclusions.join(', ') || 'none'}</p> : null}
            {on('methodology') ? <p><strong>Methodology:</strong> authorized scope; recon; scanning; AI-assisted triage; human verification.</p> : null}
            {on('summary') ? <p><strong>Summary:</strong> Posture score {score} ({band}). Score = 100 − weights of Confirmed findings that are not Fixed.</p> : null}

            {on('findings') ? (
              <>
                <h4>Confirmed ({confirmedNotFixed.length})</h4>
                <ul>{confirmedNotFixed.map((f) => <li key={f.id}>{f.id} · {f.severity} · {f.title}</li>)}</ul>
                <h4>Pending ({pending.length})</h4>
                <ul>{pending.map((f) => <li key={f.id}>{f.id} · {f.severity} · {f.title}</li>)}</ul>
                <h4>Rejected ({rejected.length})</h4>
                <ul>{rejected.map((f) => <li key={f.id}>{f.id} · {f.severity} · {f.title}</li>)}</ul>
              </>
            ) : null}

            {on('verified vulnerabilities') ? (
              <>
                <h4>Verified vulnerabilities</h4>
                <ul>{confirmed.map((f) => <li key={f.id}>{f.id} · {f.severity} · {f.title}{f.remediation?.status === 'Fixed' ? ' · Fixed' : ''}</li>)}</ul>
              </>
            ) : null}

            {on('evidence') ? (
              <>
                <h4>Evidence</h4>
                <ul>{assessmentFindings.map((f) => <li key={f.id}><code>{f.endpoint}</code> — {f.source}</li>)}</ul>
              </>
            ) : null}

            {on('severity') ? <p><strong>Severity:</strong> Critical 25 · High 15 · Medium 8 · Low 3 · Informational 0 (confirmed, not fixed).</p> : null}
            {on('impact') ? <p><strong>Impact:</strong> see per-finding impact in Findings.</p> : null}
            {on('remediation') ? (
              <>
                <h4>Remediation</h4>
                <ul>{confirmed.map((f) => <li key={f.id}>{f.id} · {f.remediation?.status ?? 'Open'} · owner {f.remediation?.owner || '—'}</li>)}</ul>
              </>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
