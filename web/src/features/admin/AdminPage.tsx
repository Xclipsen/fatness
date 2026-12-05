import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  deleteAdminUserHistory,
  deleteAdminUserPlan,
  fetchAdminAiUsage,
  type AdminAiUsageRange,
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
  const [adminTab, setAdminTab] = useState<"users" | "ai">("users");
  const [aiRange, setAiRange] = useState<AdminAiUsageRange>("30d");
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
  const { data: aiUsage, error: aiUsageError } = useQuery({
    queryKey: ["adminAiUsage", aiRange],
    queryFn: () => fetchAdminAiUsage(aiRange),
    enabled: currentUser?.role === "ADMIN"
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

  const numberFormatter = new Intl.NumberFormat("de-DE");
  const usdFormatter = new Intl.NumberFormat("de-DE", { style: "currency", currency: "USD", minimumFractionDigits: 4, maximumFractionDigits: 6 });
  const requestTypeLabel: Record<string, string> = {
    FOOD_PHOTO_ANALYSIS: "Fotoanalyse",
    FOOD_TEXT_ESTIMATE: "Lebensmittel-KI",
    NUTRITION_GOAL_SETUP: "Ernährungsziele-KI"
  };

  return (
    <section className="page">
      <p className="eyebrow">Admin</p>
      <h1>User verwalten</h1>
      {error ? <p className="error">{error instanceof Error ? error.message : "Admin-Daten konnten nicht geladen werden"}</p> : null}
      {aiUsageError ? <p className="error">{aiUsageError instanceof Error ? aiUsageError.message : "KI Analytics konnten nicht geladen werden"}</p> : null}
      {message ? <p className={message.includes("gelöscht") || message.includes("aktualisiert") ? "success" : "error"}>{message}</p> : null}

      <div className="tab-row" role="tablist">
        <button className={adminTab === "users" ? "active" : ""} onClick={() => setAdminTab("users")} type="button">User</button>
        <button className={adminTab === "ai" ? "active" : ""} onClick={() => setAdminTab("ai")} type="button">KI Analytics</button>
      </div>

      {adminTab === "ai" ? (
        <section className="admin-ai-panel">
          <div className="title-row">
            <div>
              <h2>KI Analytics</h2>
              <p>Tokens, Durchschnittswerte und Kosten der OpenRouter-Anfragen.</p>
            </div>
            <label>
              Zeitraum
              <select value={aiRange} onChange={(event) => setAiRange(event.target.value as AdminAiUsageRange)}>
                <option value="7d">7 Tage</option>
                <option value="30d">30 Tage</option>
                <option value="90d">90 Tage</option>
                <option value="all">Alles</option>
              </select>
            </label>
          </div>

          {aiUsage ? (
            <>
              <div className="history-stats admin-ai-stats">
                <div><span>Anfragen</span><strong>{numberFormatter.format(aiUsage.totals.requestCount)}</strong></div>
                <div><span>Fehler</span><strong>{numberFormatter.format(aiUsage.totals.failedRequestCount)}</strong></div>
                <div><span>Tokens gesamt</span><strong>{numberFormatter.format(aiUsage.totals.totalTokens)}</strong></div>
                <div><span>Ø Tokens</span><strong>{numberFormatter.format(aiUsage.totals.averageTotalTokensPerRequest)}</strong></div>
                <div><span>Kosten</span><strong>{usdFormatter.format(aiUsage.totals.costUsd)}</strong></div>
                <div><span>Ø Kosten</span><strong>{usdFormatter.format(aiUsage.totals.averageCostUsdPerRequest)}</strong></div>
              </div>

              <div className="admin-ai-grid">
                <article className="day-panel">
                  <h2>Nach Typ</h2>
                  {aiUsage.byRequestType.map((row) => (
                    <div className="plan-row" key={row.requestType}>
                      <strong>{requestTypeLabel[row.requestType] ?? row.requestType}</strong>
                      <span>{numberFormatter.format(row.requestCount)} Anfragen | {numberFormatter.format(row.totalTokens)} Tokens | {usdFormatter.format(row.costUsd)}</span>
                      <span>Ø {numberFormatter.format(row.averageTotalTokensPerRequest)} Tokens | {usdFormatter.format(row.averageCostUsdPerRequest)}</span>
                    </div>
                  ))}
                </article>

                <article className="day-panel">
                  <h2>Nach Modell</h2>
                  {aiUsage.byModel.map((row) => (
                    <div className="plan-row" key={row.model}>
                      <strong>{row.model}</strong>
                      <span>{numberFormatter.format(row.requestCount)} Anfragen | {numberFormatter.format(row.totalTokens)} Tokens | {usdFormatter.format(row.costUsd)}</span>
                    </div>
                  ))}
                </article>
              </div>

              <article className="day-panel">
                <h2>Top User</h2>
                {aiUsage.topUsers.map((row) => (
                  <div className="plan-row" key={row.userId ?? "unknown"}>
                    <strong>{row.email ?? "Unbekannt"}</strong>
                    <span>{row.username ? `@${row.username} | ` : ""}{numberFormatter.format(row.requestCount)} Anfragen | {numberFormatter.format(row.totalTokens)} Tokens | {usdFormatter.format(row.costUsd)}</span>
                  </div>
                ))}
              </article>

              <article className="day-panel">
                <h2>Letzte Requests</h2>
                {aiUsage.recentRequests.map((row) => (
                  <div className="plan-row" key={row.id}>
                    <strong>{requestTypeLabel[row.requestType] ?? row.requestType} | {row.status}</strong>
                    <span>{new Date(row.createdAt).toLocaleString("de-DE")} | {row.email ?? "Unbekannt"} | {row.model}</span>
                    <span>{numberFormatter.format(row.promptTokens)} Input | {numberFormatter.format(row.completionTokens)} Output | {numberFormatter.format(row.totalTokens)} Total | {row.costUsd === null ? "Kosten unbekannt" : usdFormatter.format(row.costUsd)}</span>
                    {row.errorMessage ? <span className="error-inline">{row.errorMessage}</span> : null}
                  </div>
                ))}
              </article>
            </>
          ) : <p className="muted">KI Analytics werden geladen...</p>}
        </section>
      ) : null}

      {adminTab === "users" ? (
      <div className="admin-layout">
        <div className="day-list">
          {users.map((user) => (
            <button className={`admin-user-row ${selectedUser?.id === user.id ? "active" : ""}`} key={user.id} type="button" onClick={() => setSelectedUserId(user.id)}>
              <span>
                <strong>{user.email}</strong>
                <small>{user.username ? `@${user.username} | ` : ""}{user.trainingPlanCount} Pläne | {user.workoutLogCount} Logs</small>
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
                <p>{selectedUser.username ? `@${selectedUser.username} | ` : ""}{selectedUser.id}</p>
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
      ) : null}
    </section>
  );
}
