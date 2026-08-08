import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { deleteWorkoutHistory, logout as revokeSession } from "../../core/api/client";
import { clearSession, getUser } from "../../core/auth/session";
import { ConfirmDialog } from "../../core/ui/Dialog";
import { useToast } from "../../core/ui/Toast";
import "./settings.css";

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
      await queryClient.invalidateQueries({ queryKey: ["workoutLogs"] });
      await queryClient.invalidateQueries({ queryKey: ["workoutLog"] });
      showToast("Trainingshistorie gelöscht.");
    },
    onError: (error) => showToast(error instanceof Error ? error.message : "Trainingshistorie konnte nicht gelöscht werden.", "error")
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
        <p>Alle abgeschlossenen Trainings und erfassten Sätze dauerhaft entfernen. Dein Trainingsplan bleibt erhalten.</p>
        <button className="settings-delete-button" onClick={() => setDeleteHistoryOpen(true)} type="button">Trainingshistorie löschen</button>
      </div>

      <button className="settings-logout" onClick={() => void logout()} type="button"><LogOut size={19} />Ausloggen</button>

      <ConfirmDialog
        confirmLabel="Historie löschen"
        description="Alle abgeschlossenen Trainings und erfassten Sätze werden dauerhaft gelöscht. Diese Aktion kann nicht rückgängig gemacht werden."
        onClose={() => setDeleteHistoryOpen(false)}
        onConfirm={() => deleteHistoryMutation.mutate()}
        open={deleteHistoryOpen}
        pending={deleteHistoryMutation.isPending}
        title="Trainingshistorie löschen?"
      />
    </section>
  );
}
