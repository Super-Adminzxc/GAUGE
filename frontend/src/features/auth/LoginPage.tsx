import { useState, type FormEvent } from 'react'
import './login.css'

function ShieldIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M12 3.2 19.5 6v5.2c0 4.6-3.1 8.4-7.5 10.2-4.4-1.8-7.5-5.6-7.5-10.2V6L12 3.2Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="m8.7 12.1 2.2 2.2 4.4-4.8"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ScanIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M4 8V5.8C4 4.8 4.8 4 5.8 4H8M16 4h2.2c1 0 1.8.8 1.8 1.8V8M20 16v2.2c0 1-.8 1.8-1.8 1.8H16M8 20H5.8c-1 0-1.8-.8-1.8-1.8V16"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M4.5 12h15"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeDasharray="2.5 3"
      />
    </svg>
  )
}

function SparkIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M12 3.5c.55 3.7 2.3 5.45 6 6-3.7.55-5.45 2.3-6 6-.55-3.7-2.3-5.45-6-6 3.7-.55 5.45-2.3 6-6Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M18.2 15.2c.25 1.7 1.1 2.55 2.8 2.8-1.7.25-2.55 1.1-2.8 2.8-.25-1.7-1.1-2.55-2.8-2.8 1.7-.25 2.55-1.1 2.8-2.8Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function HumanCheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <circle
        cx="10"
        cy="8"
        r="3.2"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M4 19.5c.6-3.1 2.8-4.8 6-4.8 1.1 0 2.1.25 2.9.75"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="m14.8 17.3 1.6 1.6 3.1-3.4"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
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

const features = [
  {
    icon: <ScanIcon />,
    title: 'Scanner evidence, preserved',
    description: 'ZAP and Nmap output stays raw and traceable.',
  },
  {
    icon: <SparkIcon />,
    title: 'AI-assisted interpretation',
    description: 'Explanations, impact, and remediation grounded in the evidence.',
  },
  {
    icon: <HumanCheckIcon />,
    title: 'Human verification',
    description: 'Only an assessor can confirm or reject a finding.',
  },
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
    <main className="login-shell">
      <section className="login-brand" aria-label="About SecureScan">
        <div className="brand-top">
          <span className="brand-mark">
            <ShieldIcon />
          </span>
          <span className="brand-wordmark">
            <span>RM Woodworks</span>
            <strong>SecureScan</strong>
          </span>
        </div>

        <div className="brand-copy">
          <p className="brand-kicker">AI-assisted security assessment</p>
          <h1>Find the risk. Keep the judgment human.</h1>
          <p className="brand-lead">
            A centralized workspace for assessing the RM Woodworks ERP — import
            scanner evidence, interpret it with AI, and verify every finding
            before it is confirmed.
          </p>

          <ul className="brand-points">
            {features.map((feature) => (
              <li key={feature.title}>
                <span className="point-icon">{feature.icon}</span>
                <div>
                  <strong>{feature.title}</strong>
                  <span>{feature.description}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="brand-footer">
          <span className="brand-pill">
            <LockIcon />
            Authorized assessment use only
          </span>
          <p>RM Woodworks · AI-Integrated Security</p>
        </div>
      </section>

      <section className="login-panel" aria-labelledby="login-heading">
        <span className="preview-badge">UI preview</span>

        <div className="login-card">
          <div className="login-heading">
            <p className="eyebrow">Assessor access</p>
            <h2 id="login-heading">Welcome back</h2>
            <p>Sign in to open the security assessment workspace.</p>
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
              <div className="field-label-row">
                <label htmlFor="password">Password</label>
                <button
                  type="button"
                  className="link-button"
                  onClick={() =>
                    setNotice('Password recovery is not connected yet.')
                  }
                >
                  Forgot password?
                </button>
              </div>
              <div className="password-wrap">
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
                  className="password-toggle"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
            </div>

            <label className="remember">
              <input type="checkbox" name="remember" />
              <span>Keep me signed in on this device</span>
            </label>

            <button type="submit" className="submit-button">
              Sign in
              <ArrowIcon />
            </button>

            {notice ? (
              <p className="form-notice" role="status" aria-live="polite">
                {notice}
              </p>
            ) : null}
          </form>

          <div className="login-meta">
            <span className="meta-dot" aria-hidden="true" />
            <p>
              Authentication is not connected yet. The Laravel API will handle
              sign-in in a later step.
            </p>
          </div>
        </div>

        <footer className="login-footer">
          <span>RM Woodworks · SecureScan</span>
          <span>CS24L — 4754</span>
        </footer>
      </section>
    </main>
  )
}
