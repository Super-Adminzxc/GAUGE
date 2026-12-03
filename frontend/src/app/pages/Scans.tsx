import { useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { DataTable, type Column } from '../components/DataTable';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { useAppStore } from '../../store/AppStore';
import { scans as seedScans, targets, assessments, type Scan, type ScanTool } from '../../data/sample';

const TOOLS: ScanTool[] = ['OWASP ZAP', 'Nmap'];
const PROFILES = ['baseline', 'full', 'service scan', 'quick'];

export function Scans() {
  const { canMutate, toast } = useAppStore();
  const [list, setList] = useState<Scan[]>(seedScans);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialog, setDialog] = useState(false);
  const [form, setForm] = useState({ assessment: assessments[0]?.name ?? '', target: targets[0]?.id ?? '', tool: TOOLS[0] as ScanTool, profile: PROFILES[0] });
  const [running, setRunning] = useState(false);

  const selected = list.find((s) => s.id === selectedId) ?? null;
  const selectedTarget = targets.find((t) => t.id === form.target);

  // Disabled unless the target has valid authorization (sample: authorization ref + valid window).
  const today = '2026-12-04';
  const targetAuthorized = !!(
    selectedTarget &&
    selectedTarget.authorizationReference.trim() &&
    (!selectedTarget.validUntil || selectedTarget.validUntil >= today) &&
    (!selectedTarget.validFrom || selectedTarget.validFrom <= today)
  );

  const columns: Column<Scan>[] = [
    { key: 'id', header: 'ID', render: (s) => <span className="mono">{s.id}</span> },
    { key: 'tool', header: 'Tool', render: (s) => s.tool },
    { key: 'target', header: 'Target', render: (s) => s.target },
    { key: 'status', header: 'Status', render: (s) => <span className={`chip ${s.status === 'completed' ? 'status-confirmed' : s.status === 'failed' ? 'sev-critical' : 'status-pending'}`}>{s.status}</span> },
    { key: 'duration', header: 'Duration', render: (s) => <span className="mono">{s.duration}</span> },
    { key: 'alerts', header: 'Alerts', render: (s) => <span className="mono">{s.alerts}</span> },
  ];

  function startScan() {
    if (!canMutate || !targetAuthorized || running) return;
    // Block duplicate submissions.
    setRunning(true);
    const id = `S-${String(list.length + 1).padStart(3, '0')}`;
    const targetName = selectedTarget?.name ?? 'RM Woodworks';
    const newScan: Scan = { id, assessment: form.assessment, target: targetName, tool: form.tool, profile: form.profile, status: 'running', duration: '—', alerts: 0 };
    setList((p) => [newScan, ...p]);
    toast('Scan started (simulated).');
    setDialog(false);

    // Simulated progress → completed. No real scanning.
    window.setTimeout(() => {
      setList((p) => p.map((s) => (s.id === id ? { ...s, status: 'completed', duration: 'simulated', alerts: 0 } : s)));
      toast('Scan completed (simulated).');
      setRunning(false);
    }, 1500);
  }

  return (
    <div className="page">
      <PageHeader
        title="Scans"
        description="Scan history with simulated progress. No real scanning. sample data"
        action={
          canMutate ? (
            <button type="button" className="btn btn-primary" disabled={running} onClick={() => setDialog(true)}>
              New scan
            </button>
          ) : null
        }
      />

      <DataTable columns={columns} rows={list} rowKey={(s) => s.id} onRowClick={(s) => setSelectedId(s.id)} empty={<EmptyState title="No scans" />} />

      {/* Detail: metadata + alerts table + expandable raw output */}
      {selected ? (
        <section className="panel" aria-labelledby="scan-detail-title">
          <h2 id="scan-detail-title" className="panel-title">Scan {selected.id}</h2>
          <dl className="side-list">
            <div><dt>Tool</dt><dd>{selected.tool}</dd></div>
            <div><dt>Target</dt><dd>{selected.target}</dd></div>
            <div><dt>Assessment</dt><dd>{selected.assessment}</dd></div>
            <div><dt>Status</dt><dd>{selected.status}</dd></div>
            <div><dt>Duration</dt><dd className="mono">{selected.duration}</dd></div>
            <div><dt>Alerts</dt><dd className="mono">{selected.alerts}</dd></div>
          </dl>
          <h3 className="block-label">Alerts</h3>
          {selected.alerts > 0 ? (
            <p className="muted">{selected.alerts} alerts (sample data).</p>
          ) : (
            <EmptyState title="No alerts" />
          )}
          <details className="table-view">
            <summary>Raw output</summary>
            <pre className="evidence-block">{`# simulated ${selected.tool} output for ${selected.target}\n# no real scanning performed`}</pre>
          </details>
        </section>
      ) : null}

      <ConfirmDialog
        open={dialog}
        title="New scan"
        message={
          targetAuthorized
            ? 'Start a simulated scan. Confirm to proceed.'
            : 'Disabled: the selected target has no valid authorization.'
        }
        confirmLabel="Start scan"
        confirmDisabled={!targetAuthorized || running}
        onCancel={() => setDialog(false)}
        onConfirm={startScan}
      >
        <div className="dialog-form">
          <label className="field"><span className="field-label">Assessment</span>
            <select value={form.assessment} onChange={(e) => setForm((p) => ({ ...p, assessment: e.target.value }))}>
              {assessments.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
            </select>
          </label>
          <label className="field"><span className="field-label">Target</span>
            <select value={form.target} onChange={(e) => setForm((p) => ({ ...p, target: e.target.value }))}>
              {targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="field"><span className="field-label">Tool</span>
            <select value={form.tool} onChange={(e) => setForm((p) => ({ ...p, tool: e.target.value as ScanTool }))}>
              {TOOLS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="field"><span className="field-label">Profile</span>
            <select value={form.profile} onChange={(e) => setForm((p) => ({ ...p, profile: e.target.value }))}>
              {PROFILES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          {!targetAuthorized ? <p className="field-error" role="alert">Target has no valid authorization.</p> : null}
        </div>
      </ConfirmDialog>
    </div>
  );
}
