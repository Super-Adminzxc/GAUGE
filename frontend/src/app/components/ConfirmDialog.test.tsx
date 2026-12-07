// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ConfirmDialog } from './ConfirmDialog';

afterEach(cleanup);

function FormHarness() {
  const [value, setValue] = useState('');
  return (
    <ConfirmDialog
      open
      title="New assessment"
      message="Create a draft assessment."
      confirmLabel="Create"
      onCancel={() => {}}
      onConfirm={() => {}}
    >
      <label>
        Name
        <input value={value} onChange={(e) => setValue(e.target.value)} />
      </label>
    </ConfirmDialog>
  );
}

describe('ConfirmDialog focus behaviour', () => {
  it('focuses the first field when the dialog opens', () => {
    render(<FormHarness />);
    expect(document.activeElement).toBe(screen.getByRole('textbox'));
  });

  it('keeps focus in the field while the parent re-renders on every keystroke', () => {
    render(<FormHarness />);
    const input = screen.getByRole('textbox') as HTMLInputElement;

    fireEvent.change(input, { target: { value: 'a' } });
    expect(document.activeElement).toBe(input);

    fireEvent.change(input, { target: { value: 'ab' } });
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('ab');
  });

  it('falls back to the cancel button when there are no fields', () => {
    render(<ConfirmDialog open title="Delete?" message="Are you sure?" onCancel={() => {}} onConfirm={() => {}} />);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
  });
});
