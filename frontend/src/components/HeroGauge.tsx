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
  /**
   * Live value during the idle rev show, or null once it ends/is interrupted.
   * Lets the score readout follow the needle without re-rendering the page.
   */
  onIdleFrame?: (value: number | null) => void;
  /** Rendered size; viewBox keeps geometry identical. */
  className?: string;
}

/** Quiet period after the last scroll before the gauge plays its idle rev show. */
const IDLE_AFTER_MS = 3000;
/** Pause after each show before the next 3s no-scroll countdown can begin. */
const IDLE_COOLDOWN_MS = 10000;
/** Maximum idle shows per page load. */
const MAX_IDLE_PLAYS = 3;

/**
 * Landing-hero semicircle gauge — segmented arc redesign.
 *
 * Creates the SVG gauge once (useEffect + ref), calls set() whenever the
 * score changes, and destroys it on unmount. Keeps the posture-gauge
 * responsive class and the existing aria-label.
 *
 * When the landing page has gone 3s without scrolling and the gauge is
 * visible, it plays the idle rev animation. Each show is followed by a 10s
 * cooldown before the next 3s no-scroll countdown starts, and it plays at
 * most 3 times per page load. Scrolling, hiding the tab, or changing the
 * preset cancels an in-flight show.
 */
export function HeroGauge({ score, tone, onIdleFrame, className }: HeroGaugeProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const gaugeRef = useRef<GaugeHandle | null>(null);
  const initialScoreRef = useRef(score);
  const scheduleIdleRef = useRef<(() => void) | null>(null);
  const onIdleFrameRef = useRef(onIdleFrame);
  const clamped = Math.max(0, Math.min(100, score));

  useEffect(() => {
    onIdleFrameRef.current = onIdleFrame;
  }, [onIdleFrame]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const gauge = createGauge(svg, initialScoreRef.current);
    gaugeRef.current = gauge;

    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduced) {
      return () => {
        gauge.destroy();
        gaugeRef.current = null;
      };
    }

    let idleTimer: number | undefined;
    let visible = true;
    let disposed = false;
    let playsLeft = MAX_IDLE_PLAYS;
    // counting: 3s no-scroll countdown; playing: show (or its cancel settle)
    // in flight; cooldown: 10s pause after a show; done: no plays left.
    let phase: 'counting' | 'playing' | 'cooldown' | 'done' = 'done';

    const clearIdleTimer = () => {
      if (idleTimer !== undefined) {
        window.clearTimeout(idleTimer);
        idleTimer = undefined;
      }
    };

    const canPlay = () => !disposed && playsLeft > 0;

    const beginCooldown = () => {
      clearIdleTimer();
      if (!canPlay()) {
        phase = 'done';
        return;
      }
      phase = 'cooldown';
      idleTimer = window.setTimeout(() => {
        idleTimer = undefined;
        if (disposed || phase !== 'cooldown') return;
        if (!visible || document.hidden) {
          // Cooldown finished while hidden/offscreen; the countdown starts
          // once the gauge is visible again.
          phase = 'counting';
          return;
        }
        beginCountdown();
      }, IDLE_COOLDOWN_MS);
    };

    const beginCountdown = () => {
      clearIdleTimer();
      if (!canPlay()) {
        phase = 'done';
        return;
      }
      phase = 'counting';
      idleTimer = window.setTimeout(() => {
        idleTimer = undefined;
        if (disposed || phase !== 'counting') return;
        if (!visible || document.hidden || !canPlay()) return;
        phase = 'playing';
        playsLeft -= 1;
        gauge.idle({
          onFrame: (value) => onIdleFrameRef.current?.(value),
          onDone: () => {
            onIdleFrameRef.current?.(null);
            if (disposed) return;
            if (playsLeft > 0) beginCooldown();
            else phase = 'done';
          },
        });
      }, IDLE_AFTER_MS);
    };

    const onScroll = () => {
      gauge.cancelIdle();
      if (phase === 'counting') beginCountdown();
    };

    const onVisibility = () => {
      if (document.hidden) {
        gauge.cancelIdle();
        if (phase === 'counting') clearIdleTimer();
      } else if (phase === 'counting') {
        beginCountdown();
      }
    };

    let observer: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            visible = entry.isIntersecting && entry.intersectionRatio >= 0.15;
          }
          if (!visible) {
            gauge.cancelIdle();
            if (phase === 'counting') clearIdleTimer();
          } else if (phase === 'counting') {
            beginCountdown();
          }
        },
        { threshold: [0, 0.15] },
      );
      observer.observe(svg);
    }

    const onScoreChange = () => {
      if (phase === 'playing') {
        // set() cancels the show without firing onDone, so start the
        // cooldown here (the show still counts toward the 3-play limit).
        if (playsLeft > 0) beginCooldown();
        else phase = 'done';
      } else if (phase === 'counting') {
        beginCountdown();
      }
    };

    scheduleIdleRef.current = onScoreChange;
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    beginCountdown();

    return () => {
      disposed = true;
      scheduleIdleRef.current = null;
      clearIdleTimer();
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
      observer?.disconnect();
      gauge.destroy();
      gaugeRef.current = null;
    };
  }, []);

  // Apply the color override first, then (re)run toward the score.
  useEffect(() => {
    gaugeRef.current?.setTone(tone ?? null);
  }, [tone]);

  useEffect(() => {
    // A preset change interrupts an idle show: drop any live idle readout
    // before moving to the new resting score and restart the 3s countdown.
    onIdleFrameRef.current?.(null);
    gaugeRef.current?.set(score);
    scheduleIdleRef.current?.();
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
