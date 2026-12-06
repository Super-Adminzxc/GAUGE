/**
 * Segmented semicircle gauge — exact geometry and logic from the redesign spec.
 *
 * Segments (radius 160): one every 2.5 score points; segments up to the score
 * are lit, brightening toward the needle; the segment under the needle grows
 * (stroke 24 -> 40, width 1.8 -> 3.4 points) with a soft glow; neighbors shift
 * slightly to make room. Scale line at radius 186 with ticks every 2 points
 * and labels at 0/20/40/60/80/100. Needle from y=200 to y=40 (tip reaches the
 * middle of the segment ring), ring hub. ViewBox "-26 -20 452 240".
 *
 * set() travels to the new score in 1.3s (ease in-out); every segment passed
 * scales up then returns, the landed segment stays enlarged; color follows
 * the moving value (below 70 --danger, 70-89 --medium, 90-100 --good),
 * changing exactly when the value reaches 70 / 90. The one override is
 * setTone('var(--accent)') for an explicit no-preset violet state.
 * prefers-reduced-motion jumps straight to the new score.
 */

export interface GaugeHandle {
  /** Animate to a score (clamped 0..100) in 1300ms ease in-out. */
  set(score: number, onFrame?: (value: number) => void): void;
  /** 'var(--accent)' renders violet (no-preset state); null uses value-based color. */
  setTone(tone: string | null): void;
  /** Cancel any in-flight animation. */
  destroy(): void;
}

type Attrs = Record<string, string | number>;

export function createGauge(svg: SVGSVGElement, initial = 85): GaugeHandle {
  const NS = 'http://www.w3.org/2000/svg';
  const PITCH = 2.5;
  const TRAVEL = 1300;

  const el = (tag: string, attrs: Attrs, parent: Element = svg): SVGElement => {
    const e = document.createElementNS(NS, tag) as SVGElement;
    for (const k in attrs) e.setAttribute(k, String(attrs[k]));
    return parent.appendChild(e);
  };

  const pt = (v: number, r: number): [number, number] => {
    const a = Math.PI * (1 - v / 100);
    return [200 + r * Math.cos(a), 200 - r * Math.sin(a)];
  };

  const arc = (from: number, to: number, r: number): string =>
    `M${pt(from, r)}A${r} ${r} 0 0 1 ${pt(to, r)}`;

  svg.replaceChildren();
  svg.setAttribute('viewBox', '-26 -20 452 240');
  svg.style.overflow = 'visible';

  // scale line, ticks and numbers
  el('path', {
    d: arc(0, 100, 186),
    fill: 'none',
    stroke: 'var(--border-strong,#433B5C)',
    'stroke-width': 1.2,
  });
  for (let v = 0; v <= 100; v += 2) {
    const major = v % 20 === 0;
    const a = pt(v, 186);
    const b = pt(v, major ? 196 : 191);
    el('line', {
      x1: a[0],
      y1: a[1],
      x2: b[0],
      y2: b[1],
      stroke: major ? 'var(--text,#F4F2FA)' : 'var(--border-strong,#433B5C)',
      'stroke-width': major ? 1.8 : 1.1,
    });
    if (major) {
      const p = pt(v, 210);
      el('text', {
        x: p[0],
        y: p[1] + 4,
        fill: 'var(--text-2,#ADA8C0)',
        'font-size': 11,
        'font-family': 'JetBrains Mono,monospace',
        'text-anchor': 'middle',
      }).textContent = String(v);
    }
  }

  // segments, then needle on top
  const cards: SVGElement[] = Array.from({ length: 42 }, () => el('path', { fill: 'none' }));
  const needle = el('g', {});
  el('path', { d: 'M196 200L200 40L204 200Z', fill: 'var(--text,#F4F2FA)' }, needle);
  el('circle', {
    cx: 200,
    cy: 200,
    r: 12,
    fill: 'var(--bg,#09080D)',
    stroke: 'var(--text,#F4F2FA)',
    'stroke-width': 3,
  });

  let now = initial;
  let phase = initial % PITCH;
  let raf = 0;
  let toneOverride: string | null = null;

  function draw(v: number): void {
    const r = Math.round(v);
    // Color follows the moving value: <70 red, 70-89 yellow, 90-100 green.
    const computedTone =
      r >= 90 ? 'var(--good,#3DD6A5)' : r >= 70 ? 'var(--medium,#FDE047)' : 'var(--danger,#FF7A7A)';
    // Violet accent only for the explicit no-preset state; never locks the color.
    const tone = toneOverride === 'var(--accent)' ? 'var(--accent,#A78BFA)' : computedTone;
    cards.forEach((p, i) => {
      const c = phase + (i - 1) * PITCH;
      if (c < -0.01 || c > 100.01) {
        p.setAttribute('d', '');
        return;
      }
      let k = Math.max(0, 1 - Math.abs(c - v) / PITCH);
      k = k * k * (3 - 2 * k); // 0 = normal, 1 = selected
      const w = 1.8 + 1.6 * k;
      const lit = c <= v + 0.01;
      const x = c + 0.9 * Math.max(-1, Math.min(1, (c - v) / PITCH)); // neighbors make room
      p.setAttribute('d', arc(x - w / 2, x + w / 2, 160));
      p.setAttribute('stroke-width', String(24 + 16 * k));
      p.style.stroke = lit || k > 0.5 ? tone : 'var(--track,#2C273D)';
      p.style.opacity = String(lit ? Math.min(1, 0.35 + (0.65 * c) / Math.max(v, 1) + k) : 1);
      p.style.filter = k > 0.5 ? `drop-shadow(0 0 7px ${tone})` : 'none';
    });
    needle.setAttribute('transform', `rotate(${-90 + v * 1.8} 200 200)`);
  }

  function set(score: number, onFrame: (value: number) => void = () => {}): void {
    cancelAnimationFrame(raf);
    const target = Math.max(0, Math.min(100, score));
    const from = now;
    const p0 = phase;
    let dp = (target % PITCH) - p0;
    dp -= PITCH * Math.round(dp / PITCH); // so a segment lands exactly on the score
    const finish = (): void => {
      now = target;
      phase = target % PITCH;
      draw(now);
      onFrame(now);
    };
    if (prefersReducedMotion()) return finish();
    const start = performance.now();
    (function step(time: number): void {
      // rAF's timestamp normally shares the performance.now() base; fall back
      // to performance.now() if a platform hands us a different clock.
      const clock = time >= start ? time : performance.now();
      const t = Math.max(0, Math.min(1, (clock - start) / TRAVEL));
      if (t === 1) return finish();
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      now = from + (target - from) * e;
      phase = (((p0 + dp * e) % PITCH) + PITCH) % PITCH;
      draw(now);
      onFrame(now);
      raf = requestAnimationFrame(step);
    })(start);
  }

  function setTone(tone: string | null): void {
    toneOverride = tone;
    draw(now);
  }

  draw(now);

  return {
    set,
    setTone,
    destroy: () => cancelAnimationFrame(raf),
  };
}

function prefersReducedMotion(): boolean {
  return (
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
