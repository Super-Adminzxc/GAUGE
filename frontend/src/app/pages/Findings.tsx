import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { SeverityBadge, StatusBadge } from '../components/badges';
import { DataTable, type Column } from '../components/DataTable';
import { FilterBar, SearchInput, SelectFilter } from '../components/FilterBar';
import { EmptyState, LoadingState, ErrorState } from '../components/EmptyState';
import { EvidenceViewer } from '../components/EvidenceViewer';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useAppStore } from '../../store/AppStore';
import { SEVERITIES, STATUSES, SOURCES, type Finding, type RemediationStatus, type Severity, type Status } from '../../types';

type SortKey = 'id' | 'title' | 'severity' | 'status' | 'date';
const SEV_RANK: Record<Severity, number> = { Critical: 0, High: 1, Medium: 2, Low: 3, Informational: 4 };
const REMEDIATION_STATUSES: RemediationStatus[] = ['Open', 'In progress', 'Ready for retest'];

const SORT_KEYS: SortKey[] = ['id', 'title', 'severity', 'status', 'date'];

export function Findings() {
  const { loading, error, findings, assessments, setVerdict, setRemediation, markFixed, createFinding, canMutate, canMarkFixed, role } = useAppStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [fixedDialog, setFixedDialog] = useState(false);
  const [retestNote, setRetestNote] = useState('');
  const [form, setForm] = useState({ severity: 'Low' as Severity, title: '', endpoint: '', description: '', evidence: '', impact: '' });
  const [formError, setFormError] = useState('');

  const search = searchParams.get('q') ?? '';
  const severity = (searchParams.get('severity') ?? '') as Severity | '';
  const status = (searchParams.get('status') ?? '') as Status | '';
  const source = searchParams.get('source') ?? '';
  const assessmentId = searchParams.get('assessment') ?? '';
  const sort = (searchParams.get('sort') ?? 'id') as SortKey;
  const asc = (searchParams.get('order') ?? 'asc') === 'asc';

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  }

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = findings.filter((f) => {
      if (severity && f.severity !== severity) return false;
      if (status && f.status !== status) return false;
      if (source && f.source !== source) return false;
      if (assessmentId && f.assessmentId !== assessmentId) return false;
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
  }, [findings, search, severity, status, source, assessmentId, sort, asc]);

  if (loading) {
    return (
      <div className="page">
        <PageHeader title="Findings" description="All findings with filters, search, sort and detail." />
        <LoadingState label="Loading findings…" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="page">
        <PageHeader title="Findings" description="All findings with filters, search, sort and detail." />
        <ErrorState message={error} />
      </div>
    );
  }

  const selected = findings.find((f) => f.id === selectedId) ?? null;
  const assessmentName = (id: string) => assessments.find((a) => a.id === id)?.name ?? '—';

  const columns: Column<Finding>[] = [
    { key: 'id', header: 'ID', render: (f) => <span className="mono">{f.id}</span> },
    { key: 'title', header: 'Title', render: (f) => f.title },
    { key: 'severity', header: 'Severity', render: (f) => <SeverityBadge severity={f.severity} /> },
    { key: 'status', header: 'Status', render: (f) => <StatusBadge status={f.status} /> },
    { key: 'endpoint', header: 'Endpoint', render: (f) => <span className="mono">{f.endpoint}</span> },
    { key: 'source', header: 'Source', render: (f) => f.source },
    { key: 'assessment', header: 'Assessment', render: (f) => assessmentName(f.assessmentId) },
    { key: 'date', header: 'Date', render: (f) => <span className="mono">{f.date}</span> },
  ];

  function sortBy(key: SortKey) {
    if (sort === key) setParam('order', asc ? 'desc' : 'asc');
    else {
      setParam('sort', key);
      setParam('order', 'asc');
    }
  }

  function submitFinding() {
    if (!assessments.length) {
      setFormError('Create an assessment first.');
      return;
    }
    const created = createFinding(selected?.assessmentId ?? assessments[0]?.id ?? '', form);
    if (!created) {
      setFormError('Title and endpoint are required.');
      return;
    }
    setAddOpen(false);
    setForm({ severity: 'Low', title: '', endpoint: '', description: '', evidence: '', impact: '' });
    setFormError('');
  }

  return (
    <div className="page">
      <PageHeader
        title="Findings"
        description="All findings with filters, search, sort and detail."
        action={canMutate ? <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>Add finding</button> : null}
      />

      <FilterBar>
        <SearchInput value={search} onChange={(v) => setParam('q', v)} label="Search findings" placeholder="Search…" />
        <SelectFilter label="Severity" value={severity} onChange={(v) => setParam('severity', v)} options={SEVERITIES} />
        <SelectFilter label="Status" value={status} onChange={(v) => setParam('status', v)} options={STATUSES} />
        <SelectFilter label="Source" value={source} onChange={(v) => setParam('source', v)} options={SOURCES} />
        <label className="filter-select">
          <span className="sr-only">Assessment</span>
          <select value={assessmentId} onChange={(e) => setParam('assessment', e.target.value)}>
            <option value="">Assessment: all</option>
            {assessments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="filter-select">
          <span className="sr-only">Sort</span>
          <select value={sort} onChange={(e) => setParam('sort', e.target.value)}>
            {SORT_KEYS.map((k) => (
              <option key={k} value={k}>
                Sort: {k}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-outlined" onClick={() => setParam('order', asc ? 'desc' : 'asc')}>
          {asc ? 'Ascending' : 'Descending'}
        </button>
      </FilterBar>

      <div className="findings-layout">
        <div className="findings-table">
          {rows.length === 0 ? (
            <EmptyState title="No findings match." message="Adjust filters, or import a scanner report or add a finding." />
          ) : (
            <DataTable columns={columns} rows={rows} rowKey={(f) => f.id} onRowClick={(f) => setSelectedId(f.id)} />
          )}
          <div className="sort-chips sr-only">
            {SORT_KEYS.map((k) => (
              <button key={k} type="button" onClick={() => sortBy(k)}>
                Sort by {k}
              </button>
            ))}
          </div>
        </div>

        {selected ? (
          <section className="panel finding-detail" aria-labelledby="finding-detail-title">
            <div className="detail-grid">
              <div className="detail-main">
                <div className="detail-head">
                  <SeverityBadge severity={selected.severity} />
                  <StatusBadge status={selected.status} />
                  <span className="mono">{selected.id}</span>
                </div>
                <h2 id="finding-detail-title" className="detail-title">{selected.title}</h2>
                <p className="mono detail-endpoint">{selected.endpoint}</p>

                <h3 className="block-label">Description</h3>
                <p className="detail-text">{selected.description ?? selected.ai ?? '—'}</p>

                <EvidenceViewer source={selected.source} evidence={selected.evidence} />

                {/* AI analysis — always clearly labeled "not verified" */}
                <div className="ai-panel">
                  <h3 className="ai-title">
                    <Sparkles size={14} aria-hidden="true" /> AI analysis · not verified
                  </h3>
                  {selected.ai ? (
                    <>
                      <p className="ai-body">{selected.ai}</p>
                      {selected.fix ? (
                        <p className="ai-fix">
                          <strong>Suggested fix:</strong> {selected.fix}
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <p className="ai-body">No AI analysis yet. AI runs server-side once the backend is connected.</p>
                      <button type="button" className="btn btn-outlined" disabled title="AI runs server-side once the backend is connected.">
                        Run AI analysis
                      </button>
                    </>
                  )}
                </div>

                {selected.impact ? (
                  <>
                    <h3 className="block-label">Impact</h3>
                    <p className="detail-text">{selected.impact}</p>
                  </>
                ) : null}

                {selected.fix ? (
                  <>
                    <h3 className="block-label">Suggested fix</h3>
                    <p className="detail-text">{selected.fix}</p>
                  </>
                ) : null}

                {/* Remediation — Confirmed findings only */}
                {selected.status === 'Confirmed' ? (
                  <div className="verdict" role="group" aria-label="Remediation">
                    <h3 className="block-label">Remediation</h3>
                    <RemediationFields findingId={selected.id} canMutate={canMutate} canMarkFixed={canMarkFixed} role={role} setRemediation={setRemediation} onMarkFixed={() => setFixedDialog(true)} />
                  </div>
                ) : null}

                <div className="verdict" role="group" aria-label="Your verdict">
                  <h3 className="block-label">Your verdict</h3>
                  {!canMutate ? <p className="muted">Viewer role cannot change data.</p> : null}
                  <div className="verdict-actions">
                    <button type="button" className="btn btn-primary" disabled={!canMutate} onClick={() => setVerdict(selected.id, 'Confirmed', note)}>
                      Confirm finding
                    </button>
                    <button
                      type="button"
                      className="btn btn-outlined"
                      disabled={!canMutate}
                      onClick={() => {
                        if (!note.trim()) {
                          setVerdict(selected.id, 'Rejected', '');
                          return;
                        }
                        setVerdict(selected.id, 'Rejected', note);
                        setNote('');
                      }}
                    >
                      Reject
                    </button>
                    <button type="button" className="btn btn-text" disabled={!canMutate} onClick={() => setVerdict(selected.id, 'Pending')}>
                      Reset to pending
                    </button>
                  </div>
                  <label className="field-label" htmlFor="finding-note">
                    Note (required to reject; recorded for any verdict)
                  </label>
                  <input id="finding-note" value={note} onChange={(e) => setNote(e.target.value)} disabled={!canMutate} />
                </div>
              </div>

              <aside className="detail-side panel">
                <h3 className="block-label">Details</h3>
                <dl className="side-list">
                  <div><dt>Severity</dt><dd><SeverityBadge severity={selected.severity} /></dd></div>
                  <div><dt>Status</dt><dd><StatusBadge status={selected.status} /></dd></div>
                  <div><dt>Source</dt><dd>{selected.source}</dd></div>
                  <div><dt>Assessment</dt><dd>{assessmentName(selected.assessmentId)}</dd></div>
                  <div><dt>Endpoint</dt><dd className="mono">{selected.endpoint}</dd></div>
                  <div><dt>Date</dt><dd className="mono">{selected.date}</dd></div>
                  {selected.remediation ? <div><dt>Remediation</dt><dd>{selected.remediation.status}</dd></div> : null}
                  {selected.pluginId ? <div><dt>ZAP plugin</dt><dd className="mono">{selected.pluginId}</dd></div> : null}
                  {selected.cweid ? <div><dt>CWE</dt><dd className="mono">{selected.cweid}</dd></div> : null}
                </dl>
              </aside>
            </div>
          </section>
        ) : null}
      </div>

      {/* Add finding dialog */}
      <ConfirmDialog open={addOpen} title="Add finding" message="Record an assessor-found issue (source: Assessor test)." confirmLabel="Add" onCancel={() => setAddOpen(false)} onConfirm={submitFinding}>
        <div className="dialog-form">
          <label className="field">
            <span className="field-label">Severity</span>
            <select value={form.severity} onChange={(e) => setForm((p) => ({ ...p, severity: e.target.value as Severity }))}>
              {SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="field"><span className="field-label">Title</span><input value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Endpoint</span><input value={form.endpoint} placeholder="POST /login" onChange={(e) => setForm((p) => ({ ...p, endpoint: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Description</span><input value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Evidence</span><input value={form.evidence} onChange={(e) => setForm((p) => ({ ...p, evidence: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Impact</span><input value={form.impact} onChange={(e) => setForm((p) => ({ ...p, impact: e.target.value }))} /></label>
          {formError ? <p className="field-error" role="alert">{formError}</p> : null}
        </div>
      </ConfirmDialog>

      {/* Mark Fixed dialog */}
      <ConfirmDialog
        open={fixedDialog}
        title="Mark finding Fixed?"
        message="Marking a finding Fixed returns its weight to the posture score. A retest note is required. Only an Assessor can do this."
        confirmLabel="Mark Fixed"
        confirmDisabled={!retestNote.trim()}
        onCancel={() => setFixedDialog(false)}
        onConfirm={() => {
          if (selected) markFixed(selected.id, retestNote);
          setFixedDialog(false);
          setRetestNote('');
        }}
      >
        <label className="field" htmlFor="retest-note-findings">
          <span className="field-label">Retest note (required)</span>
          <input id="retest-note-findings" value={retestNote} onChange={(e) => setRetestNote(e.target.value)} placeholder="Describe the retest…" />
        </label>
      </ConfirmDialog>
    </div>
  );
}

function RemediationFields({ findingId, canMutate, canMarkFixed, role, setRemediation, onMarkFixed }: { findingId: string; canMutate: boolean; canMarkFixed: boolean; role: string; setRemediation: (id: string, patch: { owner?: string; dueDate?: string; status?: RemediationStatus }) => boolean; onMarkFixed: () => void }) {
  const { findings } = useAppStore();
  const f = findings.find((x) => x.id === findingId);
  if (!f) return null;
  const rem = f.remediation ?? { owner: '', dueDate: '', status: 'Open' as RemediationStatus };
  return (
    <>
      {canMutate && !canMarkFixed ? <p className="muted">Only an Assessor can mark Fixed (current role: {role}).</p> : null}
      <div className="remediation-grid">
        <label className="field">
          <span className="field-label">Owner</span>
          <input value={rem.owner} disabled={!canMutate} onChange={(e) => setRemediation(f.id, { owner: e.target.value })} />
        </label>
        <label className="field">
          <span className="field-label">Due date</span>
          <input type="date" value={rem.dueDate} disabled={!canMutate} onChange={(e) => setRemediation(f.id, { dueDate: e.target.value })} />
        </label>
        <label className="field">
          <span className="field-label">Status</span>
          <select value={rem.status} disabled={!canMutate} onChange={(e) => setRemediation(f.id, { status: e.target.value as RemediationStatus })}>
            {REMEDIATION_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      </div>
      <div className="retest">
        <button type="button" className="btn btn-primary" disabled={!canMarkFixed || !canMutate} onClick={onMarkFixed}>
          Mark Fixed
        </button>
      </div>
    </>
  );
}
