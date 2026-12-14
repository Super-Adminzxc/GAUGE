import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { fetchInvitation, useSession } from '../auth/SessionContext';
import type { InvitationPreview } from '../auth/types';
import { ApiError } from '../lib/api';

/**
 * Invitation acceptance. Guests create their account from the invited email;
 * signed-in users confirm the invitation for their existing account.
 */
export function AcceptInvitation() {
  const { token = '' } = useParams();
  const { status, session, acceptInvitation } = useSession();
  const navigate = useNavigate();

  const [invitation, setInvitation] = useState<InvitationPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;

    fetchInvitation(token)
      .then((preview) => {
        if (cancelled) return;
        setInvitation(preview);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof ApiError ? err.message : 'Could not load this invitation.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !invitation) return;

    setSubmitting(true);
    setError('');

    try {
      await acceptInvitation(
        token,
        status === 'authenticated'
          ? {}
          : { name: name.trim(), password, password_confirmation: confirmation },
      );
      navigate('/app/overview', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not accept the invitation.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-panel" aria-labelledby="invite-title">
        <h1 id="invite-title" className="login-title">
          Workspace invitation
        </h1>

        {loading ? <p className="login-subtitle">Loading invitation…</p> : null}
        {status === 'loading' ? <p className="login-subtitle">Checking session…</p> : null}
        {loadError ? (
          <p className="field-error" role="alert">
            {loadError}
          </p>
        ) : null}

        {invitation && status !== 'loading' ? (
          <>
            <p className="login-subtitle">
              Join <strong>{invitation.workspace.name}</strong> as <strong>{invitation.role.name}</strong>.
            </p>

            <form className="login-form" onSubmit={onSubmit} noValidate>
              <div className="field">
                <span className="field-label">Email address</span>
                <input value={invitation.email} readOnly disabled />
              </div>

              {status === 'authenticated' ? (
                <p className="login-note">
                  Signed in as <span className="mono">{session?.user.email}</span>.
                </p>
              ) : (
                <>
                  <div className="field">
                    <label className="field-label" htmlFor="name">
                      Your name
                    </label>
                    <input
                      id="name"
                      name="name"
                      autoComplete="name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="password">
                      Choose a password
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
                      Confirm password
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
                </>
              )}

              {error ? (
                <p className="field-error" role="alert">
                  {error}
                </p>
              ) : null}

              <button type="submit" className="btn btn-primary btn-signin" disabled={submitting}>
                {submitting ? 'Joining…' : 'Accept invitation'}
              </button>
            </form>
          </>
        ) : null}

        <p className="login-note">
          <Link to="/login">Back to sign in</Link>
        </p>
      </section>
    </main>
  );
}
