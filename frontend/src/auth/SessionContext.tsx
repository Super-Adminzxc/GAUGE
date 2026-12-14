import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apiFetch } from '../lib/api';
import type { AuthSession, AuthStatus, InvitationPreview } from './types';
import { roleOf } from './types';
import type { Role } from '../types';

interface SessionContextValue {
  status: AuthStatus;
  session: AuthSession | null;
  signedIn: boolean;
  role: Role;
  permissions: string[];

  signIn: (email: string, password: string, remember?: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  updateProfile: (name: string) => Promise<void>;
  changePassword: (currentPassword: string, password: string, confirmation: string) => Promise<void>;
  acceptInvitation: (token: string, payload: { name?: string; password?: string; password_confirmation?: string }) => Promise<AuthSession>;
  switchWorkspace: (workspaceId: string) => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

interface SessionProviderProps {
  children: ReactNode;
  /** Test/SSR escape hatch: skip the /auth/me bootstrap request. */
  initialSession?: AuthSession | null;
}

const SessionContext = createContext<SessionContextValue | null>(null);

interface SessionPayload {
  data: AuthSession;
}

export function SessionProvider({ children, initialSession }: SessionProviderProps) {
  const skipBootstrap = initialSession !== undefined;

  const [session, setSession] = useState<AuthSession | null>(initialSession ?? null);
  const [status, setStatus] = useState<AuthStatus>(
    skipBootstrap ? (initialSession ? 'authenticated' : 'guest') : 'loading',
  );
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const applySession = useCallback((next: AuthSession) => {
    setSession(next);
    setStatus('authenticated');
  }, []);

  const clearSession = useCallback(() => {
    setSession(null);
    setStatus('guest');
  }, []);

  const refresh = useCallback(async () => {
    try {
      const payload = await apiFetch<SessionPayload>('/api/v1/auth/me');
      if (mounted.current) applySession(payload.data);
    } catch {
      if (mounted.current) clearSession();
    }
  }, [applySession, clearSession]);

  useEffect(() => {
    if (skipBootstrap) return;
    void refresh();
  }, [refresh, skipBootstrap]);

  const signIn = useCallback(
    async (email: string, password: string, remember = false) => {
      const payload = await apiFetch<SessionPayload>('/api/v1/auth/login', {
        method: 'POST',
        json: { email, password, remember },
      });
      applySession(payload.data);
    },
    [applySession],
  );

  const signOut = useCallback(async () => {
    try {
      await apiFetch('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // The local session is cleared even when the server cannot be reached.
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const updateProfile = useCallback(
    async (name: string) => {
      const payload = await apiFetch<SessionPayload>('/api/v1/auth/profile', {
        method: 'PATCH',
        json: { name },
      });
      applySession(payload.data);
    },
    [applySession],
  );

  const changePassword = useCallback(
    async (currentPassword: string, password: string, confirmation: string) => {
      await apiFetch('/api/v1/auth/password', {
        method: 'PUT',
        json: {
          current_password: currentPassword,
          password,
          password_confirmation: confirmation,
        },
      });
    },
    [],
  );

  const acceptInvitation = useCallback(
    async (token: string, payload: { name?: string; password?: string; password_confirmation?: string }) => {
      const response = await apiFetch<SessionPayload>(
        `/api/v1/auth/invitations/${encodeURIComponent(token)}`,
        { method: 'POST', json: payload },
      );
      applySession(response.data);
      return response.data;
    },
    [applySession],
  );

  const switchWorkspace = useCallback(
    async (workspaceId: string) => {
      const payload = await apiFetch<SessionPayload>('/api/v1/auth/workspace', {
        method: 'PATCH',
        json: { workspace_id: workspaceId },
      });
      applySession(payload.data);
    },
    [applySession],
  );

  const permissions = session?.active_workspace?.permissions ?? [];
  const role = roleOf(session);

  const hasPermission = useCallback(
    (permission: string) => permissions.includes(permission),
    [permissions],
  );

  const value = useMemo(
    () => ({
      status,
      session,
      signedIn: status === 'authenticated',
      role,
      permissions,
      signIn,
      signOut,
      refresh,
      updateProfile,
      changePassword,
      acceptInvitation,
      switchWorkspace,
      hasPermission,
    }),
    [
      status,
      session,
      role,
      permissions,
      signIn,
      signOut,
      refresh,
      updateProfile,
      changePassword,
      acceptInvitation,
      switchWorkspace,
      hasPermission,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used within a SessionProvider');
  return ctx;
}

export async function fetchInvitation(token: string): Promise<InvitationPreview> {
  const payload = await apiFetch<{ data: InvitationPreview }>(
    `/api/v1/auth/invitations/${encodeURIComponent(token)}`,
  );
  return payload.data;
}
