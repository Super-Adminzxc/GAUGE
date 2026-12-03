import { useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { DataTable, type Column } from '../components/DataTable';
import { useAppStore } from '../../store/AppStore';
import { scoreBand, scoreTone, TONE_COLORS } from '../../lib/scoring';
import type { Severity, Status } from '../../data/sample';

/* Sample score history (mock). */
const SCORE_HISTORY = [
  { date: '2026-11-24', score: 100 },
  { date: '2026-11-26', score: 97 },
  { date: '2026-11-28', score: 85 },
  { date: '2026-11-29', score: 85 },
  { date: '2026-11-30', score: 85 },
  { date: '2026-12-01', score: 85 },
];

const SEVERITIES: Severity[] = ['Critical', 'High', 'Medium', 'Low', 'Informational'];
const STATUSES: Status[] = ['Pending', 'Confirmed', 'Rejected'];
const RANGES = ['Last 7 days', 'Last 30 days', 'All time'];

function LineChart({ data }: { data: { date: string; score: number }[] }) {
  const w = 480;
  const h = 160;
  const pad = 24;
  const n = data.length;
  const x = (i: number) => pad + (i * (w - pad * 2)) / Math.max(1, n - 1);
  const y = (v: number) => h - pad - (v / 100) * (h - pad * 2);
  const pts = data.map((d, i) => `${x(i)},${y(d.score)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Score history line chart" className="chart">
      <rect x={0} y={0} width={w} height={h} fill="none" />
      <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="var(--border)" />
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth={2} />
      {data.map((d, i) => (
        <circle key={d.date} cx={x(i)} cy={y(d.score)} r={3} fill="var(--accent)" />
      ))}
    </svg>
  );
}

function BarChart({ data }: { data: { label: string; count: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="bar-chart" role="img" aria-label={data.map((d) => `${d.label} ${d.count}`).join(', ')}>
      {data.map((d) => (
        <div className="bar-row" key={d.label}>
          <span className="bar-label">{d.label}</span>
          <span className="bar-track">
            <span className="bar-fill" style={{ width: `${(d.count / max) * 100}%` }} />
          </span>
          <span className="bar-count mono">{d.count}</span>
        </div>
      ))}
    </div>
  );
}

export function Analytics() {
  const { findings, score, band } = useAppStore();
  const [range, setRange] = useState(RANGES[2]);

  const bySeverity = SEVERITIES.map((s) => ({ label: s, count: findings.filter((f) => f.severity === s).length }));
  const byStatus = STATUSES.map((s) => ({ label: s, count: findings.filter((f) => f.status === s).length }));
  const sources = Array.from(new Set(findings.map((f) => f.source)));
  const bySource = sources.map((s) => ({ label: s, count: findings.filter((f) => f.source === s).length }));

  const sevCols: Column<{ label: string; count: number }>[] = [
    { key: 'label', header: 'Severity', render: (r) => r.label },
    { key: 'count', header: 'Count', render: (r) => <span className="mono">{r.count}</span> },
  ];
  const statusCols: Column<{ label: string; count: number }>[] = [
    { key: 'label', header: 'Status', render: (r) => r.label },
    { key: 'count', header: 'Count', render: (r) => <span className="mono">{r.count}</span> },
  ];
  const srcCols: Column<{ label: string; count: number }>[] = [
    { key: 'label', header: 'Source', render: (r) => r.label },
    { key: 'count', header: 'Count', render: (r) => <span className="mono">{r.count}</span> },
  ];
  const historyCols: Column<{ date: string; score: number }>[] = [
    { key: 'date', header: 'Date', render: (r) => <span className="mono">{r.date}</span> },
    { key: 'score', header: 'Score', render: (r) => <span className="mono">{r.score}</span> },
    { key: 'band', header: 'Band', render: (r) => scoreBand(r.score) },
  ];

  const history = [...SCORE_HISTORY, { date: 'today', score }];
  const tone = TONE_COLORS[scoreTone(score)];

  return (
    <div className="page">
      <PageHeader
        title="Analytics"
        description="Score history, findings by severity, source and status. Each chart has a table view. sample data"
        action={
          <label className="filter-select">
            <span className="sr-only">Date range</span>
            <select value={range} onChange={(e) => setRange(e.target.value)}>
              {RANGES.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
        }
      />

      <p className="muted mono">
        Current score <span style={{ color: tone }}>{score}</span> · {band}
      </p>

      <div className="two-col">
        <section className="panel" aria-labelledby="history-title">
          <h2 id="history-title" className="panel-title">
            Score history · {range}
          </h2>
          <LineChart data={history} />
          <details className="table-view">
            <summary>Table view</summary>
            <DataTable columns={historyCols} rows={history} rowKey={(r) => r.date} />
          </details>
        </section>

        <section className="panel" aria-labelledby="severity-title">
          <h2 id="severity-title" className="panel-title">
            Findings by severity
          </h2>
          <BarChart data={bySeverity} />
          <details className="table-view">
            <summary>Table view</summary>
            <DataTable columns={sevCols} rows={bySeverity} rowKey={(r) => r.label} />
          </details>
        </section>
      </div>

      <div className="two-col">
        <section className="panel" aria-labelledby="status-title">
          <h2 id="status-title" className="panel-title">
            Findings by status
          </h2>
          <BarChart data={byStatus} />
          <details className="table-view">
            <summary>Table view</summary>
            <DataTable columns={statusCols} rows={byStatus} rowKey={(r) => r.label} />
          </details>
        </section>

        <section className="panel" aria-labelledby="source-title">
          <h2 id="source-title" className="panel-title">
            Findings by source
          </h2>
          <BarChart data={bySource} />
          <details className="table-view">
            <summary>Table view</summary>
            <DataTable columns={srcCols} rows={bySource} rowKey={(r) => r.label} />
          </details>
        </section>
      </div>
    </div>
  );
}
