import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { HeroGauge } from '../components/HeroGauge';
import { LandingNavbar } from '../components/LandingNavbar';
import { FaqAccordion } from '../components/FaqAccordion';
import { CapabilityIcon } from '../components/CapabilityIcon';
import { Reveal } from '../components/Reveal';
import { Logo } from '../components/Logo';
import { useSession } from '../auth/SessionContext';
import { scoreBand, SEVERITY_WEIGHTS } from '../lib/scoring';
import type { ScoreBand } from '../lib/scoring';

// Default posture when no preset is selected. Landing is a pure design:
// a literal value, nothing pulled in from inside data or computed from findings.
const SAMPLE_SCORE = 99;

const BAND_TONES: Record<ScoreBand, string> = {
  Strong: 'var(--good)',
  'Needs attention': 'var(--medium)',
  'At risk': 'var(--danger)',
};

const BAND_CLASSES: Record<ScoreBand, string> = {
  Strong: 'gauge-preset-strong',
  'Needs attention': 'gauge-preset-attention',
  'At risk': 'gauge-preset-risk',
};

/** Inclusive random integer. */
function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

const GAUGE_PRESETS: Array<{ label: string; min: number; max: number; band: ScoreBand }> = [
  { label: '0–69', min: 0, max: 69, band: 'At risk' },
  { label: '70–89', min: 70, max: 89, band: 'Needs attention' },
  { label: '90–100', min: 90, max: 100, band: 'Strong' },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Measure',
    body: 'Define the authorized scope, then run reconnaissance and scans with Nmap and OWASP ZAP.',
  },
  {
    step: '02',
    title: 'Analyze',
    body: 'AI explains each alert, its likely impact and how to fix it, always marked as unverified.',
  },
  {
    step: '03',
    title: 'Verify',
    body: 'An assessor reviews the evidence and confirms or rejects. Only confirmed findings count.',
  },
];

const CAPABILITIES = [
  {
    icon: 'recon',
    title: 'Reconnaissance & Discovery',
    desc: 'Map the attack surface inside authorized scope before scanning.',
    points: [
      'Host, service and version discovery with Nmap',
      'DNS enumeration and infrastructure fingerprinting with DNS utilities',
      'Inventory of exposed hosts, ports and services feeding later steps',
    ],
  },
  {
    icon: 'scanning',
    title: 'Vulnerability Scanning',
    desc: 'Run scans against authorized targets and normalize the results.',
    points: [
      'OWASP ZAP scanning against in-scope web targets',
      'Alerts normalized into findings with severity',
      'Raw output retained as evidence; scanning is intended design, not a live claim',
    ],
  },
  {
    icon: 'ai',
    title: 'AI-Assisted Analysis',
    desc: 'AI explains alerts so a human can decide faster.',
    points: [
      'Plain-language explanation of what the alert means',
      'Likely impact and suggested remediation',
      'Always marked unverified; never confirms on its own',
    ],
  },
  {
    icon: 'verification',
    title: 'Human Verification',
    desc: 'An assessor reviews evidence and makes the final call.',
    points: [
      'Confirm finding, Reject, or Reset to pending',
      'Only human-confirmed findings count',
      'Decision recorded; AI analysis is advisory only',
    ],
  },
  {
    icon: 'scoring',
    title: 'Risk Scoring',
    desc: 'One transparent posture number, updated on every verdict.',
    points: [
      `score = max(0, 100 − weights of confirmed findings)`,
      `Critical ${SEVERITY_WEIGHTS.Critical} · High ${SEVERITY_WEIGHTS.High} · Medium ${SEVERITY_WEIGHTS.Medium} · Low ${SEVERITY_WEIGHTS.Low} · Informational ${SEVERITY_WEIGHTS.Informational}`,
      'Bands: 90–100 Strong · 70–89 Needs attention · 0–69 At risk',
    ],
  },
  {
    icon: 'reporting',
    title: 'Reporting',
    desc: 'A defensible record built from verified data.',
    points: [
      'Scope, methodology, findings, evidence, severity, impact, remediation',
      'Confirmed separated from rejected and unverified',
      'Sample prototype output in this build; no live scanning',
    ],
  },
];

const PROCESS_STEPS = [
  { title: 'Define Scope', line: 'Set authorized targets and exclusions before anything runs.' },
  { title: 'Reconnaissance', line: 'Discover hosts, services and DNS facts inside scope.' },
  { title: 'Scanning', line: 'Run reconnaissance scans and collect raw alerts.' },
  { title: 'Security Assessment', line: 'Normalize alerts into findings with severity and evidence.' },
  { title: 'AI Analysis', line: 'AI explains impact and suggests fixes, marked unverified.' },
  { title: 'Human Verification', line: 'An assessor confirms or rejects each finding.' },
  { title: 'Risk Assessment', line: 'Score is recomputed from confirmed findings only.' },
  { title: 'Report Generation', line: 'Export scope, evidence, severity, impact and remediation.' },
];

const INTEGRATIONS = [
  { name: 'Nmap', role: 'Host, service and version discovery for reconnaissance and scanning.' },
  { name: 'DNS utilities', role: 'DNS enumeration and infrastructure fingerprinting within scope.' },
  { name: 'OWASP ZAP', role: 'Web application vulnerability scanning against authorized targets.' },
];

const REPORT_CONTENTS = ['scope', 'methodology', 'findings', 'evidence', 'severity', 'impact', 'remediation'];

function FooterLink({ to, label }: { to: string; label: string }) {
  if (to.startsWith('/')) return <Link to={to}>{label}</Link>;
  return <a href={to}>{label}</a>;
}

const FOOTER_PLATFORM = [
  { label: 'Capabilities', to: '#capabilities' },
  { label: 'Verification', to: '#verification' },
  { label: 'Sign In', to: '/login' },
];

const FOOTER_METHODOLOGY = [
  { label: 'Overview', to: '#overview' },
  { label: 'Assessment process', to: '#process' },
  { label: 'What’s in a report', to: '#reports' },
  { label: 'Ethical testing', to: '#ethics' },
];

const FOOTER_RESOURCES = [
  { label: 'Integrations', to: '#integrations' },
  { label: 'FAQ', to: '#faq' },
  { label: 'Sign In', to: '/login' },
  { label: 'Back to top', to: '#top' },
];

function ViewSampleWorkspaceButton() {
  const { signIn } = useSession();
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="btn btn-secondary"
      onClick={() => {
        signIn();
        navigate('/workspace');
      }}
    >
      View sample workspace
    </button>
  );
}

export function Landing() {
  // Active preset holds its own random integer within its band's range.
  const [selectedPreset, setSelectedPreset] = useState<{ band: ScoreBand; score: number } | null>(null);
  const gaugeScore = selectedPreset ? selectedPreset.score : SAMPLE_SCORE;
  const gaugeTone = selectedPreset ? BAND_TONES[selectedPreset.band] : 'var(--accent)';

  return (
    <>
      <div className="page-grid" aria-hidden="true" />
      <LandingNavbar />
      <main id="top" className="landing">
        {/* ---- 2. Hero ---- */}
        <section className="hero landing-section" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="eyebrow">AI-ASSISTED SECURITY ASSESSMENT</p>
            <h1 id="hero-title" className="hero-title">
              How exposed is your application, really?
            </h1>
            <p className="hero-text">
              Scanners raise alarms. AI explains them. GAUGE moves the needle only when a human assessor confirms the
              evidence.
            </p>
            <div className="hero-actions">
              <Link className="btn btn-primary" to="/login">
                Start assessing
              </Link>
              <ViewSampleWorkspaceButton />
            </div>
            <p className="sample-tag">sample data</p>
          </div>

          <div className="hero-gauge">
            <HeroGauge score={gaugeScore} tone={gaugeTone} />
            <div className="hero-score">
              <span className="hero-score-value" aria-live="polite">
                {gaugeScore}
              </span>
              <span className="hero-score-meta">
                / 100 posture ·{' '}
                {/* Band word matches the gauge's own color. */}
                <span className="hero-score-band" style={{ color: gaugeTone }}>
                  {scoreBand(gaugeScore)}
                </span>
              </span>
            </div>
            <fieldset className="gauge-presets">
              <legend className="sr-only">Choose a sample posture score</legend>
              {GAUGE_PRESETS.map((preset) => {
                const active = selectedPreset?.band === preset.band;
                return (
                  <label key={preset.label} className={`gauge-preset ${BAND_CLASSES[preset.band]}`}>
                    <span className="gauge-preset-mark">
                      <input
                        type="radio"
                        name="hero-gauge-score"
                        value={preset.band}
                        checked={active}
                        aria-label={`${preset.label} (${preset.band})`}
                        onClick={(event) => {
                          if (active) {
                            event.preventDefault();
                            event.stopPropagation();
                            setSelectedPreset(null);
                            event.currentTarget.blur();
                          }
                        }}
                        onChange={(event) => {
                          if (event.currentTarget.checked && !active) {
                            // Pick a fresh random integer in this band's range (not a fixed value).
                            setSelectedPreset({
                              band: preset.band,
                              score: randomInt(preset.min, preset.max),
                            });
                          }
                        }}
                      />
                      {/* Filled center rendered only when active. No CSS pseudo tricks. */}
                      {active ? <span className="gauge-preset-dot" aria-hidden="true" /> : null}
                    </span>
                    <span>{preset.label}</span>
                  </label>
                );
              })}
            </fieldset>
            <p className="sample-reading">Sample reading · sample data</p>
          </div>
        </section>

        {/* ---- 3. Overview ---- */}
        <section id="overview" className="landing-section landing-section-alt" aria-labelledby="overview-title">
          <div className="section-inner">
            <Reveal className="section-head">
              <p className="section-kicker">Overview</p>
              <h2 id="overview-title" className="section-title">
                Scanner noise is not a verified vulnerability.
              </h2>
              <p className="section-lead">
                Scanners raise alarms; alerts are not proof. Raw output is noisy, duplicated and sometimes wrong, and
                “unverified” findings can’t be defended in a report. GAUGE keeps every signal, explains it, and moves
                the posture score only when a human assessor confirms the evidence.
              </p>
            </Reveal>

            <Reveal className="overview-grid">
              <div className="overview-card overview-problem">
                <h3 className="overview-card-title">The problem</h3>
                <ul className="overview-list">
                  <li>
                    <strong>Scanner noise.</strong> Scans produce volumes of alerts, many noisy or duplicated.
                  </li>
                  <li>
                    <strong>Unverified alerts.</strong> A tool firing is not proof a vulnerability is real or reachable.
                  </li>
                  <li>
                    <strong>Undefendable findings.</strong> Without preserved evidence and a human decision, a finding
                    can’t survive review.
                  </li>
                </ul>
              </div>

              <ol className="how-grid overview-how">
                {HOW_IT_WORKS.map((item) => (
                  <li key={item.step} className="how-item">
                    <span className="how-step mono">{item.step}</span>
                    <h3 className="how-name">{item.title}</h3>
                    <p className="how-body">{item.body}</p>
                  </li>
                ))}
              </ol>
            </Reveal>
          </div>
        </section>

        {/* ---- 4. Capabilities ---- */}
        <section id="capabilities" className="landing-section" aria-labelledby="capabilities-title">
          <div className="section-inner">
            <Reveal className="section-head">
              <p className="section-kicker">Capabilities</p>
              <h2 id="capabilities-title" className="section-title">
                From raw tool output to decisions you can defend.
              </h2>
              <p className="section-lead">
                Six capabilities span the whole assessment. Scanning and AI are described as GAUGE’s intended design;
                this is a frontend prototype and nothing here is live.
              </p>
            </Reveal>

            <Reveal className="cap-grid">
              {CAPABILITIES.map((cap) => (
                <article key={cap.title} className="cap-card">
                  <span className="cap-icon">
                    <CapabilityIcon name={cap.icon} />
                  </span>
                  <h3 className="cap-title">{cap.title}</h3>
                  <p className="cap-desc">{cap.desc}</p>
                  <ul className="cap-points">
                    {cap.points.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </article>
              ))}
            </Reveal>
          </div>
        </section>

        {/* Product preview removed: landing is a static design, no inside data. */}

        {/* ---- 6. Assessment process ---- */}
        <section id="process" className="landing-section landing-section-alt" aria-labelledby="process-title">
          <div className="section-inner">
            <Reveal className="section-head">
              <p className="section-kicker">Assessment process</p>
              <h2 id="process-title" className="section-title">
                Eight connected steps. Nothing skipped.
              </h2>
            </Reveal>
            <ol className="timeline">
              {PROCESS_STEPS.map((step, i) => (
                <li key={step.title} className="timeline-step">
                  <span className="timeline-num mono">{String(i + 1).padStart(2, '0')}</span>
                  <div className="timeline-body">
                    <h3 className="timeline-title">{step.title}</h3>
                    <p className="timeline-line">{step.line}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ---- 7. Verification ---- */}
        <section id="verification" className="landing-section" aria-labelledby="verification-title">
          <div className="section-inner">
            <Reveal className="section-head">
              <p className="section-kicker">Verification</p>
              <h2 id="verification-title" className="section-title">
                AI can identify. Human assessors decide.
              </h2>
              <p className="section-lead">
                Core rule: AI analysis never confirms a vulnerability. Only a human verdict changes a finding’s status
                and the posture score.
              </p>
            </Reveal>

            <Reveal className="compare-grid">
              <div className="compare-card compare-ai">
                <h3 className="compare-title compare-title-ai">What the AI does</h3>
                <ul className="compare-list">
                  <li>Explains each alert in plain language</li>
                  <li>Summarizes likely impact</li>
                  <li>Suggests remediation steps</li>
                  <li>Surfaces evidence worth reviewing</li>
                  <li>Always labeled <strong>not verified</strong></li>
                </ul>
                <p className="compare-foot mono">advisory only · never changes score</p>
              </div>
              <div className="compare-card compare-human">
                <h3 className="compare-title">What the assessor does</h3>
                <ul className="compare-list">
                  <li>Reviews preserved evidence</li>
                  <li>Confirms a finding is real</li>
                  <li>Rejects false positives</li>
                  <li>Resets to pending</li>
                  <li>Owns the final verdict</li>
                </ul>
                <p className="compare-foot mono">human verdict · moves the needle</p>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ---- 8. Integrations ---- */}
        <section id="integrations" className="landing-section landing-section-alt" aria-labelledby="integrations-title">
          <div className="section-inner">
            <Reveal className="section-head">
              <p className="section-kicker">Integrations</p>
              <h2 id="integrations-title" className="section-title">
                Built on proven open tooling.
              </h2>
              <p className="section-lead">Shown as labels for what each contributes; nothing here is claimed to be live.</p>
            </Reveal>
            <Reveal className="integration-grid">
              {INTEGRATIONS.map((it) => (
                <article key={it.name} className="integration-card">
                  <h3 className="integration-name mono">{it.name}</h3>
                  <p className="integration-role">{it.role}</p>
                </article>
              ))}
            </Reveal>
          </div>
        </section>

        {/* ---- 9. What's in a report ---- */}
        <section id="reports" className="landing-section" aria-labelledby="reports-title">
          <div className="section-inner">
            <Reveal className="section-head">
              <p className="section-kicker">What’s in a report</p>
              <h2 id="reports-title" className="section-title">
                A defensible record.
              </h2>
            </Reveal>
            <Reveal className="report-layout">
              <ul className="report-list">
                {REPORT_CONTENTS.map((item) => (
                  <li key={item} className="mono">
                    {item}
                  </li>
                ))}
              </ul>
              <div className="report-split">
                <div className="report-col report-confirmed">
                  <h3 className="report-col-title">Confirmed</h3>
                  <p>Human-verified findings with evidence; these deduct from the posture score.</p>
                </div>
                <div className="report-col report-rejected">
                  <h3 className="report-col-title">Rejected</h3>
                  <p>False positives dismissed by an assessor; kept for traceability; no deduction.</p>
                </div>
                <div className="report-col report-unverified">
                  <h3 className="report-col-title">Unverified</h3>
                  <p>Pending findings and AI-only analysis; clearly marked; no deduction until confirmed.</p>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ---- 10. Ethical testing ---- */}
        <section id="ethics" className="landing-section landing-section-alt" aria-labelledby="ethics-title">
          <div className="section-inner section-inner-narrow">
            <Reveal>
              <p className="section-kicker">Ethical testing</p>
              <h2 id="ethics-title" className="section-title">
                Only what you’re authorized to test.
              </h2>
              <ul className="ethics-list">
                <li>
                  <strong>Authorized targets only.</strong> Testing anything without the owner’s explicit permission is
                  out of scope.
                </li>
                <li>
                  <strong>Defined scope.</strong> Scope is set before anything runs and enforced for every scan.
                </li>
                <li>
                  <strong>Exclusions respected.</strong> Excluded hosts, paths and systems are never touched.
                </li>
              </ul>
            </Reveal>
          </div>
        </section>

        {/* ---- 11. FAQ ---- */}
        <section id="faq" className="landing-section" aria-labelledby="faq-title">
          <div className="section-inner section-inner-narrow">
            <Reveal className="section-head">
              <p className="section-kicker">FAQ</p>
              <h2 id="faq-title" className="section-title">
                Questions, answered.
              </h2>
            </Reveal>
            <Reveal>
              <FaqAccordion />
            </Reveal>
          </div>
        </section>

        {/* ---- 12. Final call to action ---- */}
        <section className="landing-section landing-section-alt final-cta" aria-labelledby="cta-title">
          <div className="section-inner section-inner-narrow cta-inner">
            <p className="section-kicker">Get started</p>
            <h2 id="cta-title" className="section-title">
              Measure. Analyze. Verify.
            </h2>
            <p className="section-lead">
              Start with authorized scope. Review the evidence. Move the needle only when you confirm.
            </p>
            <div className="hero-actions">
              <Link className="btn btn-primary" to="/login">
                Start assessing
              </Link>
              <ViewSampleWorkspaceButton />
            </div>
            <p className="sample-tag">sample prototype · sample data · no live scanning</p>
          </div>
        </section>
      </main>

      {/* ---- 13. Footer ---- */}
      <footer className="landing-footer-full">
        <div className="section-inner footer-inner">
          <div className="footer-brand">
            <Logo />
            <p className="footer-desc">
              GAUGE — an AI-assisted security assessment platform. Scanners raise alarms; AI explains; humans verify.
              Measure. Analyze. Verify.
            </p>
            <p className="footer-sample mono">frontend prototype · sample data · no live scanning</p>
          </div>

          <nav className="footer-cols" aria-label="Footer">
            <div className="footer-col">
              <h3 className="footer-col-title">Platform</h3>
              <ul>
                {FOOTER_PLATFORM.map((l) => (
                  <li key={l.label + l.to}>
                    <FooterLink to={l.to} label={l.label} />
                  </li>
                ))}
              </ul>
            </div>
            <div className="footer-col">
              <h3 className="footer-col-title">Methodology</h3>
              <ul>
                {FOOTER_METHODOLOGY.map((l) => (
                  <li key={l.label + l.to}>
                    <FooterLink to={l.to} label={l.label} />
                  </li>
                ))}
              </ul>
            </div>
            <div className="footer-col">
              <h3 className="footer-col-title">Resources</h3>
              <ul>
                {FOOTER_RESOURCES.map((l) => (
                  <li key={l.label + l.to}>
                    <FooterLink to={l.to} label={l.label} />
                  </li>
                ))}
              </ul>
            </div>
          </nav>
        </div>

        <div className="section-inner footer-bottom">
          <p className="footer-ethics">
            <strong>Ethical testing:</strong> only test systems you are authorized to test. Authorized targets only;
            defined scope; exclusions respected.
          </p>
          <p className="footer-copyright">Copyright 2026 GAUGE.</p>
        </div>
      </footer>
    </>
  );
}

