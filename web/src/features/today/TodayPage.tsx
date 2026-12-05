import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ActiveWorkoutConflictError, fetchActiveWorkout, fetchGyms, fetchTrainingPlan, fetchTrainingPlans, fetchWorkoutSequenceLogs, startActiveWorkout } from "../../core/api/client";
import { nextTrainingDay } from "../../core/models/date";
import fallbackPlan from "../../data/training_plan.json";
import type { TrainingDay, WorkoutLog } from "../../core/models/types";

type TrainingWeek = {
  number: number;
  completedCount: number;
  slots: {
    trainingDay: TrainingDay;
    log: WorkoutLog | null;
    globalIndex: number;
  }[];
  startedAt: Date | null;
};

function buildProjectedTrainingWeeks(days: TrainingDay[], logs: WorkoutLog[]): TrainingWeek[] {
  const sortedDays = [...days].sort((a, b) => a.sortOrder - b.sortOrder);
  if (sortedDays.length === 0) return [];

  const ascending = [...logs].sort((a, b) => new Date(a.performedAt).getTime() - new Date(b.performedAt).getTime());
  const activeWeekNumber = Math.floor(ascending.length / sortedDays.length) + 1;
  const visibleWeekCount = activeWeekNumber + 1;

  const weeks: TrainingWeek[] = [];
  for (let weekIndex = 0; weekIndex < visibleWeekCount; weekIndex += 1) {
    const slots = sortedDays.map((trainingDay, dayIndex) => {
      const globalIndex = weekIndex * sortedDays.length + dayIndex;
      return {
        trainingDay,
        log: ascending[globalIndex] ?? null,
        globalIndex
      };
    });

    weeks.push({
      number: weekIndex + 1,
      completedCount: slots.filter((slot) => slot.log).length,
      slots,
      startedAt: slots[0].log ? new Date(slots[0].log.performedAt) : null
    });
  }
  return weeks;
}

function formatDate(value: string | Date) {
  return new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value));
}

export default function TodayPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [openWeek, setOpenWeek] = useState<number | null>(null);
  const [startError, setStartError] = useState("");
  const { data = fallbackPlan as TrainingDay[] } = useQuery({
    queryKey: ["trainingPlan"],
    queryFn: fetchTrainingPlan,
    initialData: fallbackPlan as TrainingDay[]
  });
  const { data: sequenceLogs = [] } = useQuery({ queryKey: ["workoutSequenceLogs"], queryFn: fetchWorkoutSequenceLogs });
  const { data: gymsResult } = useQuery({ queryKey: ["gyms"], queryFn: fetchGyms });
  const { data: plansResult } = useQuery({ queryKey: ["trainingPlans"], queryFn: fetchTrainingPlans });
  const { data: activeWorkoutResult } = useQuery({ queryKey: ["activeWorkout"], queryFn: fetchActiveWorkout });
  const activePlanId = plansResult?.activeTrainingPlanId ?? null;
  const activePlanLogs = activePlanId ? sequenceLogs.filter((log) => log.trainingDay?.trainingPlanId === activePlanId) : sequenceLogs;
  const day = nextTrainingDay(data, activePlanLogs.length);
  const activeWorkout = activeWorkoutResult?.activeWorkout ?? null;
  const activeGym = gymsResult?.gyms.find((gym) => gym.id === (activeWorkout?.gymId ?? gymsResult.activeGymId)) ?? null;
  const weeks = useMemo(() => buildProjectedTrainingWeeks(data, activePlanLogs), [data, activePlanLogs]);
  const activeWeekNumber = data.length > 0 ? Math.floor(activePlanLogs.length / data.length) + 1 : 1;
  const activeUnitNumber = data.length > 0 ? (activePlanLogs.length % data.length) + 1 : 1;

  useEffect(() => {
    setOpenWeek(activeWeekNumber);
  }, [activeWeekNumber]);
  const startMutation = useMutation({
    mutationFn: startActiveWorkout,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["activeWorkout"] });
      navigate("/log");
    },
    onError: (error) => {
      if (error instanceof ActiveWorkoutConflictError) {
        void queryClient.invalidateQueries({ queryKey: ["activeWorkout"] });
        navigate("/log");
        return;
      }
      setStartError(error instanceof Error ? error.message : "Training konnte nicht gestartet werden");
    }
  });

  function startTraining(trainingDay: TrainingDay) {
    setStartError("");
    if (!trainingDay.id) {
      navigate(`/log?day=${trainingDay.weekday}`);
      return;
    }
    startMutation.mutate(trainingDay.id);
  }

  if (!day) {
    return (
      <section className="page">
        <p className="eyebrow">Trainingsfolge</p>
        <h1>Kein Training gefunden</h1>
        <p className="muted">Sobald der Plan geladen ist, startet die Folge mit Push A.</p>
        <Link className="primary-link" to="/plan">Wochenplan ansehen</Link>
      </section>
    );
  }

  return (
    <section className="page">
      <p className="eyebrow">Aktiver Trainingsplan</p>
      <h1>6er-PPL-Folge</h1>

      <article className="next-session">
        <p className="eyebrow">Nächste Trainingseinheit</p>
        <div className="title-row">
          <div>
            <h2>{activeWorkout ? activeWorkout.trainingDay.title : day.title}</h2>
            <p>{activeWorkout ? activeWorkout.trainingDay.focus : day.focus}</p>
          </div>
          {activeWorkout ? (
            <button className="primary-link" onClick={() => navigate("/log")}>Weiterloggen</button>
          ) : (
            <button className="primary-link" disabled={startMutation.isPending} onClick={() => startTraining(day)}>
              Starten
            </button>
          )}
        </div>
        <div className="next-meta">
          <span>{(activeWorkout?.trainingDay.exercises.length ?? day.exercises.length)} Übungen</span>
          {activeGym ? <span>Studio: {activeGym.name}</span> : null}
          <span>Woche {activeWeekNumber}</span>
          <span>Einheit {activeUnitNumber}/6</span>
        </div>
        {startError ? <p className="error">{startError}</p> : null}
      </article>

      <div className="section-heading">
        <div>
          <h2>Trainingswochen</h2>
        </div>
      </div>

      <div className="week-list">
        {weeks.map((week) => (
          <article className="week-card" key={week.number}>
            <button className="week-toggle" type="button" onClick={() => setOpenWeek(openWeek === week.number ? null : week.number)}>
              <span>
                <strong>Woche {week.number}</strong>
                <small>{week.startedAt ? `Gestartet am ${formatDate(week.startedAt)}` : "Noch nicht gestartet"}</small>
              </span>
              <b>{week.completedCount}/6</b>
            </button>
            {openWeek === week.number ? (
              <div className="week-details">
                {week.slots.map((slot, index) => {
                  const isNextOpenSlot = slot.globalIndex === activePlanLogs.length;
                  return (
                    <div className={slot.log ? "completed-session" : "planned-session"} key={`${week.number}-${slot.trainingDay.weekday}`}>
                      <span>{index + 1}</span>
                      <div>
                        <strong>{slot.log?.trainingDay?.title ?? slot.trainingDay.title}</strong>
                        <p>
                          {slot.log
                            ? `abgeschlossen am ${formatDate(slot.log.performedAt)}${slot.log.gym?.name ? ` · Studio ${slot.log.gym.name}` : ""}`
                            : "offen"}
                        </p>
                      </div>
                      {isNextOpenSlot && !activeWorkout ? (
                        <button className="small-link" disabled={startMutation.isPending} onClick={() => startTraining(slot.trainingDay)}>
                          Starten
                        </button>
                      ) : isNextOpenSlot && activeWorkout ? (
                        <button className="small-link" onClick={() => navigate("/log")}>Weiter</button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}
