// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SessionProvider } from '../../auth/SessionContext';
import type { AuthSession } from '../../auth/types';
import { AppStoreProvider } from '../../store/AppStore';
import { repository } from '../../data/repository';
import { Settings } from './Settings';

vi.mock('../../data/repository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../data/repository')>();
  const { createMemoryRepository } = await import('../../test/memoryRepository');

  return { ...actual, repository: createMemoryRepository() };
});

function sessionWith(permissions: string[]): AuthSession {
  return {
    user: {
      id: 'user-settings',
      name: 'Settings User',
      email: 'settings@gauge.test',
      status: 'active',
      email_verified_at: null,
      last_login_at: null,
      created_at: null,
    },
    memberships: [
      {
        workspace: { id: 'workspace-1', name: 'Test Workspace', slug: 'test' },
        role: { key: 'admin', name: 'Admin', level: 100 },
        joined_at: null,
      },
    ],
    active_workspace: {
      id: 'workspace-1',
      name: 'Test Workspace',
      slug: 'test',
      role: { key: 'admin', name: 'Admin', level: 100 },
      permissions,
    },
  };
}

async function renderDataTab(permissions: string[]) {
  render(
    <SessionProvider initialSession={sessionWith(permissions)}>
      <AppStoreProvider>
        <Settings />
      </AppStoreProvider>
    </SessionProvider>,
  );

  await waitFor(() => expect(screen.queryByText(/Loading settings/)).toBeNull());
  fireEvent.click(screen.getByRole('tab', { name: 'Data' }));
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole('button', { name }) as HTMLButtonElement;
}

describe('Settings data tab', () => {
  beforeEach(async () => {
    cleanup();
    await repository.clear();
  });

  it('disables data actions without the matching server permissions', async () => {
    await renderDataTab([]);

    expect(button('Export workspace').disabled).toBe(true);
    expect(button('Import workspace').disabled).toBe(true);
    expect(button('Clear all data').disabled).toBe(true);
    expect(screen.getByText('Your role cannot export workspace data.')).toBeTruthy();
    expect(screen.getByText('Your role cannot import workspace data.')).toBeTruthy();
    expect(screen.getByText('Your role cannot clear all workspace data.')).toBeTruthy();
  });

  it('enables data actions with export, import and purge permissions', async () => {
    await renderDataTab(['data.export', 'data.import', 'data.purge']);

    expect(button('Export workspace').disabled).toBe(false);
    expect(button('Import workspace').disabled).toBe(false);
    expect(button('Clear all data').disabled).toBe(false);
    expect(screen.queryByText('Your role cannot export workspace data.')).toBeNull();
    expect(screen.queryByText('Your role cannot import workspace data.')).toBeNull();
    expect(screen.queryByText('Your role cannot clear all workspace data.')).toBeNull();
  });
});
