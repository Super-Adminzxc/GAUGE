import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSession } from '../auth/SessionContext';
import { useAppStore } from '../store/AppStore';
import { DEMO_PASSWORD, DEMO_USERS, demoLogin } from '../auth/demoUsers';

const ERROR_MESSAGE = 'Invalid email or password.';

/**
 * Sign in. Static, hardcoded demo login (no database, no backend): three
 * hardcoded accounts, password "password" for all. The matching role is applied
 * to the app store. No real credentials are checked against a server and the
 * password is never stored anywhere; it is cleared before leaving.
 */
export function Login() {
  const { signIn } = useSession();
  const { setRole } = useAppStore();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const user = demoLogin(email.trim(), password);
    if (!user) {
      setError(ERROR_MESSAGE);
      return;
    }

    setError('');
    // Never store the password. Clear it from component state before leaving.
    setPassword('');
    // Apply the hardcoded account's role to the app.
    setRole(user.role);
    // Mock session flag (no real authentication).
    signIn();
    navigate('/app/overview');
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

          <button type="submit" className="btn btn-primary btn-signin">
            Sign In
          </button>
        </form>

        <p className="login-note">
          Demo login. No database, no real authentication, and the password is never stored. Password for every account:{' '}
          <span className="mono">{DEMO_PASSWORD}</span>.
        </p>
        <ul className="login-note">
          {DEMO_USERS.map((u) => (
            <li key={u.email}>
              <span className="mono">{u.email}</span> · {u.role}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
