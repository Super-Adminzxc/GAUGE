import { useRef, useState, type KeyboardEvent } from 'react';
import { findings, SAMPLE_DATA_LABEL } from '../data/sample';
import { computeScore, scoreBand } from '../lib/scoring';

const TABS = [
  { id: 'findings', label: 'Findings' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'ai-analysis', label: 'AI Analysis' },
  { id: 'report', label: 'Report' },
] as const;

type TabId = (typeof TABS)[number]['id'];

const SAMPLE_SCORE = computeScore(findings);
const F2 = findings[1];

/** Tabbed HTML/CSS preview of the workspace. Sample data only. */
export function ProductPreview() {
  const [active, setActive] = useState<TabId>('findings');
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    if (next !== null) {
      event.preventDefault();
      const tab = TABS[next];
      setActive(tab.id);
      tabRefs.current[tab.id]?.focus();
    }
  }

  return (
    <div className="preview">
      <div className="preview-frame" role="tablist" aria-label="Workspace preview sections">
        {TABS.map((tab, index) => (
          <button
            key={tab.id}
            ref={(el) => {
              tabRefs.current[tab.id] = el;
            }}
            type="button"
            role="tab"
            id={`preview-tab-${tab.id}`}
            aria-selected={active === tab.id}
            aria-controls={`preview-panel-${tab.id}`}
            tabIndex={active === tab.id ? 0 : -1}
            className={active === tab.id ? 'preview-tab is-active' : 'preview-tab'}
            onClick={() => setActive(tab.id)}
            onKeyDown={(e) => onKeyDown(e, index)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="preview-body">
        <p className="preview-sample mono">sample data · prototype preview</p>

        {/* Findings */}
        <div
          role="tabpanel"
          id="preview-panel-findings"
          aria-labelledby="preview-tab-findings"
          hidden={active !== 'findings'}
          className="preview-panel"
        >
          <div className="preview-score-row">
            <span className="preview-score">{SAMPLE_SCORE}</span>
            <span className="preview-score-meta">/ 100 posture · {scoreBand(SAMPLE_SCORE)}</span>
          </div>
          <ul className="preview-findings">
            {findings.map((f) => (
              <li key={f.id}>
                <span className={`chip sev-${f.severity.toLowerCase()}`}>{f.severity}</span>
                <span className={`chip status-${f.status.toLowerCase()}`}>{f.status}</span>
                <span className="preview-finding-title">{f.title}</span>
                <span className="mono-value">{f.endpoint}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Evidence */}
        <div
          role="tabpanel"
          id="preview-panel-evidence"
          aria-labelledby="preview-tab-evidence"
          hidden={active !== 'evidence'}
          className="preview-panel"
        >
          <p className="preview-label mono">Evidence · {F2.source}</p>
          <pre className="preview-code">{F2.evidence}</pre>
          <p className="preview-meta mono">
            {F2.id} · {F2.endpoint} · sample data
          </p>
        </div>

        {/* AI Analysis */}
        <div
          role="tabpanel"
          id="preview-panel-ai-analysis"
          aria-labelledby="preview-tab-ai-analysis"
          hidden={active !== 'ai-analysis'}
          className="preview-panel"
        >
          <div className="preview-ai">
            <p className="preview-ai-title">AI analysis · not verified</p>
            <p className="preview-ai-body">{F2.ai}</p>
            <p className="preview-ai-fix">
              <strong>Suggested fix:</strong> {F2.fix}
            </p>
            <p className="preview-meta mono">AI-generated · {SAMPLE_DATA_LABEL} · never changes status or score</p>
          </div>
        </div>

        {/* Report */}
        <div
          role="tabpanel"
          id="preview-panel-report"
          aria-labelledby="preview-tab-report"
          hidden={active !== 'report'}
          className="preview-panel"
        >
          <ul className="preview-report">
            <li>Scope &amp; authorization</li>
            <li>Methodology</li>
            <li>Findings with evidence, severity, impact, remediation</li>
            <li>Confirmed (human-verified)</li>
            <li>Rejected</li>
            <li>Unverified / pending</li>
          </ul>
          <p className="preview-meta mono">GAUGE assessment report · sample data</p>
        </div>
      </div>
    </div>
  );
}
