// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { repository, emptyWorkspace, parseWorkspace } from './repository';
import type { Workspace } from '../types';

const ENDPOINT = '/api/v1/workspace-data';

function sampleWorkspace(): Workspace {
  const ws = emptyWorkspace();
  ws.assessments = [{ id: 'A-001', name: 'Test', targetId: null, status: 'Draft', created: '2026-12-01', updated: '2026-12-01', assessor: 'Assessor' }];
  ws.findings = [{ id: 'F-001', assessmentId: 'A-001', severity: 'High', status: 'Pending', title: 'Finding', endpoint: 'GET /', source: 'Assessor test', date: '2026-12-01', evidence: '', ai: '', fix: '' }];
  return ws;
}

describe('repository', () => {
  let serverWorkspace: Workspace;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    serverWorkspace = emptyWorkspace();
    window.localStorage.clear();

    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url.endsWith('/sanctum/csrf-cookie')) {
        return new Response(null, { status: 204 });
      }

      if (url.endsWith(ENDPOINT)) {
        if (init?.method === 'PUT') {
          serverWorkspace = JSON.parse(String(init.body)) as Workspace;
        }

        return new Response(JSON.stringify({ data: serverWorkspace }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ message: 'Not found.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it('starts empty from the server', async () => {
    const ws = await repository.loadWorkspace();
    expect(ws.assessments).toEqual([]);
    expect(ws.findings).toEqual([]);
    expect(ws.profile.role).toBe('Admin');
    expect(fetchMock).toHaveBeenCalledWith(ENDPOINT, expect.objectContaining({ method: 'GET' }));
  });

  it('saveWorkspace / loadWorkspace round-trips through the API', async () => {
    const ws = sampleWorkspace();
    await repository.saveWorkspace(ws);
    const loaded = await repository.loadWorkspace();
    expect(loaded.assessments).toHaveLength(1);
    expect(loaded.findings[0].id).toBe('F-001');
    expect(fetchMock).toHaveBeenCalledWith(ENDPOINT, expect.objectContaining({ method: 'PUT' }));
  });

  it('clear resets the workspace', async () => {
    await repository.saveWorkspace(sampleWorkspace());
    await repository.clear();
    const ws = await repository.loadWorkspace();
    expect(ws.assessments).toEqual([]);
  });

  it('importWorkspace / exportWorkspace round-trips', async () => {
    const ws = sampleWorkspace();
    const json = JSON.stringify(ws);
    await repository.importWorkspace(json);
    const exported = await repository.exportWorkspace();
    expect(JSON.parse(exported).assessments).toHaveLength(1);
  });

  it('migrates legacy localStorage data once when the server is empty', async () => {
    const legacy = sampleWorkspace();
    window.localStorage.setItem('gauge.workspace.v1', JSON.stringify(legacy));

    const loaded = await repository.loadWorkspace();

    expect(loaded.assessments).toHaveLength(1);
    expect(serverWorkspace.assessments).toHaveLength(1);
    expect(window.localStorage.getItem('gauge.workspace.v1')).toBeNull();
  });

  it('does not overwrite non-empty server data with legacy localStorage data', async () => {
    serverWorkspace = sampleWorkspace();
    serverWorkspace.assessments[0].name = 'Server assessment';
    window.localStorage.setItem('gauge.workspace.v1', JSON.stringify(sampleWorkspace()));

    const loaded = await repository.loadWorkspace();

    expect(loaded.assessments[0].name).toBe('Server assessment');
    expect(window.localStorage.getItem('gauge.workspace.v1')).not.toBeNull();
  });

  it('importWorkspace rejects invalid JSON', async () => {
    await expect(repository.importWorkspace('nope')).rejects.toThrow(/not valid JSON/);
  });
});

describe('parseWorkspace', () => {
  it('fills defaults for missing collections', () => {
    const ws = parseWorkspace(JSON.stringify({ findings: [] }));
    expect(ws.assessments).toEqual([]);
    expect(ws.profile.role).toBe('Admin');
  });

  it('rejects a non-workspace object', () => {
    expect(() => parseWorkspace(JSON.stringify({ hello: 'world' }))).toThrow(/not a GAUGE workspace/);
  });
});
