// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { ruleLabelForSource } from './Findings';
import { SOURCES } from '../../types';

describe('Findings scanner rule labels', () => {
  it('labels SSLyze findings with SSLyze check', () => {
    expect(ruleLabelForSource('SSLyze')).toBe('SSLyze check');
  });

  it('keeps existing scanner source labels and falls back to Scanner rule', () => {
    expect(ruleLabelForSource('OWASP ZAP')).toBe('ZAP plugin');
    expect(ruleLabelForSource('Nuclei')).toBe('Nuclei template');
    expect(ruleLabelForSource('Nmap')).toBe('Scanner rule');
    expect(ruleLabelForSource('Unknown scanner')).toBe('Scanner rule');
  });

  it('includes SSLyze as a finding source', () => {
    expect(SOURCES).toContain('SSLyze');
  });
});
