import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { DataTable, type Column } from '../components/DataTable';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useAppStore } from '../../store/AppStore';
import { assessments, targets, type Assessment, type AssessmentStatus } from '../../data/sample';

const STATUS_CLASS: Record<AssessmentStatus, string> = {
  Draft: 'status-rejected',
  Queued: 'status-pending',
  Running: 'status-pending',
  Completed: 'status-confirmed',
  Failed: 'sev-critical',
};

export function Assessments() {
  const { canMutate, toast } = useAppStore();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', target: targets[0]?.name ?? '', dates: '', assessor: '' });
  const [list, setList] = useState<Assessment[]>(assessments);
  const [error, setError] = useState('');

  const columns: Column<Assessment>[] = [
    { key: 'name', header: 'Name', render: (a) => <Link to={`/app/assessments/${a.id}`}>{a.name}</Link> },
    { key: 'target', header: 'Target', render: (a) => a.target },
    { key: 'status', header: 'Status', render: (a) => <span className={`chip ${STATUS_CLASS[a.status]}`}>{a.status}</span> },
    { key: 'findings', header: 'Findings', render: (a) => <span className="mono">{a.findings}</span> },
    { key: 'created', header: 'Created', render: (a) => <span className="mono">{a.created}</span> },
    { key: 'updated', header: 'Updated', render: (a) => <span className="mono">{a.updated}</span> },
  ];

  function create() {
    if (!form.name.trim() || !form.target.trim() || !form.assessor.trim()) {
      setError('Name, target and assessor are required.');
      return;
    }
    const id = `A-${String(list.length + 1).padStart(3, '0')}`;
    const today = '2026-12-04';
    const next: Assessment = { id, name: form.name.trim(), target: form.target.trim(), status: 'Draft', findings: 0, created: today, updated: today, assessor: form.assessor.trim(), dates: form.dates };
    setList((p) => [...p, next]);
    setOpen(false);
    setForm({ name: '', target: targets[0]?.name ?? '', dates: '', assessor: '' });
    setError('');
    toast('Assessment created.');
    navigate(`/app/assessments/${id}`);
  }

  return (
    <div className="page">
      <PageHeader
        title="Assessments"
        description="All assessments. sample data"
        action={
          canMutate ? (
            <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
              New assessment
            </button>
          ) : null
        }
      />

      <DataTable columns={columns} rows={list} rowKey={(a) => a.id} onRowClick={(a) => navigate(`/app/assessments/${a.id}`)} />

      <ConfirmDialog open={open} title="New assessment" message="Create a draft assessment." confirmLabel="Create" onCancel={() => setOpen(false)} onConfirm={create}>
        <div className="dialog-form">
          <label className="field">
            <span className="field-label">Name</span>
            <input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
          </label>
          <label className="field">
            <span className="field-label">Target</span>
            <input list="target-options" value={form.target} onChange={(e) => setForm((p) => ({ ...p, target: e.target.value }))} />
            <datalist id="target-options">
              {targets.map((t) => (
                <option key={t.id} value={t.name} />
              ))}
            </datalist>
          </label>
          <label className="field">
            <span className="field-label">Dates</span>
            <input value={form.dates} placeholder="e.g. 2026-12-01 → 2026-12-10" onChange={(e) => setForm((p) => ({ ...p, dates: e.target.value }))} />
          </label>
          <label className="field">
            <span className="field-label">Assessor</span>
            <input value={form.assessor} onChange={(e) => setForm((p) => ({ ...p, assessor: e.target.value }))} />
          </label>
          {error ? <p className="field-error" role="alert">{error}</p> : null}
        </div>
      </ConfirmDialog>
    </div>
  );
}
