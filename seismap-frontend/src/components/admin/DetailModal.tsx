import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../../i18n/LanguageContext';

export interface DetailModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  size?: 'default' | 'wide';
  onClose: () => void;
  children: ReactNode;
}

/**
 * Read-only detail panel shown as a modal dialog so details no longer appear
 * at the bottom of long admin pages.
 */
export function DetailModal({
  isOpen,
  title,
  subtitle,
  icon,
  size = 'default',
  onClose,
  children,
}: DetailModalProps) {
  const { t } = useI18n();
  const titleId = useId();
  const subtitleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (event: Event) => {
      event.preventDefault();
      onClose();
    };

    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
    };
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (event: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    const handlePointerDown = (event: PointerEvent) => {
      pressedOutsideRef.current = isOutside(event);
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (pressedOutsideRef.current && isOutside(event)) {
        onClose();
      }
      pressedOutsideRef.current = false;
    };

    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isOpen, onClose]);

  return (
    <dialog
      ref={dialogRef}
      className={`confirm-modal-dialog detail-modal-dialog${size === 'wide' ? ' detail-modal-wide' : ''}`}
      aria-labelledby={titleId}
      aria-describedby={subtitle ? subtitleId : undefined}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {isOpen ? (
        <div className="confirm-modal-box">
          <div className="confirm-modal-header">
            {icon ? <div className="confirm-modal-icon-wrapper">{icon}</div> : null}
            <div className="confirm-modal-heading">
              <h1 id={titleId}>{title}</h1>
              {subtitle ? (
                <p id={subtitleId} className="detail-modal-subtitle">
                  {subtitle}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              className="confirm-modal-close"
              onClick={onClose}
              aria-label={t.common.closeModalAria}
              autoFocus
            >
              <X size={16} />
            </button>
          </div>

          <div className="detail-modal-body">{children}</div>
        </div>
      ) : null}
    </dialog>
  );
}
