import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { DataTable, type Column } from '../components/DataTable';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState, LoadingState, ErrorState } from '../components/EmptyState';
import { useAppStore } from '../../store/AppStore';
import type { Assessment, AssessmentStatus } from '../../types';

const STATUS_CLASS: Record<AssessmentStatus, string> = {
  Draft: 'status-rejected',
  Queued: 'status-pending',
  Running: 'status-pending',
  Completed: 'status-confirmed',
  Failed: 'sev-critical',
};

export function Assessments() {
  const { loading, error, assessments, targets, findings, canMutate, createAssessment, updateAssessment, deleteAssessment } = useAppStore();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Assessment | null>(null);
  const [deleting, setDeleting] = useState<Assessment | null>(null);
  const [form, setForm] = useState({ name: '', assessor: '', dates: '' });
  const [formError, setFormError] = useState('');

  if (loading) {
    return (
      <div className="page">
        <PageHeader title="Assessments" description="All assessments and their status." />
        <LoadingState label="Loading assessments…" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="page">
        <PageHeader title="Assessments" description="All assessments and their status." />
        <ErrorState message={error} />
      </div>
    );
  }

  const targetName = (a: Assessment) => targets.find((t) => t.id === a.targetId)?.name ?? '—';
  const findingCount = (a: Assessment) => findings.filter((f) => f.assessmentId === a.id).length;

  const columns: Column<Assessment>[] = [
    { key: 'name', header: 'Name', render: (a) => <Link to={`/app/assessments/${a.id}`} title={a.name}>{a.name}</Link>, lines: 2 },
    { key: 'target', header: 'Target', render: (a) => targetName(a), lines: 2 },
    { key: 'status', header: 'Status', render: (a) => <span className={`chip ${STATUS_CLASS[a.status]}`}>{a.status}</span> },
    { key: 'findings', header: 'Findings', render: (a) => <span className="mono">{findingCount(a)}</span>, nowrap: true },
    { key: 'created', header: 'Created', render: (a) => <span className="mono">{a.created}</span>, nowrap: true },
    { key: 'updated', header: 'Updated', render: (a) => <span className="mono">{a.updated}</span>, nowrap: true },
    {
      key: 'actions',
      header: 'Actions',
      render: (a) =>
        canMutate ? (
          <span className="row-actions">
            <button type="button" className="btn btn-outlined btn-sm" onClick={() => { setEditing(a); setForm({ name: a.name, assessor: a.assessor, dates: a.dates ?? '' }); }}>
              Edit
            </button>
            <button type="button" className="btn btn-outlined btn-sm" onClick={() => setDeleting(a)}>
              Delete
            </button>
          </span>
        ) : null,
    },
  ];

  function submit() {
    if (editing) {
      if (!updateAssessment(editing.id, { name: form.name, assessor: form.assessor, dates: form.dates })) {
        setFormError('Name cannot be empty.');
        return;
      }
      setEditing(null);
    } else {
      const created = createAssessment({ name: form.name, assessor: form.assessor, dates: form.dates });
      if (!created) {
        setFormError('Name and assessor are required.');
        return;
      }
      setOpen(false);
      navigate(`/app/assessments/${created.id}`);
    }
    setForm({ name: '', assessor: '', dates: '' });
    setFormError('');
  }

  return (
    <div className="page">
      <PageHeader
        title="Assessments"
        description="Create, edit and delete assessments. Scope lives inside each assessment."
        action={
          canMutate ? (
            <button type="button" className="btn btn-primary" onClick={() => { setEditing(null); setForm({ name: '', assessor: '', dates: '' }); setFormError(''); setOpen(true); }}>
              New assessment
            </button>
          ) : null
        }
      />

      <DataTable
        columns={columns}
        rows={assessments}
        rowKey={(a) => a.id}
        onRowClick={(a) => navigate(`/app/assessments/${a.id}`)}
        empty={
          <EmptyState
            title="No assessments yet"
            message="An assessment groups a target, scope, scans, findings and reports."
            action={canMutate ? <button type="button" className="btn btn-primary" onClick={() => { setEditing(null); setForm({ name: '', assessor: '', dates: '' }); setOpen(true); }}>Create your first assessment</button> : null}
          />
        }
      />

      <ConfirmDialog
        open={open}
        title="New assessment"
        message="Create a draft assessment. Add scope, scans and findings from its detail page."
        confirmLabel="Create"
        onCancel={() => setOpen(false)}
        onConfirm={submit}
      >
        <div className="dialog-form">
          <label className="field">
            <span className="field-label">Name</span>
            <input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Web application review" />
          </label>
          <label className="field">
            <span className="field-label">Assessor</span>
            <input value={form.assessor} onChange={(e) => setForm((p) => ({ ...p, assessor: e.target.value }))} />
          </label>
          <label className="field">
            <span className="field-label">Dates (optional)</span>
            <input value={form.dates} placeholder="e.g. 2026-12-01 → 2026-12-10" onChange={(e) => setForm((p) => ({ ...p, dates: e.target.value }))} />
          </label>
          {formError ? <p className="field-error" role="alert">{formError}</p> : null}
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={editing !== null}
        title="Edit assessment"
        message="Update the assessment details."
        confirmLabel="Save"
        onCancel={() => setEditing(null)}
        onConfirm={submit}
      >
        <div className="dialog-form">
          <label className="field">
            <span className="field-label">Name</span>
            <input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
          </label>
          <label className="field">
            <span className="field-label">Assessor</span>
            <input value={form.assessor} onChange={(e) => setForm((p) => ({ ...p, assessor: e.target.value }))} />
          </label>
          <label className="field">
            <span className="field-label">Dates</span>
            <input value={form.dates} onChange={(e) => setForm((p) => ({ ...p, dates: e.target.value }))} />
          </label>
          {formError ? <p className="field-error" role="alert">{formError}</p> : null}
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete assessment?"
        message={deleting ? `Delete "${deleting.name}" and all of its targets, scans, recon and findings? This cannot be undone.` : ''}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) deleteAssessment(deleting.id);
          setDeleting(null);
        }}
      />
    </div>
  );
}
