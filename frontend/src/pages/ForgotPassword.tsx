import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, apiFetch } from '../lib/api';

/** Request a reset link. The response is intentionally generic. */
export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setError('');
    setMessage('');

    try {
      const response = await apiFetch<{ message: string }>('/api/v1/auth/forgot-password', {
        method: 'POST',
        json: { email: email.trim() },
      });
      setMessage(response.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the reset link.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-panel" aria-labelledby="forgot-title">
        <h1 id="forgot-title" className="login-title">
          Reset your password
        </h1>
        <p className="login-subtitle">We will email you a single-use reset link.</p>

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
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          {error ? (
            <p className="field-error" role="alert">
              {error}
            </p>
          ) : null}

          {message ? (
            <p className="login-note" role="status">
              {message}
            </p>
          ) : null}

          <button type="submit" className="btn btn-primary btn-signin" disabled={submitting}>
            {submitting ? 'Sending…' : 'Send reset link'}
          </button>
        </form>

        <p className="login-note">
          <Link to="/login">Back to sign in</Link>
        </p>
      </section>
    </main>
  );
}
