import { useMemo, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { SeverityBadge, StatusBadge } from '../components/badges';
import { DataTable, type Column } from '../components/DataTable';
import { FilterBar, SearchInput, SelectFilter } from '../components/FilterBar';
import { EmptyState } from '../components/EmptyState';
import { EvidenceViewer } from '../components/EvidenceViewer';
import { useAppStore } from '../../store/AppStore';
import type { Finding, Severity, Status } from '../../data/sample';

const SEVERITIES: Severity[] = ['Critical', 'High', 'Medium', 'Low', 'Informational'];
const STATUSES: Status[] = ['Pending', 'Confirmed', 'Rejected'];

type SortKey = 'id' | 'title' | 'severity' | 'status' | 'date';
const SEV_RANK: Record<Severity, number> = { Critical: 0, High: 1, Medium: 2, Low: 3, Informational: 4 };

export function Findings() {
  const { findings, setVerdict, canMutate, toast } = useAppStore();
  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState<Severity | ''>('');
  const [status, setStatus] = useState<Status | ''>('');
  const [sort, setSort] = useState<SortKey>('id');
  const [asc, setAsc] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = findings.filter((f) => {
      if (severity && f.severity !== severity) return false;
      if (status && f.status !== status) return false;
      if (q && !(`${f.id} ${f.title} ${f.endpoint} ${f.source}`.toLowerCase().includes(q))) return false;
      return true;
    });
    list = [...list].sort((a, b) => {
      let cmp = 0;
      if (sort === 'severity') cmp = SEV_RANK[a.severity] - SEV_RANK[b.severity];
      else cmp = String(a[sort]).localeCompare(String(b[sort]));
      return asc ? cmp : -cmp;
    });
    return list;
  }, [findings, search, severity, status, sort, asc]);

  const selected = findings.find((f) => f.id === selectedId) ?? null;

  const columns: Column<Finding>[] = [
    { key: 'id', header: 'ID', render: (f) => <span className="mono">{f.id}</span> },
    { key: 'title', header: 'Title', render: (f) => f.title },
    { key: 'severity', header: 'Severity', render: (f) => <SeverityBadge severity={f.severity} /> },
    { key: 'status', header: 'Status', render: (f) => <StatusBadge status={f.status} /> },
    { key: 'endpoint', header: 'Endpoint', render: (f) => <span className="mono">{f.endpoint}</span> },
    { key: 'source', header: 'Source', render: (f) => f.source },
    { key: 'date', header: 'Date', render: (f) => <span className="mono">{f.date}</span> },
  ];

  function sortBy(key: SortKey) {
    if (sort === key) setAsc((v) => !v);
    else {
      setSort(key);
      setAsc(true);
    }
  }

  return (
    <div className="page">
      <PageHeader title="Findings" description="All findings with filters, search, sort and detail. sample data" />

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} label="Search findings" placeholder="Search…" />
        <SelectFilter label="Severity" value={severity} onChange={setSeverity} options={SEVERITIES} />
        <SelectFilter label="Status" value={status} onChange={setStatus} options={STATUSES} />
        <label className="filter-select">
          <span className="sr-only">Sort</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            {(['id', 'title', 'severity', 'status', 'date'] as SortKey[]).map((k) => (
              <option key={k} value={k}>
                Sort: {k}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-outlined" onClick={() => setAsc((v) => !v)}>
          {asc ? 'Ascending' : 'Descending'}
        </button>
      </FilterBar>

      <div className="findings-layout">
        <div className="findings-table">
          {rows.length === 0 ? (
            <EmptyState title="No findings match." message="Adjust filters or search." />
          ) : (
            <DataTable
              columns={columns}
              rows={rows}
              rowKey={(f) => f.id}
              onRowClick={(f) => setSelectedId(f.id)}
            />
          )}
          {/* keyboard-accessible sorting fallback */}
          <div className="sort-chips sr-only">
            {(['id', 'title', 'severity', 'status', 'date'] as SortKey[]).map((k) => (
              <button key={k} type="button" onClick={() => sortBy(k)}>
                Sort by {k}
              </button>
            ))}
          </div>
        </div>

        {/* Detail in two columns + side panel */}
        {selected ? (
          <section className="panel finding-detail" aria-labelledby="finding-detail-title">
            <div className="detail-grid">
              <div className="detail-main">
                <div className="detail-head">
                  <SeverityBadge severity={selected.severity} />
                  <StatusBadge status={selected.status} />
                  <span className="mono">{selected.id}</span>
                </div>
                <h2 id="finding-detail-title" className="detail-title">
                  {selected.title}
                </h2>
                <p className="mono detail-endpoint">{selected.endpoint}</p>

                <h3 className="block-label">Description</h3>
                <p className="detail-text">{selected.ai}</p>

                <EvidenceViewer source={selected.source} evidence={selected.evidence} />

                <div className="ai-panel">
                  <h3 className="ai-title">AI analysis · not verified</h3>
                  <p className="ai-body">{selected.ai}</p>
                  <p className="ai-fix">
                    <strong>Suggested fix:</strong> {selected.fix}
                  </p>
                </div>

                <h3 className="block-label">Impact</h3>
                <p className="detail-text">{selected.impact ?? '—'}</p>

                <h3 className="block-label">Suggested fix</h3>
                <p className="detail-text">{selected.fix}</p>

                {/* Verdict actions */}
                <div className="verdict" role="group" aria-label="Your verdict">
                  <h3 className="block-label">Your verdict</h3>
                  {!canMutate ? <p className="muted">Viewer role cannot change data.</p> : null}
                  <div className="verdict-actions">
                    <button type="button" className="btn btn-primary" disabled={!canMutate} onClick={() => setVerdict(selected.id, 'Confirmed')}>
                      Confirm finding
                    </button>
                    <button
                      type="button"
                      className="btn btn-outlined"
                      disabled={!canMutate}
                      onClick={() => {
                        if (!rejectNote.trim()) {
                          toast('Rejecting requires a note.', 'error');
                          return;
                        }
                        setVerdict(selected.id, 'Rejected', rejectNote);
                        setRejectNote('');
                      }}
                    >
                      Reject
                    </button>
                    <button type="button" className="btn btn-text" disabled={!canMutate} onClick={() => setVerdict(selected.id, 'Pending')}>
                      Reset to pending
                    </button>
                  </div>
                  <label className="field-label" htmlFor="reject-note">
                    Note (required to reject)
                  </label>
                  <input id="reject-note" value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} disabled={!canMutate} />
                </div>
              </div>

              {/* Side panel */}
              <aside className="detail-side panel">
                <h3 className="block-label">Details</h3>
                <dl className="side-list">
                  <div><dt>Severity</dt><dd><SeverityBadge severity={selected.severity} /></dd></div>
                  <div><dt>Status</dt><dd><StatusBadge status={selected.status} /></dd></div>
                  <div><dt>Source</dt><dd>{selected.source}</dd></div>
                  <div><dt>Assessment</dt><dd>Assessment #001</dd></div>
                  <div><dt>Endpoint</dt><dd className="mono">{selected.endpoint}</dd></div>
                  <div><dt>Date</dt><dd className="mono">{selected.date}</dd></div>
                  {selected.remediation ? <div><dt>Remediation</dt><dd>{selected.remediation.status}</dd></div> : null}
                </dl>
              </aside>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
