import { useCallback, useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { ToastRegion } from './components/Toast';

const COLLAPSED_KEY = 'gauge.sidebar.collapsed';
const COMPACT_KEY = 'gauge.sidebar.compact';
const COMPACT_EVENT = 'gauge-compact-change';

function readBool(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
function writeBool(key: string, value: boolean) {
  try {
    window.localStorage.setItem(key, value ? '1' : '0');
  } catch {
    /* ignore */
  }
}

/** App shell: sidebar + slim top bar + scrolling content. */
export function AppShell() {
  const [collapsed, setCollapsed] = useState<boolean>(() => readBool(COLLAPSED_KEY));
  const [compact, setCompact] = useState<boolean>(() => readBool(COMPACT_KEY));
  const [mobileOpen, setMobileOpen] = useState(false);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((v) => {
      writeBool(COLLAPSED_KEY, !v);
      return !v;
    });
  }, []);

  const toggleCompact = useCallback(() => {
    setCompact((v) => {
      writeBool(COMPACT_KEY, !v);
      return !v;
    });
  }, []);

  // Sync with Settings preferences + other tabs. Remember collapsed/compact.
  useEffect(() => {
    const sync = () => setCompact(readBool(COMPACT_KEY));
    window.addEventListener(COMPACT_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(COMPACT_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const closeMobile = useCallback(() => setMobileOpen(false), []);

  return (
    <div className={`app-shell-inner ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <Sidebar
        collapsed={collapsed}
        compact={compact}
        mobileOpen={mobileOpen}
        onToggleCollapsed={toggleCollapsed}
        onToggleCompact={toggleCompact}
        onCloseMobile={closeMobile}
      />
      <div className="app-main">
        <TopBar onToggleSidebar={toggleCollapsed} onToggleMobile={() => setMobileOpen((v) => !v)} />
        <main className="app-content" id="main">
          <Outlet />
        </main>
      </div>
      <ToastRegion />
    </div>
  );
}

/** Set compact menu preference (e.g. from Settings); persists + notifies the shell. */
export function setCompactPreference(value: boolean) {
  writeBool(COMPACT_KEY, value);
  window.dispatchEvent(new Event(COMPACT_EVENT));
}
