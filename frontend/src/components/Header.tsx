import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Logo } from './Logo';
import { useSession } from '../auth/SessionContext';

interface HeaderConfig {
  breadcrumb: string;
  action: { label: string; to: string };
}

function configFor(pathname: string): HeaderConfig {
  if (pathname === '/login') {
    return { breadcrumb: 'measure · analyze · verify', action: { label: 'Back', to: '/' } };
  }
  if (pathname === '/workspace') {
    return { breadcrumb: 'workspace / findings', action: { label: 'Sign out', to: '/' } };
  }
  return { breadcrumb: 'measure · analyze · verify', action: { label: 'Sign In', to: '/login' } };
}

export function Header() {
  const location = useLocation();
  const navigate = useNavigate();
  const { signOut } = useSession();
  // Landing `/` uses its own sticky navbar (landing replaces §6 landing header).
  if (location.pathname === '/') return null;

  const config = configFor(location.pathname);
  const isSignOut = location.pathname === '/workspace';

  return (
    <header className="header">
      <div className="header-inner">
        <Logo />
        <div className="header-right">
          <span className="breadcrumb" aria-label="Breadcrumb">
            {config.breadcrumb}
          </span>
          {isSignOut ? (
            <button
              type="button"
              className="btn btn-outlined btn-header"
              onClick={async () => {
                await navigate('/', { replace: true });
                signOut();
              }}
            >
              {config.action.label}
            </button>
          ) : (
            <Link className="btn btn-outlined btn-header" to={config.action.to}>
              {config.action.label}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
