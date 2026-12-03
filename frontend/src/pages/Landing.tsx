import { Link, useNavigate } from 'react-router-dom';
import { PostureGauge } from '../components/PostureGauge';
import { useSession } from '../auth/SessionContext';
import { computeScore, scoreBand } from '../lib/scoring';
import { findings, SAMPLE_DATA_LABEL } from '../data/sample';

const SAMPLE_SCORE = computeScore(findings);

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

export function Landing() {
  const { signIn } = useSession();
  const navigate = useNavigate();

  return (
    <main className="page landing">
      {/* Hero — two columns that wrap on small screens, max width 1280px */}
      <section className="hero" aria-labelledby="hero-title">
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
          </div>
          <p className="sample-tag">{SAMPLE_DATA_LABEL}</p>
        </div>

        <div className="hero-gauge">
          <PostureGauge score={SAMPLE_SCORE} />
          <div className="hero-score">
            <span className="hero-score-value" aria-live="polite">
              {SAMPLE_SCORE}
            </span>
            <span className="hero-score-meta">
              / 100 posture · {scoreBand(SAMPLE_SCORE)}
            </span>
          </div>
          <p className="sample-reading">Sample reading · sample data</p>
        </div>
      </section>

      {/* How it works — three columns separated by thin lines */}
      <section className="how-it-works" aria-labelledby="how-title">
        <h2 id="how-title" className="sr-only">
          How it works
        </h2>
        <ol className="how-grid">
          {HOW_IT_WORKS.map((item) => (
            <li key={item.step} className="how-item">
              <span className="how-step mono">{item.step}</span>
              <h3 className="how-name">{item.title}</h3>
              <p className="how-body">{item.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <footer className="landing-footer">
        <span className="tagline">Measure. Analyze. Verify.</span>
        <span className="sample-tag">{SAMPLE_DATA_LABEL}</span>
      </footer>
    </main>
  );
}
