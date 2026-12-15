/** Mono code block that preserves line breaks. */
export function EvidenceViewer({ source, evidence, label = 'Evidence' }: { source?: string; evidence: string; label?: string }) {
  return (
    <div className="evidence">
      <p className="block-label mono">{source ? `${label} · ${source}` : label}</p>
      <pre className="evidence-block">{evidence}</pre>
    </div>
  );
}
