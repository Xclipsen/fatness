import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { deleteWorkoutHistory, logout as revokeSession } from "../../core/api/client";
import { clearSession, getUser } from "../../core/auth/session";
import type { TrainingDay, TrainingPlan } from "../../core/models/types";
import { ConfirmDialog } from "../../core/ui/Dialog";
import { useToast } from "../../core/ui/Toast";
import "./settings.css";

function withoutSetPresets(days: TrainingDay[]) {
  return days.map((day) => ({
    ...day,
    exercises: day.exercises.map((exercise) => ({ ...exercise, setPresets: [] }))
  }));
}

export default function SettingsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const user = getUser();
  const [deleteHistoryOpen, setDeleteHistoryOpen] = useState(false);
  const deleteHistoryMutation = useMutation({
    mutationFn: deleteWorkoutHistory,
    onSuccess: async () => {
      setDeleteHistoryOpen(false);
      const trainingPlans = queryClient.getQueryData<{ activeTrainingPlanId: string | null; plans: TrainingPlan[] }>(["trainingPlans"]);
      const activePlan = trainingPlans?.plans.find((plan) => plan.id === trainingPlans.activeTrainingPlanId);
      queryClient.setQueryData(["workoutLogs"], []);
      queryClient.removeQueries({ queryKey: ["workoutLog"] });
      queryClient.setQueryData(["cardioLogs"], []);
      queryClient.removeQueries({ queryKey: ["cardioLog"] });
      if (activePlan?.ownerUserId) {
        queryClient.setQueryData<TrainingDay[]>(["trainingPlan"], (current) => current ? withoutSetPresets(current) : current);
      }
      queryClient.setQueryData<{ activeTrainingPlanId: string | null; plans: TrainingPlan[] }>(["trainingPlans"], (current) => current ? {
        ...current,
        plans: current.plans.map((plan) => plan.ownerUserId ? { ...plan, days: withoutSetPresets(plan.days) } : plan)
      } : current);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["exerciseProgress"] }),
        queryClient.invalidateQueries({ queryKey: ["progression"] }),
        queryClient.invalidateQueries({ queryKey: ["trainingSchedule"] }),
        queryClient.invalidateQueries({ queryKey: ["trainingPlan"] }),
        queryClient.invalidateQueries({ queryKey: ["trainingPlans"] })
      ]);
      showToast("Trainingshistorie gelöscht.");
    }
  });

  async function logout() {
    try {
      await revokeSession();
    } finally {
      clearSession();
      queryClient.clear();
      navigate("/login", { replace: true });
    }
  }

  return (
    <section className="page settings-page">
      <p className="eyebrow">Konto</p>
      <h1>Profil</h1>

      <article className="settings-profile-card">
        <div className="settings-avatar"><UserRound size={24} /></div>
        <div>
          <strong>{user?.email ?? "Unbekannt"}</strong>
          <span>{user?.role === "ADMIN" ? "Administrator" : "Mitglied"}</span>
        </div>
      </article>

      {user?.role === "ADMIN" ? (
        <div className="settings-section">
          <h2>Verwaltung</h2>
          <Link className="settings-link" to="/admin">
            <ShieldCheck size={20} />
            <span><strong>Admin-Bereich</strong><small>Nutzer, Pläne und Historien verwalten</small></span>
            <ChevronRight size={19} />
          </Link>
        </div>
      ) : null}

      <div className="settings-section settings-danger-zone">
        <p className="eyebrow">Gefahrenzone</p>
        <h2>Trainingsdaten</h2>
        <p>Alle abgeschlossenen Kraft- und Cardioeinträge dauerhaft entfernen. Dein Trainingsplan bleibt erhalten.</p>
        <button
          className="settings-delete-button"
          onClick={() => {
            deleteHistoryMutation.reset();
            setDeleteHistoryOpen(true);
          }}
          type="button"
        >
          Trainingshistorie löschen
        </button>
      </div>

      <button className="settings-logout" onClick={() => void logout()} type="button"><LogOut size={19} />Ausloggen</button>

      <ConfirmDialog
        confirmLabel="Historie löschen"
        description="Alle abgeschlossenen Kraft- und Cardioeinträge werden dauerhaft gelöscht. Diese Aktion kann nicht rückgängig gemacht werden."
        error={deleteHistoryMutation.error instanceof Error ? deleteHistoryMutation.error.message : deleteHistoryMutation.error ? "Trainingshistorie konnte nicht gelöscht werden." : undefined}
        onClose={() => setDeleteHistoryOpen(false)}
        onConfirm={() => deleteHistoryMutation.mutate()}
        open={deleteHistoryOpen}
        pending={deleteHistoryMutation.isPending}
        pendingLabel="Wird gelöscht …"
        title="Trainingshistorie löschen?"
      />
    </section>
  );
}
