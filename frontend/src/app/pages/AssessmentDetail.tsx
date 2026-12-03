import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { SeverityBadge, StatusBadge } from '../components/badges';
import { EmptyState } from '../components/EmptyState';
import { assessments, reconPorts, scans, targets, SAMPLE_TARGET_ID, type Assessment } from '../../data/sample';
import { useAppStore } from '../../store/AppStore';

const TABS = ['Summary', 'Scope', 'Recon', 'Scans', 'Findings', 'Reports'] as const;
type Tab = (typeof TABS)[number];

export function AssessmentDetail() {
  const { id } = useParams();
  const { findings } = useAppStore();
  const [tab, setTab] = useState<Tab>('Summary');

  const a: Assessment | undefined = assessments.find((x) => x.id === id);

  if (!a) {
    return (
      <div className="page">
        <PageHeader title="Assessment not found" />
        <EmptyState title="No such assessment" message={`No assessment with id ${id}.`} action={<Link className="btn btn-outlined" to="/app/assessments">Back to assessments</Link>} />
      </div>
    );
  }

  const target = targets.find((t) => t.name === a.target) ?? targets.find((t) => t.id === SAMPLE_TARGET_ID);
  const assessmentScans = scans.filter((s) => s.assessment === a.name);

  return (
    <div className="page">
      <PageHeader title={a.name} description={`${a.target} · sample data`} action={<span className={`chip ${a.status === 'Completed' ? 'status-confirmed' : 'status-pending'}`}>{a.status}</span>} />

      <div className="tabs" role="tablist" aria-label="Assessment sections">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab ${tab === t ? 'is-active' : ''}`} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      <section className="panel" role="tabpanel">
        {tab === 'Summary' ? (
          <div>
            <p><strong>Assessor:</strong> {a.assessor}</p>
            <p><strong>Created:</strong> <span className="mono">{a.created}</span> · <strong>Updated:</strong> <span className="mono">{a.updated}</span></p>
            <p><strong>Findings:</strong> {a.id === 'A-001' ? findings.length : a.findings}</p>
            <p><strong>Status:</strong> {a.status}</p>
          </div>
        ) : null}

        {tab === 'Scope' ? (
          target ? (
            <dl className="side-list">
              <div><dt>Target</dt><dd>{target.name}</dd></div>
              <div><dt>URL</dt><dd className="mono">{target.url}</dd></div>
              <div><dt>Domain</dt><dd className="mono">{target.domain}</dd></div>
              <div><dt>Authorized IPs</dt><dd className="mono">{target.authorizedIps.join(', ')}</dd></div>
              <div><dt>Ports</dt><dd className="mono">{target.ports}</dd></div>
              <div><dt>Authorization ref</dt><dd className="mono">{target.authorizationReference}</dd></div>
              <div><dt>Valid</dt><dd className="mono">{target.validFrom} → {target.validUntil}</dd></div>
            </dl>
          ) : (
            <EmptyState title="No scope" />
          )
        ) : null}

        {tab === 'Recon' ? (
          <ul className="recent-list">
            {reconPorts.map((r) => (
              <li key={r.host + r.port} className="recent-item mono">{r.host}:{r.port} {r.service} {r.state}</li>
            ))}
          </ul>
        ) : null}

        {tab === 'Scans' ? (
          assessmentScans.length ? (
            <ul className="recent-list">
              {assessmentScans.map((s) => (
                <li key={s.id} className="recent-item"><span className="mono">{s.id}</span> {s.tool} · {s.status} · {s.alerts} alerts</li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No scans" />
          )
        ) : null}

        {tab === 'Findings' ? (
          a.id === 'A-001' ? (
            <ul className="recent-list">
              {findings.map((f) => (
                <li key={f.id} className="recent-item">
                  <span className="mono">{f.id}</span> {f.title} <SeverityBadge severity={f.severity} /> <StatusBadge status={f.status} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No findings" />
          )
        ) : null}

        {tab === 'Reports' ? (
          a.id === 'A-001' ? (
            <p>Reports available. <Link to="/app/reports">Open Reports</Link></p>
          ) : (
            <EmptyState title="No reports" />
          )
        ) : null}
      </section>
    </div>
  );
}
