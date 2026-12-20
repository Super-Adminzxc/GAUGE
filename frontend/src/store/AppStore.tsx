import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSession } from '../auth/SessionContext';
import { computeScore, scoreBand } from '../lib/scoring';
import { todayISO, timestampNow } from '../lib/time';
import {
  buildNucleiEvidence,
  dedupeNucleiResults,
  dedupeSslyzeResults,
  dedupeZapAlerts,
  parseNmapReport,
  parseNucleiReport,
  parseSslyzeReport,
  parseZapReport,
  type NmapReport,
  type NucleiReport,
  type SslyzeReport,
  type ZapReport,
} from '../data/parsers';
import { emptyWorkspace, repository } from '../data/repository';
import { aiModelLabel, aiStatus, getAiConfig, getPreferredProvider, runAi, setPreferredProvider, type AiProvider, type AiStatus } from '../lib/ai';
import type {
  Assessment,
  Checklist,
  ChecklistItemStatus,
  Finding,
  ReconEntry,
  Remediation,
  RemediationStatus,
  Role,
  Scan,
  ScoreSnapshot,
  Severity,
  Status,
  Target,
  Workspace,
} from '../types';

export interface Toast {
  id: number;
  message: string;
  kind: 'info' | 'success' | 'error';
  action?: { label: string; onClick: () => void };
}

export interface ZapImportPreview {
  total: number;
  newCount: number;
  duplicateCount: number;
  alerts: { pluginId: string; title: string; risk: Severity }[];
}

export interface NmapImportPreview {
  hosts: number;
  ports: number;
  openPorts: number;
  dns: number;
}

export interface NucleiImportPreview {
  total: number;
  newCount: number;
  duplicateCount: number;
  bySeverity: Record<Severity, number>;
}

export interface SslyzeImportPreview {
  total: number;
  newCount: number;
  duplicateCount: number;
  bySeverity: Record<Severity, number>;
}

export interface ImportResult {
  findingsCreated: number;
  skipped: number;
  scanId: string;
}

interface AppStoreValue {
  assessments: Assessment[];
  targets: Target[];
  scans: Scan[];
  recon: ReconEntry[];
  findings: Finding[];
  checklists: Checklist[];
  activity: Workspace['activity'];
  snapshots: ScoreSnapshot[];

  selectedAssessmentId: string | null;
  selectedAssessment: Assessment | null;
  role: Role;
  userName: string;

  loading: boolean;
  error: string | null;
  saveError: string | null;
  saving: boolean;
  toasts: Toast[];

  selectedFindings: Finding[];
  score: number;
  band: ReturnType<typeof scoreBand>;
  hasFindings: boolean;
  pendingCount: number;
  canMutate: boolean;
  canMarkFixed: boolean;
  isAdmin: boolean;
  ai: AiStatus;
  aiProvider: AiProvider;
  setAiProvider: (provider: AiProvider) => void;

  selectAssessment: (id: string | null) => void;
  setUserName: (name: string) => void;
  /** Sync the authenticated identity into the local workspace profile (no toast). */
  setIdentity: (name: string, role: Role) => void;

  createAssessment: (input: { name: string; targetId?: string | null; assessor: string; dates?: string }) => Assessment | null;
  updateAssessment: (id: string, patch: Partial<Assessment>) => boolean;
  deleteAssessment: (id: string) => boolean;

  createTarget: (assessmentId: string, input: Omit<Target, 'id' | 'assessmentId'>) => Target | null;
  updateTarget: (id: string, patch: Partial<Target>) => boolean;
  deleteTarget: (id: string) => boolean;

  deleteScan: (id: string) => boolean;

  previewZap: (assessmentId: string, text: string) => ZapImportPreview;
  importZap: (assessmentId: string, fileName: string, text: string) => ImportResult;
  previewNmap: (text: string) => NmapImportPreview;
  importNmap: (assessmentId: string, fileName: string, text: string, createFindings: boolean) => ImportResult;
  previewNuclei: (assessmentId: string, text: string) => NucleiImportPreview;
  importNuclei: (assessmentId: string, fileName: string, text: string) => ImportResult;
  previewSslyze: (assessmentId: string, text: string) => SslyzeImportPreview;
  importSslyze: (assessmentId: string, fileName: string, text: string) => ImportResult;

  createFinding: (assessmentId: string, input: Partial<Finding>) => Finding | null;
  updateFinding: (id: string, patch: Partial<Finding>) => boolean;
  deleteFinding: (id: string) => boolean;

  setVerdict: (id: string, status: Status, note?: string) => boolean;
  addNote: (id: string, note: string) => boolean;
  resetToPending: (id: string) => boolean;
  setRemediation: (id: string, patch: Partial<Remediation>) => boolean;
  markFixed: (id: string, retestNote: string) => boolean;

  /** AI assessor: interpretation and remediation. Advisory only — never changes status. */
  runAiInterpretation: (id: string) => Promise<boolean>;
  runAiRemediation: (id: string) => Promise<boolean>;

  createChecklist: (assessmentId: string, name: string, itemLabels: string[]) => boolean;
  updateChecklist: (id: string, name: string) => boolean;
  deleteChecklist: (id: string) => boolean;
  setChecklistItem: (checklistId: string, itemId: string, status: ChecklistItemStatus, note?: string) => boolean;

  exportWorkspace: () => Promise<string>;
  importWorkspace: (json: string) => Promise<boolean>;
  clearAllData: () => Promise<boolean>;
  undoDelete: () => boolean;
  retrySave: () => Promise<boolean>;
  reloadWorkspace: () => Promise<void>;

  toast: (message: string, kind?: Toast['kind'], action?: Toast['action']) => void;
  dismissToast: (id: number) => void;
}

const AppStore = createContext<AppStoreValue | null>(null);

let toastCounter = 0;

function maxSuffix(prefix: string, items: readonly { id: string }[]): number {
  let max = 0;
  for (const { id } of items) {
    if (id.startsWith(prefix)) {
      const n = Number(id.slice(prefix.length));
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return max;
}
function nextId(prefix: string, items: readonly { id: string }[], width = 3): string {
  return `${prefix}${String(maxSuffix(prefix, items) + 1).padStart(width, '0')}`;
}
function nextIds(prefix: string, items: readonly { id: string }[], count: number, width = 3): string[] {
  const base = maxSuffix(prefix, items);
  return Array.from({ length: count }, (_, i) => `${prefix}${String(base + 1 + i).padStart(width, '0')}`);
}

function withActivity(ws: Workspace, action: string, object: string): Workspace {
  const entry = { id: nextId('E-', ws.activity, 1), time: timestampNow(), user: ws.profile.userName, action, object };
  return { ...ws, activity: [entry, ...ws.activity] };
}

function appendSnapshot(ws: Workspace, assessmentId: string): Workspace {
  const score = computeScore(ws.findings.filter((f) => f.assessmentId === assessmentId));
  const snaps = ws.snapshots.filter((s) => s.assessmentId === assessmentId);
  const last = snaps[snaps.length - 1];
  if (last && last.score === score) return ws;
  const snapshot: ScoreSnapshot = { id: nextId('SS-', ws.snapshots, 1), assessmentId, date: todayISO(), time: timestampNow(), score };
  return { ...ws, snapshots: [...ws.snapshots, snapshot] };
}

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const { status, session, hasPermission } = useSession();
  const activeWorkspaceId = session?.active_workspace?.id ?? null;
  const [workspace, setWorkspace] = useState<Workspace>(() => emptyWorkspace());
  const workspaceRef = useRef<Workspace>(workspace);
  const [selectedAssessmentId, setSelectedAssessmentId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [aiProvider, setAiProviderState] = useState<AiProvider>(() => getPreferredProvider());
  const deletedRef = useRef<Workspace | null>(null);
  const skipNextSaveRef = useRef(true);

  // Only one workspace document may be in flight at a time. Serializing writes
  // prevents an older full-document PUT from overwriting a newer one.
  const loadedWorkspaceIdRef = useRef<string | null>(null);
  const loadRequestRef = useRef(0);
  const saveGenerationRef = useRef(0);
  const persistChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const pendingPersistCountRef = useRef(0);

  const enqueuePersist = useCallback(<T,>(operation: () => Promise<T>): Promise<T> => {
    pendingPersistCountRef.current += 1;
    setSaving(true);
    const run = persistChainRef.current.catch(() => undefined).then(operation);
    persistChainRef.current = run.catch(() => undefined);
    void run
      .finally(() => {
        pendingPersistCountRef.current -= 1;
        if (pendingPersistCountRef.current === 0) {
          setSaving(false);
        }
      })
      .catch(() => undefined);
    return run;
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    saveGenerationRef.current += 1;
    loadedWorkspaceIdRef.current = null;
    setError(null);
    setSaveError(null);

    const empty = emptyWorkspace();
    if (status === 'authenticated') {
      // Keep the signed-in identity visible while loading or if the load fails.
      empty.profile = { ...workspaceRef.current.profile };
    }
    workspaceRef.current = empty;
    setWorkspace(empty);
    setSelectedAssessmentId(null);

    if (status !== 'authenticated' || !activeWorkspaceId) {
      setLoading(false);
      return;
    }

    skipNextSaveRef.current = true;
    setLoading(true);

    try {
      const loaded = await repository.loadWorkspace();
      if (requestId !== loadRequestRef.current) return;
      workspaceRef.current = loaded;
      setWorkspace(loaded);
      setSelectedAssessmentId(loaded.assessments[0]?.id ?? null);
      loadedWorkspaceIdRef.current = activeWorkspaceId;
      skipNextSaveRef.current = true;
      setLoading(false);
    } catch (err) {
      if (requestId !== loadRequestRef.current) return;
      setError(err instanceof Error ? err.message : 'Could not load saved data.');
      setLoading(false);
    }
  }, [status, activeWorkspaceId]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  useEffect(() => {
    if (loading || error) return;
    if (status !== 'authenticated' || !activeWorkspaceId) return;
    if (loadedWorkspaceIdRef.current !== activeWorkspaceId) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }

    const generation = saveGenerationRef.current;
    const workspaceId = activeWorkspaceId;
    const snapshot = workspace;

    void enqueuePersist(() => {
      if (generation !== saveGenerationRef.current || loadedWorkspaceIdRef.current !== workspaceId) {
        return Promise.resolve();
      }
      return repository.saveWorkspace(snapshot);
    })
      .then(() => {
        if (generation === saveGenerationRef.current) {
          setSaveError(null);
        }
      })
      .catch((err: unknown) => {
        if (generation === saveGenerationRef.current) {
          setSaveError(err instanceof Error ? err.message : 'Could not save changes to the server.');
        }
      });
  }, [workspace, loading, error, status, activeWorkspaceId, enqueuePersist]);

  const retrySave = useCallback(async (): Promise<boolean> => {
    if (status !== 'authenticated' || !activeWorkspaceId) return false;
    if (loadedWorkspaceIdRef.current !== activeWorkspaceId) return false;

    const generation = saveGenerationRef.current;
    try {
      await enqueuePersist(() => repository.saveWorkspace(workspaceRef.current));
      if (generation === saveGenerationRef.current) {
        setSaveError(null);
      }
      return true;
    } catch (err) {
      if (generation === saveGenerationRef.current) {
        setSaveError(err instanceof Error ? err.message : 'Could not save changes to the server.');
      }
      return false;
    }
  }, [status, activeWorkspaceId, enqueuePersist]);

  /** Apply a mutation against the freshest workspace (avoids stale closures). */
  const commit = (updater: (prev: Workspace) => Workspace): Workspace => {
    const next = updater(workspaceRef.current);
    workspaceRef.current = next;
    setWorkspace(next);
    return next;
  };

  const { assessments, targets, scans, recon, findings, checklists, activity, snapshots } = workspace;
  const role = workspace.profile.role;
  const userName = workspace.profile.userName;

  const selectedAssessment = assessments.find((a) => a.id === selectedAssessmentId) ?? assessments[0] ?? null;
  const effectiveId = selectedAssessment?.id ?? null;
  const selectedFindings = effectiveId ? findings.filter((f) => f.assessmentId === effectiveId) : [];
  const score = computeScore(selectedFindings);
  const band = scoreBand(score);
  const hasFindings = selectedFindings.length > 0;
  const pendingCount = selectedFindings.filter((f) => f.status === 'Pending').length;
  const canMutate = [
    'assessments.create',
    'assessments.update',
    'assessments.delete',
    'targets.create',
    'targets.update',
    'targets.delete',
    'scans.run',
    'scans.delete',
    'recon.import',
    'recon.delete',
    'findings.create',
    'findings.update',
    'findings.delete',
    'findings.verify',
    'findings.remediate',
    'findings.mark_fixed',
    'checklists.manage',
    'reports.generate',
    'ai.run',
  ].some((permission) => hasPermission(permission));
  const canMarkFixed = hasPermission('findings.mark_fixed');
  const isAdmin = hasPermission('members.update_role');

  const toast = (message: string, kind: Toast['kind'] = 'info', action?: Toast['action']) => {
    toastCounter += 1;
    const id = toastCounter;
    setToasts((prev) => [...prev, { id, message, kind, action }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), action ? 8000 : 4000);
  };

  const dismissToast = (id: number) => setToasts((prev) => prev.filter((t) => t.id !== id));

  const selectAssessment = (id: string | null) => setSelectedAssessmentId(id);

  const setAiProvider = useCallback((provider: AiProvider) => {
    setPreferredProvider(provider);
    setAiProviderState(provider);
  }, []);

  const setUserName = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast('Name cannot be empty.', 'error');
      return;
    }
    commit((prev) => ({ ...prev, profile: { ...prev.profile, userName: trimmed } }));
    toast('Profile updated.', 'success');
  };

  const setIdentity = (name: string, nextRole: Role) => {
    const profile = workspaceRef.current.profile;
    if (profile.userName === name && profile.role === nextRole) return;
    commit((prev) => ({ ...prev, profile: { ...prev.profile, userName: name, role: nextRole } }));
  };

  /* ----------------------------- assessments ----------------------------- */

  const createAssessment: AppStoreValue['createAssessment'] = (input) => {
    if (!input.name.trim() || !input.assessor.trim()) {
      toast('Name and assessor are required.', 'error');
      return null;
    }
    const id = nextId('A-', workspaceRef.current.assessments);
    const today = todayISO();
    const assessment: Assessment = {
      id,
      name: input.name.trim(),
      targetId: input.targetId ?? null,
      status: 'Draft',
      created: today,
      updated: today,
      assessor: input.assessor.trim(),
      dates: input.dates,
    };
    commit((prev) => withActivity({ ...prev, assessments: [...prev.assessments, assessment] }, 'Created assessment', id));
    setSelectedAssessmentId(id);
    toast(`Assessment "${assessment.name}" created.`, 'success');
    return assessment;
  };

  const updateAssessment: AppStoreValue['updateAssessment'] = (id, patch) => {
    if (patch.name !== undefined && !patch.name.trim()) {
      toast('Name cannot be empty.', 'error');
      return false;
    }
    commit((prev) => withActivity({ ...prev, assessments: prev.assessments.map((a) => (a.id === id ? { ...a, ...patch, name: patch.name?.trim() ?? a.name, updated: todayISO() } : a)) }, 'Updated assessment', id));
    toast('Assessment updated.', 'success');
    return true;
  };

  const deleteAssessment: AppStoreValue['deleteAssessment'] = (id) => {
    const a = workspaceRef.current.assessments.find((x) => x.id === id);
    if (!a) return false;
    deletedRef.current = workspaceRef.current;
    commit((prev) =>
      withActivity(
        {
          ...prev,
          assessments: prev.assessments.filter((x) => x.id !== id),
          targets: prev.targets.filter((t) => t.assessmentId !== id),
          scans: prev.scans.filter((s) => s.assessmentId !== id),
          recon: prev.recon.filter((r) => r.assessmentId !== id),
          findings: prev.findings.filter((f) => f.assessmentId !== id),
          checklists: prev.checklists.filter((c) => c.assessmentId !== id),
          snapshots: prev.snapshots.filter((s) => s.assessmentId !== id),
        },
        'Deleted assessment',
        id,
      ),
    );
    if (selectedAssessmentId === id) setSelectedAssessmentId(null);
    toast(`Assessment "${a.name}" deleted.`, 'success', { label: 'Undo', onClick: () => undoDelete() });
    return true;
  };

  /* ------------------------------- targets ------------------------------- */

  const createTarget: AppStoreValue['createTarget'] = (assessmentId, input) => {
    if (!input.name.trim() || !input.url.trim() || !input.domain.trim() || input.authorizedIps.length === 0 || !input.authorizationReference.trim()) {
      toast('Name, URL, domain, authorized IPs and authorization reference are required.', 'error');
      return null;
    }
    const id = nextId('T-', workspaceRef.current.targets);
    const target: Target = { id, assessmentId, ...input, name: input.name.trim(), url: input.url.trim(), domain: input.domain.trim(), authorizationReference: input.authorizationReference.trim() };
    commit((prev) => withActivity({ ...prev, targets: [...prev.targets, target] }, 'Registered target', id));
    toast(`Target "${target.name}" registered.`, 'success');
    return target;
  };

  const updateTarget: AppStoreValue['updateTarget'] = (id, patch) => {
    commit((prev) => withActivity({ ...prev, targets: prev.targets.map((t) => (t.id === id ? { ...t, ...patch } : t)) }, 'Updated target', id));
    toast('Target updated.', 'success');
    return true;
  };

  const deleteTarget: AppStoreValue['deleteTarget'] = (id) => {
    const t = workspaceRef.current.targets.find((x) => x.id === id);
    if (!t) return false;
    deletedRef.current = workspaceRef.current;
    commit((prev) => withActivity({ ...prev, targets: prev.targets.filter((x) => x.id !== id) }, 'Deleted target', id));
    toast(`Target "${t.name}" deleted.`, 'success', { label: 'Undo', onClick: () => undoDelete() });
    return true;
  };

  /* -------------------------------- scans -------------------------------- */

  const deleteScan: AppStoreValue['deleteScan'] = (id) => {
    const s = workspaceRef.current.scans.find((x) => x.id === id);
    if (!s) return false;
    deletedRef.current = workspaceRef.current;
    commit((prev) => withActivity({ ...prev, scans: prev.scans.filter((x) => x.id !== id) }, 'Deleted scan', id));
    toast(`Scan ${id} deleted.`, 'success', { label: 'Undo', onClick: () => undoDelete() });
    return true;
  };

  /* -------------------------------- imports ------------------------------- */

  const previewZap: AppStoreValue['previewZap'] = (assessmentId, text) => {
    const report: ZapReport = parseZapReport(text);
    const existing = workspaceRef.current.findings.filter((f) => f.assessmentId === assessmentId);
    const { fresh, duplicates } = dedupeZapAlerts(existing, report.alerts);
    return { total: report.alerts.length, newCount: fresh.length, duplicateCount: duplicates, alerts: report.alerts.map((a) => ({ pluginId: a.pluginId, title: a.title, risk: a.risk })) };
  };

  const importZap: AppStoreValue['importZap'] = (assessmentId, fileName, text) => {
    const report = parseZapReport(text);
    const cur = workspaceRef.current;
    const existing = cur.findings.filter((f) => f.assessmentId === assessmentId);
    const { fresh, duplicates } = dedupeZapAlerts(existing, report.alerts);
    const ids = nextIds('F-', cur.findings, fresh.length);
    const today = todayISO();
    const created: Finding[] = fresh.map((a, i) => ({
      id: ids[i],
      assessmentId,
      severity: a.risk,
      status: 'Pending',
      title: a.title,
      endpoint: a.endpoint || '—',
      source: 'OWASP ZAP',
      date: today,
      evidence: a.evidence,
      description: a.description,
      confidence: a.confidence || undefined,
      reference: a.reference || undefined,
      fix: a.solution,
      impact: a.riskdesc,
      ai: '',
      pluginId: a.pluginId,
      cweid: a.cweid || undefined,
      method: a.method || undefined,
      url: a.url || undefined,
      param: a.param || undefined,
    }));
    const scanId = nextId('S-', cur.scans);
    const scan: Scan = {
      id: scanId,
      assessmentId,
      targetName: cur.targets.find((t) => t.assessmentId === assessmentId)?.name ?? '—',
      tool: 'OWASP ZAP',
      status: 'completed',
      sourceFile: fileName,
      importedAt: timestampNow(),
      alertCount: report.alerts.length,
      findingCount: created.length,
      hostCount: 0,
      openPortCount: 0,
      rawOutput: text,
    };
    commit((prev) => {
      let next: Workspace = { ...prev, findings: [...prev.findings, ...created], scans: [scan, ...prev.scans] };
      next = appendSnapshot(next, assessmentId);
      next = withActivity(next, 'Imported ZAP report', fileName);
      return next;
    });
    toast(`Imported ${created.length} ZAP finding${created.length === 1 ? '' : 's'} (${duplicates} already imported).`, 'success');
    return { findingsCreated: created.length, skipped: duplicates, scanId };
  };

  const previewNmap: AppStoreValue['previewNmap'] = (text) => {
    const report: NmapReport = parseNmapReport(text);
    return { hosts: report.hosts.length, ports: report.ports.length, openPorts: report.ports.filter((p) => p.state === 'open').length, dns: report.dns.length };
  };

  const importNmap: AppStoreValue['importNmap'] = (assessmentId, fileName, text, createFindings) => {
    const report = parseNmapReport(text);
    const cur = workspaceRef.current;
    const today = todayISO();

    const existingKeys = new Set(cur.recon.filter((r) => r.assessmentId === assessmentId).map((r) => `${r.kind}:${r.value ?? r.host}:${r.port ?? ''}:${r.protocol ?? ''}`));

    const reconRows: ReconEntry[] = [];
    const push = (row: Omit<ReconEntry, 'id' | 'assessmentId'>) => {
      const key = `${row.kind}:${row.value ?? row.host}:${row.port ?? ''}:${row.protocol ?? ''}`;
      if (existingKeys.has(key)) return;
      existingKeys.add(key);
      reconRows.push({ id: nextId('R-', [...cur.recon, ...reconRows]), assessmentId, ...row });
    };

    for (const h of report.hosts) {
      push({ kind: 'host', host: h.address, value: h.hostnames.length ? `${h.hostnames.join(', ')} (${h.address})` : h.address, source: 'Nmap', collectedAt: today });
    }
    for (const p of report.ports) {
      push({ kind: 'port', host: p.host, port: p.port, protocol: p.protocol, state: p.state, service: p.service, product: p.product || undefined, version: p.version || undefined, value: `${p.host}:${p.port} ${p.service} ${p.state}`, source: 'Nmap', collectedAt: today });
    }
    for (const d of report.dns) {
      push({ kind: 'dns', value: d, source: 'Nmap', collectedAt: today });
    }

    let createdFindings: Finding[] = [];
    if (createFindings) {
      const openPorts = report.ports.filter((p) => p.state === 'open');
      const ids = nextIds('F-', cur.findings, openPorts.length);
      createdFindings = openPorts.map((p, i) => ({
        id: ids[i],
        assessmentId,
        severity: 'Informational' as Severity,
        status: 'Pending',
        title: `Open port ${p.port}/${p.protocol}${p.service ? ` (${p.service})` : ''}`,
        endpoint: `${p.host}:${p.port}`,
        source: 'Nmap',
        date: today,
        evidence: `${p.host}:${p.port}/${p.protocol} ${p.state}${p.service ? ` · ${p.service}` : ''}${p.product ? ` · ${p.product}` : ''}${p.version ? ` · ${p.version}` : ''}`,
        description: `An open port was discovered.${p.version ? ` Exposed version: ${p.version}.` : ''}`,
        fix: 'Confirm the service is required; restrict or firewall it if not.',
        ai: '',
      }));
    }

    const scanId = nextId('S-', cur.scans);
    const scan: Scan = {
      id: scanId,
      assessmentId,
      targetName: cur.targets.find((t) => t.assessmentId === assessmentId)?.name ?? '—',
      tool: 'Nmap',
      status: 'completed',
      sourceFile: fileName,
      importedAt: timestampNow(),
      alertCount: 0,
      findingCount: createdFindings.length,
      hostCount: report.hosts.length,
      openPortCount: report.ports.filter((p) => p.state === 'open').length,
      rawOutput: text,
    };

    commit((prev) => {
      let next: Workspace = { ...prev, recon: [...prev.recon, ...reconRows], findings: [...prev.findings, ...createdFindings], scans: [scan, ...prev.scans] };
      if (createdFindings.length) next = appendSnapshot(next, assessmentId);
      next = withActivity(next, 'Imported Nmap report', fileName);
      return next;
    });
    const openCount = report.ports.filter((p) => p.state === 'open').length;
    toast(`Imported Nmap results: ${report.hosts.length} host${report.hosts.length === 1 ? '' : 's'}, ${openCount} open port${openCount === 1 ? '' : 's'}.`, 'success');
    return { findingsCreated: createdFindings.length, skipped: 0, scanId };
  };

  const previewNuclei: AppStoreValue['previewNuclei'] = (assessmentId, text) => {
    const report: NucleiReport = parseNucleiReport(text);
    const existing = workspaceRef.current.findings.filter((f) => f.assessmentId === assessmentId && f.source === 'Nuclei');
    const { fresh, duplicates: existingDuplicates } = dedupeNucleiResults(existing, report.results);
    const bySeverity: Record<Severity, number> = {
      Critical: 0,
      High: 0,
      Medium: 0,
      Low: 0,
      Informational: 0,
    };
    for (const r of report.results) {
      bySeverity[r.severity] += 1;
    }
    return {
      total: report.results.length + report.duplicates,
      newCount: fresh.length,
      duplicateCount: report.duplicates + existingDuplicates,
      bySeverity,
    };
  };

  const importNuclei: AppStoreValue['importNuclei'] = (assessmentId, fileName, text) => {
    const report = parseNucleiReport(text);
    const cur = workspaceRef.current;
    const existing = cur.findings.filter((f) => f.assessmentId === assessmentId && f.source === 'Nuclei');
    const { fresh, duplicates: existingDuplicates } = dedupeNucleiResults(existing, report.results);
    const totalDuplicates = report.duplicates + existingDuplicates;
    const ids = nextIds('F-', cur.findings, fresh.length);
    const today = todayISO();

    const created: Finding[] = fresh.map((r, i) => ({
      id: ids[i],
      assessmentId,
      severity: r.severity,
      status: 'Pending',
      title: r.name,
      endpoint: r.matchedAt || r.host,
      source: 'Nuclei',
      date: today,
      evidence: buildNucleiEvidence(r),
      description: r.description,
      reference: r.reference,
      fix: r.remediation ?? 'Review the matched Nuclei template and remediate the underlying weakness.',
      ai: '',
      pluginId: r.templateId,
    }));

    const scanId = nextId('S-', cur.scans);
    const scan: Scan = {
      id: scanId,
      assessmentId,
      targetName: cur.targets.find((t) => t.assessmentId === assessmentId)?.name ?? '—',
      tool: 'Nuclei',
      status: 'completed',
      sourceFile: fileName,
      importedAt: timestampNow(),
      alertCount: 0,
      findingCount: created.length,
      hostCount: 0,
      openPortCount: 0,
      issueCount: report.results.length,
      rawOutput: text,
    };

    commit((prev) => {
      let next: Workspace = { ...prev, findings: [...prev.findings, ...created], scans: [scan, ...prev.scans] };
      if (created.length > 0) next = appendSnapshot(next, assessmentId);
      next = withActivity(next, 'Imported Nuclei report', fileName);
      return next;
    });

    if (report.results.length === 0) {
      toast('Recorded completed Nuclei scan with 0 results.', 'success');
    } else {
      toast(
        `Imported ${created.length} Nuclei finding${created.length === 1 ? '' : 's'} (${totalDuplicates} duplicate${totalDuplicates === 1 ? '' : 's'} skipped).`,
        'success',
      );
    }

    return { findingsCreated: created.length, skipped: totalDuplicates, scanId };
  };

  const previewSslyze: AppStoreValue['previewSslyze'] = (assessmentId, text) => {
    const report: SslyzeReport = parseSslyzeReport(text);
    const existing = workspaceRef.current.findings.filter((f) => f.assessmentId === assessmentId && f.source === 'SSLyze');
    const { fresh, duplicates: existingDuplicates } = dedupeSslyzeResults(existing, report.results);
    const bySeverity: Record<Severity, number> = {
      Critical: 0,
      High: 0,
      Medium: 0,
      Low: 0,
      Informational: 0,
    };
    for (const r of report.results) {
      bySeverity[r.severity] += 1;
    }
    return {
      total: report.results.length + report.duplicates,
      newCount: fresh.length,
      duplicateCount: report.duplicates + existingDuplicates,
      bySeverity,
    };
  };

  const importSslyze: AppStoreValue['importSslyze'] = (assessmentId, fileName, text) => {
    const report = parseSslyzeReport(text);
    const cur = workspaceRef.current;
    const existing = cur.findings.filter((f) => f.assessmentId === assessmentId && f.source === 'SSLyze');
    const { fresh, duplicates: existingDuplicates } = dedupeSslyzeResults(existing, report.results);
    const totalDuplicates = report.duplicates + existingDuplicates;
    const ids = nextIds('F-', cur.findings, fresh.length);
    const today = todayISO();

    const created: Finding[] = fresh.map((r, i) => ({
      id: ids[i],
      assessmentId,
      severity: r.severity,
      status: 'Pending',
      title: r.title,
      endpoint: r.endpoint,
      source: 'SSLyze',
      date: today,
      evidence: r.evidence,
      description: r.description,
      reference: r.reference,
      fix: r.fix ?? 'Renew or correct the TLS configuration and retest the endpoint with SSLyze.',
      ai: '',
      pluginId: r.ruleId,
    }));

    const scannedEndpoints = new Set(report.results.map((r) => r.endpoint));
    const scanId = nextId('S-', cur.scans);
    const scan: Scan = {
      id: scanId,
      assessmentId,
      targetName: cur.targets.find((t) => t.assessmentId === assessmentId)?.name ?? '—',
      tool: 'SSLyze',
      status: 'completed',
      sourceFile: fileName,
      importedAt: timestampNow(),
      alertCount: 0,
      findingCount: created.length,
      hostCount: scannedEndpoints.size || 1,
      openPortCount: 0,
      issueCount: report.results.length,
      rawOutput: text,
    };

    commit((prev) => {
      let next: Workspace = { ...prev, findings: [...prev.findings, ...created], scans: [scan, ...prev.scans] };
      if (created.length > 0) next = appendSnapshot(next, assessmentId);
      next = withActivity(next, 'Imported SSLyze report', fileName);
      return next;
    });

    if (report.results.length === 0) {
      toast('Recorded completed SSLyze scan with 0 results.', 'success');
    } else {
      toast(
        `Imported ${created.length} SSLyze finding${created.length === 1 ? '' : 's'} (${totalDuplicates} duplicate${totalDuplicates === 1 ? '' : 's'} skipped).`,
        'success',
      );
    }

    return { findingsCreated: created.length, skipped: totalDuplicates, scanId };
  };

  /* ------------------------------- findings ------------------------------ */

  const createFinding: AppStoreValue['createFinding'] = (assessmentId, input) => {
    if (!input.title?.trim() || !input.endpoint?.trim()) {
      toast('Title and endpoint are required.', 'error');
      return null;
    }
    const id = nextId('F-', workspaceRef.current.findings);
    const finding: Finding = {
      id,
      assessmentId,
      severity: input.severity ?? 'Low',
      status: 'Pending',
      title: input.title.trim(),
      endpoint: input.endpoint.trim(),
      source: 'Assessor test',
      date: todayISO(),
      evidence: input.evidence ?? '',
      description: input.description ?? '',
      ai: '',
      fix: input.fix ?? '',
      impact: input.impact ?? '',
    };
    commit((prev) => {
      let next: Workspace = { ...prev, findings: [...prev.findings, finding] };
      next = appendSnapshot(next, assessmentId);
      next = withActivity(next, 'Created finding', id);
      return next;
    });
    toast(`Finding ${id} created.`, 'success');
    return finding;
  };

  const updateFinding: AppStoreValue['updateFinding'] = (id, patch) => {
    commit((prev) => withActivity({ ...prev, findings: prev.findings.map((f) => (f.id === id ? { ...f, ...patch } : f)) }, 'Edited finding', id));
    toast('Finding updated.', 'success');
    return true;
  };

  const deleteFinding: AppStoreValue['deleteFinding'] = (id) => {
    const f = workspaceRef.current.findings.find((x) => x.id === id);
    if (!f) return false;
    deletedRef.current = workspaceRef.current;
    commit((prev) => {
      let next = withActivity({ ...prev, findings: prev.findings.filter((x) => x.id !== id) }, 'Deleted finding', id);
      next = appendSnapshot(next, f.assessmentId);
      return next;
    });
    toast(`Finding ${id} deleted.`, 'success', { label: 'Undo', onClick: () => undoDelete() });
    return true;
  };

  /* ------------------------------- verdicts ------------------------------ */

  const setVerdict: AppStoreValue['setVerdict'] = (id, status, note) => {
    if (!hasPermission('findings.verify')) {
      toast('You do not have permission to verify findings.', 'error');
      return false;
    }
    if (status === 'Rejected' && !note?.trim()) {
      toast('Rejecting requires a note.', 'error');
      return false;
    }
    const finding = workspaceRef.current.findings.find((f) => f.id === id);
    if (!finding) return false;
    const trimmed = note?.trim();
    commit((prev) => {
      const nextFindings = prev.findings.map((f) =>
        f.id === id
          ? { ...f, status, verdictNote: trimmed ?? f.verdictNote, remediation: status === 'Confirmed' ? f.remediation ?? ({ owner: prev.profile.userName, dueDate: '', status: 'Open' } as Remediation) : f.remediation }
          : f,
      );
      let next: Workspace = { ...prev, findings: nextFindings };
      next = appendSnapshot(next, finding.assessmentId);
      next = withActivity(next, status === 'Confirmed' ? 'Confirmed' : status === 'Rejected' ? 'Rejected' : 'Reset to pending', id);
      return next;
    });
    toast(`${id}: ${status}`, 'success');
    return true;
  };

  const addNote: AppStoreValue['addNote'] = (id, note) => {
    if (!hasPermission('findings.update')) {
      toast('You do not have permission to edit findings.', 'error');
      return false;
    }
    if (!note.trim()) return false;
    commit((prev) => withActivity({ ...prev, findings: prev.findings.map((f) => (f.id === id ? { ...f, verdictNote: note.trim() } : f)) }, 'Note added', id));
    toast('Note added.', 'success');
    return true;
  };

  const resetToPending: AppStoreValue['resetToPending'] = (id) => setVerdict(id, 'Pending');

  const setRemediation: AppStoreValue['setRemediation'] = (id, patch) => {
    if (!hasPermission('findings.remediate')) {
      toast('You do not have permission to manage remediation.', 'error');
      return false;
    }
    if (patch.status === 'Fixed') {
      toast('Use "Mark Fixed" to mark a finding Fixed (requires a retest note and Assessor/Admin role).', 'error');
      return false;
    }
    commit((prev) =>
      withActivity(
        {
          ...prev,
          findings: prev.findings.map((f) =>
            f.id === id
              ? { ...f, remediation: { owner: f.remediation?.owner ?? '', dueDate: f.remediation?.dueDate ?? '', status: f.remediation?.status ?? ('Open' as RemediationStatus), retestNote: f.remediation?.retestNote, ...patch } }
              : f,
          ),
        },
        'Updated remediation',
        id,
      ),
    );
    toast('Remediation updated.', 'success');
    return true;
  };

  const markFixed: AppStoreValue['markFixed'] = (id, retestNote) => {
    if (!canMarkFixed) {
      toast('You do not have permission to mark findings Fixed.', 'error');
      return false;
    }
    if (!retestNote.trim()) {
      toast('A retest note is required to mark Fixed.', 'error');
      return false;
    }
    const finding = workspaceRef.current.findings.find((f) => f.id === id);
    if (!finding) return false;
    commit((prev) => {
      const nextFindings = prev.findings.map((f) => (f.id === id ? { ...f, remediation: { owner: f.remediation?.owner ?? '', dueDate: f.remediation?.dueDate ?? '', status: 'Fixed' as const, retestNote: retestNote.trim() } } : f));
      let next: Workspace = { ...prev, findings: nextFindings };
      next = appendSnapshot(next, finding.assessmentId);
      next = withActivity(next, 'Marked Fixed', id);
      return next;
    });
    toast(`${id}: Fixed`, 'success');
    return true;
  };

  /* ------------------------------ AI assessor ----------------------------- */

  const runAiInterpretation: AppStoreValue['runAiInterpretation'] = async (id) => {
    if (!hasPermission('ai.run')) {
      toast('You do not have permission to run AI analysis.', 'error');
      return false;
    }
    const finding = workspaceRef.current.findings.find((f) => f.id === id);
    if (!finding) return false;
    try {
      const result = await runAi('interpret', finding);
      const interpretation = result.interpretation;
      if (!interpretation) throw new Error('The AI returned no interpretation.');
      const cfg = getAiConfig();
      commit((prev) =>
        withActivity(
          {
            ...prev,
            findings: prev.findings.map((f) =>
              f.id === id ? { ...f, aiAnalysis: interpretation, aiModel: aiModelLabel(cfg), aiGeneratedAt: timestampNow() } : f,
            ),
          },
          'AI interpretation',
          id,
        ),
      );
      toast('AI interpretation added · not verified.', 'success');
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'AI analysis failed.', 'error');
      return false;
    }
  };

  const runAiRemediation: AppStoreValue['runAiRemediation'] = async (id) => {
    if (!hasPermission('ai.run')) {
      toast('You do not have permission to run AI analysis.', 'error');
      return false;
    }
    const finding = workspaceRef.current.findings.find((f) => f.id === id);
    if (!finding) return false;
    try {
      const result = await runAi('remediate', finding);
      const remediation = result.remediation;
      if (!remediation) throw new Error('The AI returned no remediation.');
      const cfg = getAiConfig();
      commit((prev) =>
        withActivity(
          {
            ...prev,
            findings: prev.findings.map((f) =>
              f.id === id ? { ...f, aiRemediation: remediation, aiModel: aiModelLabel(cfg), aiGeneratedAt: timestampNow() } : f,
            ),
          },
          'AI remediation',
          id,
        ),
      );
      toast('AI remediation added · not verified.', 'success');
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'AI remediation failed.', 'error');
      return false;
    }
  };

  /* ------------------------------ checklists ----------------------------- */

  const createChecklist: AppStoreValue['createChecklist'] = (assessmentId, name, itemLabels) => {
    if (!name.trim() || itemLabels.length === 0) {
      toast('Checklist name and at least one item are required.', 'error');
      return false;
    }
    const id = nextId('CL-', workspaceRef.current.checklists, 1);
    const checklist: Checklist = {
      id,
      assessmentId,
      name: name.trim(),
      items: itemLabels.map((label, i) => ({ id: String(i + 1), label: label.trim(), status: 'Not tested' as const, note: '' })),
    };
    commit((prev) => withActivity({ ...prev, checklists: [...prev.checklists, checklist] }, 'Created checklist', id));
    toast(`Checklist "${checklist.name}" created.`, 'success');
    return true;
  };

  const updateChecklist: AppStoreValue['updateChecklist'] = (id, name) => {
    if (!name.trim()) return false;
    commit((prev) => withActivity({ ...prev, checklists: prev.checklists.map((c) => (c.id === id ? { ...c, name: name.trim() } : c)) }, 'Renamed checklist', id));
    toast('Checklist updated.', 'success');
    return true;
  };

  const deleteChecklist: AppStoreValue['deleteChecklist'] = (id) => {
    if (!workspaceRef.current.checklists.some((c) => c.id === id)) return false;
    deletedRef.current = workspaceRef.current;
    commit((prev) => withActivity({ ...prev, checklists: prev.checklists.filter((c) => c.id !== id) }, 'Deleted checklist', id));
    toast('Checklist deleted.', 'success', { label: 'Undo', onClick: () => undoDelete() });
    return true;
  };

  const setChecklistItem: AppStoreValue['setChecklistItem'] = (checklistId, itemId, status, note) => {
    if (!hasPermission('checklists.manage')) {
      toast('You do not have permission to manage checklists.', 'error');
      return false;
    }
    commit((prev) =>
      withActivity(
        { ...prev, checklists: prev.checklists.map((c) => (c.id === checklistId ? { ...c, items: c.items.map((i) => (i.id === itemId ? { ...i, status, note: note ?? i.note } : i)) } : c)) },
        'Updated checklist',
        checklistId,
      ),
    );
    return true;
  };

  /* --------------------------- data management --------------------------- */

  const exportWorkspace: AppStoreValue['exportWorkspace'] = async () => {
    if (!hasPermission('data.export')) {
      const message = 'You do not have permission to export workspace data.';
      toast(message, 'error');
      throw new Error(message);
    }

    // Export the server state only after any queued autosaves have settled.
    await persistChainRef.current.catch(() => undefined);
    return repository.exportWorkspace();
  };

  const importWorkspace: AppStoreValue['importWorkspace'] = async (json) => {
    if (!hasPermission('data.import')) {
      toast('You do not have permission to import workspace data.', 'error');
      return false;
    }

    try {
      const ws = await enqueuePersist(() => repository.importWorkspace(json));
      saveGenerationRef.current += 1;
      workspaceRef.current = ws;
      setWorkspace(ws);
      setSelectedAssessmentId(ws.assessments[0]?.id ?? null);
      skipNextSaveRef.current = true;
      setSaveError(null);
      toast('Workspace imported.', 'success');
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not import workspace.', 'error');
      return false;
    }
  };

  const clearAllData: AppStoreValue['clearAllData'] = async () => {
    if (!hasPermission('data.purge')) {
      toast('You do not have permission to clear all workspace data.', 'error');
      return false;
    }

    const previous = workspaceRef.current;
    try {
      await enqueuePersist(() => repository.clear());
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not clear workspace data.', 'error');
      return false;
    }

    // Any save queued behind the clear contains the data we just removed.
    saveGenerationRef.current += 1;
    deletedRef.current = previous;
    const next = emptyWorkspace();
    next.profile = { ...previous.profile };
    skipNextSaveRef.current = true;
    commit((prev) => withActivity({ ...next, profile: prev.profile }, 'Cleared all data', 'workspace'));
    setSelectedAssessmentId(null);
    setSaveError(null);
    toast('All data cleared.', 'success', { label: 'Undo', onClick: () => undoDelete() });
    return true;
  };

  const undoDelete = (): boolean => {
    if (!deletedRef.current) return false;
    workspaceRef.current = deletedRef.current;
    setWorkspace(deletedRef.current);
    deletedRef.current = null;
    toast('Restored.', 'success');
    return true;
  };

  const value: AppStoreValue = {
    assessments,
    targets,
    scans,
    recon,
    findings,
    checklists,
    activity,
    snapshots,
    selectedAssessmentId: effectiveId,
    selectedAssessment,
    role,
    userName,
    loading,
    error,
    saveError,
    saving,
    toasts,
    selectedFindings,
    score,
    band,
    hasFindings,
    pendingCount,
    canMutate,
    canMarkFixed,
    isAdmin,
    ai: aiStatus(),
    aiProvider,
    setAiProvider,
    selectAssessment,
    setUserName,
    setIdentity,
    createAssessment,
    updateAssessment,
    deleteAssessment,
    createTarget,
    updateTarget,
    deleteTarget,
    deleteScan,
    previewZap,
    importZap,
    previewNmap,
    importNmap,
    previewNuclei,
    importNuclei,
    previewSslyze,
    importSslyze,
    createFinding,
    updateFinding,
    deleteFinding,
    setVerdict,
    addNote,
    resetToPending,
    setRemediation,
    markFixed,
    runAiInterpretation,
    runAiRemediation,
    createChecklist,
    updateChecklist,
    deleteChecklist,
    setChecklistItem,
    exportWorkspace,
    importWorkspace,
    clearAllData,
    undoDelete,
    retrySave,
    reloadWorkspace: loadWorkspaceData,
    toast,
    dismissToast,
  };

  return <AppStore.Provider value={value}>{children}</AppStore.Provider>;
}

export function useAppStore(): AppStoreValue {
  const ctx = useContext(AppStore);
  if (!ctx) throw new Error('useAppStore must be used within AppStoreProvider');
  return ctx;
}
