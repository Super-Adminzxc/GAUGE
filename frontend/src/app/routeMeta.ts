import { NAV_GROUPS } from './Sidebar';

export interface RouteMeta {
  title: string;
  description: string;
  breadcrumb: string;
}

const FLAT = NAV_GROUPS.flatMap((g) => g.items.map((i) => ({ ...i, group: g.label, num: g.num })));

function groupLabel(item: { group: string; num?: string }): string {
  return item.num ? `${item.num} ${item.group}` : item.group;
}

export const PAGE_DESCRIPTIONS: Record<string, string> = {
  '/app/overview': 'Posture, counters, severity distribution and recent activity.',
  '/app/analytics': 'Score history, findings breakdown and a table view of each chart.',
  '/app/assessments': 'All assessments and their status.',
  '/app/targets': 'Authorized targets and scope.',
  '/app/recon': 'Hosts, DNS, ports & services and endpoints discovered in scope.',
  '/app/scans': 'Scan history with simulated progress.',
  '/app/checklists': 'Manual test checklists. Checklists do not change the score.',
  '/app/findings': 'All findings with filters, search, sort and detail.',
  '/app/analysis': 'AI analyses linked to findings and scans. Always not verified.',
  '/app/verification': 'Review pending findings one at a time. Only a human verdict changes status.',
  '/app/remediation': 'Track remediation on confirmed findings.',
  '/app/reports': 'Generate, preview and print reports.',
  '/app/activity': 'Actions taken in this prototype session. Not a real audit trail.',
  '/app/users': 'Users, roles and simulated invitations.',
  '/app/tools': 'Prototype tool connections. Nothing is live.',
  '/app/settings': 'Profile, preferences and reset sample data.',
};

/** Resolve title/breadcrumb/description for a path. */
export function routeMeta(pathname: string): RouteMeta {
  // Assessment detail: /app/assessments/:id
  const assessmentMatch = pathname.match(/^\/app\/assessments\/([^/]+)/);
  if (assessmentMatch) {
    return {
      title: `Assessment ${decodeURIComponent(assessmentMatch[1])}`,
      description: 'Summary, scope, recon, scans, findings and reports.',
      breadcrumb: `SCOPE / Assessments / ${decodeURIComponent(assessmentMatch[1])}`,
    };
  }

  const item = FLAT.find((i) => i.to === pathname);
  if (item) {
    return {
      title: item.label,
      description: PAGE_DESCRIPTIONS[item.to] ?? '',
      breadcrumb: `${groupLabel(item)} / ${item.label}`,
    };
  }

  return { title: 'GAUGE', description: '', breadcrumb: 'GAUGE' };
}

export const APP_ROUTES = FLAT.map((i) => i.to);
