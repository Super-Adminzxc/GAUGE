import { Link } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/EmptyState';

/** 404 rendered inside the app shell. */
export function NotFound() {
  return (
    <div className="page">
      <PageHeader title="Page not found" description="That page does not exist inside GAUGE." />
      <EmptyState
        title="Nothing here"
        message="The page you asked for was moved or never existed."
        action={
          <Link className="btn btn-primary" to="/app/overview">
            Back to Overview
          </Link>
        }
      />
    </div>
  );
}
