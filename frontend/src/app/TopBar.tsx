import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, CircleUser, LogOut, Menu, PanelLeft, Search } from 'lucide-react';
import { useAppStore } from '../store/AppStore';
import { useSession } from '../auth/SessionContext';
import { routeMeta } from './routeMeta';
import { assessments, targets, type Role } from '../data/sample';

const ROLES: Role[] = ['Admin', 'Assessor', 'Viewer'];

interface TopBarProps {
  onToggleSidebar: () => void;
  onToggleMobile: () => void;
}

export function TopBar({ onToggleSidebar, onToggleMobile }: TopBarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { findings, pendingCount, userName, role, setRole } = useAppStore();
  const { signOut } = useSession();
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const meta = routeMeta(location.pathname);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out: { kind: string; label: string; to: string }[] = [];
    for (const a of assessments) if (a.name.toLowerCase().includes(q)) out.push({ kind: 'Assessment', label: a.name, to: `/app/assessments/${a.id}` });
    for (const f of findings) if (f.title.toLowerCase().includes(q) || f.id.toLowerCase().includes(q)) out.push({ kind: 'Finding', label: `${f.id} ${f.title}`, to: `/app/findings` });
    for (const t of targets) if (t.name.toLowerCase().includes(q) || t.domain.toLowerCase().includes(q)) out.push({ kind: 'Target', label: t.name, to: `/app/targets` });
    return out.slice(0, 8);
  }, [query, findings]);

  function go(to: string) {
    setQuery('');
    navigate(to);
  }

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button type="button" className="icon-btn mobile-only" aria-label="Open navigation" onClick={onToggleMobile}>
          <Menu size={20} aria-hidden="true" />
        </button>
        <button type="button" className="icon-btn" aria-label="Toggle sidebar" onClick={onToggleSidebar}>
          <PanelLeft size={18} aria-hidden="true" />
        </button>
        <span className="breadcrumb mono" aria-label="Breadcrumb">
          {meta.breadcrumb}
        </span>
      </div>

      <div className="topbar-right">
        {/* Search: assessments, findings, targets */}
        <div className="topbar-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search assessments, findings, targets"
            aria-label="Search assessments, findings, targets"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {results.length > 0 ? (
            <ul className="search-results" role="listbox">
              {results.map((r) => (
                <li key={r.kind + r.to + r.label}>
                  <button type="button" onClick={() => go(r.to)}>
                    <span className="search-kind mono">{r.kind}</span> {r.label}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {/* Notifications */}
        <div className="menu-wrap">
          <button type="button" className="icon-btn" aria-label="Notifications" aria-expanded={notifOpen} onClick={() => setNotifOpen((v) => !v)}>
            <Bell size={18} aria-hidden="true" />
            {pendingCount > 0 ? <span className="notif-dot" aria-hidden="true" /> : null}
          </button>
          {notifOpen ? (
            <div className="dropdown" role="menu">
              <p className="dropdown-title">Notifications</p>
              {pendingCount > 0 ? (
                <button type="button" role="menuitem" onClick={() => { setNotifOpen(false); navigate('/app/verification'); }}>
                  {pendingCount} finding{pendingCount === 1 ? '' : 's'} pending verification
                </button>
              ) : (
                <p className="dropdown-empty">No pending verification.</p>
              )}
            </div>
          ) : null}
        </div>

        {/* User menu */}
        <div className="menu-wrap">
          <button type="button" className="user-menu-btn" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
            <CircleUser size={18} aria-hidden="true" />
            <span className="user-menu-name">{userName}</span>
            <span className="user-role mono">{role}</span>
          </button>
          {menuOpen ? (
            <div className="dropdown" role="menu">
              <p className="dropdown-title">User menu</p>
              <div className="dropdown-role">
                <label htmlFor="role-switch">Demo role</label>
                <select id="role-switch" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => { setMenuOpen(false); navigate('/', { replace: true }); signOut(); }}
              >
                <LogOut size={16} aria-hidden="true" /> Sign out
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
