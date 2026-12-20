export interface RouteMeta {
  title: string;
  description: string;
  breadcrumb: string;
}

const ROUTES: { to: string; label: string; description: string }[] = [
  { to: '/app/overview', label: 'Overview', description: 'Posture, counters, severity distribution and recent activity.' },
  { to: '/app/assessments', label: 'Assessments', description: 'All assessments and their status.' },
  { to: '/app/scanners', label: 'Scanners', description: 'Import OWASP ZAP, Nmap, Nuclei, and SSLyze results.' },
  { to: '/app/findings', label: 'Findings', description: 'All findings with filters, search, sort and detail.' },
  { to: '/app/verification', label: 'Verification', description: 'Review pending findings one at a time.' },
  { to: '/app/reports', label: 'Reports', description: 'Generate, preview and print reports.' },
  { to: '/app/settings', label: 'Settings', description: 'Profile, preferences, activity and data.' },
];

/** Resolve title/breadcrumb/description for a path. */
export function routeMeta(pathname: string): RouteMeta {
  const assessmentMatch = pathname.match(/^\/app\/assessments\/([^/]+)/);
  if (assessmentMatch) {
    const id = decodeURIComponent(assessmentMatch[1]);
    return {
      title: `Assessment ${id}`,
      description: 'Summary, scope, recon, scans, checklists, findings and reports.',
      breadcrumb: `Assessments / ${id}`,
    };
  }

  const item = ROUTES.find((i) => i.to === pathname);
  if (item) {
    return { title: item.label, description: item.description, breadcrumb: item.label };
  }

  if (pathname.startsWith('/app')) {
    return { title: 'Not found', description: '', breadcrumb: 'Not found' };
  }

  return { title: 'GAUGE', description: '', breadcrumb: 'GAUGE' };
}
