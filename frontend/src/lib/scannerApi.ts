/* Client for the GAUGE server-side scanner (OWASP ZAP) API. */

import { csrfHeaders, ensureCsrfCookie } from './api';

export type ScanProfile = 'baseline' | 'full';
export type ScanJobStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface LiveScanTarget {
  name?: string;
  domain?: string;
  authorized_ips?: string[];
  exclusions?: string[];
  authorization_reference?: string;
  valid_from?: string;
  valid_until?: string;
}

export interface StartScanPayload {
  url: string;
  profile?: ScanProfile;
  assessment_id?: string;
  target_id?: string;
  target?: LiveScanTarget;
  confirm_authorized: boolean;
  confirm_active?: boolean;
}

export interface ScanStatus {
  id: string;
  status: ScanJobStatus;
  progress: number;
  message: string;
  url: string;
  profile: ScanProfile | string;
  assessment_id?: string | null;
  target_id?: string | null;
  target_name?: string | null;
  report_available: boolean;
  alert_count?: number;
  instance_count?: number;
  risk_counts?: Record<string, number>;
  error?: string | null;
  log?: string[];
  created_at?: string;
  updated_at?: string;
  started_at?: string | null;
  finished_at?: string | null;
  report_url?: string | null;
}

export interface ScannerHealth {
  ok: boolean;
  zap?: {
    installed: boolean;
    path?: string | null;
    version?: string | null;
    java?: string | null;
    active_scan_enabled?: boolean;
    private_targets_allowed?: boolean;
    dispatch?: string;
  };
}

/* ------------------------------- Nmap -------------------------------- */

export interface StartNmapScanPayload {
  url: string;
  assessment_id?: string;
  target_id?: string;
  target?: LiveScanTarget;
  confirm_authorized: boolean;
}

export interface NmapScanStatus {
  id: string;
  status: ScanJobStatus;
  progress: number;
  message: string;
  url: string;
  assessment_id?: string | null;
  target_id?: string | null;
  target_name?: string | null;
  report_available: boolean;
  host_count?: number;
  port_count?: number;
  open_port_count?: number;
  service_count?: number;
  version_count?: number;
  dns_count?: number;
  error?: string | null;
  log?: string[];
  created_at?: string;
  updated_at?: string;
  started_at?: string | null;
  finished_at?: string | null;
  report_url?: string | null;
}

export interface NmapScannerHealth {
  installed: boolean;
  path?: string | null;
  version?: string | null;
  dispatch?: string;
  timeout?: number;
  private_targets_allowed?: boolean;
}

export interface NmapHealthResponse {
  ok: boolean;
  nmap?: NmapScannerHealth;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

function errorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === 'object') {
    const obj = data as { message?: unknown; errors?: Record<string, unknown> };
    if (obj.errors && typeof obj.errors === 'object') {
      for (const value of Object.values(obj.errors)) {
        if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
        if (typeof value === 'string') return value;
      }
    }
    if (typeof obj.message === 'string' && obj.message) return obj.message;
  }
  return fallback;
}

async function requestJson(url: string, init?: RequestInit): Promise<unknown> {
  const method = (init?.method ?? 'GET').toUpperCase();

  // Scanner endpoints sit behind auth:sanctum, so every mutating request needs
  // the session cookie + a fresh CSRF token.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    await ensureCsrfCookie();
  }

  const response = await fetch(url, {
    ...init,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...csrfHeaders(),
      ...(init?.headers ?? {}),
    },
  });

  const text = await response.text();
  let data: unknown = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    throw new Error(errorMessage(data, `Request failed (${response.status} ${response.statusText}).`));
  }

  return data;
}

function unwrap(data: unknown): ScanStatus {
  const payload = (data ?? {}) as { data?: ScanStatus };
  return payload.data ?? (data as ScanStatus);
}

export async function startScan(payload: StartScanPayload): Promise<ScanStatus> {
  const data = await requestJson(apiUrl('/api/v1/scans'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return unwrap(data);
}

export async function getScan(id: string): Promise<ScanStatus> {
  const data = await requestJson(apiUrl(`/api/v1/scans/${encodeURIComponent(id)}`));
  return unwrap(data);
}

export async function fetchScanReport(id: string): Promise<string> {
  const response = await fetch(apiUrl(`/api/v1/scans/${encodeURIComponent(id)}/report`), {
    credentials: 'include',
    headers: { Accept: 'application/json', ...csrfHeaders() },
  });

  if (!response.ok) {
    const text = await response.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    throw new Error(errorMessage(data, `Could not load the scan report (${response.status}).`));
  }

  return response.text();
}

export async function scannerHealth(): Promise<ScannerHealth> {
  return (await requestJson(apiUrl('/api/v1/health'))) as ScannerHealth;
}

/* ------------------------------- Nmap -------------------------------- */

function unwrapNmap(data: unknown): NmapScanStatus {
  const payload = (data ?? {}) as { data?: NmapScanStatus };
  return payload.data ?? (data as NmapScanStatus);
}

export async function startNmapScan(payload: StartNmapScanPayload): Promise<NmapScanStatus> {
  const data = await requestJson(apiUrl('/api/v1/nmap/scans'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return unwrapNmap(data);
}

export async function getNmapScan(id: string): Promise<NmapScanStatus> {
  const data = await requestJson(apiUrl(`/api/v1/nmap/scans/${encodeURIComponent(id)}`));
  return unwrapNmap(data);
}

export async function fetchNmapReport(id: string): Promise<string> {
  const response = await fetch(apiUrl(`/api/v1/nmap/scans/${encodeURIComponent(id)}/report`), {
    credentials: 'include',
    headers: { Accept: 'application/xml,text/xml', ...csrfHeaders() },
  });

  if (!response.ok) {
    const text = await response.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    throw new Error(errorMessage(data, `Could not load the Nmap report (${response.status}).`));
  }

  return response.text();
}

export async function nmapHealth(): Promise<NmapScannerHealth> {
  const data = (await requestJson(apiUrl('/api/v1/nmap/health'))) as NmapHealthResponse;
  return data.nmap ?? (data as unknown as NmapScannerHealth);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
