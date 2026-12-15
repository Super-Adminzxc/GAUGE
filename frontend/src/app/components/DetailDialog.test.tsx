// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DetailDialog } from './DetailDialog';

afterEach(cleanup);

describe('DetailDialog', () => {
  it('renders its title and content and focuses the close control', () => {
    render(
      <DetailDialog open title="Finding F-1" onClose={() => {}}>
        <p>Detail body</p>
      </DetailDialog>,
    );

    expect(screen.getByRole('dialog', { name: 'Finding F-1' })).toBeTruthy();
    expect(screen.getByText('Detail body')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close details' }));
  });

  it('closes on Escape and scrim clicks, but not on content clicks', () => {
    const onClose = vi.fn();
    const { container } = render(
      <DetailDialog open title="Scan S-1" onClose={onClose}>
        <p>Detail body</p>
      </DetailDialog>,
    );

    fireEvent.click(screen.getByText('Detail body'));
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(container.querySelector('.dialog-scrim')!);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
