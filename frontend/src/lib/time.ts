/** Local time helpers (no timezone math — plain local wall-clock strings). */

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** YYYY-MM-DD for today. */
export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** YYYY-MM-DD HH:mm. */
export function timestampNow(): string {
  const d = new Date();
  return `${todayISO()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** True when `iso` (YYYY-MM-DD) falls within [from, until], either bound optional. */
export function inDateWindow(iso: string, from: string, until: string): boolean {
  if (from && iso < from) return false;
  if (until && iso > until) return false;
  return true;
}
