import type { Role } from '../types';

/**
 * Static, hardcoded demo login (no database, no backend, no real keys).
 *
 * NOTE on the product hard rule "no password storage": this uses a single
 * known, non-secret DEMO password (`password`) for every account. Nothing is
 * persisted; no real key is stored; nothing reaches a server. Replace this
 * whole module with real server-side authentication (no credentials in the
 * frontend) before any production use.
 */

export interface DemoUser {
  email: string;
  name: string;
  role: Role;
}

/** Three hardcoded demo accounts. */
export const DEMO_USERS: DemoUser[] = [
  { email: 'admin@gauge.com', name: 'Admin', role: 'Admin' },
  { email: 'assessor@gauge.com', name: 'Assessor', role: 'Assessor' },
  { email: 'viewer@gauge.com', name: 'Viewer', role: 'Viewer' },
];

/** Known non-secret demo password for every account. */
export const DEMO_PASSWORD = 'password';

/** Static hardcoded login. Returns the matching user or null. Stores nothing. */
export function demoLogin(email: string, password: string): DemoUser | null {
  const normalized = email.trim().toLowerCase();
  const user = DEMO_USERS.find((u) => u.email === normalized);
  if (!user) return null;
  if (password !== DEMO_PASSWORD) return null;
  return user;
}
