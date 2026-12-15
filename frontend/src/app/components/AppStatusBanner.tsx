import { useAppStore } from '../../store/AppStore';

/** Global status for server-backed workspace loading and autosave. */
export function AppStatusBanner() {
  const { error, saveError, saving, retrySave, reloadWorkspace } = useAppStore();

  if (error) {
    return (
      <div className="app-status-banner is-error" role="alert">
        <span>{error}</span>
        <button type="button" className="btn btn-outlined btn-sm" onClick={() => void reloadWorkspace()}>
          Retry
        </button>
      </div>
    );
  }

  if (saveError) {
    return (
      <div className="app-status-banner is-error" role="alert">
        <span>Changes could not be saved. {saveError}</span>
        <button type="button" className="btn btn-outlined btn-sm" onClick={() => void retrySave()}>
          Retry save
        </button>
      </div>
    );
  }

  if (saving) {
    return (
      <div className="app-status-banner is-saving" role="status" aria-live="polite">
        <span>Saving changes to the server…</span>
      </div>
    );
  }

  return null;
}
