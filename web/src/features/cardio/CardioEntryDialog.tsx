import type { CardioLog, CardioLogInput } from "../../core/models/types";
import { Dialog } from "../../core/ui/Dialog";
import { draftFromCardioLog, emptyCardioDraft } from "./cardio";
import { CardioLogForm } from "./CardioLogForm";

type CardioEntryDialogProps = {
  cardioLog?: CardioLog;
  error?: string;
  open: boolean;
  pending: boolean;
  onClose: () => void;
  onAfterClose?: () => void;
  onSubmit: (input: CardioLogInput) => void;
};

export function CardioEntryDialog({ cardioLog, error, open, pending, onClose, onAfterClose, onSubmit }: CardioEntryDialogProps) {
  const close = () => {
    if (!pending) onClose();
  };

  return (
    <Dialog onAfterClose={onAfterClose} onClose={close} open={open} pending={pending} title={cardioLog ? "Cardio bearbeiten" : "Cardio eintragen"}>
      {open ? (
        <CardioLogForm
          error={error}
          initialDraft={cardioLog ? draftFromCardioLog(cardioLog) : emptyCardioDraft()}
          onCancel={close}
          onSubmit={onSubmit}
          pending={pending}
          submitLabel={cardioLog ? "Änderungen speichern" : "Cardio speichern"}
        />
      ) : null}
    </Dialog>
  );
}
