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

export default function AdminPage() {
  const currentUser = getUser();
  const queryClient = useQueryClient();
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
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
      setMessage("Rolle aktualisiert.");
      await refreshSelected();
    },
    onError: (mutationError) => setMessage(mutationError instanceof Error ? mutationError.message : "Rolle konnte nicht geändert werden")
  });

  const deleteHistoryMutation = useMutation({
    mutationFn: deleteAdminUserHistory,
    onSuccess: async () => {
      setMessage("Historie gelöscht.");
      await refreshSelected();
    },
    onError: (mutationError) => setMessage(mutationError instanceof Error ? mutationError.message : "Historie konnte nicht gelöscht werden")
  });

  const deletePlanMutation = useMutation({
    mutationFn: ({ userId, planId }: { userId: string; planId: string }) => deleteAdminUserPlan(userId, planId),
    onSuccess: async () => {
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
                    if (window.confirm("Diesen User-Plan löschen?")) deletePlanMutation.mutate({ userId: selectedUser.id, planId: plan.id });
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
                if (window.confirm("Komplette Historie dieses Users löschen?")) deleteHistoryMutation.mutate(selectedUser.id);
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
    </section>
  );
}
