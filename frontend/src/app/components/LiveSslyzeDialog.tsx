import { useEffect, useMemo, useRef, useState } from 'react';
import { ScanLine } from 'lucide-react';
import { SEVERITIES, type Assessment, type Target } from '../../types';
import type { ImportResult, SslyzeImportPreview } from '../../store/AppStore';
import { inDateWindow, todayISO } from '../../lib/time';
import {
  fetchSslyzeReport,
  getSslyzeScan,
  sleep,
  startSslyzeScan,
  type LiveScanTarget,
  type SslyzeScanStatus,
} from '../../lib/scannerApi';

interface LiveSslyzeDialogProps {
  assessment: Assessment;
  targets: Target[];
  canMutate: boolean;
  previewSslyze: (assessmentId: string, text: string) => SslyzeImportPreview;
  importSslyze: (assessmentId: string, fileName: string, text: string) => ImportResult;
  onRunningChange?: (running: boolean) => void;
  onClose: () => void;
}

type Phase = 'setup' | 'running' | 'done';

const POLL_INTERVAL_MS = 1500;
const MAX_POLL_ATTEMPTS = 600;

const SSLYZE_UNAVAILABLE_MESSAGE =
  'SSLyze is not installed or cannot run. Manual SSLyze JSON import is still available.';

function errorText(e: unknown, fallback = 'Something went wrong.'): string {
  return e instanceof Error ? e.message : fallback;
}

function scanFailureText(message: string): string {
  return /sslyze.*not installed|not installed.*sslyze|cannot run/i.test(message)
    ? SSLYZE_UNAVAILABLE_MESSAGE
    : message;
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

export function LiveSslyzeDialog({
  assessment,
  targets,
  canMutate,
  previewSslyze,
  importSslyze,
  onRunningChange,
  onClose,
}: LiveSslyzeDialogProps) {
  const today = todayISO();

  const assessmentTargets = useMemo(() => targets.filter((t) => t.assessmentId === assessment.id), [assessment.id, targets]);

  const targetInScope = (target: Target): boolean =>
    Boolean(target.authorizationReference.trim()) && inDateWindow(today, target.validFrom, target.validUntil);

  const scopedTargets = assessmentTargets.filter(targetInScope);
  const initialTarget = scopedTargets[0] ?? assessmentTargets[0];

  const [selectedTargetId, setSelectedTargetId] = useState(initialTarget?.id ?? '');
  const selectedTarget = assessmentTargets.find((t) => t.id === selectedTargetId);

  const [url, setUrl] = useState(targetToUrl(initialTarget));
  const [confirmAuthorized, setConfirmAuthorized] = useState(false);
  const [phase, setPhase] = useState<Phase>('setup');
  const [scan, setScan] = useState<SslyzeScanStatus | null>(null);
  const [preview, setPreview] = useState<SslyzeImportPreview | null>(null);
  const [reportText, setReportText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      setError('Enter the URL you want SSLyze to scan.');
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

    let created: SslyzeScanStatus;
    try {
      created = await startSslyzeScan({
        url: trimmedUrl,
        profile: 'tls',
        assessment_id: assessment.id,
        target_id: selectedTarget?.id,
        target: targetPayload(selectedTarget),
        confirm_authorized: confirmAuthorized,
      });
    } catch (e) {
      setPhase('setup');
      setError(scanFailureText(errorText(e)));
      return;
    }

    if (cancelled.current) return;
    setScan(created);

    let current = created;
    let attempts = 0;

    try {
      while (current.status === 'pending' || current.status === 'running') {
        if (attempts >= MAX_POLL_ATTEMPTS) {
          setPhase('done');
          setError('Stopped polling after waiting too long for the SSLyze scan to finish.');
          return;
        }
        attempts += 1;
        await sleep(POLL_INTERVAL_MS);
        if (cancelled.current) return;
        current = await getSslyzeScan(created.id);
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
      setError(scanFailureText(current.error ?? current.message ?? 'Scan failed.'));
      return;
    }

    if (current.status !== 'completed') return;

    if (!current.report_available) {
      setError('The SSLyze scan completed but no report is available.');
      return;
    }

    try {
      const text = await fetchSslyzeReport(created.id);
      if (cancelled.current) return;
      setReportText(text);
      const reportPreview = previewSslyze(assessment.id, text);
      if (cancelled.current) return;
      setPreview(reportPreview);
    } catch (e) {
      if (!cancelled.current) setError(errorText(e));
    }
  }

  function confirmImport() {
    if (reportText === null || !scan) return;
    try {
      const fileName = `live-sslyze-${scan.id}.json`;
      importSslyze(assessment.id, fileName, reportText);
      onClose();
    } catch (e) {
      setError(errorText(e, 'Import failed.'));
    }
  }

  function runAnotherScan() {
    setScan(null);
    setPreview(null);
    setReportText(null);
    setError(null);
    setPhase('setup');
  }

  const progress = clampProgress(scan?.progress ?? 0);
  const logLines = (scan?.log ?? []).slice(-14);
  const running = phase === 'running';
  const completed = phase === 'done' && scan?.status === 'completed' && reportText !== null;
  const completedNoResults = completed && preview !== null && preview.total === 0;
  const completedWithResults = completed && preview !== null && preview.total > 0;

  return (
    <div className="dialog-scrim" onClick={onClose}>
      <div
        ref={dialogRef}
        className="dialog dialog-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="live-sslyze-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="live-sslyze-title" className="dialog-title">
          <ScanLine size={18} aria-hidden="true" /> Run SSLyze scan
        </h2>
        <p className="dialog-message">
          A server-side SSLyze TLS configuration scan for <strong>{assessment.name}</strong>. Only scan systems you are authorized to test.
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

            <p className="muted mono hint">
              TLS configuration scan: certificate chain, protocol versions, cipher suites, and known TLS issues.
            </p>

            {selectedTarget && !targetInScope(selectedTarget) ? (
              <p className="field-error" role="alert">
                This target is not in an active authorization window or has no authorization reference. The server will reject out-of-scope scans.
              </p>
            ) : null}

            <label className="check">
              <input type="checkbox" checked={confirmAuthorized} onChange={(e) => setConfirmAuthorized(e.target.checked)} />
              I am authorized to test this target and have permission to run this scan.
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

        {completedNoResults ? (
          <p className="muted">
            Scan completed — 0 TLS findings were reported for this target. You can record this completed zero-result scan.
          </p>
        ) : null}

        {completedWithResults && preview ? (
          <p className="muted">
            <strong>{preview.total}</strong> TLS finding{preview.total === 1 ? '' : 's'} reported
            {scan?.report_available ? ' — report ready for import.' : '.'}
          </p>
        ) : null}

        {preview && preview.total > 0 ? (
          <div className="import-preview">
            <p>
              <strong>
                {preview.total} finding{preview.total === 1 ? '' : 's'} found, {preview.duplicateCount} duplicate
                {preview.duplicateCount === 1 ? '' : 's'}.
              </strong>
            </p>
            <p className="muted">
              {preview.newCount} new Pending finding{preview.newCount === 1 ? '' : 's'} will be created.
            </p>
            <p className="muted mono hint">
              {SEVERITIES.map((sev) => `${sev}: ${preview.bySeverity[sev]}`).join(' · ')}
            </p>
          </div>
        ) : null}

        {error ? <p className="field-error" role="alert">{error}</p> : null}

        <div className="dialog-actions">
          <button type="button" className="btn btn-outlined" onClick={onClose}>
            {phase === 'done' ? 'Close' : 'Cancel'}
          </button>
          {phase === 'setup' ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canMutate || !confirmAuthorized || !url.trim()}
              onClick={() => void runScan()}
            >
              Run scan
            </button>
          ) : null}
          {running ? (
            <button type="button" className="btn btn-primary" disabled>
              Scanning…
            </button>
          ) : null}
          {completed ? (
            <button type="button" className="btn btn-primary" disabled={!canMutate} onClick={confirmImport}>
              {completedNoResults ? 'Record scan' : 'Import results'}
            </button>
          ) : null}
          {phase === 'done' && reportText === null ? (
            <button type="button" className="btn btn-outlined" onClick={runAnotherScan}>
              Run another scan
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
