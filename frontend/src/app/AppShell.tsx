import { useCallback, useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { AppStatusBanner } from './components/AppStatusBanner';
import { ToastRegion } from './components/Toast';

const COLLAPSED_KEY = 'gauge.sidebar.collapsed';
const COLLAPSED_EVENT = 'gauge-sidebar-change';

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
  const [mobileOpen, setMobileOpen] = useState(false);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((v) => {
      writeBool(COLLAPSED_KEY, !v);
      return !v;
    });
  }, []);

  // Sync with Settings preferences + other tabs.
  useEffect(() => {
    const sync = () => setCollapsed(readBool(COLLAPSED_KEY));
    window.addEventListener(COLLAPSED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(COLLAPSED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const closeMobile = useCallback(() => setMobileOpen(false), []);

  return (
    <div className={`app-shell-inner ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <Sidebar collapsed={collapsed} mobileOpen={mobileOpen} onToggleCollapsed={toggleCollapsed} onCloseMobile={closeMobile} />
      <div className="app-main">
        <TopBar onToggleSidebar={toggleCollapsed} onToggleMobile={() => setMobileOpen((v) => !v)} />
        <AppStatusBanner />
        <main className="app-content" id="main">
          <Outlet />
        </main>
      </div>
      <ToastRegion />
    </div>
  );
}

/** Set sidebar-collapsed preference (e.g. from Settings); persists + notifies the shell. */
export function setCollapsedPreference(value: boolean) {
  writeBool(COLLAPSED_KEY, value);
  window.dispatchEvent(new Event(COLLAPSED_EVENT));
}
