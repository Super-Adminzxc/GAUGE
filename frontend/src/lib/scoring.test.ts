import { describe, expect, it } from 'vitest';
import { computeScore, scoreBand, SEVERITY_WEIGHTS, STARTING_SCORE } from './scoring';
import { findings, type Finding } from '../data/sample';

function make(severity: Finding['severity'], status: Finding['status']): Pick<Finding, 'severity' | 'status'> {
  return { severity, status };
}

describe('computeScore', () => {
  it('starts at 100 with no findings', () => {
    expect(computeScore([])).toBe(100);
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

  it('a Confirmed finding that is remediated to Fixed no longer deducts (app instructions §3)', () => {
    expect(computeScore([{ severity: 'High', status: 'Confirmed', remediation: { owner: '', dueDate: '', status: 'Fixed', retestNote: 'retested' } }])).toBe(100);
    // Pending/Rejected are unaffected by remediation status.
    expect(computeScore([{ severity: 'High', status: 'Pending', remediation: { owner: '', dueDate: '', status: 'Open' } }])).toBe(100);
  });

  it('non-Fixed remediation states on a Confirmed finding still deduct', () => {
    for (const status of ['Open', 'In progress', 'Ready for retest'] as const) {
      expect(computeScore([{ severity: 'Medium', status: 'Confirmed', remediation: { owner: '', dueDate: '', status } }])).toBe(92);
    }
  });

  it('clamps at zero', () => {
    expect(
      computeScore([make('Critical', 'Confirmed'), make('Critical', 'Confirmed'), make('Critical', 'Confirmed')]),
    ).toBe(25);
    expect(
      computeScore([
        make('Critical', 'Confirmed'),
        make('Critical', 'Confirmed'),
        make('Critical', 'Confirmed'),
        make('Critical', 'Confirmed'),
        make('Critical', 'Confirmed'),
      ]),
    ).toBe(0);
  });

  it('AI-sourced content never changes status on its own; only human verdicts do', () => {
    // Sample data ships with one human-Confirmed finding; everything else Pending.
    expect(computeScore(findings)).toBe(STARTING_SCORE - SEVERITY_WEIGHTS.High);
  });

  describe('sample data acceptance checks (§11)', () => {
    const confirmed = (id: string) => findings.map((f) => (f.id === id ? { ...f, status: 'Confirmed' as const } : f));

    it('initial score is 85', () => {
      expect(computeScore(findings)).toBe(85);
    });

    it('confirming F-002 changes the score to 77', () => {
      expect(computeScore(confirmed('F-002'))).toBe(77);
    });

    it('rejecting F-002 returns to 85', () => {
      const rejected = findings.map((f) => (f.id === 'F-002' ? { ...f, status: 'Rejected' as const } : f));
      expect(computeScore(rejected)).toBe(85);
    });

    it('confirming F-002 then marking it Fixed returns to 85', () => {
      const confirmedF2 = confirmed('F-002');
      expect(computeScore(confirmedF2)).toBe(77);
      const fixedF2 = confirmedF2.map((f) =>
        f.id === 'F-002' ? { ...f, remediation: { owner: '', dueDate: '', status: 'Fixed' as const, retestNote: 'retested' } } : f,
      );
      expect(computeScore(fixedF2)).toBe(85);
    });

    it('confirming all four gives 66, At risk', () => {
      const all = findings.map((f) => ({ ...f, status: 'Confirmed' as const }));
      expect(computeScore(all)).toBe(66);
      expect(scoreBand(computeScore(all))).toBe('At risk');
    });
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
