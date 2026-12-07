// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { repository, emptyWorkspace, parseWorkspace } from './repository';
import type { Workspace } from '../types';

function sampleWorkspace(): Workspace {
  const ws = emptyWorkspace();
  ws.assessments = [{ id: 'A-001', name: 'Test', targetId: null, status: 'Draft', created: '2026-12-01', updated: '2026-12-01', assessor: 'Assessor' }];
  ws.findings = [{ id: 'F-001', assessmentId: 'A-001', severity: 'High', status: 'Pending', title: 'Finding', endpoint: 'GET /', source: 'Assessor test', date: '2026-12-01', evidence: '', ai: '', fix: '' }];
  return ws;
}

describe('repository', () => {
  beforeEach(async () => {
    await repository.clear();
  });

  it('starts empty', async () => {
    const ws = await repository.loadWorkspace();
    expect(ws.assessments).toEqual([]);
    expect(ws.findings).toEqual([]);
    expect(ws.profile.role).toBe('Admin');
  });

  it('saveWorkspace / loadWorkspace round-trips', async () => {
    const ws = sampleWorkspace();
    await repository.saveWorkspace(ws);
    const loaded = await repository.loadWorkspace();
    expect(loaded.assessments).toHaveLength(1);
    expect(loaded.findings[0].id).toBe('F-001');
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
