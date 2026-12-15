import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { PageHeader } from '../components/PageHeader';
import { DataTable, type Column } from '../components/DataTable';
import { FilterBar, SearchInput } from '../components/FilterBar';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState, LoadingState, ErrorState } from '../components/EmptyState';
import { useAppStore } from '../../store/AppStore';
import { useSession } from '../../auth/SessionContext';
import { ApiError } from '../../lib/api';
import { setCollapsedPreference } from '../AppShell';
import { AiProviderSelect } from '../components/AiProviderSelect';
import type { ActivityEntry } from '../../types';

const DENSITY_KEY = 'gauge.table.density';
const COLLAPSED_KEY = 'gauge.sidebar.collapsed';

const TABS = ['Profile', 'Preferences', 'Activity log', 'Data'] as const;
type Tab = (typeof TABS)[number];

function readBool(key: string, fallback = false): boolean {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}

export function Settings() {
  const { loading, error, userName } = useAppStore();
  const [tab, setTab] = useState<Tab>('Profile');

  if (loading) {
    return (
      <div className="page">
        <PageHeader title="Settings" description="Profile, preferences, activity and data." />
        <LoadingState label="Loading settings…" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="page">
        <PageHeader title="Settings" description="Profile, preferences, activity and data." />
        <ErrorState message={error} />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader title="Settings" description="Profile, preferences, activity and data." />

      <div className="tabs" role="tablist" aria-label="Settings sections">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab ${tab === t ? 'is-active' : ''}`} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      <section className="panel" role="tabpanel" aria-label={tab}>
        {tab === 'Profile' ? <ProfileTab userName={userName} /> : null}
        {tab === 'Preferences' ? <PreferencesTab /> : null}
        {tab === 'Activity log' ? <ActivityTab /> : null}
        {tab === 'Data' ? <DataTab /> : null}
      </section>
    </div>
  );
}

function ProfileTab({ userName }: { userName: string }) {
  const { session, updateProfile, changePassword } = useSession();
  const workspace = session?.active_workspace;

  const [name, setName] = useState(session?.user.name ?? userName);
  const [profileMessage, setProfileMessage] = useState('');
  const [profileError, setProfileError] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');

  async function saveName() {
    setProfileMessage('');
    setProfileError('');

    try {
      await updateProfile(name.trim());
      setProfileMessage('Name updated.');
    } catch (err) {
      setProfileError(err instanceof ApiError ? err.message : 'Could not update the name.');
    }
  }

  async function savePassword() {
    setPasswordMessage('');
    setPasswordError('');

    try {
      await changePassword(currentPassword, newPassword, confirmation);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmation('');
      setPasswordMessage('Password changed. Other sessions were signed out.');
    } catch (err) {
      setPasswordError(err instanceof ApiError ? err.message : 'Could not change the password.');
    }
  }

  return (
    <div>
      <label className="field">
        <span className="field-label">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <button type="button" className="btn btn-primary" onClick={() => void saveName()}>
        Save name
      </button>
      {profileError ? (
        <p className="field-error" role="alert">
          {profileError}
        </p>
      ) : null}
      {profileMessage ? (
        <p className="muted" role="status">
          {profileMessage}
        </p>
      ) : null}

      <p className="muted mono">
        Role: {workspace?.role?.name ?? '—'} · Workspace: {workspace?.name ?? '—'}
      </p>

      <h2 className="panel-title" style={{ marginTop: '1.5rem' }}>
        Change password
      </h2>
      <label className="field">
        <span className="field-label">Current password</span>
        <input
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
        />
      </label>
      <label className="field">
        <span className="field-label">New password</span>
        <input
          type="password"
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />
      </label>
      <label className="field">
        <span className="field-label">Confirm new password</span>
        <input
          type="password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
        />
      </label>
      <button type="button" className="btn btn-outlined" onClick={() => void savePassword()}>
        Change password
      </button>
      {passwordError ? (
        <p className="field-error" role="alert">
          {passwordError}
        </p>
      ) : null}
      {passwordMessage ? (
        <p className="muted" role="status">
          {passwordMessage}
        </p>
      ) : null}
    </div>
  );
}

function PreferencesTab() {
  const [density, setDensity] = useState<'comfortable' | 'compact'>(() => {
    try {
      return window.localStorage.getItem(DENSITY_KEY) === 'compact' ? 'compact' : 'comfortable';
    } catch {
      return 'comfortable';
    }
  });
  const [collapsed, setCollapsed] = useState(() => readBool(COLLAPSED_KEY));

  useEffect(() => {
    try {
      window.localStorage.setItem(DENSITY_KEY, density);
    } catch {
      /* ignore */
    }
    document.documentElement.setAttribute('data-density', density);
  }, [density]);

  return (
    <div>
      <label className="field">
        <span className="field-label">Table density</span>
        <select value={density} onChange={(e) => setDensity(e.target.value as 'comfortable' | 'compact')}>
          <option value="comfortable">Comfortable</option>
          <option value="compact">Compact</option>
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={collapsed}
          onChange={(e) => {
            setCollapsed(e.target.checked);
            setCollapsedPreference(e.target.checked);
          }}
        />
        Sidebar collapsed
      </label>

      <h2 className="panel-title" style={{ marginTop: '1.5rem' }}>
        AI assessor
      </h2>
      <p className="muted">Choose which AI provider is used for analysis and remediation. Keys are set in the environment.</p>
      <AiProviderSelect label="Provider" />
    </div>
  );
}

function ActivityTab() {
  const { activity } = useAppStore();
  const [search, setSearch] = useState('');
  const [user, setUser] = useState('');
  const [action, setAction] = useState('');

  const users = Array.from(new Set(activity.map((a) => a.user)));
  const actions = Array.from(new Set(activity.map((a) => a.action)));

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activity.filter((a) => {
      if (user && a.user !== user) return false;
      if (action && a.action !== action) return false;
      if (q && !(`${a.user} ${a.action} ${a.object}`.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [activity, search, user, action]);

  const columns: Column<ActivityEntry>[] = [
    { key: 'time', header: 'Time', render: (a) => <span className="mono">{a.time}</span>, nowrap: true },
    { key: 'user', header: 'User', render: (a) => a.user },
    { key: 'action', header: 'Action', render: (a) => a.action, lines: 2 },
    { key: 'object', header: 'Object', render: (a) => <span className="mono" title={a.object}>{a.object}</span>, lines: 2 },
  ];

  return (
    <div>
      <FilterBar>
        <SearchInput value={search} onChange={setSearch} label="Search" placeholder="Search…" />
        <label className="filter-select">
          <span className="sr-only">User</span>
          <select value={user} onChange={(e) => setUser(e.target.value)}>
            <option value="">User: all</option>
            {users.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <label className="filter-select">
          <span className="sr-only">Action</span>
          <select value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">Action: all</option>
            {actions.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
      </FilterBar>
      <DataTable columns={columns} rows={rows} rowKey={(a) => a.id} empty={<EmptyState title="No activity" message="Workspace actions are recorded on the server." />} />
    </div>
  );
}

function DataTab() {
  const { exportWorkspace, importWorkspace, clearAllData, toast } = useAppStore();
  const { hasPermission } = useSession();
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState<'export' | 'import' | 'clear' | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const canExport = hasPermission('data.export');
  const canImport = hasPermission('data.import');
  const canPurge = hasPermission('data.purge');

  async function handleExport() {
    if (!canExport || busy) return;
    setBusy('export');
    try {
      const json = await exportWorkspace();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'gauge-workspace.json';
      a.click();
      URL.revokeObjectURL(url);
      toast('Workspace exported.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setBusy(null);
    }
  }

  async function handleImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !canImport || busy) {
      e.target.value = '';
      return;
    }
    setBusy('import');
    try {
      const text = await file.text();
      await importWorkspace(text);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Import failed.', 'error');
    } finally {
      e.target.value = '';
      setBusy(null);
    }
  }

  async function handleClear() {
    if (!canPurge || busy) return;
    setBusy('clear');
    try {
      const cleared = await clearAllData();
      if (cleared) setConfirmClear(false);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <h2 className="panel-title">Export</h2>
      <p className="muted">Download the current workspace data from the server as a JSON backup.</p>
      <button type="button" className="btn btn-outlined" onClick={() => void handleExport()} disabled={!canExport || busy !== null}>
        {busy === 'export' ? 'Exporting…' : 'Export workspace'}
      </button>
      {!canExport ? <p className="muted hint">Your role cannot export workspace data.</p> : null}

      <h2 className="panel-title" style={{ marginTop: '1.5rem' }}>Import</h2>
      <p className="muted">Restore a workspace backup from a JSON file. The imported file replaces the current server data.</p>
      <button
        type="button"
        className="btn btn-outlined"
        onClick={() => importRef.current?.click()}
        disabled={!canImport || busy !== null}
      >
        {busy === 'import' ? 'Importing…' : 'Import workspace'}
      </button>
      <input
        ref={importRef}
        type="file"
        accept=".json,application/json"
        className="sr-only"
        onChange={handleImport}
        disabled={!canImport || busy !== null}
      />
      {!canImport ? <p className="muted hint">Your role cannot import workspace data.</p> : null}

      <h2 className="panel-title" style={{ marginTop: '1.5rem' }}>Danger zone</h2>
      <p className="muted">Delete assessment data saved in this workspace. The activity log is kept on the server.</p>
      <button
        type="button"
        className="btn btn-danger"
        onClick={() => setConfirmClear(true)}
        disabled={!canPurge || busy !== null}
      >
        Clear all data
      </button>
      {!canPurge ? <p className="muted hint">Your role cannot clear all workspace data.</p> : null}

      <ConfirmDialog
        open={confirmClear}
        title="Clear all data?"
        message="This removes every assessment, target, scan, finding, checklist and score snapshot from the server. Activity history is retained. Use Undo from the confirmation toast if you clear by mistake."
        confirmLabel={busy === 'clear' ? 'Clearing…' : 'Clear all data'}
        danger
        confirmDisabled={busy === 'clear'}
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => void handleClear()}
      />
    </div>
  );
}
