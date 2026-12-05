import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { completeOnboarding, type SplitPreference } from "../../core/api/client";

type ResolvedSplit = Exclude<SplitPreference, "AUTO">;

const splitLabels: Record<SplitPreference, string> = {
  AUTO: "Automatisch",
  FULL_BODY: "Ganzkoerper",
  UPPER_LOWER: "Upper/Lower",
  PPL: "PPL"
};

const splitOptions: SplitPreference[] = ["AUTO", "FULL_BODY", "UPPER_LOWER", "PPL"];

function resolveSplit(days: number, split: SplitPreference): ResolvedSplit {
  if (split !== "AUTO") return split;
  if (days <= 3) return "FULL_BODY";
  if (days === 4) return "UPPER_LOWER";
  return "PPL";
}

function isCompatible(days: number, split: SplitPreference) {
  if (split === "AUTO") return true;
  if (split === "FULL_BODY") return days <= 3;
  if (split === "UPPER_LOWER") return days >= 2 && days <= 5;
  return days >= 3;
}

function planTitle(days: number, split: SplitPreference) {
  const resolved = resolveSplit(days, split);
  if (resolved === "FULL_BODY") return `Ganzkoerper ${days} ${days === 1 ? "Tag" : "Tage"}`;
  if (resolved === "UPPER_LOWER") return `Upper/Lower ${days} Tage`;
  if (days === 7) return "PPL 6 Tage + Mobility";
  return `PPL ${days} Tage`;
}

function previewDays(days: number, split: SplitPreference) {
  const resolved = resolveSplit(days, split);
  if (resolved === "FULL_BODY") return ["Ganzkoerper A", "Ganzkoerper B", "Ganzkoerper C"].slice(0, days);
  if (resolved === "UPPER_LOWER") return ["Upper A", "Lower A", "Upper B", "Lower B", "Upper C"].slice(0, days);
  return ["Push A", "Pull A", "Beine A", "Push B", "Pull B", "Beine B", "Mobility & Core"].slice(0, days);
}

export default function OnboardingPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState("");
  const [trainingDaysPerWeek, setTrainingDaysPerWeek] = useState(4);
  const [splitPreference, setSplitPreference] = useState<SplitPreference>("AUTO");
  const [error, setError] = useState("");
  const days = useMemo(() => previewDays(trainingDaysPerWeek, splitPreference), [splitPreference, trainingDaysPerWeek]);

  const mutation = useMutation({
    mutationFn: () => completeOnboarding({ username, trainingDaysPerWeek, splitPreference }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["trainingPlan"] });
      await queryClient.invalidateQueries({ queryKey: ["trainingPlans"] });
      await queryClient.invalidateQueries({ queryKey: ["activeWorkout"] });
      navigate("/today", { replace: true });
    },
    onError: (mutationError) => setError(mutationError instanceof Error ? mutationError.message : "Onboarding konnte nicht abgeschlossen werden")
  });

  function changeTrainingDays(value: number) {
    setTrainingDaysPerWeek(value);
    if (!isCompatible(value, splitPreference)) setSplitPreference("AUTO");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    mutation.mutate();
  }

  return (
    <main className="auth-page onboarding-page">
      <section className="auth-panel onboarding-panel">
        <p className="eyebrow">Onboarding</p>
        <h1>Profil und Trainingsplan</h1>
        <form onSubmit={submit}>
          <label>
            Username
            <input
              autoComplete="username"
              placeholder="max_muster"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </label>
          <p className="muted compact-help">3-20 Zeichen: Kleinbuchstaben, Zahlen und Unterstrich.</p>

          <label>
            Trainingstage pro Woche
            <select value={trainingDaysPerWeek} onChange={(event) => changeTrainingDays(Number(event.target.value))}>
              {[1, 2, 3, 4, 5, 6, 7].map((value) => (
                <option key={value} value={value}>
                  {value} {value === 1 ? "Tag" : "Tage"}
                </option>
              ))}
            </select>
          </label>

          <div className="onboarding-options" role="radiogroup" aria-label="Split">
            {splitOptions.map((option) => {
              const disabled = !isCompatible(trainingDaysPerWeek, option);
              return (
                <button
                  aria-checked={splitPreference === option}
                  className={splitPreference === option ? "option-button active" : "option-button"}
                  disabled={disabled}
                  key={option}
                  role="radio"
                  type="button"
                  onClick={() => setSplitPreference(option)}
                >
                  {splitLabels[option]}
                </button>
              );
            })}
          </div>

          <article className="plan-preview">
            <strong>{planTitle(trainingDaysPerWeek, splitPreference)}</strong>
            <div className="preview-days">
              {days.map((day, index) => (
                <span key={day}>
                  {index + 1}. {day}
                </span>
              ))}
            </div>
          </article>

          {error ? <p className="error">{error}</p> : null}
          <button disabled={mutation.isPending || !username.trim()}>{mutation.isPending ? "Lädt..." : "Onboarding abschließen"}</button>
        </form>
      </section>
    </main>
  );
}
