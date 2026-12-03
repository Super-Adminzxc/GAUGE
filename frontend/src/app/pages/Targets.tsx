import { useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { DataTable, type Column } from '../components/DataTable';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useAppStore } from '../../store/AppStore';
import { targets as seedTargets, type Target } from '../../data/sample';

const EMPTY = { name: '', url: '', domain: '', authorizedIps: '', ports: '', includedEndpoints: '', exclusions: '', authorizationReference: '', validFrom: '', validUntil: '' };

export function Targets() {
  const { canMutate, toast } = useAppStore();
  const [list, setList] = useState<Target[]>(seedTargets);
  const [selectedId, setSelectedId] = useState<string | null>(seedTargets[0]?.id ?? null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');

  const selected = list.find((t) => t.id === selectedId) ?? null;

  const columns: Column<Target>[] = [
    { key: 'name', header: 'Target', render: (t) => t.name },
    { key: 'domain', header: 'Domain', render: (t) => <span className="mono">{t.domain}</span> },
    { key: 'ip', header: 'Authorized IPs', render: (t) => <span className="mono">{t.authorizedIps.join(', ')}</span> },
    { key: 'valid', header: 'Valid', render: (t) => <span className="mono">{t.validFrom} → {t.validUntil}</span> },
  ];

  function register() {
    // Validation: required fields + authorization reference + validity window.
    if (!form.name.trim() || !form.url.trim() || !form.domain.trim() || !form.authorizedIps.trim() || !form.authorizationReference.trim()) {
      setError('Name, URL, domain, authorized IPs and authorization reference are required.');
      return;
    }
    const id = `T-${String(list.length + 1).padStart(3, '0')}`;
    const next: Target = {
      id,
      name: form.name.trim(),
      url: form.url.trim(),
      domain: form.domain.trim(),
      authorizedIps: form.authorizedIps.split(',').map((s) => s.trim()).filter(Boolean),
      ports: form.ports.trim(),
      includedEndpoints: form.includedEndpoints.split(',').map((s) => s.trim()).filter(Boolean),
      exclusions: form.exclusions.split(',').map((s) => s.trim()).filter(Boolean),
      authorizationReference: form.authorizationReference.trim(),
      validFrom: form.validFrom.trim(),
      validUntil: form.validUntil.trim(),
    };
    setList((p) => [...p, next]);
    setSelectedId(id);
    setOpen(false);
    setForm(EMPTY);
    setError('');
    toast('Target registered.');
  }

  return (
    <div className="page">
      <PageHeader
        title="Targets & Scope"
        description="Authorized targets and scope. Placeholder addresses only. sample data"
        action={
          canMutate ? (
            <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
              Register target
            </button>
          ) : null
        }
      />

      <div className="two-col">
        <section className="panel">
          <h2 className="panel-title">Targets</h2>
          <DataTable columns={columns} rows={list} rowKey={(t) => t.id} onRowClick={(t) => setSelectedId(t.id)} />
        </section>

        {selected ? (
          <section className="panel" aria-labelledby="target-detail-title">
            <h2 id="target-detail-title" className="panel-title">{selected.name}</h2>
            <dl className="side-list">
              <div><dt>URL</dt><dd className="mono">{selected.url}</dd></div>
              <div><dt>Domain</dt><dd className="mono">{selected.domain}</dd></div>
              <div><dt>Authorized IPs</dt><dd className="mono">{selected.authorizedIps.join(', ') || '—'}</dd></div>
              <div><dt>Ports</dt><dd className="mono">{selected.ports || '—'}</dd></div>
              <div><dt>Included endpoints</dt><dd className="mono">{selected.includedEndpoints.join(', ') || '—'}</dd></div>
              <div><dt>Exclusions</dt><dd className="mono">{selected.exclusions.join(', ') || '—'}</dd></div>
              <div><dt>Authorization reference</dt><dd className="mono">{selected.authorizationReference}</dd></div>
              <div><dt>Valid from</dt><dd className="mono">{selected.validFrom || '—'}</dd></div>
              <div><dt>Valid until</dt><dd className="mono">{selected.validUntil || '—'}</dd></div>
            </dl>
          </section>
        ) : null}
      </div>

      <ConfirmDialog open={open} title="Register target" message="Register an authorized target. Use placeholder addresses only." confirmLabel="Register" onCancel={() => setOpen(false)} onConfirm={register}>
        <div className="dialog-form">
          <label className="field"><span className="field-label">Name</span><input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} /></label>
          <label className="field"><span className="field-label">URL</span><input value={form.url} placeholder="https://example.com" onChange={(e) => setForm((p) => ({ ...p, url: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Domain</span><input value={form.domain} placeholder="example.com" onChange={(e) => setForm((p) => ({ ...p, domain: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Authorized IPs (comma)</span><input value={form.authorizedIps} placeholder="192.0.2.10" onChange={(e) => setForm((p) => ({ ...p, authorizedIps: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Ports</span><input value={form.ports} placeholder="80, 443" onChange={(e) => setForm((p) => ({ ...p, ports: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Included endpoints (comma)</span><input value={form.includedEndpoints} onChange={(e) => setForm((p) => ({ ...p, includedEndpoints: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Exclusions (comma)</span><input value={form.exclusions} onChange={(e) => setForm((p) => ({ ...p, exclusions: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Authorization reference</span><input value={form.authorizationReference} onChange={(e) => setForm((p) => ({ ...p, authorizationReference: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Valid from</span><input type="date" value={form.validFrom} onChange={(e) => setForm((p) => ({ ...p, validFrom: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Valid until</span><input type="date" value={form.validUntil} onChange={(e) => setForm((p) => ({ ...p, validUntil: e.target.value }))} /></label>
          {error ? <p className="field-error" role="alert">{error}</p> : null}
        </div>
      </ConfirmDialog>
    </div>
  );
}
