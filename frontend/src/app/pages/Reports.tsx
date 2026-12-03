import { useMemo, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { useAppStore } from '../../store/AppStore';
import { SAMPLE_ASSESSMENT_NAME, SAMPLE_ORG_NAME, targets } from '../../data/sample';

const SECTIONS = ['assessment info', 'target', 'scope', 'methodology', 'summary', 'findings', 'verified vulnerabilities', 'evidence', 'severity', 'impact', 'remediation'];

export function Reports() {
  const { findings, score, band, canMutate } = useAppStore();
  const [assessment, setAssessment] = useState(SAMPLE_ASSESSMENT_NAME);
  const [selected, setSelected] = useState<Record<string, boolean>>(Object.fromEntries(SECTIONS.map((s) => [s, true])));
  const [history, setHistory] = useState<string[]>([]);

  const confirmed = findings.filter((f) => f.status === 'Confirmed');
  const confirmedNotFixed = confirmed.filter((f) => f.remediation?.status !== 'Fixed');
  const pending = findings.filter((f) => f.status === 'Pending');
  const rejected = findings.filter((f) => f.status === 'Rejected');
  const target = targets[0];

  const on = (s: string) => selected[s];

  const report = useMemo(() => ({ assessment, score, band }), [assessment, score, band]);

  function generate() {
    setHistory((p) => [`${SAMPLE_ASSESSMENT_NAME} · score ${score} · ${new Date().toISOString().slice(0, 10)}`, ...p]);
  }

  return (
    <div className="page report-page">
      <PageHeader title="Reports" description="Generate, preview and print. Confirmed findings are separate from pending and rejected. sample data" />

      <div className="two-col">
        {/* Generate */}
        <section className="panel" aria-labelledby="gen-title">
          <h2 id="gen-title" className="panel-title">Generate</h2>
          <label className="field"><span className="field-label">Assessment</span>
            <input value={assessment} onChange={(e) => setAssessment(e.target.value)} />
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
            <button type="button" className="btn btn-primary" disabled={!canMutate} onClick={generate}>Generate</button>
            <button type="button" className="btn btn-outlined" onClick={() => window.print()}>Print to PDF</button>
          </div>
          {!canMutate ? <p className="muted">Viewer can preview; generation is limited.</p> : null}

          {/* Report history */}
          <h3 className="block-label">Report history</h3>
          {history.length === 0 ? <p className="muted">No generated reports yet.</p> : (
            <ul className="recent-list">{history.map((h, i) => <li key={i} className="recent-item mono">{h}</li>)}</ul>
          )}
        </section>

        {/* Preview */}
        <section className="panel report-preview" aria-labelledby="preview-title">
          <h2 id="preview-title" className="panel-title">Preview</h2>
          <div className="report-doc" data-report-score={report.score}>
            {on('assessment info') ? <h3>{assessment}</h3> : null}
            {on('target') ? <p><strong>Target:</strong> {SAMPLE_ORG_NAME} · {target?.name}</p> : null}
            {on('scope') ? <p><strong>Scope:</strong> {target?.includedEndpoints.join(', ')} · exclusions {target?.exclusions.join(', ') || 'none'}</p> : null}
            {on('methodology') ? <p><strong>Methodology:</strong> authorized scope; recon; scanning; AI-assisted triage; human verification. Frontend prototype; no live scanning.</p> : null}
            {on('summary') ? <p><strong>Summary:</strong> Posture score {score} ({band}). Score = 100 − weights of Confirmed findings that are not Fixed. sample data</p> : null}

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
                <ul>{findings.map((f) => <li key={f.id}><code>{f.endpoint}</code> — {f.source}</li>)}</ul>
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
