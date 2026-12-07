import { useEffect } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  BadgeCheck,
  FileText,
  FolderKanban,
  Gauge,
  LogOut,
  ScanLine,
  Settings,
  ShieldX,
  type LucideIcon,
} from 'lucide-react';
import { LogoMark } from '../components/Logo';
import { useAppStore } from '../store/AppStore';
import { useSession } from '../auth/SessionContext';

interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
}

/** Single flat menu — no groups, no compact mode. */
const NAV_ITEMS: NavItem[] = [
  { label: 'Overview', to: '/app/overview', icon: Gauge },
  { label: 'Assessments', to: '/app/assessments', icon: FolderKanban },
  { label: 'Scanners', to: '/app/scanners', icon: ScanLine },
  { label: 'Findings', to: '/app/findings', icon: ShieldX },
  { label: 'Verification', to: '/app/verification', icon: BadgeCheck },
  { label: 'Reports', to: '/app/reports', icon: FileText },
  { label: 'Settings', to: '/app/settings', icon: Settings },
];

interface SidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapsed: () => void;
  onCloseMobile: () => void;
}

export function Sidebar({ collapsed, mobileOpen, onToggleCollapsed, onCloseMobile }: SidebarProps) {
  const { score, band, hasFindings, pendingCount, userName, role, assessments, selectedAssessmentId, selectAssessment } = useAppStore();
  const { signOut } = useSession();
  const navigate = useNavigate();

  // Close drawer on Escape.
  useEffect(() => {
    if (!mobileOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCloseMobile();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  function handleSignOut() {
    onCloseMobile();
    navigate('/', { replace: true });
    signOut();
  }

  return (
    <>
      {mobileOpen ? <div className="sidebar-scrim" onClick={onCloseMobile} aria-hidden="true" /> : null}
      <aside className={`sidebar ${collapsed ? 'is-collapsed' : ''} ${mobileOpen ? 'is-open' : ''}`} aria-label="Primary navigation">
        <div className="sidebar-top">
          <div className="sidebar-brand">
            <LogoMark />
            {!collapsed ? <span className="logo-word">GAUGE</span> : null}
          </div>

          {!collapsed ? (
            <div className="assessment-selector">
              {assessments.length === 0 ? (
                <Link className="btn btn-primary btn-sm btn-block" to="/app/assessments" onClick={onCloseMobile}>
                  Create your first assessment
                </Link>
              ) : (
                <>
                  <label className="sr-only" htmlFor="assessment-select">
                    Assessment
                  </label>
                  <select
                    id="assessment-select"
                    className="assessment-select"
                    value={selectedAssessmentId ?? ''}
                    onChange={(e) => selectAssessment(e.target.value || null)}
                  >
                    {assessments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <div className="posture-bar" role="img" aria-label={hasFindings ? `Posture ${score} out of 100, ${band}` : 'No data yet'}>
                    <span className="posture-bar-fill" style={{ width: `${hasFindings ? score : 0}%` }} />
                  </div>
                  <p className="assessment-selector-score mono">
                    {hasFindings ? (
                      <>
                        <span className="posture-score-num">{score}</span> / 100 · {band}
                      </>
                    ) : (
                      '— / No data yet'
                    )}
                  </p>
                </>
              )}
            </div>
          ) : null}
        </div>

        <nav className="sidebar-nav" aria-label="Sections">
          <ul className="nav-list">
            {NAV_ITEMS.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  className={({ isActive }) => `nav-item ${isActive ? 'is-active' : ''}`}
                  onClick={onCloseMobile}
                  title={collapsed ? item.label : undefined}
                  aria-label={item.label}
                >
                  <span className="nav-item-icon">
                    <item.icon size={18} aria-hidden="true" />
                  </span>
                  {!collapsed ? <span className="nav-item-label">{item.label}</span> : null}
                  {item.to === '/app/verification' && pendingCount > 0 ? (
                    <span className="nav-badge" aria-label={`${pendingCount} pending`}>
                      {pendingCount}
                    </span>
                  ) : null}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="sidebar-bottom">
          {!collapsed ? (
            <div className="user-chip">
              <span className="user-name">{userName}</span>
              <span className="user-role mono">{role}</span>
            </div>
          ) : null}
          <button type="button" className="nav-item nav-toggle" onClick={onToggleCollapsed} aria-pressed={collapsed} title="Collapse">
            <span className="nav-item-icon">
              <Gauge size={18} aria-hidden="true" />
            </span>
            {!collapsed ? <span className="nav-item-label">Collapse</span> : null}
          </button>
          <button type="button" className="nav-item nav-toggle" onClick={handleSignOut} title="Sign out">
            <span className="nav-item-icon">
              <LogOut size={18} aria-hidden="true" />
            </span>
            {!collapsed ? <span className="nav-item-label">Sign out</span> : null}
          </button>
        </div>
      </aside>
    </>
  );
}
