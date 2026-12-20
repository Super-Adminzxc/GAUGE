import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { SeverityBadge, StatusBadge, Badge } from '../components/badges';
import { DataTable, type Column } from '../components/DataTable';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState, LoadingState, ErrorState } from '../components/EmptyState';
import { useAppStore } from '../../store/AppStore';
import { inDateWindow, todayISO } from '../../lib/time';
import type { Assessment, Checklist, ChecklistItemStatus, ReconEntry, Target } from '../../types';

const TABS = ['Summary', 'Scope', 'Recon', 'Scans', 'Checklists', 'Findings', 'Reports'] as const;
type Tab = (typeof TABS)[number];

const ITEM_STATUSES: ChecklistItemStatus[] = ['Not tested', 'Passed', 'Failed', 'Not applicable'];

const EMPTY_TARGET = { name: '', url: '', domain: '', authorizedIps: '', ports: '', includedEndpoints: '', exclusions: '', authorizationReference: '', validFrom: '', validUntil: '' };

/** Deterministic back link to the assessment table (the sidebar is not the only way out). */
function BackToAssessments() {
  return (
    <Link to="/app/assessments" className="btn btn-outlined btn-sm page-back">
      <ArrowLeft size={16} aria-hidden="true" /> Back to Assessments
    </Link>
  );
}

export function AssessmentDetail() {
  const { id } = useParams();
  const { loading, error, assessments } = useAppStore();
  const [tab, setTab] = useState<Tab>('Summary');

  if (loading) {
    return (
      <div className="page">
        <BackToAssessments />
        <PageHeader title="Assessment" description="Summary, scope, recon, scans, checklists, findings and reports." />
        <LoadingState label="Loading assessment…" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="page">
        <BackToAssessments />
        <PageHeader title="Assessment" description="Summary, scope, recon, scans, checklists, findings and reports." />
        <ErrorState message={error} />
      </div>
    );
  }

  const a: Assessment | undefined = assessments.find((x) => x.id === id);

  if (!a) {
    return (
      <div className="page">
        <PageHeader title="Assessment not found" />
        <EmptyState title="No such assessment" message={`No assessment with id ${id}.`} action={<Link className="btn btn-outlined" to="/app/assessments">Back to assessments</Link>} />
      </div>
    );
  }

  return (
    <div className="page">
      <BackToAssessments />
      <PageHeader title={a.name} description={`${a.assessor} · ${a.dates ?? 'no dates set'}`} action={<span className={`chip ${a.status === 'Completed' ? 'status-confirmed' : 'status-pending'}`}>{a.status}</span>} />

      <div className="tabs" role="tablist" aria-label="Assessment sections">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab ${tab === t ? 'is-active' : ''}`} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      <section className="panel" role="tabpanel" aria-label={tab}>
        {tab === 'Summary' ? <SummaryTab assessment={a} /> : null}
        {tab === 'Scope' ? <ScopeTab assessment={a} /> : null}
        {tab === 'Recon' ? <ReconTab assessment={a} /> : null}
        {tab === 'Scans' ? <ScansTab assessment={a} /> : null}
        {tab === 'Checklists' ? <ChecklistsTab assessment={a} /> : null}
        {tab === 'Findings' ? <FindingsTab assessment={a} /> : null}
        {tab === 'Reports' ? <ReportsTab assessment={a} /> : null}
      </section>
    </div>
  );
}

/* ------------------------------- Summary ------------------------------- */

function SummaryTab({ assessment }: { assessment: Assessment }) {
  const { findings } = useAppStore();
  const count = findings.filter((f) => f.assessmentId === assessment.id).length;
  return (
    <dl className="side-list">
      <div><dt>Assessor</dt><dd>{assessment.assessor}</dd></div>
      <div><dt>Created</dt><dd className="mono">{assessment.created}</dd></div>
      <div><dt>Updated</dt><dd className="mono">{assessment.updated}</dd></div>
      <div><dt>Status</dt><dd>{assessment.status}</dd></div>
      <div><dt>Findings</dt><dd className="mono">{count}</dd></div>
      {assessment.dates ? <div><dt>Dates</dt><dd className="mono">{assessment.dates}</dd></div> : null}
    </dl>
  );
}

/* -------------------------------- Scope -------------------------------- */

function ScopeTab({ assessment }: { assessment: Assessment }) {
  const { targets, canMutate, createTarget, updateTarget, deleteTarget } = useAppStore();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Target | null>(null);
  const [deleting, setDeleting] = useState<Target | null>(null);
  const [form, setForm] = useState(EMPTY_TARGET);
  const [formError, setFormError] = useState('');

  const scoped = targets.filter((t) => t.assessmentId === assessment.id);
  const today = todayISO();

  function submit() {
    const authorizedIps = form.authorizedIps.split(',').map((s) => s.trim()).filter(Boolean);
    const input = {
      name: form.name,
      url: form.url,
      domain: form.domain,
      authorizedIps,
      ports: form.ports,
      includedEndpoints: form.includedEndpoints.split(',').map((s) => s.trim()).filter(Boolean),
      exclusions: form.exclusions.split(',').map((s) => s.trim()).filter(Boolean),
      authorizationReference: form.authorizationReference,
      validFrom: form.validFrom,
      validUntil: form.validUntil,
    };
    if (editing) {
      updateTarget(editing.id, input);
      setEditing(null);
    } else {
      const created = createTarget(assessment.id, input);
      if (!created) {
        setFormError('Name, URL, domain, authorized IPs and authorization reference are required.');
        return;
      }
      setOpen(false);
    }
    setForm(EMPTY_TARGET);
    setFormError('');
  }

  const cols: Column<Target>[] = [
    { key: 'name', header: 'Target', render: (t) => t.name, lines: 2 },
    { key: 'domain', header: 'Domain', render: (t) => <span className="mono">{t.domain}</span>, lines: 2 },
    { key: 'ips', header: 'Authorized IPs', render: (t) => <span className="mono" title={t.authorizedIps.join(', ')}>{t.authorizedIps.join(', ')}</span>, lines: 2 },
    {
      key: 'auth',
      header: 'Authorization',
      render: (t) => (inDateWindow(today, t.validFrom, t.validUntil) && t.authorizationReference.trim() ? <Badge className="status-confirmed">Valid</Badge> : <Badge className="status-rejected">Invalid</Badge>),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (t) =>
        canMutate ? (
          <span className="row-actions">
            <button type="button" className="btn btn-outlined btn-sm" onClick={() => { setEditing(t); setForm({ name: t.name, url: t.url, domain: t.domain, authorizedIps: t.authorizedIps.join(', '), ports: t.ports, includedEndpoints: t.includedEndpoints.join(', '), exclusions: t.exclusions.join(', '), authorizationReference: t.authorizationReference, validFrom: t.validFrom, validUntil: t.validUntil }); }}>
              Edit
            </button>
            <button type="button" className="btn btn-outlined btn-sm" onClick={() => setDeleting(t)}>Delete</button>
          </span>
        ) : null,
    },
  ];

  return (
    <div>
      <div className="panel-head-row">
        <p className="muted">Authorized scope for this assessment. Scans are only allowed against targets with an authorization reference inside a valid date window.</p>
        {canMutate ? (
          <button type="button" className="btn btn-primary" onClick={() => { setEditing(null); setForm(EMPTY_TARGET); setFormError(''); setOpen(true); }}>
            Register target
          </button>
        ) : null}
      </div>
      <DataTable columns={cols} rows={scoped} rowKey={(t) => t.id} empty={<EmptyState title="No scope defined" message="Register a target to define the authorized scope." />} />

      <ConfirmDialog open={open} title="Register target" message="Register an authorized target for this assessment." confirmLabel="Register" onCancel={() => setOpen(false)} onConfirm={submit}>
        <TargetFields form={form} setForm={setForm} formError={formError} />
      </ConfirmDialog>

      <ConfirmDialog open={editing !== null} title="Edit target" message="Update the authorized scope." confirmLabel="Save" onCancel={() => setEditing(null)} onConfirm={submit}>
        <TargetFields form={form} setForm={setForm} formError={formError} />
      </ConfirmDialog>

      <ConfirmDialog open={deleting !== null} title="Delete target?" message={deleting ? `Delete target "${deleting.name}"?` : ''} confirmLabel="Delete" danger onCancel={() => setDeleting(null)} onConfirm={() => { if (deleting) deleteTarget(deleting.id); setDeleting(null); }} />
    </div>
  );
}

function TargetFields({ form, setForm, formError }: { form: typeof EMPTY_TARGET; setForm: (f: typeof EMPTY_TARGET) => void; formError: string }) {
  const set = (patch: Partial<typeof EMPTY_TARGET>) => setForm({ ...form, ...patch });
  return (
    <div className="dialog-form">
      <label className="field"><span className="field-label">Name</span><input value={form.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <label className="field"><span className="field-label">URL</span><input value={form.url} placeholder="https://example.com" onChange={(e) => set({ url: e.target.value })} /></label>
      <label className="field"><span className="field-label">Domain</span><input value={form.domain} placeholder="example.com" onChange={(e) => set({ domain: e.target.value })} /></label>
      <label className="field"><span className="field-label">Authorized IPs (comma)</span><input value={form.authorizedIps} placeholder="192.0.2.10" onChange={(e) => set({ authorizedIps: e.target.value })} /></label>
      <label className="field"><span className="field-label">Ports</span><input value={form.ports} placeholder="80, 443" onChange={(e) => set({ ports: e.target.value })} /></label>
      <label className="field"><span className="field-label">Included endpoints (comma)</span><input value={form.includedEndpoints} onChange={(e) => set({ includedEndpoints: e.target.value })} /></label>
      <label className="field"><span className="field-label">Exclusions (comma)</span><input value={form.exclusions} onChange={(e) => set({ exclusions: e.target.value })} /></label>
      <label className="field"><span className="field-label">Authorization reference</span><input value={form.authorizationReference} onChange={(e) => set({ authorizationReference: e.target.value })} /></label>
      <label className="field"><span className="field-label">Valid from</span><input type="date" value={form.validFrom} onChange={(e) => set({ validFrom: e.target.value })} /></label>
      <label className="field"><span className="field-label">Valid until</span><input type="date" value={form.validUntil} onChange={(e) => set({ validUntil: e.target.value })} /></label>
      {formError ? <p className="field-error" role="alert">{formError}</p> : null}
    </div>
  );
}

/* -------------------------------- Recon -------------------------------- */

function ReconTab({ assessment }: { assessment: Assessment }) {
  const { recon } = useAppStore();
  const [sub, setSub] = useState<'Hosts' | 'Ports & Services' | 'DNS'>('Hosts');

  const rows = recon.filter((r) => r.assessmentId === assessment.id);
  const hosts = rows.filter((r) => r.kind === 'host');
  const dns = rows.filter((r) => r.kind === 'dns');
  const ports = rows.filter((r) => r.kind === 'port');

  const portCols: Column<ReconEntry>[] = [
    { key: 'host', header: 'Host', render: (r) => <span className="mono">{r.host}</span>, lines: 2 },
    { key: 'port', header: 'Port', render: (r) => <span className="mono">{r.port}</span>, nowrap: true },
    { key: 'protocol', header: 'Protocol', render: (r) => <span className="mono">{r.protocol}</span>, nowrap: true },
    { key: 'service', header: 'Service', render: (r) => r.service, lines: 2 },
    { key: 'version', header: 'Version', render: (r) => <span className="mono" title={r.version ? `${r.product ?? ''} ${r.version}`.trim() : r.product ?? '—'}>{r.version ? `${r.product ?? ''} ${r.version}`.trim() : r.product ?? '—'}</span>, lines: 2 },
    { key: 'state', header: 'State', render: (r) => r.state, nowrap: true },
  ];

  return (
    <div>
      <div className="tabs" role="tablist" aria-label="Recon sections">
        {(['Hosts', 'Ports & Services', 'DNS'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={sub === t} className={`tab ${sub === t ? 'is-active' : ''}`} onClick={() => setSub(t)}>
            {t}
          </button>
        ))}
      </div>

      {sub === 'Hosts' ? (
        hosts.length ? (
          <ul className="recent-list">
            {hosts.map((h) => (
              <li key={h.id} className="recent-item mono">{h.value}</li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No hosts" message="Import an Nmap XML report to discover hosts." />
        )
      ) : null}

      {sub === 'Ports & Services' ? <DataTable columns={portCols} rows={ports} rowKey={(r) => r.id} empty={<EmptyState title="No ports" message="Import an Nmap XML report to discover ports and services." />} /> : null}

      {sub === 'DNS' ? (
        dns.length ? (
          <ul className="recent-list">
            {dns.map((d) => (
              <li key={d.id} className="recent-item mono">{d.value}</li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No DNS records" message="Nmap hostnames become DNS records on import." />
        )
      ) : null}
    </div>
  );
}

/* -------------------------------- Scans -------------------------------- */

function ScansTab({ assessment }: { assessment: Assessment }) {
  const { scans } = useAppStore();
  const rows = scans.filter((s) => s.assessmentId === assessment.id);

  const cols: Column<typeof rows[number]>[] = [
    { key: 'id', header: 'ID', render: (s) => <span className="mono">{s.id}</span>, nowrap: true },
    { key: 'tool', header: 'Tool', render: (s) => s.tool },
    { key: 'file', header: 'Source file', render: (s) => <span className="mono" title={s.sourceFile}>{s.sourceFile}</span>, lines: 2 },
    { key: 'importedAt', header: 'Imported at', render: (s) => <span className="mono">{s.importedAt}</span>, nowrap: true },
    {
      key: 'counts',
      header: 'Counts',
      render: (s) => (
        <span className="mono">
          {s.tool === 'OWASP ZAP'
            ? `${s.alertCount} alerts · ${s.findingCount} findings`
            : s.tool === 'Nuclei' || s.tool === 'SSLyze'
              ? `${s.issueCount ?? s.findingCount} results · ${s.findingCount} findings`
              : `${s.hostCount} hosts · ${s.openPortCount} open ports`}
        </span>
      ),
      lines: 2,
    },
  ];

  return (
    <div>
      <DataTable columns={cols} rows={rows} rowKey={(s) => s.id} empty={<EmptyState title="No scans" message="Import a ZAP, Nmap, or Nuclei report from the Scanners page." action={<Link className="btn btn-outlined" to="/app/scanners">Open Scanners</Link>} />} />
    </div>
  );
}

/* ------------------------------ Checklists ------------------------------ */

function ChecklistsTab({ assessment }: { assessment: Assessment }) {
  const { checklists, canMutate, createChecklist, updateChecklist, deleteChecklist, setChecklistItem } = useAppStore();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState<Checklist | null>(null);
  const [deleting, setDeleting] = useState<Checklist | null>(null);
  const [form, setForm] = useState({ name: '', items: '' });

  const scoped = checklists.filter((c) => c.assessmentId === assessment.id);

  function submit() {
    const labels = form.items.split(',').map((s) => s.trim()).filter(Boolean);
    if (renaming) {
      updateChecklist(renaming.id, form.name);
      setRenaming(null);
    } else if (createChecklist(assessment.id, form.name, labels)) {
      setOpen(false);
    }
    setForm({ name: '', items: '' });
  }

  if (scoped.length === 0) {
    return (
      <div>
        <EmptyState
          title="No checklists"
          message="Manual test checklists do not change the score."
          action={canMutate ? <button type="button" className="btn btn-primary" onClick={() => { setRenaming(null); setForm({ name: '', items: '' }); setOpen(true); }}>Add checklist</button> : null}
        />
        <ConfirmDialog open={open} title="Add checklist" message="Create a manual test checklist." confirmLabel="Add" onCancel={() => setOpen(false)} onConfirm={submit}>
          <div className="dialog-form">
            <label className="field"><span className="field-label">Name</span><input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} /></label>
            <label className="field"><span className="field-label">Items (comma-separated)</span><input value={form.items} placeholder="Password policy, MFA available…" onChange={(e) => setForm((p) => ({ ...p, items: e.target.value }))} /></label>
          </div>
        </ConfirmDialog>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="panel-head-row">
        <p className="muted">Checklists do not change the score.</p>
        {canMutate ? (
          <button type="button" className="btn btn-primary" onClick={() => { setRenaming(null); setForm({ name: '', items: '' }); setOpen(true); }}>
            Add checklist
          </button>
        ) : null}
      </div>
      {scoped.map((c) => {
        const done = c.items.filter((i) => i.status !== 'Not tested').length;
        return (
          <section className="panel" key={c.id} aria-labelledby={`cl-${c.id}`}>
            <div className="panel-head-row">
              <h2 id={`cl-${c.id}`} className="panel-title">{c.name}</h2>
              <span className="mono">{done} / {c.items.length} · {c.items.length ? Math.round((done / c.items.length) * 100) : 0}%</span>
              {canMutate ? (
                <span className="row-actions">
                  <button type="button" className="btn btn-outlined btn-sm" onClick={() => { setRenaming(c); setForm({ name: c.name, items: '' }); }}>Rename</button>
                  <button type="button" className="btn btn-outlined btn-sm" onClick={() => setDeleting(c)}>Delete</button>
                </span>
              ) : null}
            </div>
            <div className="progress-track" aria-hidden="true">
              <span className="progress-fill" style={{ width: `${c.items.length ? (done / c.items.length) * 100 : 0}%` }} />
            </div>
            <ul className="checklist">
              {c.items.map((item) => (
                <li key={item.id} className="checklist-item">
                  <span className="checklist-label">{item.label}</span>
                  <select aria-label={`${item.label} status`} value={item.status} disabled={!canMutate} onChange={(e) => setChecklistItem(c.id, item.id, e.target.value as ChecklistItemStatus)}>
                    {ITEM_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <input
                    aria-label={`${item.label} note`}
                    placeholder="Note…"
                    value={notes[`${c.id}:${item.id}`] ?? item.note}
                    disabled={!canMutate}
                    onChange={(e) => setNotes((p) => ({ ...p, [`${c.id}:${item.id}`]: e.target.value }))}
                    onBlur={(e) => setChecklistItem(c.id, item.id, item.status, e.target.value)}
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <ConfirmDialog open={open} title="Add checklist" message="Create a manual test checklist." confirmLabel="Add" onCancel={() => setOpen(false)} onConfirm={submit}>
        <div className="dialog-form">
          <label className="field"><span className="field-label">Name</span><input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Items (comma-separated)</span><input value={form.items} placeholder="Password policy, MFA available…" onChange={(e) => setForm((p) => ({ ...p, items: e.target.value }))} /></label>
        </div>
      </ConfirmDialog>

      <ConfirmDialog open={renaming !== null} title="Rename checklist" message="Update the checklist name." confirmLabel="Save" onCancel={() => setRenaming(null)} onConfirm={submit}>
        <div className="dialog-form">
          <label className="field"><span className="field-label">Name</span><input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} /></label>
        </div>
      </ConfirmDialog>

      <ConfirmDialog open={deleting !== null} title="Delete checklist?" message={deleting ? `Delete checklist "${deleting.name}"?` : ''} confirmLabel="Delete" danger onCancel={() => setDeleting(null)} onConfirm={() => { if (deleting) deleteChecklist(deleting.id); setDeleting(null); }} />
    </div>
  );
}

/* ------------------------------- Findings ------------------------------- */

function FindingsTab({ assessment }: { assessment: Assessment }) {
  const { findings } = useAppStore();
  const rows = findings.filter((f) => f.assessmentId === assessment.id);

  const cols: Column<typeof rows[number]>[] = [
    { key: 'id', header: 'ID', render: (f) => <span className="mono">{f.id}</span>, nowrap: true },
    { key: 'title', header: 'Title', render: (f) => <span title={f.title}>{f.title}</span>, lines: 2 },
    { key: 'severity', header: 'Severity', render: (f) => <SeverityBadge severity={f.severity} /> },
    { key: 'status', header: 'Status', render: (f) => <StatusBadge status={f.status} /> },
    { key: 'source', header: 'Source', render: (f) => f.source },
  ];

  return (
    <div>
      <DataTable columns={cols} rows={rows} rowKey={(f) => f.id} empty={<EmptyState title="No findings" message="Import a scanner report or add a finding manually." action={<Link className="btn btn-outlined" to="/app/findings">Open Findings</Link>} />} />
    </div>
  );
}

/* -------------------------------- Reports ------------------------------- */

function ReportsTab(_props: { assessment: Assessment }) {
  return (
    <EmptyState
      title="Reports"
      message="Build, preview and print a report for this assessment from the Reports page."
      action={
        <Link className="btn btn-primary" to="/app/reports">
          Open Reports
        </Link>
      }
    />
  );
}
