import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { PostureGauge } from '../../components/PostureGauge';
import { PageHeader } from '../components/PageHeader';
import { SeverityBadge, StatusBadge } from '../components/badges';
import { EmptyState, LoadingState, ErrorState } from '../components/EmptyState';
import { DataTable, type Column } from '../components/DataTable';
import { useAppStore } from '../../store/AppStore';
import { scoreBand } from '../../lib/scoring';
import { SEVERITIES, STATUSES, type ScoreSnapshot, type Severity, type Status } from '../../types';

function LineChart({ data }: { data: { date: string; score: number }[] }) {
  const w = 480;
  const h = 160;
  const pad = 24;
  const n = Math.max(2, data.length);
  const x = (i: number) => pad + (i * (w - pad * 2)) / Math.max(1, n - 1);
  const y = (v: number) => h - pad - (v / 100) * (h - pad * 2);
  const pts = data.map((d, i) => `${x(i)},${y(d.score)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Score history line chart" className="chart">
      <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="var(--border)" />
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth={2} />
      {data.map((d, i) => (
        <circle key={d.date + i} cx={x(i)} cy={y(d.score)} r={3} fill="var(--accent)" />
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

const countCols: Column<{ label: string; count: number }>[] = [
  { key: 'label', header: 'Category', render: (r) => r.label, lines: 2 },
  { key: 'count', header: 'Count', render: (r) => <span className="mono">{r.count}</span>, nowrap: true },
];

export function Overview() {
  const { loading, error, assessments, targets, scans, activity, snapshots, selectedAssessment, selectedAssessmentId, selectedFindings, score, band, hasFindings, pendingCount } = useAppStore();

  if (loading) {
    return (
      <div className="page">
        <PageHeader title="Overview" description="Posture, counters, severity distribution and recent activity." />
        <LoadingState label="Loading your data…" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="page">
        <PageHeader title="Overview" description="Posture, counters, severity distribution and recent activity." />
        <ErrorState message={error} />
      </div>
    );
  }

  const effectiveId = selectedAssessment?.id ?? null;
  const confirmed = selectedFindings.filter((f) => f.status === 'Confirmed').length;
  const total = selectedFindings.length;

  const bySeverity = SEVERITIES.map((s: Severity) => ({ label: s, count: selectedFindings.filter((f) => f.severity === s).length }));
  const byStatus = STATUSES.map((s: Status) => ({ label: s, count: selectedFindings.filter((f) => f.status === s).length }));
  const sources = Array.from(new Set(selectedFindings.map((f) => f.source)));
  const bySource = sources.map((s) => ({ label: s, count: selectedFindings.filter((f) => f.source === s).length }));

  const history: { date: string; score: number }[] = snapshots
    .filter((s) => s.assessmentId === effectiveId)
    .map((s: ScoreSnapshot) => ({ date: `${s.date} ${s.time}`.trim(), score: s.score }));

  const recentFindings = [...selectedFindings].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);

  /* First-run checklist — each step ticks itself as its data appears. */
  const scopeDone = effectiveId ? targets.some((t) => t.assessmentId === effectiveId && t.authorizationReference.trim()) : false;
  const importDone = effectiveId ? scans.some((s) => s.assessmentId === effectiveId) : false;
  const verifyDone = hasFindings && pendingCount === 0;
  const reportDone = hasFindings;
  const steps = [
    { label: 'Create assessment', to: '/app/assessments', done: assessments.length > 0 },
    { label: 'Define scope', to: effectiveId ? `/app/assessments/${effectiveId}` : '/app/assessments', done: scopeDone },
    { label: 'Import ZAP or Nmap results', to: '/app/scanners', done: importDone },
    { label: 'Verify findings', to: '/app/verification', done: verifyDone },
    { label: 'Generate report', to: '/app/reports', done: reportDone },
  ];
  const allDone = steps.every((s) => s.done);

  return (
    <div className="page">
      <PageHeader
        title="Overview"
        description={selectedAssessment ? `${selectedAssessment.name} · postural score and activity.` : 'Create an assessment to get started.'}
        action={
          <Link className="btn btn-primary" to="/app/assessments">
            New assessment
          </Link>
        }
      />

      {!allDone ? (
        <section className="panel" aria-labelledby="checklist-title">
          <h2 id="checklist-title" className="panel-title">
            Getting started
          </h2>
          <ol className="first-run">
            {steps.map((s) => (
              <li key={s.label} className={s.done ? 'is-done' : ''}>
                <Link to={s.to}>
                  {s.done ? <Check size={16} aria-hidden="true" /> : <span className="first-run-dot" aria-hidden="true" />}
                  <span>{s.label}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <div className="overview-top">
        <section className="panel" aria-labelledby="posture-title">
          <h2 id="posture-title" className="panel-title">
            Posture
          </h2>
          {hasFindings ? (
            <>
              <PostureGauge score={score} />
              <div className="posture-score">
                <span className="posture-score-value" aria-live="polite" aria-atomic="true">
                  {score}
                </span>
                <span className="posture-score-meta">Posture score · {band}</span>
              </div>
              <p className="posture-note mono">100 minus weights of Confirmed findings that are not Fixed</p>
            </>
          ) : (
            <div className="gauge-empty" role="img" aria-label="No data yet">
              <span className="gauge-empty-mark">—</span>
              <span className="gauge-empty-label">No data yet</span>
              <p className="posture-note mono">The score appears once a finding exists for this assessment.</p>
            </div>
          )}
        </section>

        <section className="panel" aria-labelledby="counters-title">
          <h2 id="counters-title" className="panel-title">
            Counters
          </h2>
          <dl className="counters">
            <div className="counter">
              <dt>Assessments</dt>
              <dd>{assessments.length}</dd>
            </div>
            <div className="counter">
              <dt>Total findings</dt>
              <dd>{total}</dd>
            </div>
            <div className="counter">
              <dt>Confirmed</dt>
              <dd>{confirmed}</dd>
            </div>
            <div className="counter">
              <dt>Pending verification</dt>
              <dd>{pendingCount}</dd>
            </div>
          </dl>

          <div className="severity-dist" aria-label="Severity distribution">
            <h3 className="block-label">Severity distribution</h3>
            <BarChart data={bySeverity} />
          </div>
        </section>
      </div>

      <div className="two-col">
        <section className="panel" aria-labelledby="history-title">
          <h2 id="history-title" className="panel-title">
            Score history
          </h2>
          {history.length > 0 ? (
            <>
              <LineChart data={history} />
              <details className="table-view">
                <summary>Table view</summary>
                <DataTable columns={historyCols} rows={history} rowKey={(r) => r.date} />
              </details>
            </>
          ) : (
            <EmptyState title="No score history" message="The score is recorded whenever findings change." />
          )}
        </section>

        <section className="panel" aria-labelledby="breakdown-title">
          <h2 id="breakdown-title" className="panel-title">
            Findings by status
          </h2>
          <BarChart data={byStatus} />
          <details className="table-view">
            <summary>Table view</summary>
            <DataTable columns={countCols} rows={byStatus} rowKey={(r) => r.label} />
          </details>
          <h3 className="block-label">Findings by source</h3>
          <BarChart data={bySource} />
          <details className="table-view">
            <summary>Table view</summary>
            <DataTable columns={countCols} rows={bySource} rowKey={(r) => r.label} />
          </details>
        </section>
      </div>

      <div className="two-col">
        <section className="panel" aria-labelledby="recent-findings-title">
          <div className="panel-head-row">
            <h2 id="recent-findings-title" className="panel-title">
              Recent findings
            </h2>
            <Link to="/app/findings">View all</Link>
          </div>
          {recentFindings.length > 0 ? (
            <ul className="recent-list">
              {recentFindings.map((f) => (
                <li key={f.id} className="recent-item">
                  <span className="recent-title">{f.title}</span>
                  <span className="recent-meta mono">{f.id}</span>
                  <SeverityBadge severity={f.severity} />
                  <StatusBadge status={f.status} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No findings yet" message="Import a scanner report or add a finding." />
          )}
        </section>

        <section className="panel" aria-labelledby="recent-activity-title">
          <div className="panel-head-row">
            <h2 id="recent-activity-title" className="panel-title">
              Recent activity
            </h2>
            <Link to="/app/settings">View all</Link>
          </div>
          {activity.length > 0 ? (
            <ul className="recent-list">
              {activity.slice(0, 5).map((a) => (
                <li key={a.id} className="recent-item">
                  <span className="recent-title">
                    {a.action} <span className="mono">{a.object}</span>
                  </span>
                  <span className="recent-meta mono">
                    {a.user} · {a.time}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No activity" message="Actions you take are recorded here." />
          )}
        </section>
      </div>

      {selectedAssessmentId ? null : (
        <EmptyState
          title="Create your first assessment"
          message="Assessments scope your targets, scans and findings."
          action={
            <Link className="btn btn-primary" to="/app/assessments">
              Create assessment
            </Link>
          }
        />
      )}
    </div>
  );
}

const historyCols: Column<{ date: string; score: number }>[] = [
  { key: 'date', header: 'When', render: (r) => <span className="mono">{r.date}</span>, nowrap: true },
  { key: 'score', header: 'Score', render: (r) => <span className="mono">{r.score}</span>, nowrap: true },
  { key: 'band', header: 'Band', render: (r) => scoreBand(r.score) },
];
