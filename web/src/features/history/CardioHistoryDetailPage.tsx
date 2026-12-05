import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, HeartPulse, MoreVertical } from "lucide-react";
import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { deleteCardioLog, fetchCardioLog, updateCardioLog } from "../../core/api/client";
import type { CardioLog, CardioLogInput } from "../../core/models/types";
import { ConfirmDialog } from "../../core/ui/Dialog";
import { useToast } from "../../core/ui/Toast";
import { CardioEntryDialog } from "../cardio/CardioEntryDialog";
import { cardioActivityLabel, cardioMetrics, cardioZoneLabel } from "../cardio/cardio";
import "./history.css";

export function CardioHistoryDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const { data: cardioLog, isLoading, error } = useQuery({
    queryKey: ["cardioLog", id],
    queryFn: () => fetchCardioLog(id),
    enabled: Boolean(id)
  });

  const updateMutation = useMutation({
    mutationFn: (input: CardioLogInput) => updateCardioLog(id, input),
    onSuccess: async ({ cardioLog: updated }) => {
      queryClient.setQueryData(["cardioLog", id], updated);
      queryClient.setQueryData<CardioLog[]>(["cardioLogs"], (current) => current
        ? current
          .map((entry) => entry.id === updated.id ? updated : entry)
          .sort((left, right) => new Date(right.performedAt).getTime() - new Date(left.performedAt).getTime())
        : current);
      closeEditDialog();
      showToast("Cardioeintrag gespeichert.");
      await queryClient.invalidateQueries({ queryKey: ["cardioLogs"] });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteCardioLog(id),
    onSuccess: async () => {
      queryClient.setQueryData<CardioLog[]>(["cardioLogs"], (current) => current?.filter((entry) => entry.id !== id));
      queryClient.removeQueries({ queryKey: ["cardioLog", id], exact: true });
      showToast("Cardioeintrag gelöscht.");
      navigate("/history", { replace: true });
      await queryClient.invalidateQueries({ queryKey: ["cardioLogs"] });
    }
  });

  function closeMenu() {
    menuRef.current?.removeAttribute("open");
  }

  function focusMenuTrigger() {
    menuRef.current?.querySelector<HTMLElement>("summary")?.focus();
  }

  function closeEditDialog() {
    setEditOpen(false);
  }

  function closeDeleteDialog() {
    setDeleteOpen(false);
  }

  if (isLoading) return <section className="page history-page"><p className="muted">Cardioeintrag wird geladen …</p></section>;
  if (error || !cardioLog) return (
    <section className="page history-page">
      <Link className="history-back" to="/history"><ArrowLeft size={18} />Zurück zum Verlauf</Link>
      <p className="error">{error instanceof Error ? error.message : "Cardioeintrag wurde nicht gefunden."}</p>
    </section>
  );

  const performedAt = new Date(cardioLog.performedAt);
  const metrics = cardioMetrics(cardioLog);

  return (
    <section className="page history-page history-detail-page cardio-detail-page">
      <div className="history-detail-nav">
        <Link aria-label="Zurück zum Verlauf" className="history-back" to="/history"><ArrowLeft size={19} />Verlauf</Link>
        <details className="history-menu" ref={menuRef}>
          <summary aria-label="Weitere Aktionen"><MoreVertical size={20} /></summary>
          <div className="history-menu-items">
            <button onClick={() => {
              closeMenu();
              updateMutation.reset();
              setEditOpen(true);
            }} type="button">Bearbeiten</button>
            <button className="history-menu-danger" onClick={() => {
              closeMenu();
              deleteMutation.reset();
              setDeleteOpen(true);
            }} type="button">Löschen</button>
          </div>
        </details>
      </div>

      <p className="eyebrow"><HeartPulse size={14} /> Cardio</p>
      <h1>{cardioActivityLabel(cardioLog.activityType)}</h1>
      <p className="history-detail-date">
        <CalendarDays size={16} />
        {performedAt.toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}, {performedAt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr
      </p>

      <div className={`history-stats history-detail-stats cardio-detail-stats metric-count-${Math.min(metrics.length, 4)}`}>
        {metrics.map((metric) => <span key={metric.key}><strong>{metric.value}</strong><small>{metric.label}</small></span>)}
      </div>

      {cardioLog.intensityZone ? (
        <div className="cardio-detail-zone"><span>Überwiegende Belastung</span><strong>{cardioZoneLabel(cardioLog.intensityZone)}</strong></div>
      ) : null}
      {cardioLog.notes ? <div className="history-notes"><strong>Notiz</strong><p>{cardioLog.notes}</p></div> : null}

      <CardioEntryDialog
        cardioLog={cardioLog}
        error={updateMutation.error instanceof Error ? updateMutation.error.message : updateMutation.error ? "Cardioeintrag konnte nicht gespeichert werden." : undefined}
        onAfterClose={focusMenuTrigger}
        onClose={closeEditDialog}
        onSubmit={(input) => updateMutation.mutate(input)}
        open={editOpen}
        pending={updateMutation.isPending}
      />
      <ConfirmDialog
        confirmLabel="Cardioeintrag löschen"
        description="Der Cardioeintrag wird dauerhaft gelöscht."
        error={deleteMutation.error instanceof Error ? deleteMutation.error.message : deleteMutation.error ? "Cardioeintrag konnte nicht gelöscht werden." : undefined}
        onAfterClose={focusMenuTrigger}
        onClose={closeDeleteDialog}
        onConfirm={() => deleteMutation.mutate()}
        open={deleteOpen}
        pending={deleteMutation.isPending}
        pendingLabel="Wird gelöscht …"
        title="Cardioeintrag löschen?"
      />
    </section>
  );
}
