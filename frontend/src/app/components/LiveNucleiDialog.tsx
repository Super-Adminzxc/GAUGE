import { useEffect, useMemo, useRef, useState } from 'react';
import { ScanLine } from 'lucide-react';
import { SEVERITIES, type Assessment, type Target } from '../../types';
import type { ImportResult, NucleiImportPreview } from '../../store/AppStore';
import { inDateWindow, todayISO } from '../../lib/time';
import {
  fetchNucleiReport,
  getNucleiScan,
  nucleiHealth,
  sleep,
  startNucleiScan,
  type LiveScanTarget,
  type NucleiHealthResponse,
  type NucleiScanStatus,
} from '../../lib/scannerApi';

interface LiveNucleiDialogProps {
  assessment: Assessment;
  targets: Target[];
  canMutate: boolean;
  previewNuclei: (assessmentId: string, text: string) => NucleiImportPreview;
  importNuclei: (assessmentId: string, fileName: string, text: string) => ImportResult;
  onRunningChange?: (running: boolean) => void;
  onClose: () => void;
}

type Phase = 'setup' | 'running' | 'done';

const POLL_INTERVAL_MS = 1500;
const MAX_POLL_ATTEMPTS = 600;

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

export function LiveNucleiDialog({
  assessment,
  targets,
  canMutate,
  previewNuclei,
  importNuclei,
  onRunningChange,
  onClose,
}: LiveNucleiDialogProps) {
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
  const [scan, setScan] = useState<NucleiScanStatus | null>(null);
  const [preview, setPreview] = useState<NucleiImportPreview | null>(null);
  const [reportText, setReportText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<NucleiHealthResponse | null>(null);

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
    nucleiHealth()
      .then((h) => {
        if (active) setHealth(h);
      })
      .catch(() => {
        if (active) setHealth({ ok: false });
      });
    return () => {
      active = false;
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
      setError('Enter the URL you want Nuclei to scan.');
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

    let created: NucleiScanStatus;
    try {
      created = await startNucleiScan({
        url: trimmedUrl,
        profile: 'safe',
        assessment_id: assessment.id,
        target_id: selectedTarget?.id,
        target: targetPayload(selectedTarget),
        confirm_authorized: true,
      });
    } catch (e) {
      setPhase('setup');
      setError(errorText(e));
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
          setError('Stopped polling after waiting too long for the Nuclei scan to finish.');
          return;
        }
        attempts += 1;
        await sleep(POLL_INTERVAL_MS);
        if (cancelled.current) return;
        current = await getNucleiScan(created.id);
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

    try {
      const text = await fetchNucleiReport(created.id);
      if (cancelled.current) return;
      setReportText(text);
      if (text.trim() === '') {
        setPreview({
          total: 0,
          newCount: 0,
          duplicateCount: 0,
          bySeverity: { Critical: 0, High: 0, Medium: 0, Low: 0, Informational: 0 },
        });
      } else {
        const reportPreview = previewNuclei(assessment.id, text);
        if (cancelled.current) return;
        setPreview(reportPreview);
      }
    } catch (e) {
      if (!cancelled.current) setError(errorText(e));
    }
  }

  function confirmImport() {
    if (reportText === null || !scan) return;
    try {
      const fileName = `live-nuclei-${scan.id}.jsonl`;
      if (reportText.trim() === '') {
        importNuclei(assessment.id, fileName, '');
      } else {
        importNuclei(assessment.id, fileName, reportText);
      }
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
  const nucleiUnavailable = health !== null && (!health.ok || !health.nuclei?.installed);
  const completedNoResults = phase === 'done' && scan?.status === 'completed' && reportText !== null && reportText.trim() === '';
  const completedWithResults = phase === 'done' && scan?.status === 'completed' && !completedNoResults;

  return (
    <div className="dialog-scrim" onClick={onClose}>
      <div
        ref={dialogRef}
        className="dialog dialog-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="live-nuclei-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="live-nuclei-title" className="dialog-title">
          <ScanLine size={18} aria-hidden="true" /> Run Nuclei scan
        </h2>
        <p className="dialog-message">
          A server-side, non-DAST Nuclei scan for <strong>{assessment.name}</strong>. Only scan systems you are authorized to test.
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
              Safe templates: CVE, exposure, misconfig, tech. No DAST, fuzzing, headless, code, OAST, or redirects.
            </p>

            {selectedTarget && !targetInScope(selectedTarget) ? (
              <p className="field-error" role="alert">
                This target is not in an active authorization window or has no authorization reference. The server will reject out-of-scope scans.
              </p>
            ) : null}

            {nucleiUnavailable ? (
              <p className="field-error" role="alert">
                Nuclei is not installed or cannot run. Manual Nuclei JSONL import is still available.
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
          <p className="muted">Scan completed — 0 template matches were reported for this target. You can record this completed zero-result scan.</p>
        ) : null}

        {completedWithResults && scan ? (
          <p className="muted">
            <strong>{scan.result_count ?? 0}</strong> result{(scan.result_count ?? 0) === 1 ? '' : 's'} reported
            {scan.report_available ? ' — report ready for import.' : '.'}
          </p>
        ) : null}

        {preview && preview.total > 0 ? (
          <div className="import-preview">
            <p>
              <strong>
                {preview.total} result{preview.total === 1 ? '' : 's'} found, {preview.duplicateCount} duplicate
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
          {phase === 'done' && reportText !== null && scan?.status === 'completed' ? (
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
