import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';

/** Session storage key shared with SessionContext (mock session flag). */
export const SESSION_KEY = 'gauge.mock-session';

/** Synchronously reads the mock session flag. Never throws. */
export function readSessionFlag(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * /workspace is protected by the mock session flag; redirect to /login without it.
 * Reads sessionStorage synchronously (not reactive context) so clearing the flag
 * while navigating away never flashes a redirect back to /login.
 */
export function RequireSession({ children }: { children: ReactNode }) {
  const location = useLocation();

  if (!readSessionFlag()) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return <>{children}</>;
}
