import { useAppStore } from '../../store/AppStore';

export function ToastRegion() {
  const { toasts, dismissToast } = useAppStore();
  return (
    <div className="toast-region" aria-live="polite" aria-atomic="false">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`} role="status">
          <span>{t.message}</span>
          {t.action ? (
            <button type="button" className="toast-action" onClick={() => t.action?.onClick()}>
              {t.action.label}
            </button>
          ) : null}
          <button type="button" className="toast-close" aria-label="Dismiss" onClick={() => dismissToast(t.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
