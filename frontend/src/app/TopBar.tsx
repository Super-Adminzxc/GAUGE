import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, CircleUser, LogOut, Menu, PanelLeft, Search } from 'lucide-react';
import { useAppStore } from '../store/AppStore';
import { useSession } from '../auth/SessionContext';
import { routeMeta } from './routeMeta';
import { ROLES, type Role } from '../types';

interface TopBarProps {
  onToggleSidebar: () => void;
  onToggleMobile: () => void;
}

export function TopBar({ onToggleSidebar, onToggleMobile }: TopBarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { findings, targets, scans, assessments, pendingCount, userName, role, setRole } = useAppStore();
  const { signOut } = useSession();

  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const notifRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  const meta = routeMeta(location.pathname);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out: { kind: string; label: string; to: string }[] = [];
    for (const a of assessments) if (a.name.toLowerCase().includes(q)) out.push({ kind: 'Assessment', label: a.name, to: `/app/assessments/${a.id}` });
    for (const f of findings) if (f.title.toLowerCase().includes(q) || f.id.toLowerCase().includes(q)) out.push({ kind: 'Finding', label: `${f.id} ${f.title}`, to: `/app/findings` });
    for (const t of targets) if (t.name.toLowerCase().includes(q) || t.domain.toLowerCase().includes(q)) out.push({ kind: 'Target', label: `${t.name} (${t.domain})`, to: `/app/assessments/${t.assessmentId}` });
    for (const s of scans) if (s.tool.toLowerCase().includes(q) || s.targetName.toLowerCase().includes(q) || s.sourceFile.toLowerCase().includes(q)) out.push({ kind: 'Scan', label: `${s.tool} · ${s.sourceFile}`, to: `/app/scanners` });
    return out.slice(0, 8);
  }, [query, assessments, findings, targets, scans]);

  const recentImports = useMemo(() => [...scans].sort((a, b) => b.importedAt.localeCompare(a.importedAt)).slice(0, 3), [scans]);

  // Escape + outside-click close for dropdowns.
  useEffect(() => {
    function onDown(e: MouseEvent) {
      const target = e.target as Node;
      if (!notifRef.current?.contains(target)) setNotifOpen(false);
      if (!menuRef.current?.contains(target)) setMenuOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setNotifOpen(false);
        setQuery('');
      }
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => setActiveIndex(0), [query]);

  function go(to: string) {
    setQuery('');
    navigate(to);
  }

  function onSearchKey(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (results.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(results[activeIndex].to);
    }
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
        {/* Search across the whole store */}
        <div className="topbar-search" ref={searchRef}>
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search assessments, findings, targets, scans"
            aria-label="Search assessments, findings, targets, scans"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKey}
            role="combobox"
            aria-expanded={results.length > 0}
            aria-activedescendant={results.length ? `search-result-${activeIndex}` : undefined}
          />
          {results.length > 0 ? (
            <ul className="search-results" role="listbox">
              {results.map((r, i) => (
                <li key={r.kind + r.to + r.label} id={`search-result-${i}`} role="option" aria-selected={i === activeIndex}>
                  <button type="button" className={i === activeIndex ? 'is-active' : ''} onMouseEnter={() => setActiveIndex(i)} onClick={() => go(r.to)}>
                    <span className="search-kind mono">{r.kind}</span> {r.label}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {/* Notifications */}
        <div className="menu-wrap" ref={notifRef}>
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
              ) : null}
              {recentImports.length > 0 ? (
                <>
                  <p className="dropdown-title">Recent imports</p>
                  {recentImports.map((s) => (
                    <button type="button" key={s.id} role="menuitem" onClick={() => { setNotifOpen(false); navigate('/app/scanners'); }}>
                      {s.tool} · {s.sourceFile}
                    </button>
                  ))}
                </>
              ) : null}
              {pendingCount === 0 && recentImports.length === 0 ? <p className="dropdown-empty">No notifications.</p> : null}
            </div>
          ) : null}
        </div>

        {/* User menu */}
        <div className="menu-wrap" ref={menuRef}>
          <button type="button" className="user-menu-btn" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
            <CircleUser size={18} aria-hidden="true" />
            <span className="user-menu-name">{userName}</span>
            <span className="user-role mono">{role}</span>
          </button>
          {menuOpen ? (
            <div className="dropdown" role="menu">
              <p className="dropdown-title">User menu</p>
              <div className="dropdown-role">
                <label htmlFor="role-switch">Demo role (not enforced)</label>
                <select id="role-switch" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); navigate('/', { replace: true }); signOut(); }}>
                <LogOut size={16} aria-hidden="true" /> Sign out
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
