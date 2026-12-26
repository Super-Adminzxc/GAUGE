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
 *
 * idle() plays a ~3s "rev" show: the needle sweeps low/high back and forth,
 * surges to 100 with a pulsing glow at max, then settles back to the last
 * set() score. During idle the color follows the moving value and the tone
 * override is suspended; cancelIdle() aborts and returns to rest.
 */

export interface GaugeIdleOptions {
  onFrame?: (value: number) => void;
  /** Called when the idle show ends (finished on its own or cancelled). */
  onDone?: () => void;
}

export interface GaugeHandle {
  /** Animate to a score (clamped 0..100) in 1300ms ease in-out. */
  set(score: number, onFrame?: (value: number) => void): void;
  /** 'var(--accent)' renders violet (no-preset state); null uses value-based color. */
  setTone(tone: string | null): void;
  /** Play the idle rev show, then return to the last set() score. */
  idle(options?: GaugeIdleOptions): void;
  /** Abort an in-flight idle show and settle back to rest. No-op if not idling. */
  cancelIdle(): void;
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

  // Soft bloom layer behind the segments, lit only during the idle max glow.
  const aura = el('path', { d: '', fill: 'none', opacity: 0 });
  // segments, then needle on top
  const cards: SVGElement[] = Array.from({ length: 42 }, () => el('path', { fill: 'none' }));
  const needle = el('g', {});
  const needlePath = el('path', { d: 'M196 200L200 40L204 200Z', fill: 'var(--text,#F4F2FA)' }, needle);
  el('circle', {
    cx: 200,
    cy: 200,
    r: 12,
    fill: 'var(--bg,#09080D)',
    stroke: 'var(--text,#F4F2FA)',
    'stroke-width': 3,
  });

  const clamp = (v: number): number => Math.max(0, Math.min(100, v));
  const mod = (v: number): number => ((v % PITCH) + PITCH) % PITCH;
  const easeInOut = (t: number): number =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3);

  // Idle "rev" timeline (ms): sweep low/high twice, surge to 100, hold with
  // pulsing glow, then settle back to the resting score. ~3.0s total.
  const IDLE_END = 3020;
  const IDLE_MAX = 2240;
  const IDLE_HOLD_END = 2700;
  const IDLE_SWEEP: Array<{ end: number; value: number; ease: (t: number) => number }> = [
    { end: 320, value: 10, ease: easeInOut },
    { end: 680, value: 68, ease: easeOut },
    { end: 1020, value: 20, ease: easeInOut },
    { end: 1360, value: 56, ease: easeOut },
    { end: 1680, value: 28, ease: easeInOut },
    { end: IDLE_MAX, value: 100, ease: easeOut },
  ];

  let now = clamp(initial);
  let resting = now;
  let phase = now % PITCH;
  let raf = 0;
  let token = 0;
  let toneOverride: string | null = null;
  let glow = 0;
  let idleColor = false;
  let idling = false;
  let idleFrame: ((value: number) => void) | null = null;
  let idleDone: (() => void) | null = null;

  function draw(v: number): void {
    const r = Math.round(v);
    // Color follows the moving value: <70 red, 70-89 yellow, 90-100 green.
    const computedTone =
      r >= 90 ? 'var(--good,#3DD6A5)' : r >= 70 ? 'var(--medium,#FDE047)' : 'var(--danger,#FF7A7A)';
    // Violet accent only for the explicit no-preset state; never locks the color.
    // During the idle rev show the moving-value color is always used.
    const tone = !idleColor && toneOverride === 'var(--accent)' ? 'var(--accent,#A78BFA)' : computedTone;

    // Bloom behind the whole ring while glowing at max.
    if (glow > 0.005) {
      aura.setAttribute('d', arc(0, 100, 160));
      aura.style.stroke = tone;
      aura.style.strokeWidth = String(18 + 14 * glow);
      aura.style.opacity = String(0.45 * glow);
      aura.style.filter = `drop-shadow(0 0 ${(8 + 16 * glow).toFixed(1)}px ${tone})`;
    } else {
      aura.setAttribute('d', '');
      aura.style.opacity = '0';
      aura.style.filter = 'none';
    }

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
      const litOpacity = lit ? Math.min(1, 0.35 + (0.65 * c) / Math.max(v, 1) + k) : 1;
      p.style.opacity = String(lit ? Math.min(1, litOpacity + 0.2 * glow) : 1);
      if (k > 0.5) {
        p.style.filter =
          glow > 0.005
            ? `drop-shadow(0 0 ${(7 + 14 * glow).toFixed(1)}px ${tone}) drop-shadow(0 0 ${(14 + 16 * glow).toFixed(1)}px ${tone})`
            : `drop-shadow(0 0 7px ${tone})`;
      } else if (lit && glow > 0.005) {
        p.style.filter = `drop-shadow(0 0 ${(2 + 6 * glow).toFixed(1)}px ${tone})`;
      } else {
        p.style.filter = 'none';
      }
    });
    needle.setAttribute('transform', `rotate(${-90 + v * 1.8} 200 200)`);
    needlePath.style.filter =
      glow > 0.005 ? `drop-shadow(0 0 ${(4 + 10 * glow).toFixed(1)}px ${tone})` : 'none';
  }

  function set(score: number, onFrame: (value: number) => void = () => {}): void {
    cancelAnimationFrame(raf);
    const my = ++token;
    idling = false;
    idleColor = false;
    glow = 0;
    idleFrame = null;
    idleDone = null;
    const target = clamp(score);
    resting = target;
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
      if (my !== token) return;
      // rAF's timestamp normally shares the performance.now() base; fall back
      // to performance.now() if a platform hands us a different clock.
      const clock = time >= start ? time : performance.now();
      const t = Math.max(0, Math.min(1, (clock - start) / TRAVEL));
      if (t === 1) return finish();
      const e = easeInOut(t);
      now = from + (target - from) * e;
      phase = mod(p0 + dp * e);
      draw(now);
      onFrame(now);
      raf = requestAnimationFrame(step);
    })(start);
  }

  function setTone(tone: string | null): void {
    toneOverride = tone;
    draw(now);
  }

  function idle(options: GaugeIdleOptions = {}): void {
    const { onFrame = () => {}, onDone = () => {} } = options;
    if (prefersReducedMotion()) {
      onDone();
      return;
    }
    cancelAnimationFrame(raf);
    const my = ++token;
    idling = true;
    idleColor = true;
    idleFrame = onFrame;
    idleDone = onDone;

    const from = now;
    const p0 = phase;
    const target = resting;
    // Align a segment to 100 for the max hold, then to the resting score.
    const alignMax = (100 % PITCH) - p0;
    const dpMax = alignMax - PITCH * Math.round(alignMax / PITCH);
    const phaseAtMax = mod(p0 + dpMax);
    const alignRest = (target % PITCH) - phaseAtMax;
    const dpRest = alignRest - PITCH * Math.round(alignRest / PITCH);

    const finish = (): void => {
      if (my !== token) return;
      idling = false;
      idleColor = false;
      glow = 0;
      now = target;
      phase = target % PITCH;
      draw(now);
      const frame = idleFrame;
      const done = idleDone;
      idleFrame = null;
      idleDone = null;
      frame?.(now);
      done?.();
    };

    const start = performance.now();
    (function step(time: number): void {
      if (my !== token) return;
      const clock = time >= start ? time : performance.now();
      const t = clock - start;
      if (t >= IDLE_END) return finish();
      let v = from;
      if (t < IDLE_MAX) {
        let prevT = 0;
        let prevV = from;
        let segIndex = 0;
        let local = 0;
        for (let i = 0; i < IDLE_SWEEP.length; i++) {
          const seg = IDLE_SWEEP[i];
          if (t < seg.end) {
            segIndex = i;
            local = (t - prevT) / (seg.end - prevT);
            v = prevV + (seg.value - prevV) * seg.ease(local);
            break;
          }
          prevT = seg.end;
          prevV = seg.value;
        }
        if (segIndex === IDLE_SWEEP.length - 1) {
          // Surge to max: slide the segment phase so one lands on 100.
          phase = mod(p0 + dpMax * easeOut(local));
        }
        // A little pre-glow on the surge as the needle approaches 100.
        glow = v > 80 ? ((v - 80) / 20) * 0.5 : 0;
      } else if (t < IDLE_HOLD_END) {
        const h = (t - IDLE_MAX) / (IDLE_HOLD_END - IDLE_MAX);
        // Subtle redline buzz plus a pulsing double-thump glow.
        v = 100 - 0.4 * Math.abs(Math.sin((t - IDLE_MAX) * 0.06));
        phase = phaseAtMax;
        glow = 0.8 + 0.2 * Math.cos(h * Math.PI * 4);
      } else {
        const s = (t - IDLE_HOLD_END) / (IDLE_END - IDLE_HOLD_END);
        const e = easeInOut(s);
        v = 100 + (target - 100) * e;
        phase = mod(phaseAtMax + dpRest * e);
        glow = Math.max(0, 1 - s / 0.55);
        glow *= glow;
      }
      now = v;
      draw(now);
      onFrame(now);
      raf = requestAnimationFrame(step);
    })(start);
  }

  function cancelIdle(): void {
    if (!idling) return;
    idling = false;
    idleColor = false;
    cancelAnimationFrame(raf);
    const my = ++token;
    const from = now;
    const p0 = phase;
    const target = resting;
    const startGlow = glow;
    let dp = (target % PITCH) - p0;
    dp -= PITCH * Math.round(dp / PITCH);
    const finish = (): void => {
      if (my !== token) return;
      now = target;
      phase = target % PITCH;
      glow = 0;
      draw(now);
      const frame = idleFrame;
      const done = idleDone;
      idleFrame = null;
      idleDone = null;
      frame?.(now);
      done?.();
    };
    if (prefersReducedMotion()) return finish();
    const SETTLE = 260;
    const start = performance.now();
    (function step(time: number): void {
      if (my !== token) return;
      const clock = time >= start ? time : performance.now();
      const t = Math.max(0, Math.min(1, (clock - start) / SETTLE));
      if (t === 1) return finish();
      const e = easeOut(t);
      now = from + (target - from) * e;
      phase = mod(p0 + dp * e);
      glow = startGlow * (1 - e);
      draw(now);
      idleFrame?.(now);
      raf = requestAnimationFrame(step);
    })(start);
  }

  draw(now);

  return {
    set,
    setTone,
    idle,
    cancelIdle,
    destroy: () => {
      token++;
      idling = false;
      idleFrame = null;
      idleDone = null;
      cancelAnimationFrame(raf);
    },
  };
}

function prefersReducedMotion(): boolean {
  return (
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
