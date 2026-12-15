import { useEffect, useMemo, useRef, useState } from 'react';
import { ScanLine } from 'lucide-react';
import type { Assessment, Target } from '../../types';
import type { NmapImportPreview } from '../../store/AppStore';
import { inDateWindow, todayISO } from '../../lib/time';
import {
  fetchNmapReport,
  getNmapScan,
  nmapHealth,
  sleep,
  startNmapScan,
  type LiveScanTarget,
  type NmapScanStatus,
  type NmapScannerHealth,
} from '../../lib/scannerApi';

interface LiveNmapDialogProps {
  assessment: Assessment;
  targets: Target[];
  canMutate: boolean;
  previewNmap: (text: string) => NmapImportPreview;
  importNmap: (assessmentId: string, fileName: string, text: string, createFindings: boolean) => { findingsCreated: number; skipped: number; scanId: string };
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

export function LiveNmapDialog({ assessment, targets, canMutate, previewNmap, importNmap, onRunningChange, onClose }: LiveNmapDialogProps) {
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
  const [createFindings, setCreateFindings] = useState(false);
  const [phase, setPhase] = useState<Phase>('setup');
  const [scan, setScan] = useState<NmapScanStatus | null>(null);
  const [preview, setPreview] = useState<NmapImportPreview | null>(null);
  const [reportText, setReportText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<NmapScannerHealth | null>(null);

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
    nmapHealth()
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
      setError('Enter the URL of the host you want Nmap to scan.');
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

    let created: NmapScanStatus;
    try {
      created = await startNmapScan({
        url: trimmedUrl,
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

    try {
      while (current.status === 'pending' || current.status === 'running') {
        await sleep(1000);
        if (cancelled.current) return;
        current = await getNmapScan(created.id);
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

    // A completed scan with no hosts and no ports has nothing to import.
    if ((current.host_count ?? -1) === 0 && (current.port_count ?? -1) === 0) return;

    try {
      const text = await fetchNmapReport(created.id);
      if (cancelled.current) return;
      setReportText(text);
      const reportPreview = previewNmap(text);
      if (cancelled.current) return;
      setPreview(reportPreview);
    } catch (e) {
      if (!cancelled.current) setError(errorText(e));
    }
  }

  function confirmImport() {
    if (!reportText) return;
    try {
      importNmap(assessment.id, `live-nmap-${scan?.id ?? 'scan'}.xml`, reportText, createFindings);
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
  const completedNoResults =
    phase === 'done' && scan?.status === 'completed' && (scan.host_count ?? 0) === 0 && (scan.port_count ?? 0) === 0;
  const completedWithResults = phase === 'done' && scan?.status === 'completed' && !completedNoResults;

  return (
    <div className="dialog-scrim" onClick={onClose}>
      <div ref={dialogRef} className="dialog dialog-wide" role="dialog" aria-modal="true" aria-labelledby="live-nmap-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="live-nmap-title" className="dialog-title">
          <ScanLine size={18} aria-hidden="true" /> Run Nmap scan
        </h2>
        <p className="dialog-message">
          A server-side Nmap host/port scan for <strong>{assessment.name}</strong>. Only scan systems you are authorized to test.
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

            {selectedTarget && !targetInScope(selectedTarget) ? (
              <p className="field-error" role="alert">
                This target is not in an active authorization window or has no authorization reference. The server will reject out-of-scope scans.
              </p>
            ) : null}

            {health !== null && !health.installed ? (
              <p className="field-error" role="alert">
                Nmap is not installed on the server. Install it or set NMAP_PATH.
              </p>
            ) : null}

            <label className="check">
              <input type="checkbox" checked={confirmAuthorized} onChange={(e) => setConfirmAuthorized(e.target.checked)} />
              I am authorized to test this target and to run a server-side Nmap scan against it.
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

        {completedNoResults ? <p className="muted">Scan completed — no hosts or ports were reported for this target.</p> : null}

        {completedWithResults && scan ? (
          <p className="muted">
            <strong>{scan.host_count ?? 0}</strong> host{(scan.host_count ?? 0) === 1 ? '' : 's'}, <strong>{scan.open_port_count ?? 0}</strong> open port
            {(scan.open_port_count ?? 0) === 1 ? '' : 's'}
            {scan.port_count ? ` across ${scan.port_count} scanned port${scan.port_count === 1 ? '' : 's'}` : ''}.
          </p>
        ) : null}

        {preview ? (
          <div className="import-preview">
            <p>
              <strong>
                {preview.hosts} host{preview.hosts === 1 ? '' : 's'}, {preview.openPorts} open port{preview.openPorts === 1 ? '' : 's'}, {preview.dns} DNS record
                {preview.dns === 1 ? '' : 's'} found.
              </strong>
            </p>
            <p className="muted">Recon is imported for this assessment. Findings are only created from open ports, and stay Pending.</p>
            <label className="check">
              <input type="checkbox" checked={createFindings} onChange={(e) => setCreateFindings(e.target.checked)} />
              Create Informational Pending findings from open ports
            </label>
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
              Import results
            </button>
          ) : null}
          {phase === 'done' && !preview ? (
            <button type="button" className="btn btn-outlined" onClick={runAnotherScan}>
              Run another scan
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
