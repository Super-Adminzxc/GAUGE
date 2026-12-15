import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useSession } from '../auth/SessionContext';
import { ApiError } from '../lib/api';

const ERROR_MESSAGE = 'Invalid email or password.';

interface LoginState {
  from?: string;
  notice?: string;
}

/**
 * Sign in against the Laravel API. The browser holds only the Sanctum session
 * cookie (HttpOnly) plus the CSRF cookie; credentials never live in JS storage.
 */
export function Login() {
  const { signIn, status } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state ?? null) as LoginState | null;

  const from = state?.from?.startsWith('/app') ? state.from : '/app/overview';
  const notice = state?.notice;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (status === 'authenticated') navigate(from, { replace: true });
  }, [status, from, navigate]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setError('');

    try {
      await signIn(email.trim(), password, remember);
      setPassword('');
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : ERROR_MESSAGE);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-panel" aria-labelledby="login-title">
        <h1 id="login-title" className="login-title">
          Sign in to your workspace
        </h1>
        <p className="login-subtitle">Authorized assessors only.</p>

        {notice ? (
          <p className="login-note" role="status">
            {notice}
          </p>
        ) : null}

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

          <label className="check">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Keep me signed in
          </label>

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
          <Link to="/forgot-password">Forgot your password?</Link>
        </p>
      </section>
    </main>
  );
}
