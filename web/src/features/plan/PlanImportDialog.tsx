import { Check, Clipboard, FileJson2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { TrainingPlanImport } from "../../core/models/types";
import { Dialog } from "../../core/ui/Dialog";
import { parseTrainingPlanImport, trainingPlanImportPrompt } from "./planImport";

type PlanImportDialogProps = {
  open: boolean;
  pending: boolean;
  onClose: () => void;
  onImport: (plan: TrainingPlanImport) => void;
  onCopyPrompt: () => void;
};

export function PlanImportDialog({ open, pending, onClose, onImport, onCopyPrompt }: PlanImportDialogProps) {
  const [input, setInput] = useState("");
  const [preview, setPreview] = useState<TrainingPlanImport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setInput("");
      setPreview(null);
      setError(null);
    }
  }, [open]);

  function checkJson() {
    try {
      setPreview(parseTrainingPlanImport(input));
      setError(null);
    } catch (parseError) {
      setPreview(null);
      setError(parseError instanceof Error ? parseError.message : "Das JSON konnte nicht gelesen werden.");
    }
  }

  const exerciseCount = preview?.days.reduce((total, day) => total + day.exercises.length, 0) ?? 0;

  return (
    <Dialog onClose={onClose} open={open} title="Trainingsplan importieren">
      <div className="plan-import-flow">
        <section className="plan-import-step">
          <span className="plan-import-step-number">1</span>
          <div>
            <strong>Prompt an ChatGPT senden</strong>
            <p>Nutze den Prompt in dem Chat, in dem du deinen Trainingsplan erstellt hast.</p>
            <button className="secondary-button plan-copy-prompt" onClick={onCopyPrompt} type="button">
              <Clipboard size={17} /> Prompt kopieren
            </button>
          </div>
        </section>

        <section className="plan-import-step">
          <span className="plan-import-step-number">2</span>
          <div>
            <strong>JSON einfügen</strong>
            <p>Kopiere die vollständige Antwort von ChatGPT hier hinein.</p>
          </div>
        </section>

        <textarea
          aria-label="JSON von ChatGPT"
          autoCapitalize="off"
          autoCorrect="off"
          onChange={(event) => {
            setInput(event.target.value);
            setPreview(null);
            setError(null);
          }}
          placeholder={'{\n  "version": 1,\n  "name": "..."\n}'}
          spellCheck={false}
          value={input}
        />

        {error ? <p className="plan-form-error" role="alert">{error}</p> : null}

        {!preview ? (
          <button className="plan-check-json" disabled={!input.trim()} onClick={checkJson} type="button">
            <FileJson2 size={18} /> JSON prüfen
          </button>
        ) : (
          <section className="plan-import-preview">
            <div className="plan-import-preview-heading"><Check size={18} /><span><strong>{preview.name}</strong><small>{preview.days.length} Trainingstage · {exerciseCount} Übungen</small></span></div>
            <div className="plan-import-preview-days">
              {preview.days.map((day, index) => (
                <div key={`${day.title}-${index}`}><span>Tag {index + 1}</span><strong>{day.title}</strong><small>{day.exercises.length} Übungen</small></div>
              ))}
            </div>
          </section>
        )}

        <div className="dialog-actions">
          <button className="secondary-button" onClick={onClose} type="button">Abbrechen</button>
          <button disabled={pending || !preview} onClick={() => preview && onImport(preview)} type="button">Als neuen Plan importieren</button>
        </div>
      </div>
    </Dialog>
  );
}

export { trainingPlanImportPrompt };
