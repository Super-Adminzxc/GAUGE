import { useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { DataTable, type Column } from '../components/DataTable';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useAppStore } from '../../store/AppStore';
import { users as seedUsers, type AppUser, type Role } from '../../data/sample';

const ROLES: Role[] = ['Admin', 'Assessor', 'Viewer'];

const ROLE_CAN: Record<Role, string> = {
  Admin: 'Everything, including users and tools',
  Assessor: 'Run scans, verify findings, create reports',
  Viewer: 'Read only',
};

export function Users() {
  const { role, canMutate, toast } = useAppStore();
  const [list, setList] = useState<AppUser[]>(seedUsers);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState<AppUser | null>(null);
  const [form, setForm] = useState({ name: '', email: '', role: 'Viewer' as Role });

  const isAdmin = role === 'Admin';

  const columns: Column<AppUser>[] = [
    { key: 'name', header: 'Name', render: (u) => u.name },
    { key: 'email', header: 'Email', render: (u) => <span className="mono">{u.email}</span> },
    { key: 'role', header: 'Role', render: (u) => <span className="chip">{u.role}</span> },
    { key: 'status', header: 'Status', render: (u) => u.status },
    {
      key: 'actions',
      header: 'Actions',
      render: (u) => (
        <button type="button" className="btn btn-outlined btn-sm" disabled={!isAdmin} onClick={() => { setEditOpen(u); setForm({ name: u.name, email: u.email, role: u.role }); }}>
          Edit
        </button>
      ),
    },
  ];

  function invite() {
    if (!form.name.trim() || !form.email.trim()) return;
    const next: AppUser = { id: `U-${list.length + 1}`, name: form.name.trim(), email: form.email.trim(), role: form.role, status: 'Active' };
    setList((p) => [...p, next]);
    setInviteOpen(false);
    setForm({ name: '', email: '', role: 'Viewer' });
    toast('Invitation sent (simulated).');
  }

  function saveEdit() {
    if (!editOpen) return;
    setList((p) => p.map((u) => (u.id === editOpen.id ? { ...u, ...form } : u)));
    setEditOpen(null);
    toast('User updated (simulated).');
  }

  return (
    <div className="page">
      <PageHeader
        title="Users"
        description="Users, roles and simulated invitations. sample data"
        action={isAdmin ? <button type="button" className="btn btn-primary" onClick={() => setInviteOpen(true)}>Invite</button> : null}
      />

      {!canMutate ? <p className="muted">Viewer role cannot change data.</p> : null}

      <DataTable columns={columns} rows={list} rowKey={(u) => u.id} />

      {/* Roles reference */}
      <section className="panel">
        <h2 className="panel-title">Roles</h2>
        <dl className="side-list">
          {ROLES.map((r) => <div key={r}><dt>{r}</dt><dd>{ROLE_CAN[r]}</dd></div>)}
        </dl>
        <p className="muted mono">Demo role switcher is in the user menu (top bar). Actions you can't perform are hidden or disabled.</p>
      </section>

      <ConfirmDialog open={inviteOpen} title="Invite user" message="Send a simulated invitation." confirmLabel="Invite" onCancel={() => setInviteOpen(false)} onConfirm={invite}>
        <div className="dialog-form">
          <label className="field"><span className="field-label">Name</span><input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Email</span><input type="email" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Role</span>
            <select value={form.role} onChange={(e) => setForm((p) => ({ ...p, role: e.target.value as Role }))}>
              {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
        </div>
      </ConfirmDialog>

      <ConfirmDialog open={editOpen !== null} title="Edit user" message="Simulated edit." confirmLabel="Save" onCancel={() => setEditOpen(null)} onConfirm={saveEdit}>
        <div className="dialog-form">
          <label className="field"><span className="field-label">Name</span><input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Email</span><input type="email" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} /></label>
          <label className="field"><span className="field-label">Role</span>
            <select value={form.role} onChange={(e) => setForm((p) => ({ ...p, role: e.target.value as Role }))}>
              {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
        </div>
      </ConfirmDialog>
    </div>
  );
}
