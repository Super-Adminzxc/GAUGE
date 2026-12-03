import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSession } from '../auth/SessionContext';

const ERROR_MESSAGE = 'Enter a valid email address and password.';
const SUBMIT_DELAY_MS = 1000;

// Simple, strict-enough email shape check for a prototype.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function Login() {
  const { signIn } = useSession();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const validEmail = EMAIL_RE.test(email.trim());
    const validPassword = password.length > 0;

    if (!validEmail || !validPassword) {
      setError(ERROR_MESSAGE);
      return;
    }

    setError('');
    setSubmitting(true);
    // Prototype: any valid email and password will work. Nothing is stored.
    await new Promise((resolve) => window.setTimeout(resolve, SUBMIT_DELAY_MS));
    // Never store the password. Clear it from component state before leaving.
    setPassword('');
    signIn();
    setSubmitting(false);
    navigate('/workspace');
  }

  return (
    <main className="login-page">
      <section className="login-panel" aria-labelledby="login-title">
        <h1 id="login-title" className="login-title">
          Sign in to your workspace
        </h1>
        <p className="login-subtitle">Authorized assessors only.</p>

        <form className="login-form" onSubmit={onSubmit} noValidate>
          <div className="field">
            <label className="field-label" htmlFor="email">
              Email address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError('');
              }}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="password">
              Password
            </label>
            <div className="password-wrap">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
              />
              <button
                type="button"
                className="btn-show"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {error ? (
            <p className="field-error" role="alert">
              {error}
            </p>
          ) : null}

          <button type="submit" className="btn btn-primary btn-signin" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign In'}
          </button>
        </form>

        <p className="login-note">
          Prototype: any valid email and password will work. Do not enter a real password.
        </p>
      </section>
    </main>
  );
}
