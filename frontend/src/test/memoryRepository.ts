import { DEFAULT_PROFILE, type Workspace } from '../types';

function emptyWorkspace(): Workspace {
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

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** In-memory repository used by UI tests so they do not need a server. */
export function createMemoryRepository() {
  let workspace = emptyWorkspace();

  return {
    async loadWorkspace(): Promise<Workspace> {
      return clone(workspace);
    },

    async saveWorkspace(next: Workspace): Promise<void> {
      workspace = clone(next);
    },

    async exportWorkspace(): Promise<string> {
      return JSON.stringify(workspace, null, 2);
    },

    async importWorkspace(json: string): Promise<Workspace> {
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch {
        throw new Error('That file is not valid JSON.');
      }

      const candidate = parsed as Partial<Workspace>;
      if (!candidate || typeof candidate !== 'object' || !Array.isArray(candidate.findings)) {
        throw new Error('That file is not a GAUGE workspace backup.');
      }

      workspace = {
        ...emptyWorkspace(),
        ...candidate,
        profile: { ...DEFAULT_PROFILE, ...(candidate.profile ?? {}) },
      };

      return clone(workspace);
    },

    async clear(): Promise<void> {
      workspace = emptyWorkspace();
    },
  };
}
