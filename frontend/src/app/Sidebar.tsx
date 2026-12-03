import { useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  BadgeCheck,
  ChartColumn,
  Crosshair,
  FileText,
  FolderKanban,
  Gauge,
  ListChecks,
  LogOut,
  Plug,
  Radar,
  ScanLine,
  Settings,
  ShieldX,
  Sparkles,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { LogoMark } from '../components/Logo';
import { useAppStore } from '../store/AppStore';
import { useSession } from '../auth/SessionContext';
import { SAMPLE_ASSESSMENT_NAME, SAMPLE_ORG_NAME } from '../data/sample';

interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
}
interface NavGroup {
  label: string;
  num?: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'COMMAND',
    items: [
      { label: 'Overview', to: '/app/overview', icon: Gauge },
      { label: 'Analytics', to: '/app/analytics', icon: ChartColumn },
    ],
  },
  {
    label: 'SCOPE',
    items: [
      { label: 'Assessments', to: '/app/assessments', icon: FolderKanban },
      { label: 'Targets & Scope', to: '/app/targets', icon: Crosshair },
    ],
  },
  {
    label: 'MEASURE',
    num: '01',
    items: [
      { label: 'Reconnaissance', to: '/app/recon', icon: Radar },
      { label: 'Scans', to: '/app/scans', icon: ScanLine },
      { label: 'Checklists', to: '/app/checklists', icon: ListChecks },
    ],
  },
  {
    label: 'ANALYZE',
    num: '02',
    items: [
      { label: 'Findings', to: '/app/findings', icon: ShieldX },
      { label: 'AI Analysis', to: '/app/analysis', icon: Sparkles },
    ],
  },
  {
    label: 'VERIFY',
    num: '03',
    items: [
      { label: 'Verification', to: '/app/verification', icon: BadgeCheck },
      { label: 'Remediation', to: '/app/remediation', icon: Wrench },
      { label: 'Reports', to: '/app/reports', icon: FileText },
    ],
  },
  {
    label: 'ADMIN',
    items: [
      { label: 'Activity Log', to: '/app/activity', icon: Activity },
      { label: 'Users', to: '/app/users', icon: Users },
      { label: 'Testing Tools', to: '/app/tools', icon: Plug },
      { label: 'Settings', to: '/app/settings', icon: Settings },
    ],
  },
];

/** Compact menu: only these six items. */
const COMPACT_ITEMS: NavItem[] = [
  { label: 'Overview', to: '/app/overview', icon: Gauge },
  { label: 'Assessments', to: '/app/assessments', icon: FolderKanban },
  { label: 'Findings', to: '/app/findings', icon: ShieldX },
  { label: 'Verification', to: '/app/verification', icon: BadgeCheck },
  { label: 'Reports', to: '/app/reports', icon: FileText },
  { label: 'Settings', to: '/app/settings', icon: Settings },
];

interface SidebarProps {
  collapsed: boolean;
  compact: boolean;
  mobileOpen: boolean;
  onToggleCollapsed: () => void;
  onToggleCompact: () => void;
  onCloseMobile: () => void;
}

export function Sidebar({ collapsed, compact, mobileOpen, onToggleCollapsed, onToggleCompact, onCloseMobile }: SidebarProps) {
  const { score, band, pendingCount, userName, role } = useAppStore();
  const { signOut } = useSession();
  const navigate = useNavigate();

  const groups = compact ? [{ label: 'COMPACT', items: COMPACT_ITEMS }] : NAV_GROUPS;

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
      <aside
        className={`sidebar ${collapsed ? 'is-collapsed' : ''} ${mobileOpen ? 'is-open' : ''}`}
        aria-label="Primary navigation"
      >
        <div className="sidebar-top">
          <div className="sidebar-brand">
            <LogoMark />
            {!collapsed ? <span className="logo-word">GAUGE</span> : null}
          </div>

          {/* Current assessment selector + thin linear posture bar + score. No second dial. */}
          {!collapsed ? (
            <div className="assessment-selector">
              <span className="assessment-selector-name">{SAMPLE_ORG_NAME}</span>
              <p className="assessment-selector-sub mono">{SAMPLE_ASSESSMENT_NAME} · sample data</p>
              <div className="posture-bar" role="img" aria-label={`Posture ${score} out of 100, ${band}`}>
                <span className="posture-bar-fill" style={{ width: `${score}%` }} />
              </div>
              <p className="assessment-selector-score mono">
                <span className="posture-score-num">{score}</span> / 100 · {band}
              </p>
            </div>
          ) : null}
        </div>

        <nav className="sidebar-nav" aria-label="Sections">
          {groups.map((group) => (
            <div className="nav-group" key={group.label}>
              {!collapsed ? (
                <p className="nav-group-label">
                  {group.num ? <span className="nav-group-num">{group.num}</span> : null}
                  {group.label}
                </p>
              ) : null}
              <ul className="nav-list">
                {group.items.map((item) => (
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
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          {!collapsed ? (
            <div className="user-chip">
              <span className="user-name">{userName}</span>
              <span className="user-role mono">{role}</span>
            </div>
          ) : null}
          <button type="button" className="nav-item nav-toggle" onClick={onToggleCompact} aria-pressed={compact} title="Compact menu">
            <span className="nav-item-icon">
              <ListChecks size={18} aria-hidden="true" />
            </span>
            {!collapsed ? <span className="nav-item-label">Compact menu</span> : null}
          </button>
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
          {!collapsed ? <p className="demo-mode mono">Demo mode · sample data only</p> : null}
        </div>
      </aside>
    </>
  );
}
