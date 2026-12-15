/**
 * Repository layer: the single persistence boundary the app talks to.
 *
 * The server is authoritative. The whole workspace document is loaded and
 * saved through `/api/v1/workspace-data`; the API stores normalized domain
 * tables. A one-time legacy localStorage import is kept so existing browser
 * data is not lost when the app first loads after the server migration.
 */

import { apiFetch } from '../lib/api';
import { DEFAULT_PROFILE, type Workspace } from '../types';

const LEGACY_STORAGE_KEY = 'gauge.workspace.v1';
const WORKSPACE_ENDPOINT = '/api/v1/workspace-data';

interface WorkspaceResponse {
  data: Workspace;
}

export function emptyWorkspace(): Workspace {
  return {
    assessments: [],
    targets: [],
    scans: [],
    recon: [],
    findings: [],
    checklists: [],
    activity: [],
    snapshots: [],
    profile: { ...DEFAULT_PROFILE },
  };
}

function hydrateWorkspace(input: Partial<Workspace> | null | undefined): Workspace {
  const base = emptyWorkspace();
  const pick = <T>(key: keyof Workspace, fallback: T): T => (input?.[key] as T) ?? fallback;

  return {
    assessments: pick('assessments', base.assessments),
    targets: pick('targets', base.targets),
    scans: pick('scans', base.scans),
    recon: pick('recon', base.recon),
    findings: pick('findings', base.findings),
    checklists: pick('checklists', base.checklists),
    activity: pick('activity', base.activity),
    snapshots: pick('snapshots', base.snapshots),
    profile: { ...base.profile, ...(input?.profile ?? {}) },
  };
}

/** Parse and validate a workspace JSON document; throws a friendly Error. */
export function parseWorkspace(json: string): Workspace {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  const ws = data as Partial<Workspace>;
  if (!ws || typeof ws !== 'object' || !Array.isArray(ws.findings)) {
    throw new Error('That file is not a GAUGE workspace backup.');
  }

  return hydrateWorkspace(ws);
}

function isEmptyWorkspace(workspace: Workspace): boolean {
  return (
    workspace.assessments.length === 0 &&
    workspace.targets.length === 0 &&
    workspace.scans.length === 0 &&
    workspace.recon.length === 0 &&
    workspace.findings.length === 0 &&
    workspace.checklists.length === 0 &&
    workspace.snapshots.length === 0
  );
}

function readLegacyRaw(): string | null {
  try {
    return window.localStorage.getItem(LEGACY_STORAGE_KEY);
  } catch {
    return null;
  }
}

function clearLegacyRaw(): void {
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

async function fetchWorkspace(): Promise<Workspace> {
  const response = await apiFetch<WorkspaceResponse>(WORKSPACE_ENDPOINT);
  return hydrateWorkspace(response.data);
}

async function saveWorkspaceDocument(workspace: Workspace): Promise<Workspace> {
  const response = await apiFetch<WorkspaceResponse>(WORKSPACE_ENDPOINT, {
    method: 'PUT',
    json: workspace,
  });

  return hydrateWorkspace(response.data);
}

/** Move legacy browser data to the server once, without overwriting real data. */
async function migrateLegacyWorkspace(serverWorkspace: Workspace): Promise<Workspace> {
  const raw = readLegacyRaw();
  if (!raw || !isEmptyWorkspace(serverWorkspace)) return serverWorkspace;

  let legacy: Workspace;
  try {
    legacy = parseWorkspace(raw);
  } catch {
    return serverWorkspace;
  }

  const saved = await saveWorkspaceDocument(legacy);
  clearLegacyRaw();
  return saved;
}

export const repository = {
  async loadWorkspace(): Promise<Workspace> {
    const serverWorkspace = await fetchWorkspace();
    return migrateLegacyWorkspace(serverWorkspace);
  },

  async saveWorkspace(workspace: Workspace): Promise<void> {
    await saveWorkspaceDocument(workspace);
  },

  async exportWorkspace(): Promise<string> {
    const workspace = await fetchWorkspace();
    return JSON.stringify(workspace, null, 2);
  },

  async importWorkspace(json: string): Promise<Workspace> {
    return saveWorkspaceDocument(parseWorkspace(json));
  },

  async clear(): Promise<void> {
    clearLegacyRaw();
    await saveWorkspaceDocument(emptyWorkspace());
  },
};
