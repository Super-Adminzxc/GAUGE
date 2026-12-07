import { describe, expect, it } from 'vitest';
import { computeScore, scoreBand, SEVERITY_WEIGHTS, STARTING_SCORE } from './scoring';
import type { Finding, Severity, Status } from '../types';

type Scorable = Pick<Finding, 'severity' | 'status'> & { remediation?: Finding['remediation'] };

function make(severity: Severity, status: Status): Scorable {
  return { severity, status };
}

describe('computeScore', () => {
  it('starts at 100 with no findings', () => {
    expect(computeScore([])).toBe(100);
    expect(STARTING_SCORE).toBe(100);
  });

  it('deducts nothing for Pending and Rejected findings', () => {
    expect(
      computeScore([
        make('Critical', 'Pending'),
        make('High', 'Pending'),
        make('Medium', 'Rejected'),
        make('Low', 'Rejected'),
        make('Informational', 'Pending'),
      ]),
    ).toBe(100);
  });

  it('deducts severity weight only for Confirmed findings', () => {
    expect(computeScore([make('Critical', 'Confirmed')])).toBe(75);
    expect(computeScore([make('High', 'Confirmed')])).toBe(85);
    expect(computeScore([make('Medium', 'Confirmed')])).toBe(92);
    expect(computeScore([make('Low', 'Confirmed')])).toBe(97);
    expect(computeScore([make('Informational', 'Confirmed')])).toBe(100);
  });

  it('uses the documented prototype weights', () => {
    expect(SEVERITY_WEIGHTS).toEqual({ Critical: 25, High: 15, Medium: 8, Low: 3, Informational: 0 });
  });

  it('sums weights across multiple confirmed findings', () => {
    expect(computeScore([make('High', 'Confirmed'), make('Medium', 'Confirmed')])).toBe(77);
  });

  it('a Confirmed finding remediated to Fixed no longer deducts', () => {
    expect(computeScore([{ severity: 'High', status: 'Confirmed', remediation: { owner: '', dueDate: '', status: 'Fixed', retestNote: 'retested' } }])).toBe(100);
  });

  it('non-Fixed remediation states on a Confirmed finding still deduct', () => {
    for (const status of ['Open', 'In progress', 'Ready for retest'] as const) {
      expect(computeScore([{ severity: 'Medium', status: 'Confirmed', remediation: { owner: '', dueDate: '', status } }])).toBe(92);
    }
  });

  it('clamps at zero', () => {
    expect(computeScore([make('Critical', 'Confirmed'), make('Critical', 'Confirmed'), make('Critical', 'Confirmed'), make('Critical', 'Confirmed'), make('Critical', 'Confirmed')])).toBe(0);
  });
});

describe('scoreBand', () => {
  it('90–100 Strong', () => {
    expect(scoreBand(100)).toBe('Strong');
    expect(scoreBand(90)).toBe('Strong');
  });
  it('70–89 Needs attention', () => {
    expect(scoreBand(89)).toBe('Needs attention');
    expect(scoreBand(70)).toBe('Needs attention');
  });
  it('0–69 At risk', () => {
    expect(scoreBand(69)).toBe('At risk');
    expect(scoreBand(0)).toBe('At risk');
  });
});
