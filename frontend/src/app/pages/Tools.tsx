import { PageHeader } from '../components/PageHeader';
import { Badge } from '../components/badges';

const TOOLS = [
  { name: 'Nmap', role: 'Host, service and version discovery for reconnaissance and scanning.' },
  { name: 'DNS utilities', role: 'DNS enumeration and infrastructure fingerprinting within scope.' },
  { name: 'OWASP ZAP', role: 'Web application vulnerability scanning against authorized targets.' },
  { name: 'AI provider', role: 'AI explanation and remediation. No real AI calls in this prototype.' },
];

export function Tools() {
  return (
    <div className="page">
      <PageHeader title="Testing Tools" description="Prototype tool connections. Nothing here is live. sample data" />

      <div className="tool-grid">
        {TOOLS.map((t) => (
          <section className="panel tool-card" key={t.name} aria-labelledby={`tool-${t.name}`}>
            <div className="panel-head-row">
              <h2 id={`tool-${t.name}`} className="panel-title mono">{t.name}</h2>
              <Badge className="status-rejected">Not connected (prototype)</Badge>
            </div>
            <p className="muted">{t.role}</p>
            <p className="muted mono">No real keys are shown or stored.</p>
          </section>
        ))}
      </div>
    </div>
  );
}
