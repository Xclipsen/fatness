import { X } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useId, useRef } from "react";

type DialogProps = {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
  onAfterClose?: () => void;
  destructive?: boolean;
  pending?: boolean;
  describedBy?: string;
};

export function Dialog({ open, title, children, onClose, onAfterClose, destructive = false, pending = false, describedBy }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const close = () => {
    if (!pending) onClose();
  };

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      aria-busy={pending || undefined}
      aria-describedby={describedBy}
      aria-labelledby={titleId}
      className={`app-dialog ${destructive ? "app-dialog-danger" : ""}`}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClose={() => {
        if (open) close();
        onAfterClose?.();
      }}
      ref={ref}
    >
      <div className="dialog-handle" aria-hidden="true" />
      <header className="dialog-header">
        <h2 id={titleId}>{title}</h2>
        <button aria-label="Dialog schließen" className="icon-button" disabled={pending} onClick={close} type="button"><X size={20} /></button>
      </header>
      {children}
    </dialog>
  );
}

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  pending?: boolean;
  pendingLabel?: string;
  error?: string;
  onConfirm: () => void;
  onClose: () => void;
  onAfterClose?: () => void;
};

export function ConfirmDialog({ open, title, description, confirmLabel = "Löschen", pending = false, pendingLabel = "Wird verarbeitet …", error, onConfirm, onClose, onAfterClose }: ConfirmDialogProps) {
  const descriptionId = useId();
  const errorId = useId();
  const describedBy = error ? `${descriptionId} ${errorId}` : descriptionId;

  return (
    <Dialog describedBy={describedBy} destructive onAfterClose={onAfterClose} onClose={onClose} open={open} pending={pending} title={title}>
      <p id={descriptionId}>{description}</p>
      {error ? <p className="error" id={errorId} role="alert">{error}</p> : null}
      <div className="dialog-actions">
        <button className="secondary-button" disabled={pending} onClick={onClose} type="button">Abbrechen</button>
        <button className="danger-button" disabled={pending} onClick={onConfirm} type="button">{pending ? pendingLabel : confirmLabel}</button>
      </div>
    </Dialog>
  );
}
