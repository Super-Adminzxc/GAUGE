import { Link } from 'react-router-dom';
import { PostureGauge } from '../../components/PostureGauge';
import { PageHeader } from '../components/PageHeader';
import { SeverityBadge, StatusBadge } from '../components/badges';
import { useAppStore } from '../../store/AppStore';
import { assessments, LIFECYCLE_STEPS, SAMPLE_ASSESSMENT_NAME, SAMPLE_ORG_NAME, type Severity } from '../../data/sample';

const SEVERITIES: Severity[] = ['Critical', 'High', 'Medium', 'Low', 'Informational'];

export function Overview() {
  const { findings, activity, score, band, pendingCount } = useAppStore();

  const confirmed = findings.filter((f) => f.status === 'Confirmed').length;
  const total = findings.length;

  const severityCounts = SEVERITIES.map((s) => ({ severity: s, count: findings.filter((f) => f.severity === s).length }));
  const maxSeverity = Math.max(1, ...severityCounts.map((s) => s.count));

  const recentFindings = [...findings].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);

  return (
    <div className="page">
      <PageHeader
        title="Overview"
        description={`${SAMPLE_ORG_NAME} · ${SAMPLE_ASSESSMENT_NAME} · sample data`}
        action={
          <Link className="btn btn-primary" to="/app/assessments">
            New assessment
          </Link>
        }
      />

      <div className="overview-top">
        {/* Posture gauge with score and band — the only dial in the app */}
        <section className="panel" aria-labelledby="posture-title">
          <h2 id="posture-title" className="panel-title">
            Posture
          </h2>
          <PostureGauge score={score} />
          <div className="posture-score">
            <span className="posture-score-value" aria-live="polite" aria-atomic="true">
              {score}
            </span>
            <span className="posture-score-meta">Posture score · {band}</span>
          </div>
          <p className="posture-note mono">100 minus weights of Confirmed findings that are not Fixed · sample data</p>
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

          {/* Severity distribution (horizontal bars) */}
          <div className="severity-dist" aria-label="Severity distribution">
            <h3 className="block-label">Severity distribution</h3>
            {severityCounts.map(({ severity, count }) => (
              <div className="sev-row" key={severity}>
                <span className="sev-label">{severity}</span>
                <span className="sev-bar-track">
                  <span className="sev-bar-fill" style={{ width: `${(count / maxSeverity) * 100}%` }} />
                </span>
                <span className="sev-count mono">{count}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Lifecycle strip */}
      <section className="panel" aria-labelledby="lifecycle-title">
        <h2 id="lifecycle-title" className="panel-title">
          Lifecycle
        </h2>
        <ol className="lifecycle">
          {LIFECYCLE_STEPS.map((step, i) => (
            <li key={step} className="lifecycle-step">
              <span className="lifecycle-num mono">{String(i + 1).padStart(2, '0')}</span>
              <span className="lifecycle-label">{step}</span>
            </li>
          ))}
        </ol>
      </section>

      <div className="two-col">
        {/* Recent findings */}
        <section className="panel" aria-labelledby="recent-findings-title">
          <div className="panel-head-row">
            <h2 id="recent-findings-title" className="panel-title">
              Recent findings
            </h2>
            <Link to="/app/findings">View all</Link>
          </div>
          <ul className="recent-list">
            {recentFindings.map((f) => (
              <li key={f.id} className="recent-item">
                <Link to={`/app/findings`} className="recent-link">
                  <span className="recent-title">{f.title}</span>
                </Link>
                <span className="recent-meta mono">{f.id}</span>
                <SeverityBadge severity={f.severity} />
                <StatusBadge status={f.status} />
              </li>
            ))}
          </ul>
        </section>

        {/* Recent activity */}
        <section className="panel" aria-labelledby="recent-activity-title">
          <div className="panel-head-row">
            <h2 id="recent-activity-title" className="panel-title">
              Recent activity
            </h2>
            <Link to="/app/activity">View all</Link>
          </div>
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
          <p className="muted mono">Not a real audit trail · sample data</p>
        </section>
      </div>
    </div>
  );
}
