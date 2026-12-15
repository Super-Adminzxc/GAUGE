import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface DetailDialogProps {
  open?: boolean;
  title: ReactNode;
  /** Small badges or metadata shown above the title. */
  eyebrow?: ReactNode;
  /** Short supporting line under the title. */
  description?: ReactNode;
  children: ReactNode;
  /** Page-specific actions shown next to the standard Close button. */
  footer?: ReactNode;
  className?: string;
  onClose: () => void;
}

/**
 * Large, internally scrollable dialog for table-row details.
 * Escape and the scrim close it; the close button receives focus on open.
 */
export function DetailDialog({
  open = true,
  title,
  eyebrow,
  description,
  children,
  footer,
  className,
  onClose,
}: DetailDialogProps) {
  const titleId = `detail-dialog-title-${useId()}`;
  const descriptionId = `${titleId}-description`;
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  // Keep the Escape handler current without re-running the focus effect.
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;

    restoreFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCloseRef.current();
    }

    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      restoreFocusRef.current?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="dialog-scrim" onClick={onClose}>
      <div
        className={`dialog dialog-detail${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-detail-head">
          <div className="dialog-detail-heading">
            {eyebrow ? <div className="detail-head">{eyebrow}</div> : null}
            <h2 id={titleId} className="dialog-title dialog-detail-title">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="dialog-message">
                {description}
              </p>
            ) : null}
          </div>
          <button
            ref={closeRef}
            type="button"
            className="icon-btn dialog-detail-close"
            aria-label="Close details"
            onClick={onClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="dialog-detail-body">{children}</div>

        <div className="dialog-actions dialog-detail-actions">
          {footer}
          <button type="button" className="btn btn-outlined" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
