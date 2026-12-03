import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Logo } from './Logo';

interface NavLinkDef {
  label: string;
  target: string; // in-page anchor id
}

const NAV_LINKS: NavLinkDef[] = [
  { label: 'Overview', target: 'overview' },
  { label: 'Capabilities', target: 'capabilities' },
  { label: 'Process', target: 'process' },
  { label: 'Verification', target: 'verification' },
  { label: 'FAQ', target: 'faq' },
];

const SCROLL_OFFSET = 88; // sticky navbar height allowance

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Sticky landing navbar (landing replaces §6 landing breadcrumb).
 * Logo, in-page links with scrollspy, smooth scroll w/ navbar offset, Sign In,
 * collapses to a keyboard-accessible menu on mobile.
 */
export function LandingNavbar() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string>('');
  const location = useLocation();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);

  // ---- Scrollspy: highlight the section in view ----
  useEffect(() => {
    const targets = NAV_LINKS.map((l) => document.getElementById(l.target)).filter((el): el is HTMLElement => !!el);
    if (targets.length === 0) return;

    const computeActive = () => {
      const probeY = window.scrollY + SCROLL_OFFSET + 8;
      let current = '';
      for (const t of targets) {
        if (t.offsetTop <= probeY) current = t.id;
      }
      // Bottom of page: last target wins.
      if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
        current = targets[targets.length - 1].id;
      }
      setActive(current);
    };

    computeActive();
    window.addEventListener('scroll', computeActive, { passive: true });
    window.addEventListener('resize', computeActive);
    return () => {
      window.removeEventListener('scroll', computeActive);
      window.removeEventListener('resize', computeActive);
    };
  }, []);

  // ---- Scroll reveal is handled per-section; here just close menu on route change ----
  useEffect(() => {
    setOpen(false);
  }, [location]);

  // ---- Keyboard: Escape closes menu + restores focus; trap Tab while open ----
  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        toggleRef.current?.focus();
        return;
      }
      if (event.key === 'Tab' && menuRef.current) {
        const focusables = menuRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        const list = [...focusables];
        if (list.length === 0) return;
        const first = list[0];
        const last = list[list.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);
    // move focus into the menu (after paint + CSS visibility applied)
    const raf = window.setTimeout(() => {
      const firstLink = menuRef.current?.querySelector<HTMLElement>('a[href]');
      firstLink?.focus();
    }, 60);
    return () => {
      window.clearTimeout(raf);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Lock body scroll while mobile menu open
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  const scrollToTarget = useCallback((event: MouseEvent<HTMLAnchorElement>, target: string) => {
    event.preventDefault();
    setOpen(false);
    const el = document.getElementById(target);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - SCROLL_OFFSET + 1;
    window.scrollTo({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    window.history.replaceState(null, '', `#${target}`);
    setActive(target);
  }, []);

  return (
    <header className="landing-navbar">
      <div className="landing-navbar-inner">
        <Logo />
        <nav className="landing-nav" aria-label="Primary">
          <ul className={open ? 'landing-nav-list is-open' : 'landing-nav-list'} id="landing-nav-list" ref={menuRef}>
            {NAV_LINKS.map((link) => (
              <li key={link.target}>
                <a
                  href={`#${link.target}`}
                  className={active === link.target ? 'landing-nav-link is-active' : 'landing-nav-link'}
                  aria-current={active === link.target ? 'true' : undefined}
                  onClick={(e) => scrollToTarget(e, link.target)}
                >
                  {link.label}
                </a>
              </li>
            ))}
            <li className="landing-nav-mobile-signin">
              <Link className="btn btn-primary btn-nav-signin" to="/login" onClick={() => setOpen(false)}>
                Sign In
              </Link>
            </li>
          </ul>
        </nav>
        <div className="landing-nav-actions">
          <Link className="btn btn-outlined btn-header" to="/login">
            Sign In
          </Link>
          <button
            ref={toggleRef}
            type="button"
            className="menu-toggle"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="landing-nav-list"
            onClick={() => setOpen((v) => !v)}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              {open ? (
                <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              ) : (
                <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              )}
            </svg>
          </button>
        </div>
      </div>
      {open ? <button type="button" className="menu-scrim" aria-label="Close menu" onClick={() => { setOpen(false); toggleRef.current?.focus(); }} /> : null}
    </header>
  );
}






