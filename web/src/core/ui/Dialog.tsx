import { X } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";

type DialogProps = {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
  destructive?: boolean;
};

export function Dialog({ open, title, children, onClose, destructive = false }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      aria-labelledby="app-dialog-title"
      className={`app-dialog ${destructive ? "app-dialog-danger" : ""}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={onClose}
      ref={ref}
    >
      <div className="dialog-handle" aria-hidden="true" />
      <header className="dialog-header">
        <h2 id="app-dialog-title">{title}</h2>
        <button aria-label="Dialog schließen" className="icon-button" onClick={onClose} type="button"><X size={20} /></button>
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
  onConfirm: () => void;
  onClose: () => void;
};

export function ConfirmDialog({ open, title, description, confirmLabel = "Löschen", pending, onConfirm, onClose }: ConfirmDialogProps) {
  return (
    <Dialog destructive onClose={onClose} open={open} title={title}>
      <p>{description}</p>
      <div className="dialog-actions">
        <button className="secondary-button" onClick={onClose} type="button">Abbrechen</button>
        <button className="danger-button" disabled={pending} onClick={onConfirm} type="button">{confirmLabel}</button>
      </div>
    </Dialog>
  );
}
