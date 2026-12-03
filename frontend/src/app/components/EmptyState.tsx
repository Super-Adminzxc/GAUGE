import type { ReactNode } from 'react';

export function EmptyState({ title, message, action }: { title: string; message?: string; action?: ReactNode }) {
  return (
    <div className="empty-state" role="status">
      <p className="empty-title">{title}</p>
      {message ? <p className="empty-message">{message}</p> : null}
      {action ? <div className="empty-action">{action}</div> : null}
    </div>
  );
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="empty-state" role="status" aria-live="polite">
      <p className="empty-message">{label}</p>
    </div>
  );
}

export function ErrorState({ message = 'Something went wrong.' }: { message?: string }) {
  return (
    <div className="empty-state error-state" role="alert">
      <p className="empty-title">Error</p>
      <p className="empty-message">{message}</p>
    </div>
  );
}
