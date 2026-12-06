// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { AppStoreProvider, useAppStore } from './AppStore';
import { repository } from '../data/repository';

function Harness() {
  const s = useAppStore();
  const [findingId, setFindingId] = useState<string | null>(null);
  return (
    <div>
      <span data-testid="loading">{String(s.loading)}</span>
      <span data-testid="score">{s.score}</span>
      <span data-testid="band">{s.band}</span>
      <span data-testid="pending">{s.pendingCount}</span>
      <span data-testid="hasFindings">{String(s.hasFindings)}</span>
      <button
        data-testid="setup"
        onClick={() => {
          const a = s.createAssessment({ name: 'Test assessment', assessor: 'Assessor' });
          if (a) {
            const f = s.createFinding(a.id, { severity: 'High', title: 'Test finding', endpoint: 'GET /' });
            if (f) setFindingId(f.id);
          }
        }}
      >
        setup
      </button>
      <button data-testid="confirm" onClick={() => { if (findingId) s.setVerdict(findingId, 'Confirmed'); }}>confirm</button>
      <button data-testid="fix" onClick={() => { if (findingId) s.markFixed(findingId, 'retested ok'); }}>fix</button>
      <button data-testid="fix-no-note" onClick={() => { if (findingId) s.markFixed(findingId, ''); }}>fix-no-note</button>
      <button data-testid="reject-no-note" onClick={() => { if (findingId) s.setVerdict(findingId, 'Rejected'); }}>reject-no-note</button>
      <button data-testid="viewer" onClick={() => s.setRole('Viewer')}>viewer</button>
    </div>
  );
}

async function renderHarness() {
  const utils = render(
    <AppStoreProvider>
      <Harness />
    </AppStoreProvider>,
  );
  await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
  return utils;
}

describe('AppStore (empty start, scoring, Fixed rule, roles)', () => {
  beforeEach(async () => {
    cleanup();
    await repository.clear();
  });

  it('starts empty: score 100, no findings, no pending', async () => {
    await renderHarness();
    expect(screen.getByTestId('score').textContent).toBe('100');
    expect(screen.getByTestId('band').textContent).toBe('Strong');
    expect(screen.getByTestId('hasFindings').textContent).toBe('false');
    expect(screen.getByTestId('pending').textContent).toBe('0');
  });

  it('a Pending High finding does not deduct', async () => {
    await renderHarness();
    fireEvent.click(screen.getByTestId('setup'));
    expect(screen.getByTestId('hasFindings').textContent).toBe('true');
    expect(screen.getByTestId('score').textContent).toBe('100');
  });

  it('confirming a High finding deducts 15; marking Fixed returns it', async () => {
    await renderHarness();
    fireEvent.click(screen.getByTestId('setup'));
    fireEvent.click(screen.getByTestId('confirm'));
    expect(screen.getByTestId('score').textContent).toBe('85');
    fireEvent.click(screen.getByTestId('fix'));
    expect(screen.getByTestId('score').textContent).toBe('100');
  });

  it('marking Fixed requires a retest note (rule enforced)', async () => {
    await renderHarness();
    fireEvent.click(screen.getByTestId('setup'));
    fireEvent.click(screen.getByTestId('confirm'));
    fireEvent.click(screen.getByTestId('fix-no-note'));
    expect(screen.getByTestId('score').textContent).toBe('85'); // still deducting
  });

  it('rejecting requires a note', async () => {
    await renderHarness();
    fireEvent.click(screen.getByTestId('setup'));
    fireEvent.click(screen.getByTestId('reject-no-note'));
    expect(screen.getByTestId('pending').textContent).toBe('1'); // still pending
  });

  it('Viewer cannot change data', async () => {
    await renderHarness();
    fireEvent.click(screen.getByTestId('setup'));
    fireEvent.click(screen.getByTestId('viewer'));
    fireEvent.click(screen.getByTestId('confirm'));
    expect(screen.getByTestId('score').textContent).toBe('100'); // unchanged
    expect(screen.getByTestId('pending').textContent).toBe('1');
  });
});
