import { describe, expect, it } from 'vitest';
import { plainText } from './text';

describe('plainText', () => {
  it('turns ZAP HTML into readable text and decodes entities', () => {
    const out = plainText('<p>Use <strong>HTTPS</strong>.</p><p>Then &amp; retest &lt;now&gt;.</p>');
    expect(out).toContain('HTTPS');
    expect(out).toContain('& retest <now>');
    expect(out).not.toContain('<p>');
  });

  it('returns an empty string for empty input', () => {
    expect(plainText(undefined)).toBe('');
    expect(plainText('')).toBe('');
  });
});
