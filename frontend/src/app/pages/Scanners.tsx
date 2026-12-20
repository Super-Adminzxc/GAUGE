import { useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { FileJson, FileText, ScanLine, ShieldX } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { DataTable, type Column } from '../components/DataTable';
import { EmptyState, LoadingState, ErrorState } from '../components/EmptyState';
import { EvidenceViewer } from '../components/EvidenceViewer';
import { DetailDialog } from '../components/DetailDialog';
import { LiveScanDialog } from '../components/LiveScanDialog';
import { LiveNmapDialog } from '../components/LiveNmapDialog';
import { LiveNucleiDialog } from '../components/LiveNucleiDialog';
import { LiveSslyzeDialog } from '../components/LiveSslyzeDialog';
import { Badge } from '../components/badges';
import { useAppStore, type ZapImportPreview, type NmapImportPreview, type NucleiImportPreview, type SslyzeImportPreview } from '../../store/AppStore';
import { inDateWindow, todayISO } from '../../lib/time';
import { SEVERITIES, type Scan, type ScanTool } from '../../types';

type Tool = 'ZAP' | 'Nmap' | 'Nuclei' | 'SSLyze';

function formatScanCounts(s: Scan): string {
  if (s.tool === 'OWASP ZAP') {
    return `${s.alertCount} alerts · ${s.findingCount} findings`;
  }
  if (s.tool === 'Nuclei' || s.tool === 'SSLyze') {
    return `${s.issueCount ?? s.findingCount} results · ${s.findingCount} findings`;
  }
  return `${s.hostCount} hosts · ${s.openPortCount} open ports`;
}

export function Scanners() {
  const {
    loading,
    error,
    scans,
    assessments,
    targets,
    selectedAssessment,
    canMutate,
    previewZap,
    importZap,
    previewNmap,
    importNmap,
    previewNuclei,
    importNuclei,
    previewSslyze,
    importSslyze,
    ai,
  } = useAppStore();
  const [importTool, setImportTool] = useState<Tool | null>(null);
  const [liveScanOpen, setLiveScanOpen] = useState(false);
  const [liveNmapOpen, setLiveNmapOpen] = useState(false);
  const [liveNucleiOpen, setLiveNucleiOpen] = useState(false);
  const [liveSslyzeOpen, setLiveSslyzeOpen] = useState(false);
  const [zapScanning, setZapScanning] = useState(false);
  const [nmapScanning, setNmapScanning] = useState(false);
  const [nucleiScanning, setNucleiScanning] = useState(false);
  const [sslyzeScanning, setSslyzeScanning] = useState(false);
  const [toolFilter, setToolFilter] = useState<ScanTool | ''>('');
  const [selectedScanId, setSelectedScanId] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="page">
        <PageHeader title="Scanners" description="Import OWASP ZAP, Nmap, Nuclei, and SSLyze results." />
        <LoadingState label="Loading scanners…" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="page">
        <PageHeader title="Scanners" description="Import OWASP ZAP, Nmap, Nuclei, and SSLyze results." />
        <ErrorState message={error} />
      </div>
    );
  }

  const zapScans = scans.filter((s) => s.tool === 'OWASP ZAP');
  const nmapScans = scans.filter((s) => s.tool === 'Nmap');
  const nucleiScans = scans.filter((s) => s.tool === 'Nuclei');
  const sslyzeScans = scans.filter((s) => s.tool === 'SSLyze');
  const lastImport = (list: Scan[]) => (list.length ? [...list].sort((a, b) => b.importedAt.localeCompare(a.importedAt))[0].importedAt : '—');

  const rows = toolFilter ? scans.filter((s) => s.tool === toolFilter) : scans;
  const selectedScan = scans.find((s) => s.id === selectedScanId) ?? null;

  // Authorization + scope check for the safety banner. The server re-validates
  // every scan target before dispatching a worker.
  const today = todayISO();
  const scopedTarget = targets.find((t) => t.assessmentId === selectedAssessment?.id && t.authorizationReference.trim() && inDateWindow(today, t.validFrom, t.validUntil));
  const authorized = Boolean(selectedAssessment && scopedTarget);

  const cols: Column<Scan>[] = [
    { key: 'tool', header: 'Tool', render: (s) => s.tool },
    { key: 'assessment', header: 'Assessment', render: (s) => assessments.find((a) => a.id === s.assessmentId)?.name ?? '—', lines: 2 },
    { key: 'target', header: 'Target', render: (s) => s.targetName, lines: 2 },
    { key: 'file', header: 'Source file', render: (s) => <span className="mono" title={s.sourceFile}>{s.sourceFile}</span>, lines: 2 },
    { key: 'importedAt', header: 'Imported at', render: (s) => <span className="mono">{s.importedAt}</span>, nowrap: true },
    {
      key: 'counts',
      header: 'Counts',
      render: (s) => <span className="mono">{formatScanCounts(s)}</span>,
      lines: 2,
    },
  ];

  return (
    <div className="page">
      <PageHeader title="Scanners" description="Bring in real scanner output — OWASP ZAP, Nmap, Nuclei, and SSLyze are supported." />

      <div className="tool-grid">
        <section className="panel tool-card" aria-labelledby="zap-card">
          <div className="panel-head-row">
            <h2 id="zap-card" className="panel-title mono">
              OWASP ZAP
            </h2>
            <div className="badge-stack">
              <Badge className={importTool === 'ZAP' ? 'status-pending' : 'status-confirmed'}>
                {importTool === 'ZAP' ? 'Importing' : 'Import ready'}
              </Badge>
              <Badge className={zapScanning ? 'status-pending' : 'status-confirmed'}>
                {zapScanning ? 'Scanning' : 'Scan ready'}
              </Badge>
            </div>
          </div>
          <p className="muted">Web application vulnerability scanning.</p>
          <dl className="side-list">
            <div><dt>Imports</dt><dd className="mono">{zapScans.length}</dd></div>
            <div><dt>Last import</dt><dd className="mono">{lastImport(zapScans)}</dd></div>
            <div><dt>Alerts</dt><dd className="mono">{zapScans.reduce((n, s) => n + s.alertCount, 0)}</dd></div>
          </dl>
          <p className="muted mono hint">Export the ZAP report as traditional JSON: Report → Export → JSON.</p>
          <div className="verdict-actions">
            <button type="button" className="btn btn-primary" onClick={() => setImportTool('ZAP')}>
              <FileJson size={16} aria-hidden="true" /> Import ZAP report
            </button>
          </div>
          <p className="muted">Run a live server-side OWASP ZAP scan on an authorized target, then import findings.</p>
          <button
            type="button"
            className="btn btn-outlined"
            disabled={!canMutate || !selectedAssessment}
            title={!selectedAssessment ? 'Select an assessment in the sidebar first.' : 'Run a live OWASP ZAP scan.'}
            onClick={() => setLiveScanOpen(true)}
          >
            <ScanLine size={16} aria-hidden="true" /> Run scan
          </button>
        </section>

        <section className="panel tool-card" aria-labelledby="nmap-card">
          <div className="panel-head-row">
            <h2 id="nmap-card" className="panel-title mono">
              Nmap
            </h2>
            <div className="badge-stack">
              <Badge className={importTool === 'Nmap' ? 'status-pending' : 'status-confirmed'}>
                {importTool === 'Nmap' ? 'Importing' : 'Import ready'}
              </Badge>
              <Badge className={nmapScanning ? 'status-pending' : 'status-confirmed'}>
                {nmapScanning ? 'Scanning' : 'Scan ready'}
              </Badge>
            </div>
          </div>
          <p className="muted">Host, port and service discovery.</p>
          <dl className="side-list">
            <div><dt>Imports</dt><dd className="mono">{nmapScans.length}</dd></div>
            <div><dt>Last import</dt><dd className="mono">{lastImport(nmapScans)}</dd></div>
            <div><dt>Hosts / open ports</dt><dd className="mono">{nmapScans.reduce((n, s) => n + s.hostCount, 0)} / {nmapScans.reduce((n, s) => n + s.openPortCount, 0)}</dd></div>
          </dl>
          <p className="muted mono hint">nmap -oX results.xml &lt;authorized target&gt;</p>
          <div className="verdict-actions">
            <button type="button" className="btn btn-primary" onClick={() => setImportTool('Nmap')}>
              <FileText size={16} aria-hidden="true" /> Import Nmap XML
            </button>
          </div>
          <p className="muted">
            Run a live server-side Nmap scan on an authorized target, then import results.
          </p>
          <button
            type="button"
            className="btn btn-outlined"
            disabled={!canMutate || !selectedAssessment}
            title={!selectedAssessment ? 'Select an assessment in the sidebar first.' : 'Run a live Nmap scan.'}
            onClick={() => setLiveNmapOpen(true)}
          >
            <ScanLine size={16} aria-hidden="true" /> Run scan
          </button>
        </section>

        <section className="panel tool-card" aria-labelledby="nuclei-card">
          <div className="panel-head-row">
            <h2 id="nuclei-card" className="panel-title mono">
              Nuclei
            </h2>
            <div className="badge-stack">
              <Badge className={importTool === 'Nuclei' ? 'status-pending' : 'status-confirmed'}>
                {importTool === 'Nuclei' ? 'Importing' : 'Import ready'}
              </Badge>
              <Badge className={nucleiScanning ? 'status-pending' : 'status-confirmed'}>
                {nucleiScanning ? 'Scanning' : 'Scan ready'}
              </Badge>
            </div>
          </div>
          <p className="muted">Template-based vulnerability checks using safe template tags.</p>
          <dl className="side-list">
            <div><dt>Imports</dt><dd className="mono">{nucleiScans.length}</dd></div>
            <div><dt>Last import</dt><dd className="mono">{lastImport(nucleiScans)}</dd></div>
            <div><dt>Results</dt><dd className="mono">{nucleiScans.reduce((n, s) => n + (s.issueCount ?? 0), 0)}</dd></div>
          </dl>
          <p className="muted mono hint">nuclei -u &lt;authorized URL&gt; -jsonl -o report.jsonl</p>
          <div className="verdict-actions">
            <button type="button" className="btn btn-primary" onClick={() => setImportTool('Nuclei')}>
              <FileText size={16} aria-hidden="true" /> Import Nuclei JSONL
            </button>
          </div>
          <p className="muted">
            Run a live, non-DAST Nuclei scan on an authorized target, then import results.
          </p>
          <button
            type="button"
            className="btn btn-outlined"
            disabled={!canMutate || !selectedAssessment}
            title={!selectedAssessment ? 'Select an assessment in the sidebar first.' : 'Run a live Nuclei scan.'}
            onClick={() => setLiveNucleiOpen(true)}
          >
            <ScanLine size={16} aria-hidden="true" /> Run scan
          </button>
        </section>

        <section className="panel tool-card" aria-labelledby="sslyze-card">
          <div className="panel-head-row">
            <h2 id="sslyze-card" className="panel-title mono">
              SSLyze
            </h2>
            <div className="badge-stack">
              <Badge className={importTool === 'SSLyze' ? 'status-pending' : 'status-confirmed'}>
                {importTool === 'SSLyze' ? 'Importing' : 'Import ready'}
              </Badge>
              <Badge className={sslyzeScanning ? 'status-pending' : 'status-confirmed'}>
                {sslyzeScanning ? 'Scanning' : 'Scan ready'}
              </Badge>
            </div>
          </div>
          <p className="muted">TLS/SSL configuration, certificate, and protocol checks.</p>
          <dl className="side-list">
            <div><dt>Imports</dt><dd className="mono">{sslyzeScans.length}</dd></div>
            <div><dt>Last import</dt><dd className="mono">{lastImport(sslyzeScans)}</dd></div>
            <div><dt>Results</dt><dd className="mono">{sslyzeScans.reduce((n, s) => n + (s.issueCount ?? 0), 0)}</dd></div>
          </dl>
          <p className="muted mono hint">sslyze --json_out report.json --certinfo --tlsv1_2 --tlsv1_3 &lt;authorized host&gt;:443</p>
          <div className="verdict-actions">
            <button type="button" className="btn btn-primary" onClick={() => setImportTool('SSLyze')}>
              <FileJson size={16} aria-hidden="true" /> Import SSLyze JSON
            </button>
          </div>
          <p className="muted">
            Run a live server-side SSLyze TLS scan on an authorized target, then import results.
          </p>
          <button
            type="button"
            className="btn btn-outlined"
            disabled={!canMutate || !selectedAssessment}
            title={!selectedAssessment ? 'Select an assessment in the sidebar first.' : 'Run a live SSLyze TLS scan.'}
            onClick={() => setLiveSslyzeOpen(true)}
          >
            <ScanLine size={16} aria-hidden="true" /> Run scan
          </button>
        </section>
      </div>

      <p className="muted mono safety">{authorized ? `Scope authorized for ${selectedAssessment?.name}.` : 'Select an assessment with an authorized target in scope before scanning.'}</p>
      <p className="muted safety">Only scan systems you are authorized to test.</p>
      <p className="muted mono safety">
        AI assessor: {ai.configured ? `ready — ${ai.mode === 'proxy' ? 'backend proxy' : ai.provider} · ${ai.model}` : `${ai.provider} selected, no key set — AI actions stay disabled`}
      </p>

      <section className="panel" aria-labelledby="scan-history-title">
        <div className="panel-head-row">
          <h2 id="scan-history-title" className="panel-title">Scan history</h2>
          <label className="filter-select">
            <span className="sr-only">Filter by tool</span>
            <select value={toolFilter} onChange={(e) => setToolFilter(e.target.value as ScanTool | '')}>
              <option value="">Tool: all</option>
              <option value="OWASP ZAP">OWASP ZAP</option>
              <option value="Nmap">Nmap</option>
              <option value="Nuclei">Nuclei</option>
              <option value="SSLyze">SSLyze</option>
            </select>
          </label>
        </div>
        <DataTable columns={cols} rows={rows} rowKey={(s) => s.id} onRowClick={(s) => setSelectedScanId(s.id)} empty={<EmptyState title="No scans" message="Import a ZAP, Nmap, Nuclei, or SSLyze report to populate scan history." />} />
      </section>

      {selectedScan ? (
        <DetailDialog
          title={`Scan ${selectedScan.id}`}
          eyebrow={<Badge>{selectedScan.tool}</Badge>}
          description={`${assessments.find((a) => a.id === selectedScan.assessmentId)?.name ?? '—'} · ${selectedScan.targetName}`}
          footer={
            selectedScan.tool === 'OWASP ZAP' || selectedScan.tool === 'Nuclei' || selectedScan.tool === 'SSLyze' ? (
              <Link className="btn btn-outlined" to="/app/findings"><ShieldX size={16} aria-hidden="true" /> View findings</Link>
            ) : (
              <Link className="btn btn-outlined" to={`/app/assessments/${selectedScan.assessmentId}`}>View recon</Link>
            )
          }
          onClose={() => setSelectedScanId(null)}
        >
          <dl className="side-list">
            <div><dt>Tool</dt><dd>{selectedScan.tool}</dd></div>
            <div><dt>Target</dt><dd>{selectedScan.targetName}</dd></div>
            <div><dt>Source file</dt><dd className="mono">{selectedScan.sourceFile}</dd></div>
            <div><dt>Imported at</dt><dd className="mono">{selectedScan.importedAt}</dd></div>
            <div><dt>Counts</dt><dd className="mono">{formatScanCounts(selectedScan)}</dd></div>
          </dl>
          <EvidenceViewer label="Raw output (preserved)" evidence={selectedScan.rawOutput} />
        </DetailDialog>
      ) : null}

      {importTool ? (
        <ImportModal
          tool={importTool}
          onClose={() => setImportTool(null)}
          previewZap={previewZap}
          importZap={importZap}
          previewNmap={previewNmap}
          importNmap={importNmap}
          previewNuclei={previewNuclei}
          importNuclei={importNuclei}
          previewSslyze={previewSslyze}
          importSslyze={importSslyze}
          hasAssessment={Boolean(selectedAssessment)}
          canMutate={canMutate}
        />
      ) : null}

      {liveScanOpen && selectedAssessment ? (
        <LiveScanDialog
          assessment={selectedAssessment}
          targets={targets}
          canMutate={canMutate}
          previewZap={previewZap}
          importZap={importZap}
          onRunningChange={setZapScanning}
          onClose={() => {
            setLiveScanOpen(false);
            setZapScanning(false);
          }}
        />
      ) : null}

      {liveNmapOpen && selectedAssessment ? (
        <LiveNmapDialog
          assessment={selectedAssessment}
          targets={targets}
          canMutate={canMutate}
          previewNmap={previewNmap}
          importNmap={importNmap}
          onRunningChange={setNmapScanning}
          onClose={() => {
            setLiveNmapOpen(false);
            setNmapScanning(false);
          }}
        />
      ) : null}

      {liveNucleiOpen && selectedAssessment ? (
        <LiveNucleiDialog
          assessment={selectedAssessment}
          targets={targets}
          canMutate={canMutate}
          previewNuclei={previewNuclei}
          importNuclei={importNuclei}
          onRunningChange={setNucleiScanning}
          onClose={() => {
            setLiveNucleiOpen(false);
            setNucleiScanning(false);
          }}
        />
      ) : null}

      {liveSslyzeOpen && selectedAssessment ? (
        <LiveSslyzeDialog
          assessment={selectedAssessment}
          targets={targets}
          canMutate={canMutate}
          previewSslyze={previewSslyze}
          importSslyze={importSslyze}
          onRunningChange={setSslyzeScanning}
          onClose={() => {
            setLiveSslyzeOpen(false);
            setSslyzeScanning(false);
          }}
        />
      ) : null}
    </div>
  );
}

/* ------------------------------ Import modal ------------------------------ */

interface ImportModalProps {
  tool: Tool;
  onClose: () => void;
  previewZap: (assessmentId: string, text: string) => ZapImportPreview;
  importZap: (assessmentId: string, fileName: string, text: string) => { findingsCreated: number; skipped: number; scanId: string };
  previewNmap: (text: string) => NmapImportPreview;
  importNmap: (assessmentId: string, fileName: string, text: string, createFindings: boolean) => { findingsCreated: number; skipped: number; scanId: string };
  previewNuclei: (assessmentId: string, text: string) => NucleiImportPreview;
  importNuclei: (assessmentId: string, fileName: string, text: string) => { findingsCreated: number; skipped: number; scanId: string };
  previewSslyze: (assessmentId: string, text: string) => SslyzeImportPreview;
  importSslyze: (assessmentId: string, fileName: string, text: string) => { findingsCreated: number; skipped: number; scanId: string };
  hasAssessment: boolean;
  canMutate: boolean;
}

function ImportModal({
  tool,
  onClose,
  previewZap,
  importZap,
  previewNmap,
  importNmap,
  previewNuclei,
  importNuclei,
  previewSslyze,
  importSslyze,
  hasAssessment,
  canMutate,
}: ImportModalProps) {
  const { selectedAssessment } = useAppStore();
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [zapPreview, setZapPreview] = useState<ZapImportPreview | null>(null);
  const [nmapPreview, setNmapPreview] = useState<NmapImportPreview | null>(null);
  const [nucleiPreview, setNucleiPreview] = useState<NucleiImportPreview | null>(null);
  const [sslyzePreview, setSslyzePreview] = useState<SslyzeImportPreview | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [createFindings, setCreateFindings] = useState(false);
  const [isSample, setIsSample] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const accept =
    tool === 'ZAP'
      ? '.json,application/json'
      : tool === 'SSLyze'
        ? '.json,application/json'
        : tool === 'Nuclei'
          ? '.json,.jsonl,application/json,application/x-ndjson'
          : '.xml,text/xml';

  const modalTitle =
    tool === 'ZAP'
      ? 'Import OWASP ZAP report'
      : tool === 'Nuclei'
        ? 'Import Nuclei JSONL'
        : tool === 'SSLyze'
          ? 'Import SSLyze JSON'
          : 'Import Nmap XML';

  async function handleFile(f: File | undefined | null) {
    if (!f) return;
    setParseError(null);
    setZapPreview(null);
    setNmapPreview(null);
    setNucleiPreview(null);
    setSslyzePreview(null);
    setFile(null);
    setIsSample(false);
    try {
      const text = await f.text();
      if (!text.trim()) {
        setParseError('That file is empty.');
        return;
      }
      if (tool === 'ZAP') {
        const preview = previewZap(selectedAssessment?.id ?? '', text);
        setZapPreview(preview);
        setFile({ name: f.name, text });
      } else if (tool === 'SSLyze') {
        const preview = previewSslyze(selectedAssessment?.id ?? '', text);
        setSslyzePreview(preview);
        setFile({ name: f.name, text });
      } else if (tool === 'Nuclei') {
        const preview = previewNuclei(selectedAssessment?.id ?? '', text);
        setNucleiPreview(preview);
        setFile({ name: f.name, text });
      } else if (tool === 'Nmap') {
        const preview = previewNmap(text);
        setNmapPreview(preview);
        setFile({ name: f.name, text });
      }
    } catch (e) {
      setParseError(e instanceof Error ? e.message : 'Could not read that file.');
    }
  }

  /** Load the clearly labeled synthetic fixture so the workflow can be tried without a live scan. */
  async function loadSample() {
    setParseError(null);
    setZapPreview(null);
    setNmapPreview(null);
    setNucleiPreview(null);
    setSslyzePreview(null);
    setFile(null);
    setIsSample(false);
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}samples/owasp-zap-sample.json`);
      if (!res.ok) throw new Error('Could not load the sample report.');
      const text = await res.text();
      const preview = previewZap(selectedAssessment?.id ?? '', text);
      setZapPreview(preview);
      setFile({ name: 'sample-zap-report.json', text });
      setIsSample(true);
    } catch (e) {
      setParseError(e instanceof Error ? e.message : 'Could not load the sample report.');
    }
  }

  function confirm() {
    if (!file || !selectedAssessment) return;
    try {
      if (tool === 'ZAP') {
        importZap(selectedAssessment.id, file.name, file.text);
      } else if (tool === 'SSLyze') {
        importSslyze(selectedAssessment.id, file.name, file.text);
      } else if (tool === 'Nuclei') {
        importNuclei(selectedAssessment.id, file.name, file.text);
      } else if (tool === 'Nmap') {
        importNmap(selectedAssessment.id, file.name, file.text, createFindings);
      }
      onClose();
    } catch (e) {
      setParseError(e instanceof Error ? e.message : 'Import failed.');
    }
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    handleFile(e.dataTransfer.files[0]);
  }

  return (
    <div className="dialog-scrim" onClick={onClose}>
      <div className="dialog dialog-wide" role="dialog" aria-modal="true" aria-labelledby="import-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="import-title" className="dialog-title">
          {modalTitle}
        </h2>
        {!hasAssessment ? (
          <p className="field-error" role="alert">
            Select an assessment in the sidebar first — imports are scoped to an assessment.
          </p>
        ) : null}

        {tool === 'Nuclei' ? (
          <p className="muted mono hint">nuclei -u &lt;authorized URL&gt; -jsonl -o report.jsonl</p>
        ) : null}

        {tool === 'SSLyze' ? (
          <p className="muted mono hint">sslyze --json_out report.json --certinfo --tlsv1_2 --tlsv1_3 &lt;authorized host&gt;:443</p>
        ) : null}

        <div className="dropzone" onDragOver={(e) => e.preventDefault()} onDrop={onDrop} onClick={() => inputRef.current?.click()}>
          <p>Drag a file here, or click to choose.</p>
          <input ref={inputRef} type="file" accept={accept} className="sr-only" onChange={(e) => handleFile(e.target.files?.[0])} />
        </div>

        {tool === 'ZAP' ? (
          <div className="import-sample-row">
            <button type="button" className="btn btn-outlined btn-sm" onClick={loadSample} disabled={!selectedAssessment}>
              Load sample ZAP report
            </button>
            <span className="muted mono">Sample data (synthetic fixture)</span>
          </div>
        ) : null}

        {parseError ? <p className="field-error" role="alert">{parseError}</p> : null}

        {tool === 'ZAP' && zapPreview ? (
          <div className="import-preview">
            <p>
              <strong>{zapPreview.total} alerts found, {zapPreview.duplicateCount} already imported.</strong>
            </p>
            <p className="muted">{zapPreview.newCount} new finding{zapPreview.newCount === 1 ? '' : 's'} will be created.</p>
            {isSample ? <p className="muted mono">Sample data — not a real scan of RM Woodworks.</p> : null}
          </div>
        ) : null}

        {tool === 'Nmap' && nmapPreview ? (
          <div className="import-preview">
            <p>
              <strong>
                {nmapPreview.hosts} host{nmapPreview.hosts === 1 ? '' : 's'}, {nmapPreview.openPorts} open port{nmapPreview.openPorts === 1 ? '' : 's'}, {nmapPreview.dns} DNS record{nmapPreview.dns === 1 ? '' : 's'}.
              </strong>
            </p>
            <label className="check">
              <input type="checkbox" checked={createFindings} onChange={(e) => setCreateFindings(e.target.checked)} />
              Create informational findings from open ports and exposed versions
            </label>
          </div>
        ) : null}

        {tool === 'Nuclei' && nucleiPreview ? (
          <div className="import-preview">
            <p>
              <strong>
                {nucleiPreview.total} result{nucleiPreview.total === 1 ? '' : 's'} found, {nucleiPreview.duplicateCount} duplicate
                {nucleiPreview.duplicateCount === 1 ? '' : 's'}.
              </strong>
            </p>
            <p className="muted">
              {nucleiPreview.newCount} new Pending finding{nucleiPreview.newCount === 1 ? '' : 's'} will be created.
            </p>
            <p className="muted mono hint">
              {SEVERITIES.map((sev) => `${sev}: ${nucleiPreview.bySeverity[sev]}`).join(' · ')}
            </p>
          </div>
        ) : null}

        {tool === 'SSLyze' && sslyzePreview ? (
          <div className="import-preview">
            <p>
              <strong>
                {sslyzePreview.total} result{sslyzePreview.total === 1 ? '' : 's'} found, {sslyzePreview.duplicateCount} duplicate
                {sslyzePreview.duplicateCount === 1 ? '' : 's'}.
              </strong>
            </p>
            <p className="muted">
              {sslyzePreview.newCount} new Pending finding{sslyzePreview.newCount === 1 ? '' : 's'} will be created.
            </p>
            <p className="muted mono hint">
              {SEVERITIES.map((sev) => `${sev}: ${sslyzePreview.bySeverity[sev]}`).join(' · ')}
            </p>
          </div>
        ) : null}

        <div className="dialog-actions">
          <button type="button" className="btn btn-outlined" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!file || !selectedAssessment || !canMutate} onClick={confirm}>
            Import
          </button>
        </div>
      </div>
    </div>
  );
}
