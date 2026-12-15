import type { Role } from '../types';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  status: string;
  email_verified_at: string | null;
  last_login_at: string | null;
  created_at: string | null;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
}

export interface RoleSummary {
  key: string;
  name: string;
  level: number;
}

export interface AuthMembership {
  workspace: WorkspaceSummary;
  role: RoleSummary;
  joined_at: string | null;
}

export interface ActiveWorkspace extends WorkspaceSummary {
  role: RoleSummary | null;
  permissions: string[];
}

export interface AuthSession {
  user: AuthUser;
  memberships: AuthMembership[];
  active_workspace: ActiveWorkspace | null;
}

export interface InvitationPreview {
  email: string;
  workspace: Pick<WorkspaceSummary, 'id' | 'name'>;
  role: Pick<RoleSummary, 'key' | 'name'>;
  expires_at: string | null;
}

export type AuthStatus = 'loading' | 'authenticated' | 'guest';

/** Map a server role key to the display role used by the existing UI. */
export function roleFromKey(key: string | undefined | null): Role {
  if (key === 'admin') return 'Admin';
  if (key === 'assessor') return 'Assessor';
  return 'Viewer';
}

export function roleOf(session: AuthSession | null): Role {
  return roleFromKey(session?.active_workspace?.role?.key ?? session?.memberships[0]?.role.key);
}
