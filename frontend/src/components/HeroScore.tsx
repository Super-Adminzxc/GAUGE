import { forwardRef, useImperativeHandle, useState } from 'react';
import { BAND_TONES, scoreBand } from '../lib/scoring';

export interface HeroScoreHandle {
  /**
   * Live value during the gauge's idle rev show. Pass null to restore the
   * resting score/tone (idle finished, cancelled, or preset changed).
   */
  setIdleValue(value: number | null): void;
}

interface HeroScoreProps {
  score: number;
  tone: string;
}

/**
 * Hero score readout ("99 / 100 posture · Strong").
 *
 * Keeps the idle-animation value in local state so 60fps needle updates only
 * re-render this small readout, never the whole landing page.
 */
export const HeroScore = forwardRef<HeroScoreHandle, HeroScoreProps>(function HeroScore(
  { score, tone },
  ref,
) {
  const [idleValue, setIdleValue] = useState<number | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      setIdleValue(value) {
        const next = value === null ? null : Math.max(0, Math.min(100, Math.round(value)));
        setIdleValue((prev) => (prev === next ? prev : next));
      },
    }),
    [],
  );

  const idling = idleValue !== null;
  const displayed = idling ? idleValue : score;
  // During idle the readout color matches the gauge's moving-value tone;
  // at rest it uses the page's resting tone (violet for the no-preset state).
  const displayedTone = idling ? BAND_TONES[scoreBand(displayed)] : tone;

  return (
    <div className="hero-score">
      <span className="hero-score-value" aria-live={idling ? 'off' : 'polite'}>
        {displayed}
      </span>
      <span className="hero-score-meta">
        / 100 posture ·{' '}
        <span className="hero-score-band" style={{ color: displayedTone }}>
          {scoreBand(displayed)}
        </span>
      </span>
    </div>
  );
});
