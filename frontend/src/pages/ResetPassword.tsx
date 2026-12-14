import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError, apiFetch } from '../lib/api';

/** Complete a password reset using the token from the emailed link. */
export function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const token = params.get('token') ?? '';
  const initialEmail = params.get('email') ?? '';

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const missingToken = token === '';

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || missingToken) return;

    setSubmitting(true);
    setError('');

    try {
      await apiFetch('/api/v1/auth/reset-password', {
        method: 'POST',
        json: {
          email: email.trim(),
          token,
          password,
          password_confirmation: confirmation,
        },
      });

      navigate('/login', {
        replace: true,
        state: { notice: 'Your password has been reset. Sign in with the new password.' },
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reset the password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-panel" aria-labelledby="reset-title">
        <h1 id="reset-title" className="login-title">
          Choose a new password
        </h1>
        <p className="login-subtitle">Reset links are single use and expire after 60 minutes.</p>

        {missingToken ? (
          <p className="field-error" role="alert">
            This reset link is missing its token. Request a new link from the sign-in page.
          </p>
        ) : (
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
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="password">
                New password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="password-confirmation">
                Confirm new password
              </label>
              <input
                id="password-confirmation"
                name="password_confirmation"
                type="password"
                autoComplete="new-password"
                required
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
              />
            </div>

            {error ? (
              <p className="field-error" role="alert">
                {error}
              </p>
            ) : null}

            <button type="submit" className="btn btn-primary btn-signin" disabled={submitting}>
              {submitting ? 'Saving…' : 'Reset password'}
            </button>
          </form>
        )}

        <p className="login-note">
          <Link to="/login">Back to sign in</Link>
        </p>
      </section>
    </main>
  );
}
