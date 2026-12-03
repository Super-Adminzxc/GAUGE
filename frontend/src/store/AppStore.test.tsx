// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';

afterEach(cleanup);
import { AppStoreProvider, useAppStore } from './AppStore';

function Harness() {
  const s = useAppStore();
  return (
    <div>
      <span data-testid="score">{s.score}</span>
      <span data-testid="band">{s.band}</span>
      <span data-testid="pending">{s.pendingCount}</span>
      <button data-testid="confirm-f002" onClick={() => s.setVerdict('F-002', 'Confirmed')}>confirm</button>
      <button data-testid="reject-f002" onClick={() => s.setVerdict('F-002', 'Rejected', 'note')}>reject</button>
      <button data-testid="reject-no-note" onClick={() => s.setVerdict('F-002', 'Rejected')}>reject-no-note</button>
      <button data-testid="fix-f002" onClick={() => s.markFixed('F-002', 'retested ok')}>fix</button>
      <button data-testid="fix-no-note" onClick={() => s.markFixed('F-002', '')}>fix-no-note</button>
      <button data-testid="viewer" onClick={() => s.setRole('Viewer')}>viewer</button>
      <button data-testid="reset" onClick={() => s.resetSampleData()}>reset</button>
    </div>
  );
}

function renderHarness() {
  return render(
    <AppStoreProvider>
      <Harness />
    </AppStoreProvider>,
  );
}

describe('AppStore scoring + roles', () => {
  it('starts at 85, Needs attention', () => {
    renderHarness();
    expect(screen.getByTestId('score').textContent).toBe('85');
    expect(screen.getByTestId('band').textContent).toBe('Needs attention');
  });

  it('confirming F-002 → 77 everywhere; marking Fixed → 85', () => {
    renderHarness();
    fireEvent.click(screen.getByTestId('confirm-f002'));
    expect(screen.getByTestId('score').textContent).toBe('77');
    fireEvent.click(screen.getByTestId('fix-f002'));
    expect(screen.getByTestId('score').textContent).toBe('85');
  });

  it('rejecting F-002 → 85; reject requires a note', () => {
    renderHarness();
    fireEvent.click(screen.getByTestId('reject-no-note'));
    expect(screen.getByTestId('score').textContent).toBe('85'); // rejected pending F-002 → still 85
    expect(screen.getByTestId('pending').textContent).toBe('3'); // not rejected
    fireEvent.click(screen.getByTestId('reject-f002'));
    expect(screen.getByTestId('pending').textContent).toBe('2');
    expect(screen.getByTestId('score').textContent).toBe('85');
  });

  it('marking Fixed requires a retest note', () => {
    renderHarness();
    fireEvent.click(screen.getByTestId('confirm-f002'));
    expect(screen.getByTestId('score').textContent).toBe('77');
    fireEvent.click(screen.getByTestId('fix-no-note'));
    expect(screen.getByTestId('score').textContent).toBe('77'); // blocked
  });

  it('Viewer cannot change data', () => {
    renderHarness();
    fireEvent.click(screen.getByTestId('viewer'));
    fireEvent.click(screen.getByTestId('confirm-f002'));
    expect(screen.getByTestId('score').textContent).toBe('85');
    expect(screen.getByTestId('pending').textContent).toBe('3');
  });

  it('reset sample data restores initial state', () => {
    renderHarness();
    fireEvent.click(screen.getByTestId('confirm-f002'));
    fireEvent.click(screen.getByTestId('reset'));
    expect(screen.getByTestId('score').textContent).toBe('85');
  });
});
