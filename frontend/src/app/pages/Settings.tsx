import { useEffect, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useAppStore } from '../../store/AppStore';
import { setCompactPreference } from '../AppShell';

const DENSITY_KEY = 'gauge.table.density';
const COMPACT_KEY = 'gauge.sidebar.compact';

function readBool(key: string, fallback = false): boolean {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}
function readDensity(): 'comfortable' | 'compact' {
  try { return window.localStorage.getItem(DENSITY_KEY) === 'compact' ? 'compact' : 'comfortable'; } catch { return 'comfortable'; }
}

export function Settings() {
  const { userName, role, resetSampleData, canMutate } = useAppStore();
  const [name, setName] = useState(userName);
  const [password, setPassword] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [compactMenu, setCompactMenu] = useState(() => readBool(COMPACT_KEY));
  const [density, setDensity] = useState<'comfortable' | 'compact'>(readDensity);

  // Apply table density app-wide + remember it.
  useEffect(() => {
    try { window.localStorage.setItem(DENSITY_KEY, density); } catch { /* ignore */ }
    document.documentElement.setAttribute('data-density', density);
  }, [density]);

  return (
    <div className="page">
      <PageHeader title="Settings" description="Profile, password form (simulated), preferences and reset sample data. sample data" />

      <div className="two-col">
        {/* Profile */}
        <section className="panel" aria-labelledby="profile-title">
          <h2 id="profile-title" className="panel-title">Profile</h2>
          <label className="field"><span className="field-label">Name</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
          <p className="muted mono">Role: {role}</p>
        </section>

        {/* Simulated password form */}
        <section className="panel" aria-labelledby="password-title">
          <h2 id="password-title" className="panel-title">Password</h2>
          <label className="field"><span className="field-label">New password</span><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <button type="button" className="btn btn-outlined" onClick={() => setPassword('')}>Update password (simulated)</button>
          <p className="muted mono">No real authentication in this prototype.</p>
        </section>
      </div>

      {/* Preferences */}
      <section className="panel" aria-labelledby="prefs-title">
        <h2 id="prefs-title" className="panel-title">Preferences</h2>
        <label className="check">
          <input
            type="checkbox"
            checked={compactMenu}
            onChange={(e) => { setCompactMenu(e.target.checked); setCompactPreference(e.target.checked); }}
          />
          Compact menu
        </label>
        <label className="field"><span className="field-label">Table density</span>
          <select
            value={density}
            onChange={(e) => setDensity(e.target.value as 'comfortable' | 'compact')}
          >
            <option value="comfortable">Comfortable</option>
            <option value="compact">Compact</option>
          </select>
        </label>
      </section>

      {/* Reset sample data */}
      <section className="panel" aria-labelledby="reset-title">
        <h2 id="reset-title" className="panel-title">Sample data</h2>
        <p className="muted">Reset all changes in this session back to the original sample data.</p>
        <button type="button" className="btn btn-danger" disabled={!canMutate} onClick={() => setConfirmReset(true)}>Reset sample data</button>
      </section>

      <ConfirmDialog
        open={confirmReset}
        title="Reset sample data?"
        message="This clears all changes in this session. This cannot be undone."
        confirmLabel="Reset"
        danger
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => { resetSampleData(); setConfirmReset(false); }}
      />
    </div>
  );
}
