import { useEffect, useMemo, useRef, useState } from 'react';
import { ScanLine } from 'lucide-react';
import type { Assessment, Target } from '../../types';
import type { ZapImportPreview } from '../../store/AppStore';
import { inDateWindow, todayISO } from '../../lib/time';
import {
  fetchScanReport,
  getScan,
  scannerHealth,
  sleep,
  startScan,
  type LiveScanTarget,
  type ScanProfile,
  type ScanStatus,
  type ScannerHealth,
} from '../../lib/scannerApi';

interface LiveScanDialogProps {
  assessment: Assessment;
  targets: Target[];
  canMutate: boolean;
  previewZap: (assessmentId: string, text: string) => ZapImportPreview;
  importZap: (assessmentId: string, fileName: string, text: string) => { findingsCreated: number; skipped: number; scanId: string };
  onRunningChange?: (running: boolean) => void;
  onClose: () => void;
}

type Phase = 'setup' | 'running' | 'done';

function errorText(e: unknown, fallback = 'Something went wrong.'): string {
  return e instanceof Error ? e.message : fallback;
}

function targetToUrl(target: Target | undefined): string {
  if (!target) return '';
  const url = target.url.trim();
  if (url) return url;
  const domain = target.domain.trim();
  if (!domain) return '';
  return /^https?:\/\//i.test(domain) ? domain : `https://${domain}`;
}

function clampProgress(value: number): number {
  return Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0)));
}

function targetPayload(target: Target | undefined): LiveScanTarget | undefined {
  if (!target) return undefined;
  return {
    name: target.name,
    domain: target.domain,
    authorized_ips: target.authorizedIps,
    exclusions: target.exclusions,
    authorization_reference: target.authorizationReference,
    valid_from: target.validFrom || undefined,
    valid_until: target.validUntil || undefined,
  };
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function LiveScanDialog({ assessment, targets, canMutate, previewZap, importZap, onRunningChange, onClose }: LiveScanDialogProps) {
  const today = todayISO();

  const assessmentTargets = useMemo(() => targets.filter((t) => t.assessmentId === assessment.id), [assessment.id, targets]);

  const targetInScope = (target: Target): boolean =>
    Boolean(target.authorizationReference.trim()) && inDateWindow(today, target.validFrom, target.validUntil);

  const scopedTargets = assessmentTargets.filter(targetInScope);
  const initialTarget = scopedTargets[0] ?? assessmentTargets[0];

  const [selectedTargetId, setSelectedTargetId] = useState(initialTarget?.id ?? '');
  const selectedTarget = assessmentTargets.find((t) => t.id === selectedTargetId);

  const [url, setUrl] = useState(targetToUrl(initialTarget));
  const [profile, setProfile] = useState<ScanProfile>('baseline');
  const [confirmAuthorized, setConfirmAuthorized] = useState(false);
  const [phase, setPhase] = useState<Phase>('setup');
  const [scan, setScan] = useState<ScanStatus | null>(null);
  const [preview, setPreview] = useState<ZapImportPreview | null>(null);
  const [reportText, setReportText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<ScannerHealth | null>(null);

  const cancelled = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    onRunningChange?.(phase === 'running');
    return () => onRunningChange?.(false);
  }, [phase, onRunningChange]);

  useEffect(() => {
    cancelled.current = false;
    const firstField = dialogRef.current?.querySelector<HTMLElement>('input, select, textarea');
    firstField?.focus();

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCloseRef.current();
    }
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled.current = true;
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    let active = true;
    scannerHealth()
      .then((h) => {
        if (active) setHealth(h);
      })
      .catch(() => {
        if (active) setHealth(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const activeAvailable = health?.zap?.active_scan_enabled === true;

  function chooseTarget(id: string) {
    setSelectedTargetId(id);
    const target = assessmentTargets.find((t) => t.id === id);
    setUrl(targetToUrl(target));
  }

  async function runScan() {
    setError(null);
    setPreview(null);
    setReportText(null);
    setScan(null);

    const trimmedUrl = url.trim();

    if (!trimmedUrl) {
      setError('Enter the URL you want OWASP ZAP to scan.');
      return;
    }
    if (!isValidHttpUrl(trimmedUrl)) {
      setError('Enter a complete HTTP or HTTPS URL.');
      return;
    }
    if (!confirmAuthorized) {
      setError('Confirm that you are authorized to test this target.');
      return;
    }

    setPhase('running');

    let created: ScanStatus;
    try {
      created = await startScan({
        url: trimmedUrl,
        profile,
        assessment_id: assessment.id,
        target_id: selectedTarget?.id,
        target: targetPayload(selectedTarget),
        confirm_authorized: true,
        confirm_active: profile === 'full' ? true : undefined,
      });
    } catch (e) {
      setPhase('setup');
      setError(errorText(e));
      return;
    }

    if (cancelled.current) return;
    setScan(created);

    let current = created;

    try {
      while (current.status === 'pending' || current.status === 'running') {
        await sleep(1000);
        if (cancelled.current) return;
        current = await getScan(created.id);
        if (cancelled.current) return;
        setScan(current);
      }
    } catch (e) {
      setPhase('done');
      setError(errorText(e));
      return;
    }

    setPhase('done');

    if (current.status === 'failed') {
      setError(current.error ?? current.message ?? 'Scan failed.');
      return;
    }

    if (current.status !== 'completed' || !current.report_available) return;

    // A clean scan with zero alerts has nothing to import; show that instead.
    if ((current.alert_count ?? -1) === 0) return;

    try {
      const text = await fetchScanReport(created.id);
      if (cancelled.current) return;
      setReportText(text);
      const reportPreview = previewZap(assessment.id, text);
      if (cancelled.current) return;
      setPreview(reportPreview);
    } catch (e) {
      if (!cancelled.current) setError(errorText(e));
    }
  }

  function confirmImport() {
    if (!reportText) return;
    try {
      importZap(assessment.id, `live-zap-${scan?.id ?? 'scan'}.json`, reportText);
      onClose();
    } catch (e) {
      setError(errorText(e, 'Import failed.'));
    }
  }

  const progress = clampProgress(scan?.progress ?? 0);
  const logLines = (scan?.log ?? []).slice(-14);
  const running = phase === 'running';
  const completedNoAlerts = phase === 'done' && scan?.status === 'completed' && (scan.alert_count ?? -1) === 0;
  const completedWithAlerts = phase === 'done' && scan?.status === 'completed' && scan.alert_count !== 0;

  return (
    <div className="dialog-scrim" onClick={onClose}>
      <div ref={dialogRef} className="dialog dialog-wide" role="dialog" aria-modal="true" aria-labelledby="live-scan-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="live-scan-title" className="dialog-title">
          <ScanLine size={18} aria-hidden="true" /> Run OWASP ZAP scan
        </h2>
        <p className="dialog-message">
          A server-side OWASP ZAP scan for <strong>{assessment.name}</strong>. Only scan systems you are authorized to test.
        </p>

        {phase === 'setup' ? (
          <div className="dialog-form">
            {assessmentTargets.length ? (
              <label className="field">
                <span className="field-label">Target</span>
                <select value={selectedTargetId} onChange={(e) => chooseTarget(e.target.value)}>
                  <option value="">Scan the URL below (no target record)</option>
                  {assessmentTargets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name || t.domain || t.url}
                      {targetInScope(t) ? '' : ' — scope not confirmed'}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <label className="field">
              <span className="field-label">URL</span>
              <input type="url" value={url} placeholder="https://example.com" onChange={(e) => setUrl(e.target.value)} />
            </label>

            <label className="field">
              <span className="field-label">Profile</span>
              <select value={profile} onChange={(e) => setProfile(e.target.value as ScanProfile)}>
                <option value="baseline">Baseline — spider + passive scan</option>
                <option value="full" disabled={!activeAvailable}>
                  Full — active scan{activeAvailable ? '' : ' (disabled on server)'}
                </option>
              </select>
            </label>

            {selectedTarget && !targetInScope(selectedTarget) ? (
              <p className="field-error" role="alert">
                This target is not in an active authorization window or has no authorization reference. The server will reject out-of-scope scans.
              </p>
            ) : null}

            {health !== null && health.zap && !health.zap.installed ? (
              <p className="field-error" role="alert">
                OWASP ZAP is not installed on the server. Install it (backend/scripts/install-zap.ps1) or set ZAP_PATH.
              </p>
            ) : null}

            <label className="check">
              <input type="checkbox" checked={confirmAuthorized} onChange={(e) => setConfirmAuthorized(e.target.checked)} />
              I am authorized to test this target and to run the selected scan profile.
            </label>
          </div>
        ) : null}

        {scan ? (
          <div className="live-scan-progress">
            <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
              <div className="progress-fill" style={{ width: `${progress}%` }} />
            </div>
            <p className="muted mono hint">{scan.message}</p>
            {scan.error ? <p className="field-error" role="alert">{scan.error}</p> : null}
            {logLines.length ? (
              <pre className="scan-log" aria-label="Scan log">
                {logLines.join('\n')}
              </pre>
            ) : null}
          </div>
        ) : null}

        {completedNoAlerts ? <p className="muted">Scan completed — no alerts were found for this target.</p> : null}

        {completedWithAlerts && scan?.alert_count !== undefined ? (
          <p className="muted">
            <strong>{scan.alert_count}</strong> ZAP alert{scan.alert_count === 1 ? '' : 's'}
            {scan.instance_count ? ` across ${scan.instance_count} instance${scan.instance_count === 1 ? '' : 's'}` : ''}.
          </p>
        ) : null}

        {scan?.risk_counts ? (
          <ul className="scan-risk-counts">
            {Object.entries(scan.risk_counts)
              .filter(([, count]) => count > 0)
              .map(([risk, count]) => (
                <li key={risk}>
                  <span className="mono">{risk}</span> <span className="mono">{count}</span>
                </li>
              ))}
          </ul>
        ) : null}

        {preview ? (
          <div className="import-preview">
            <p>
              <strong>
                {preview.total} alerts found, {preview.duplicateCount} already imported.
              </strong>
            </p>
            <p className="muted">{preview.newCount} new finding{preview.newCount === 1 ? '' : 's'} will be created.</p>
            {preview.alerts.slice(0, 8).map((a, i) => (
              <p key={`${a.pluginId}-${i}`} className="muted mono hint">
                [{a.risk}] {a.title}
              </p>
            ))}
          </div>
        ) : null}

        {error ? <p className="field-error" role="alert">{error}</p> : null}

        <div className="dialog-actions">
          <button type="button" className="btn btn-outlined" onClick={onClose}>
            {phase === 'done' ? 'Close' : 'Cancel'}
          </button>
          {phase === 'setup' ? (
            <button type="button" className="btn btn-primary" disabled={!canMutate || !confirmAuthorized} onClick={() => void runScan()}>
              Run scan
            </button>
          ) : null}
          {running ? (
            <button type="button" className="btn btn-primary" disabled>
              Scanning…
            </button>
          ) : null}
          {phase === 'done' && preview ? (
            <button type="button" className="btn btn-primary" disabled={!canMutate} onClick={confirmImport}>
              Import {preview.newCount} finding{preview.newCount === 1 ? '' : 's'}
            </button>
          ) : null}
          {phase === 'done' && !preview ? (
            <button type="button" className="btn btn-outlined" onClick={() => setPhase('setup')}>
              Run another scan
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
