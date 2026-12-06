import { useEffect, useState } from 'react';

const ORIGINAL = 'your application';
const REPLACEMENT = 'RM Woodworks';

// Idle cadence (ms). One smooth swap at a time — no per-letter tearing.
const HOLD_MS = 3000; // pause on each word (5s before changing again)
const SWAP_MS = 520; // CSS swap-in duration (keep in sync with landing.css)

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Landing hero title. "How exposed is" line 1; animated two-word phrase line 2
 * with ", really?" — original "How exposed is your website, really?".
 *
 * Replaces the old letter-by-letter removal with a smooth idle swap: hold
 * "your website", cross-fade/slide/blur-swap to "RM Woodworks" (violet
 * --accent, since the rest of the title is white --text), hold, swap back.
 * Honors prefers-reduced-motion. h1 keeps a stable accessible name via
 * aria-label; animated spans are aria-hidden.
 */
export function HeroTitle() {
  const reduced = prefersReducedMotion();
  const [word, setWord] = useState(ORIGINAL);

  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => {
      setWord((w) => (w === ORIGINAL ? REPLACEMENT : ORIGINAL));
    }, HOLD_MS + SWAP_MS);
    return () => clearInterval(id);
  }, [reduced]);

  const isBrand = word === REPLACEMENT;

  return (
    <h1 id="hero-title" className="hero-title" aria-label="How exposed is your website, really?">
      <span aria-hidden="true">How exposed is </span>
      <br aria-hidden="true" />
      {/* key remount re-triggers the CSS swap-in; line 2 keeps phrase + ", really?" together */}
      <span
        key={word}
        aria-hidden="true"
        className={`hero-title-target${isBrand ? ' hero-title-target-brand' : ''}`}
      >
        {word}
      </span>
      <span aria-hidden="true">, really?</span>
    </h1>
  );
}
