import { type FormEvent, useEffect, useId, useState } from "react";
import type { CardioLogInput } from "../../core/models/types";
import {
  cardioActivities,
  CardioFormValidationError,
  cardioInputFromDraft,
  cardioZones,
  type CardioFormField,
  type CardioFormDraft,
  localDateTimeValue
} from "./cardio";
import "./cardio.css";

type CardioLogFormProps = {
  error?: string;
  initialDraft: CardioFormDraft;
  pending: boolean;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (input: CardioLogInput) => void;
};

function validationField(error: unknown): CardioFormField | null {
  return error instanceof CardioFormValidationError ? error.field : null;
}

export function CardioLogForm({ error, initialDraft, pending, submitLabel, onCancel, onSubmit }: CardioLogFormProps) {
  const [draft, setDraft] = useState(initialDraft);
  const [clientError, setClientError] = useState<{ message: string; field: CardioFormField | null } | null>(null);
  const [serverErrorDismissed, setServerErrorDismissed] = useState(false);
  const errorId = useId();
  const visibleError = clientError?.message ?? (serverErrorDismissed ? undefined : error);

  useEffect(() => setServerErrorDismissed(false), [error]);

  function describedBy(field: CardioFormField) {
    return clientError?.field === field ? errorId : undefined;
  }

  function updateDraft<Field extends keyof CardioFormDraft>(field: Field, value: CardioFormDraft[Field]) {
    setDraft((current) => ({ ...current, [field]: value }));
    setClientError((current) => current?.field === field ? null : current);
    setServerErrorDismissed(true);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      setClientError(null);
      setServerErrorDismissed(false);
      onSubmit(cardioInputFromDraft(draft));
    } catch (submitError) {
      setClientError({
        message: submitError instanceof Error ? submitError.message : "Bitte prüfe deine Eingaben.",
        field: validationField(submitError)
      });
    }
  }

  return (
    <form aria-busy={pending || undefined} className="cardio-form" onSubmit={submit}>
      <label>
        <span className="cardio-form-label">Sportart <small>Pflichtfeld</small></span>
        <select disabled={pending} required value={draft.activityType} onChange={(event) => updateDraft("activityType", event.target.value as CardioFormDraft["activityType"])}>
          {cardioActivities.map((activity) => <option key={activity.value} value={activity.value}>{activity.label}</option>)}
        </select>
      </label>

      <label>
        <span className="cardio-form-label">Datum und Startzeit <small>Pflichtfeld</small></span>
        <input
          aria-describedby={describedBy("performedAt")}
          aria-invalid={clientError?.field === "performedAt" || undefined}
          disabled={pending}
          max={localDateTimeValue(new Date(Date.now() + 5 * 60_000))}
          required
          type="datetime-local"
          value={draft.performedAt}
          onChange={(event) => updateDraft("performedAt", event.target.value)}
        />
      </label>

      <div className="cardio-form-grid">
        <label>
          <span className="cardio-form-label">Dauer (Min.) <small>Pflichtfeld</small></span>
          <input aria-describedby={describedBy("durationMinutes")} aria-invalid={clientError?.field === "durationMinutes" || undefined} disabled={pending} inputMode="numeric" max="2147483647" min="1" required type="number" value={draft.durationMinutes} onChange={(event) => updateDraft("durationMinutes", event.target.value)} />
        </label>
        <label>
          <span className="cardio-form-label">Distanz (km) <small>Optional</small></span>
          <input aria-describedby={describedBy("distanceKm")} aria-invalid={clientError?.field === "distanceKm" || undefined} disabled={pending} inputMode="decimal" max="999999.99" min="0.01" step="0.01" type="number" value={draft.distanceKm} onChange={(event) => updateDraft("distanceKm", event.target.value)} />
        </label>
        <label>
          <span className="cardio-form-label">Kalorien (kcal) <small>Optional</small></span>
          <input aria-describedby={describedBy("caloriesKcal")} aria-invalid={clientError?.field === "caloriesKcal" || undefined} disabled={pending} inputMode="numeric" max="2147483647" min="1" type="number" value={draft.caloriesKcal} onChange={(event) => updateDraft("caloriesKcal", event.target.value)} />
        </label>
        <label>
          <span className="cardio-form-label">Durchschnittspuls (bpm) <small>Optional</small></span>
          <input aria-describedby={describedBy("averageHeartRateBpm")} aria-invalid={clientError?.field === "averageHeartRateBpm" || undefined} disabled={pending} inputMode="numeric" max="250" min="30" type="number" value={draft.averageHeartRateBpm} onChange={(event) => updateDraft("averageHeartRateBpm", event.target.value)} />
        </label>
      </div>

      <label>
        <span className="cardio-form-label">Überwiegende Zone <small>Optional</small></span>
        <select disabled={pending} value={draft.intensityZone} onChange={(event) => updateDraft("intensityZone", event.target.value as CardioFormDraft["intensityZone"])}>
          <option value="">Nicht erfasst</option>
          {cardioZones.map((zone) => <option key={zone.value} value={zone.value}>{zone.label}</option>)}
        </select>
      </label>

      <label>
        <span className="cardio-form-label">Notiz <small>Optional</small></span>
        <textarea disabled={pending} placeholder="Notiz zur Einheit …" rows={3} value={draft.notes} onChange={(event) => updateDraft("notes", event.target.value)} />
      </label>

      {visibleError ? <p className="error cardio-form-error" id={errorId} role="alert">{visibleError}</p> : null}
      <div className="cardio-form-actions">
        <button className="secondary-button" disabled={pending} onClick={onCancel} type="button">Abbrechen</button>
        <button disabled={pending} type="submit">{pending ? "Wird gespeichert …" : submitLabel}</button>
      </div>
    </form>
  );
}
