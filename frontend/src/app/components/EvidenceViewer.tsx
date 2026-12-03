/** Mono code block that preserves line breaks. */
export function EvidenceViewer({ source, evidence }: { source?: string; evidence: string }) {
  return (
    <div className="evidence">
      {source ? <p className="block-label mono">Evidence · {source}</p> : <p className="block-label mono">Evidence</p>}
      <pre className="evidence-block">{evidence}</pre>
    </div>
  );
}
