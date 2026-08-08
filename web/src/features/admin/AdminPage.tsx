import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  deleteAdminUserHistory,
  deleteAdminUserPlan,
  fetchAdminUserLogs,
  fetchAdminUserPlans,
  fetchAdminUsers,
  updateAdminUserRole
} from "../../core/api/client";
import { getUser } from "../../core/auth/session";
import { ConfirmDialog } from "../../core/ui/Dialog";

export default function AdminPage() {
  const currentUser = getUser();
  const queryClient = useQueryClient();
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [confirmAction, setConfirmAction] = useState<{ kind: "plan"; planId: string; name: string } | { kind: "history" } | null>(null);
  const { data: usersResult, error } = useQuery({ queryKey: ["adminUsers"], queryFn: fetchAdminUsers, enabled: currentUser?.role === "ADMIN" });
  const users = usersResult?.users ?? [];
  const selectedUser = useMemo(() => users.find((user) => user.id === selectedUserId) ?? users[0] ?? null, [selectedUserId, users]);
  const { data: plansResult } = useQuery({
    queryKey: ["adminUserPlans", selectedUser?.id],
    queryFn: () => fetchAdminUserPlans(selectedUser!.id),
    enabled: Boolean(selectedUser)
  });
  const { data: logsResult } = useQuery({
    queryKey: ["adminUserLogs", selectedUser?.id],
    queryFn: () => fetchAdminUserLogs(selectedUser!.id),
    enabled: Boolean(selectedUser)
  });

  const refreshSelected = async () => {
    await queryClient.invalidateQueries({ queryKey: ["adminUsers"] });
    await queryClient.invalidateQueries({ queryKey: ["adminUserPlans", selectedUser?.id] });
    await queryClient.invalidateQueries({ queryKey: ["adminUserLogs", selectedUser?.id] });
  };

  const roleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: "USER" | "ADMIN" }) => updateAdminUserRole(userId, role),
    onSuccess: async () => {
      setConfirmAction(null);
      setMessage("Rolle aktualisiert.");
      await refreshSelected();
    },
    onError: (mutationError) => setMessage(mutationError instanceof Error ? mutationError.message : "Rolle konnte nicht geändert werden")
  });

  const deleteHistoryMutation = useMutation({
    mutationFn: deleteAdminUserHistory,
    onSuccess: async () => {
      setConfirmAction(null);
      setMessage("Historie gelöscht.");
      await refreshSelected();
    },
    onError: (mutationError) => setMessage(mutationError instanceof Error ? mutationError.message : "Historie konnte nicht gelöscht werden")
  });

  const deletePlanMutation = useMutation({
    mutationFn: ({ userId, planId }: { userId: string; planId: string }) => deleteAdminUserPlan(userId, planId),
    onSuccess: async () => {
      setConfirmAction(null);
      setMessage("Plan gelöscht.");
      await refreshSelected();
    },
    onError: (mutationError) => setMessage(mutationError instanceof Error ? mutationError.message : "Plan konnte nicht gelöscht werden")
  });

  if (currentUser?.role !== "ADMIN") {
    return (
      <section className="page">
        <p className="eyebrow">Admin</p>
        <h1>Kein Zugriff</h1>
        <p className="error">Admin-Rechte erforderlich.</p>
      </section>
    );
  }

  return (
    <section className="page">
      <p className="eyebrow">Admin</p>
      <h1>User verwalten</h1>
      {error ? <p className="error">{error instanceof Error ? error.message : "Admin-Daten konnten nicht geladen werden"}</p> : null}
      {message ? <p className={message.includes("gelöscht") || message.includes("aktualisiert") ? "success" : "error"}>{message}</p> : null}
      <div className="admin-layout">
        <div className="day-list">
          {users.map((user) => (
            <button className={`admin-user-row ${selectedUser?.id === user.id ? "active" : ""}`} key={user.id} type="button" onClick={() => setSelectedUserId(user.id)}>
              <span>
                <strong>{user.email}</strong>
                <small>{user.trainingPlanCount} Pläne | {user.workoutLogCount} Logs</small>
              </span>
              <b>{user.role}</b>
            </button>
          ))}
        </div>
        {selectedUser ? (
          <article className="day-panel admin-detail">
            {selectedUser.id === currentUser.id ? (
              <p className="notice">Deinen eigenen Admin-Zugang, deine Pläne und deine Historie kannst du hier nicht verändern.</p>
            ) : null}
            <div className="title-row">
              <div>
                <h2>{selectedUser.email}</h2>
                <p>{selectedUser.id}</p>
              </div>
              <select
                disabled={selectedUser.id === currentUser.id}
                value={selectedUser.role}
                onChange={(event) => roleMutation.mutate({ userId: selectedUser.id, role: event.target.value as "USER" | "ADMIN" })}
              >
                <option value="USER">USER</option>
                <option value="ADMIN">ADMIN</option>
              </select>
            </div>
            <h2 className="section-title">Pläne</h2>
            {(plansResult?.plans ?? []).map((plan) => (
              <div className="plan-row" key={plan.id}>
                <strong>{plan.name}{plan.deletedAt ? " (gelöscht)" : ""}</strong>
                <button
                  className="secondary-button"
                  disabled={Boolean(plan.deletedAt) || selectedUser.id === currentUser.id}
                  type="button"
                  onClick={() => {
                    setMessage("");
                    setConfirmAction({ kind: "plan", planId: plan.id, name: plan.name });
                  }}
                >
                  Löschen
                </button>
              </div>
            ))}
            <h2 className="section-title">Historie</h2>
            <button
              className="danger"
              disabled={(logsResult?.workoutLogs.length ?? 0) === 0 || selectedUser.id === currentUser.id}
              onClick={() => {
                setMessage("");
                setConfirmAction({ kind: "history" });
              }}
            >
              Historie löschen
            </button>
            <div className="day-list compact-list">
              {(logsResult?.workoutLogs ?? []).slice(0, 10).map((log) => (
                <div className="plan-row" key={log.id}>
                  <strong>{new Date(log.performedAt).toLocaleDateString()}</strong>
                  <span>{log.trainingDay?.title ?? "Training"}</span>
                </div>
              ))}
            </div>
          </article>
        ) : null}
      </div>
      <ConfirmDialog
        confirmLabel={confirmAction?.kind === "plan" ? "Plan löschen" : "Historie löschen"}
        description={confirmAction?.kind === "plan"
          ? `Der Plan „${confirmAction.name}“ wird für diesen Nutzer gelöscht.`
          : "Alle abgeschlossenen Trainings und gespeicherten letzten Werte dieses Nutzers werden dauerhaft gelöscht."}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          if (!selectedUser || !confirmAction) return;
          if (confirmAction.kind === "plan") deletePlanMutation.mutate({ userId: selectedUser.id, planId: confirmAction.planId });
          else deleteHistoryMutation.mutate(selectedUser.id);
        }}
        open={Boolean(confirmAction)}
        pending={deletePlanMutation.isPending || deleteHistoryMutation.isPending}
        title={confirmAction?.kind === "plan" ? "Plan löschen?" : "Historie löschen?"}
      />
    </section>
  );
}
