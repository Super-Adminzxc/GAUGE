import { Link } from 'react-router-dom';

/** GAUGE logo mark — exact SVG from instructions §3. */
export function LogoMark() {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M7.5 24.5A12 12 0 1 1 24.5 24.5" stroke="var(--text)" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M16 16L23 10" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="16" cy="16" r="2.5" fill="var(--accent)" />
    </svg>
  );
}

export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="GAUGE home">
      <LogoMark />
      <span className="logo-word">GAUGE</span>
    </Link>
  );
}
