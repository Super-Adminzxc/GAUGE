import { useEffect, useRef } from 'react';
import { createGauge } from '../lib/createGauge';
import type { GaugeHandle } from '../lib/createGauge';

interface HeroGaugeProps {
  score: number;
  /**
   * 'var(--accent)' renders violet for the no-preset state; otherwise color
   * follows the moving value (below 70 danger, 70-89 medium, 90-100 good).
   */
  tone?: string;
  /** Rendered size; viewBox keeps geometry identical. */
  className?: string;
}

/**
 * Landing-hero semicircle gauge — segmented arc redesign.
 *
 * Creates the SVG gauge once (useEffect + ref), calls set() whenever the
 * score changes, and destroys it on unmount. Keeps the posture-gauge
 * responsive class and the existing aria-label.
 */
export function HeroGauge({ score, tone, className }: HeroGaugeProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const gaugeRef = useRef<GaugeHandle | null>(null);
  const initialScoreRef = useRef(score);
  const clamped = Math.max(0, Math.min(100, score));

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const gauge = createGauge(svg, initialScoreRef.current);
    gaugeRef.current = gauge;
    return () => {
      gauge.destroy();
      gaugeRef.current = null;
    };
  }, []);

  // Apply the color override first, then (re)run toward the score.
  useEffect(() => {
    gaugeRef.current?.setTone(tone ?? null);
  }, [tone]);

  useEffect(() => {
    gaugeRef.current?.set(score);
  }, [score]);

  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={`Security posture ${clamped} out of 100`}
      className={className ? `posture-gauge ${className}` : 'posture-gauge'}
    />
  );
}
