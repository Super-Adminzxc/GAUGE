import { useState, type FormEvent } from 'react'
import GaugeDial from './GaugeDial'
import './login.css'

function GaugeMark() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M4 17a8 8 0 0 1 16 0"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="m12 17 4.2-5.6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="12" cy="17" r="1.4" fill="currentColor" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <rect
        x="5.5"
        y="10.5"
        width="13"
        height="9"
        rx="2.2"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  )
}

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M3.5 12S6.5 6.5 12 6.5 20.5 12 20.5 12 17.5 17.5 12 17.5 3.5 12 3.5 12Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle
        cx="12"
        cy="12"
        r="2.6"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  )
}

function EyeOffIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M4 4l16 16"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M9.6 6.9c.75-.25 1.55-.4 2.4-.4 5.5 0 8.5 5.5 8.5 5.5a15 15 0 0 1-2.5 3.2M6.3 8.2A15.6 15.6 0 0 0 3.5 12S6.5 17.5 12 17.5c1.2 0 2.3-.25 3.3-.65"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M5 12h13M13 6.5 18.5 12 13 17.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

const specs = [
  { number: '01', title: 'Evidence', detail: 'ZAP + Nmap' },
  { number: '02', title: 'Interpretation', detail: 'AI-assisted' },
  { number: '03', title: 'Decision', detail: 'Human assessor' },
]

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false)
  const [notice, setNotice] = useState('')

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice(
      'Authentication is not connected yet — this is a UI preview of the sign-in screen.',
    )
  }

  return (
    <main className="gauge-shell">
      <section className="gauge-intro" aria-label="About GAUGE">
        <header className="intro-top">
          <div className="brand-lockup">
            <span className="brand-sigil">
              <GaugeMark />
            </span>
            <span className="brand-text">
              <strong>GAUGE</strong>
              <span>RM Woodworks</span>
            </span>
          </div>
          <span className="unit-tag">Unit 01 / RM-WW</span>
        </header>

        <div className="intro-main">
          <p className="kicker">AI-assisted security assessment</p>
          <h1 className="intro-title">
            Measure the risk.
            <br />
            <em>Verify</em> the finding.
          </h1>
          <p className="intro-lead">
            GAUGE turns OWASP ZAP and Nmap evidence into a readable risk
            picture — then hands the final call to a human assessor.
          </p>

          <div className="dial-block">
            <div className="dial-meta">
              <span>Risk posture</span>
              <span>Illustrative</span>
            </div>
            <GaugeDial />
            <div className="dial-readout">
              <div className="readout-index">
                <strong>72</strong>
                <span>Index</span>
              </div>
              <div className="readout-copy">
                <span className="status-pill">
                  <span className="status-dot" aria-hidden="true" />
                  Elevated
                </span>
                <p>
                  Awaiting human verification before any finding is confirmed.
                </p>
              </div>
            </div>
          </div>
        </div>

        <footer className="intro-foot">
          <div className="spec-list">
            {specs.map((spec) => (
              <div className="spec" key={spec.number}>
                <span className="spec-no">{spec.number}</span>
                <span>
                  <strong>{spec.title}</strong>
                  <small>{spec.detail}</small>
                </span>
              </div>
            ))}
          </div>
          <span className="calibration">
            Calibrated for authorized testing only
          </span>
        </footer>
      </section>

      <section className="gauge-access" aria-labelledby="access-title">
        <div className="access-top">
          <span className="terminal-label">Assessor terminal</span>
          <span className="preview-tag">UI preview</span>
        </div>

        <div className="access-card">
          <div className="card-rail">
            <span className="rail-led" aria-hidden="true" />
            <span>Access control</span>
            <span className="rail-code">GA-01</span>
          </div>

          <div className="access-heading">
            <p className="eyebrow">Secure entry</p>
            <h2 id="access-title">Sign in to GAUGE</h2>
            <p>Open the assessment workspace for the RM Woodworks ERP.</p>
          </div>

          <form className="login-form" onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label htmlFor="email">Email address</label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                placeholder="assessor@rmwoodworks.test"
                required
              />
            </div>

            <div className="field">
              <div className="field-head">
                <label htmlFor="password">Password</label>
                <button
                  type="button"
                  className="text-link"
                  onClick={() =>
                    setNotice('Password recovery is not connected yet.')
                  }
                >
                  Forgot password?
                </button>
              </div>
              <div className="password-field">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  required
                />
                <button
                  type="button"
                  className="visibility-toggle"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
            </div>

            <div className="form-row">
              <label className="check">
                <input type="checkbox" name="remember" />
                <span>Keep me signed in</span>
              </label>
              <span className="session-note">Preview — no data sent</span>
            </div>

            <button type="submit" className="primary-button">
              <span>Enter workspace</span>
              <ArrowIcon />
            </button>

            {notice ? (
              <p className="form-notice" role="status" aria-live="polite">
                {notice}
              </p>
            ) : null}
          </form>

          <div className="card-foot">
            <LockIcon />
            <p>
              Authorized assessors only. Authentication will be connected to the
              Laravel API in a later step.
            </p>
          </div>
        </div>

        <footer className="access-foot">
          <span>RM Woodworks · GAUGE</span>
          <span>CS24L — 4754</span>
        </footer>
      </section>
    </main>
  )
}
