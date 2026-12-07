/**
 * Repository layer: the single persistence boundary the app talks to.
 *
 * Today it is backed by localStorage (the data set is small), but every method
 * is async and shaped to match the planned `/api/v1/*` endpoints so it can be
 * swapped for real HTTP calls without touching the UI.
 *
 * Endpoint shape kept in mind:
 *   scans/import/zap · scans · findings · findings/{id}/verify · reports · targets
 */

import { DEFAULT_PROFILE, type Workspace } from '../types';

const STORAGE_KEY = 'gauge.workspace.v1';

/* ---------- storage abstraction (localStorage + in-memory fallback) ---------- */

const memory = new Map<string, string>();

function readRaw(): string | null {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return v !== null ? v : (memory.get(STORAGE_KEY) ?? null);
  } catch {
    return memory.get(STORAGE_KEY) ?? null;
  }
}

function writeRaw(value: string): void {
  memory.set(STORAGE_KEY, value);
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    /* localStorage unavailable — in-memory fallback keeps the session working. */
  }
}

function clearRaw(): void {
  memory.delete(STORAGE_KEY);
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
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
  const base = emptyWorkspace();
  const pick = <T>(key: keyof Workspace, fallback: T): T => (ws[key] as T) ?? fallback;
  return {
    assessments: pick('assessments', base.assessments),
    targets: pick('targets', base.targets),
    scans: pick('scans', base.scans),
    recon: pick('recon', base.recon),
    findings: pick('findings', base.findings),
    checklists: pick('checklists', base.checklists),
    activity: pick('activity', base.activity),
    snapshots: pick('snapshots', base.snapshots),
    profile: { ...base.profile, ...(ws.profile ?? {}) },
  };
}

/* ------------------------------ core interface ------------------------------ */

export const repository = {
  async loadWorkspace(): Promise<Workspace> {
    const raw = readRaw();
    if (!raw) return emptyWorkspace();
    try {
      return parseWorkspace(raw);
    } catch {
      // Corrupt local data: start clean rather than crash the app.
      return emptyWorkspace();
    }
  },

  async saveWorkspace(workspace: Workspace): Promise<void> {
    writeRaw(JSON.stringify(workspace));
  },

  async exportWorkspace(): Promise<string> {
    const raw = readRaw();
    if (!raw) return JSON.stringify(emptyWorkspace(), null, 2);
    try {
      return JSON.stringify(parseWorkspace(raw), null, 2);
    } catch {
      return JSON.stringify(emptyWorkspace(), null, 2);
    }
  },

  async importWorkspace(json: string): Promise<Workspace> {
    const workspace = parseWorkspace(json);
    writeRaw(JSON.stringify(workspace));
    return workspace;
  },

  async clear(): Promise<void> {
    clearRaw();
  },
};
