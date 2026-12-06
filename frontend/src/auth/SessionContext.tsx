import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

/** Session storage key (mock session flag). */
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
 * Mock session flag (§7.3). No real authentication.
 * The flag is kept in sessionStorage; passwords are NEVER stored anywhere.
 */

interface SessionContextValue {
  signedIn: boolean;
  /** Sets the same mock session flag used by sign-in and "View sample workspace". */
  signIn: () => void;
  /** Clears the mock session flag. */
  signOut: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [signedIn, setSignedIn] = useState<boolean>(() => readSessionFlag());

  const signIn = useCallback(() => {
    try {
      window.sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      // sessionStorage unavailable — in-memory flag still works for this session.
    }
    setSignedIn(true);
  }, []);

  const signOut = useCallback(() => {
    try {
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    setSignedIn(false);
  }, []);

  const value = useMemo(() => ({ signedIn, signIn, signOut }), [signedIn, signIn, signOut]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used within a SessionProvider');
  return ctx;
}
