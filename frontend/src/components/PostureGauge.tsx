import { scoreTone, TONE_COLORS } from '../lib/scoring';

interface PostureGaugeProps {
  score: number;
  /** Optional tone override; defaults to the shared score tone. */
  tone?: string;
  /** Rendered size; viewBox keeps geometry identical. */
  className?: string;
}

/**
 * <PostureGauge score={number} /> — exact geometry from instructions §4.
 * Needle transition is disabled under prefers-reduced-motion (global CSS).
 */
export function PostureGauge({ score, tone: toneOverride, className }: PostureGaugeProps) {
  const clamped = Math.max(0, Math.min(100, score));
  const tone = toneOverride ?? TONE_COLORS[scoreTone(clamped)];

  return (
    <svg
      viewBox="0 0 400 230"
      role="img"
      aria-label={`Security posture ${clamped} out of 100`}
      className={className ? `posture-gauge ${className}` : 'posture-gauge'}
    >
      {/* Ticks */}
      <path
        d="M20 200A180 180 0 0 1 380 200"
        fill="none"
        stroke="var(--border-strong)"
        strokeWidth="10"
        strokeDasharray="1.5 9.81"
      />
      {/* Track */}
      <path d="M40 200A160 160 0 0 1 360 200" fill="none" stroke="var(--track)" strokeWidth="18" />
      {/* Value arc */}
      <path
        d="M40 200A160 160 0 0 1 360 200"
        fill="none"
        stroke={tone}
        strokeWidth="18"
        strokeDasharray={`${clamped * 5.0265} 600`}
      />
      {/* Needle */}
      <g
        style={{
          transform: `rotate(${-90 + clamped * 1.8}deg)`,
          transformOrigin: '200px 200px',
          transition: 'transform .7s cubic-bezier(.3,1.4,.5,1)',
        }}
      >
        <path d="M196 200L200 120L204 200Z" fill="var(--text)" />
      </g>
      {/* Hub */}
      <circle cx="200" cy="200" r="12" fill="var(--bg)" stroke="var(--text)" strokeWidth="3" />
    </svg>
  );
}
