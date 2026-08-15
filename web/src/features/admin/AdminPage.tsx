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
import { cardioActivityLabel } from "../cardio/cardio";

export default function AdminPage() {
  const currentUser = getUser();
  const queryClient = useQueryClient();
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; kind: "success" | "error" } | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ kind: "plan"; planId: string; name: string } | { kind: "history" } | null>(null);
  const usersQuery = useQuery({ queryKey: ["adminUsers"], queryFn: fetchAdminUsers, enabled: currentUser?.role === "ADMIN" });
  const users = usersQuery.data?.users ?? [];
  const selectedUser = useMemo(() => users.find((user) => user.id === selectedUserId) ?? users[0] ?? null, [selectedUserId, users]);
  const plansQuery = useQuery({
    queryKey: ["adminUserPlans", selectedUser?.id],
    queryFn: () => fetchAdminUserPlans(selectedUser!.id),
    enabled: Boolean(selectedUser)
  });
  const logsQuery = useQuery({
    queryKey: ["adminUserLogs", selectedUser?.id],
    queryFn: () => fetchAdminUserLogs(selectedUser!.id),
    enabled: Boolean(selectedUser)
  });
  const historyEntries = [
    ...(logsQuery.data?.workoutLogs ?? []).map((log) => ({ id: `strength-${log.id}`, performedAt: log.performedAt, label: log.trainingDay?.title ?? "Krafttraining" })),
    ...(logsQuery.data?.cardioLogs ?? []).map((log) => ({ id: `cardio-${log.id}`, performedAt: log.performedAt, label: `Cardio · ${cardioActivityLabel(log.activityType)}` }))
  ].sort((left, right) => new Date(right.performedAt).getTime() - new Date(left.performedAt).getTime());

  const refreshSelected = async () => {
    await queryClient.invalidateQueries({ queryKey: ["adminUsers"] });
    await queryClient.invalidateQueries({ queryKey: ["adminUserPlans", selectedUser?.id] });
    await queryClient.invalidateQueries({ queryKey: ["adminUserLogs", selectedUser?.id] });
  };

  const roleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: "USER" | "ADMIN" }) => updateAdminUserRole(userId, role),
    onSuccess: async () => {
      setConfirmAction(null);
      setMessage({ text: "Rolle aktualisiert.", kind: "success" });
      await refreshSelected();
    },
    onError: (mutationError) => setMessage({ text: mutationError instanceof Error ? mutationError.message : "Rolle konnte nicht geändert werden", kind: "error" })
  });

  const deleteHistoryMutation = useMutation({
    mutationFn: deleteAdminUserHistory,
    onSuccess: async (_result, userId) => {
      queryClient.setQueryData(["adminUserLogs", userId], { workoutLogs: [], cardioLogs: [] });
      setConfirmAction(null);
      setMessage({ text: "Historie gelöscht.", kind: "success" });
      await refreshSelected();
    },
    onError: (mutationError) => setMessage({ text: mutationError instanceof Error ? mutationError.message : "Historie konnte nicht gelöscht werden", kind: "error" })
  });

  const deletePlanMutation = useMutation({
    mutationFn: ({ userId, planId }: { userId: string; planId: string }) => deleteAdminUserPlan(userId, planId),
    onSuccess: async () => {
      setConfirmAction(null);
      setMessage({ text: "Plan gelöscht.", kind: "success" });
      await refreshSelected();
    },
    onError: (mutationError) => setMessage({ text: mutationError instanceof Error ? mutationError.message : "Plan konnte nicht gelöscht werden", kind: "error" })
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
      {usersQuery.isPending ? <p className="muted">Nutzer werden geladen...</p> : null}
      {usersQuery.error ? <p className="error">{usersQuery.error instanceof Error ? usersQuery.error.message : "Admin-Daten konnten nicht geladen werden"}</p> : null}
      {!usersQuery.isPending && !usersQuery.error && users.length === 0 ? <p className="notice">Keine Nutzer vorhanden.</p> : null}
      {message ? <p className={message.kind}>{message.text}</p> : null}
      <div className="admin-layout">
        <div className="day-list">
          {users.map((user) => (
            <button className={`admin-user-row ${selectedUser?.id === user.id ? "active" : ""}`} key={user.id} type="button" onClick={() => setSelectedUserId(user.id)}>
              <span>
                <strong>{user.email}</strong>
                <small>{user.trainingPlanCount} Pläne | {user.workoutLogCount + user.cardioLogCount} Einträge</small>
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
                aria-label={`Rolle für ${selectedUser.email}`}
                disabled={selectedUser.id === currentUser.id}
                value={selectedUser.role}
                onChange={(event) => roleMutation.mutate({ userId: selectedUser.id, role: event.target.value as "USER" | "ADMIN" })}
              >
                <option value="USER">USER</option>
                <option value="ADMIN">ADMIN</option>
              </select>
            </div>
            <h2 className="section-title">Pläne</h2>
            {plansQuery.isPending ? <p className="muted">Pläne werden geladen...</p> : null}
            {plansQuery.error ? <p className="error">{plansQuery.error instanceof Error ? plansQuery.error.message : "Pläne konnten nicht geladen werden"}</p> : null}
            {!plansQuery.isPending && !plansQuery.error && plansQuery.data?.plans.length === 0 ? <p className="notice">Keine Pläne vorhanden.</p> : null}
            {(plansQuery.data?.plans ?? []).map((plan) => (
              <div className="plan-row" key={plan.id}>
                <strong>{plan.name}{plan.deletedAt ? " (gelöscht)" : ""}</strong>
                <button
                  className="secondary-button"
                  disabled={Boolean(plan.deletedAt) || selectedUser.id === currentUser.id}
                  type="button"
                  onClick={() => {
                    setMessage(null);
                    deletePlanMutation.reset();
                    setConfirmAction({ kind: "plan", planId: plan.id, name: plan.name });
                  }}
                >
                  Löschen
                </button>
              </div>
            ))}
            <h2 className="section-title">Historie</h2>
            {logsQuery.isPending ? <p className="muted">Einträge werden geladen...</p> : null}
            {logsQuery.error ? <p className="error">{logsQuery.error instanceof Error ? logsQuery.error.message : "Historie konnte nicht geladen werden"}</p> : null}
            {!logsQuery.isPending && !logsQuery.error && historyEntries.length === 0 ? <p className="notice">Keine Einträge vorhanden.</p> : null}
            <button
              className="danger"
              disabled={logsQuery.isPending || Boolean(logsQuery.error) || historyEntries.length === 0 || selectedUser.id === currentUser.id}
              onClick={() => {
                setMessage(null);
                deleteHistoryMutation.reset();
                setConfirmAction({ kind: "history" });
              }}
              type="button"
            >
              Historie löschen
            </button>
            <div className="day-list compact-list">
              {historyEntries.slice(0, 10).map((entry) => (
                <div className="plan-row" key={entry.id}>
                  <strong>{new Date(entry.performedAt).toLocaleDateString()}</strong>
                  <span>{entry.label}</span>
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
          : "Alle Kraft- und Cardioeinträge sowie gespeicherten letzten Werte dieses Nutzers werden dauerhaft gelöscht."}
        error={confirmAction?.kind === "plan"
          ? deletePlanMutation.error instanceof Error ? deletePlanMutation.error.message : deletePlanMutation.error ? "Plan konnte nicht gelöscht werden" : undefined
          : deleteHistoryMutation.error instanceof Error ? deleteHistoryMutation.error.message : deleteHistoryMutation.error ? "Historie konnte nicht gelöscht werden" : undefined}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          if (!selectedUser || !confirmAction) return;
          if (confirmAction.kind === "plan") deletePlanMutation.mutate({ userId: selectedUser.id, planId: confirmAction.planId });
          else deleteHistoryMutation.mutate(selectedUser.id);
        }}
        open={Boolean(confirmAction)}
        pending={deletePlanMutation.isPending || deleteHistoryMutation.isPending}
        pendingLabel="Wird gelöscht …"
        title={confirmAction?.kind === "plan" ? "Plan löschen?" : "Historie löschen?"}
      />
    </section>
  );
}
