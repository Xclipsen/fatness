import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ArrowRight, CircleCheck, Clock3, Dumbbell, HeartPulse, RotateCcw, SkipForward } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ActiveWorkoutConflictError,
  createCardioLog,
  fetchActiveWorkout,
  fetchCurrentOccupancy,
  fetchOccupancyStatistics,
  fetchTrainingPlan,
  fetchTrainingPlans,
  fetchTrainingSchedule,
  fetchWorkoutLogs,
  skipScheduledTraining,
  startActiveWorkout,
  unskipScheduledTraining
} from "../../core/api/client";
import type { CardioLog, GymOccupancyStatistics, TrainingDay, TrainingScheduleStatus, WorkoutLog } from "../../core/models/types";
import { currentWeekStart, currentWeekday, localDateKey as localDeviceDateKey, weekdayLabel } from "../../core/models/date";
import { useToast } from "../../core/ui/Toast";
import fallbackPlan from "../../data/training_plan.json";
import { CardioEntryDialog } from "../cardio/CardioEntryDialog";
import "./today.css";

const weekdays = [
  { value: 1, short: "Mo", long: "Montag" },
  { value: 2, short: "Di", long: "Dienstag" },
  { value: 3, short: "Mi", long: "Mittwoch" },
  { value: 4, short: "Do", long: "Donnerstag" },
  { value: 5, short: "Fr", long: "Freitag" },
  { value: 6, short: "Sa", long: "Samstag" },
  { value: 7, short: "So", long: "Sonntag" }
] as const;

type OccupancyView = "today" | "typical";
type OccupancyBucket = Omit<GymOccupancyStatistics["historicalAggregate"]["buckets"][number], "dayOfWeek">;

const firstOccupancyHour = 7;
const lastOccupancyHour = 22;
const occupancyHours = Array.from(
  { length: lastOccupancyHour - firstOccupancyHour + 1 },
  (_, index) => (firstOccupancyHour + index) * 60
);
const occupancyRefreshIntervalMilliseconds = 15 * 60_000;
const occupancyRefreshOffsetMilliseconds = 30_000;

function greeting() {
  const hour = new Date().getHours();
  if (hour < 11) return "Guten Morgen";
  if (hour < 18) return "Hallo";
  return "Guten Abend";
}

function formatShortDate(value: string | Date) {
  return new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "short" }).format(new Date(value));
}

function localDateKey(value: string | Date, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: timezone
  }).format(new Date(value));
}

function isoWeekday(value: Date, timezone: string) {
  const name = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: timezone }).format(value);
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(name) + 1;
}

function estimatedMinutes(day: TrainingDay | null, activeExerciseSets?: Array<{ warmupSets: number; workingSets: number }>) {
  const exercises = activeExerciseSets
    ? activeExerciseSets.map((exercise) => ({ warmup: exercise.warmupSets, working: exercise.workingSets }))
    : (day?.exercises ?? []).map((exercise) => ({ warmup: exercise.warmup.sets, working: exercise.workingSets }));
  if (exercises.length === 0) return 0;
  const setCount = exercises.reduce((sum, exercise) => sum + exercise.warmup + exercise.working, 0);
  return Math.max(15, Math.round((setCount * 2.5 + exercises.length * 2) / 5) * 5);
}

function workoutSummary(log: WorkoutLog | undefined) {
  if (!log) return null;
  const workingSets = log.exerciseLogs.flatMap((exercise) => exercise.sets).filter((set) => set.setType === "working");
  const volume = workingSets.reduce((sum, set) => sum + (set.weightKg ?? 0) * (set.reps ?? 0), 0);
  return { workingSets: workingSets.length, volume, exercises: log.exerciseLogs.length };
}

function minuteLabel(minute: number) {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function hourRangeLabel(minute: number) {
  return `${Math.floor(minute / 60)}–${Math.floor(minute / 60) + 1} Uhr`;
}

function localHourMinute(value: string | Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    hourCycle: "h23",
    timeZone: timezone
  }).formatToParts(new Date(value));
  return Number(parts.find((part) => part.type === "hour")?.value) * 60;
}

export function millisecondsUntilNextOccupancyRefresh(date = new Date()) {
  const shifted = date.getTime() - occupancyRefreshOffsetMilliseconds;
  const remainder = shifted % occupancyRefreshIntervalMilliseconds;
  return remainder === 0 ? occupancyRefreshIntervalMilliseconds : occupancyRefreshIntervalMilliseconds - remainder;
}

export function hourlyOccupancy(
  observations: GymOccupancyStatistics["observedHistory"],
  timezone: string,
  date = new Date()
) {
  const dateKey = localDateKey(date, timezone);
  const groups = new Map<number, number[]>();

  for (const observation of observations) {
    if (localDateKey(observation.observedAt, timezone) !== dateKey) continue;
    const minuteOfDay = localHourMinute(observation.observedAt, timezone);
    const values = groups.get(minuteOfDay) ?? [];
    values.push(observation.visitorCount);
    groups.set(minuteOfDay, values);
  }

  return [...groups.entries()]
    .sort(([left], [right]) => left - right)
    .map(([minuteOfDay, values]) => ({
      minuteOfDay,
      sampleCount: values.length,
      averageVisitors: Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10,
      minimumVisitors: Math.min(...values),
      maximumVisitors: Math.max(...values)
    }));
}

function OccupancyChart({ statistics, view, weekday }: { statistics: GymOccupancyStatistics; view: OccupancyView; weekday: number }) {
  const [activeMinute, setActiveMinute] = useState<number | null>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const timezone = statistics.gym.timezone;
  const today = hourlyOccupancy(statistics.observedHistory, timezone)
    .filter((bucket) => occupancyHours.includes(bucket.minuteOfDay));
  const typical = statistics.historicalAggregate.buckets
    .filter((bucket) => bucket.dayOfWeek === weekday && occupancyHours.includes(bucket.minuteOfDay));
  const buckets: OccupancyBucket[] = view === "today" ? today : typical;
  const bucketByMinute = new Map(buckets.map((bucket) => [bucket.minuteOfDay, bucket]));
  const values = buckets.map((bucket) => bucket.averageVisitors);
  const maximum = Math.max(1, ...values);
  const coverage = typical.reduce((sum, bucket) => sum + bucket.sampleCount, 0);
  const todaySampleCount = today.reduce((sum, bucket) => sum + bucket.sampleCount, 0);

  useEffect(() => {
    if (activeMinute === null) return;
    const dismissTooltip = (event: PointerEvent) => {
      if (chartRef.current?.contains(event.target as Node)) return;
      setActiveMinute(null);
    };
    document.addEventListener("pointerdown", dismissTooltip);
    return () => document.removeEventListener("pointerdown", dismissTooltip);
  }, [activeMinute]);

  useEffect(() => setActiveMinute(null), [view, weekday]);

  if (values.length === 0) {
    return <div className="today-occupancy-empty">Für diese Auswahl liegen noch keine Messungen vor.</div>;
  }

  return (
    <figure className="today-chart-wrap">
      <div
        className="today-chart"
        ref={chartRef}
        role="group"
        aria-label={view === "today"
          ? `${today.length} Stundenmittel aus ${todaySampleCount} tatsächlichen Messungen von heute, höchster Mittelwert ${maximum} Besucher`
          : `Historischer Verlauf für ${weekdays[weekday - 1].long} mit ${coverage} Stichproben`}
        onPointerDown={(event) => {
          if (!(event.target instanceof Element) || !event.target.closest(".today-chart-slot--value")) {
            setActiveMinute(null);
          }
        }}
      >
        {occupancyHours.map((minute) => {
          const bucket = bucketByMinute.get(minute);
          if (!bucket) return <span className="today-chart-slot" aria-hidden="true" key={minute} />;

          const visitorCount = Math.round(bucket.averageVisitors);
          const label = `${hourRangeLabel(minute)}, ${visitorCount} Besucher`;
          return (
            <button
              type="button"
              className={`today-chart-slot today-chart-slot--value ${activeMinute === minute ? "is-active" : ""}`}
              aria-label={label}
              aria-pressed={activeMinute === minute}
              onClick={() => setActiveMinute((current) => current === minute ? null : minute)}
              key={minute}
            >
              <span className="today-chart-bar" style={{ height: `${Math.max(4, (bucket.averageVisitors / maximum) * 100)}%` }}>
                <span className="today-chart-tooltip" aria-hidden="true">
                  <strong>{hourRangeLabel(minute)}</strong>
                  <span>{visitorCount} Besucher</span>
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="today-chart-axis" aria-hidden="true">
        <span>{minuteLabel(firstOccupancyHour * 60)}</span>
        <span>{minuteLabel(lastOccupancyHour * 60)}</span>
      </div>
      <figcaption>
        {view === "today"
          ? `${todaySampleCount} echte Messungen in ${today.length} Stunden · Stundenmittel`
          : `${coverage} Messungen in ${typical.length} Zeitfenstern · historischer Mittelwert`}
      </figcaption>
    </figure>
  );
}

function OccupancyCard() {
  const [view, setView] = useState<OccupancyView>("today");
  const currentQuery = useQuery({
    queryKey: ["occupancy", "current"],
    queryFn: fetchCurrentOccupancy,
    refetchInterval: () => millisecondsUntilNextOccupancyRefresh(),
    refetchOnWindowFocus: "always"
  });
  const statisticsQuery = useQuery({
    queryKey: ["occupancy", "statistics", 56, 60],
    queryFn: () => fetchOccupancyStatistics(56, 60),
    refetchInterval: () => millisecondsUntilNextOccupancyRefresh(),
    refetchOnWindowFocus: "always"
  });
  const timezone = currentQuery.data?.gym.timezone ?? statisticsQuery.data?.gym.timezone ?? "Europe/Berlin";
  const [selectedWeekday, setSelectedWeekday] = useState(() => isoWeekday(new Date(), timezone));
  const currentHour = statisticsQuery.data
    ? hourlyOccupancy(statisticsQuery.data.observedHistory, timezone)
      .find((bucket) => bucket.minuteOfDay === localHourMinute(new Date(), timezone))
    : undefined;
  const currentVisitorCount = currentHour?.averageVisitors ?? currentQuery.data?.current?.visitorCount ?? null;
  const occupancyPending = currentQuery.isPending && statisticsQuery.isPending;
  const occupancyError = currentQuery.isError && statisticsQuery.isError;

  return (
    <article className="today-card today-occupancy">
      <div className="today-occupancy-head">
        <div>
          <span className="today-kicker"><Activity size={14} /> Studioauslastung</span>
          <h2>{currentQuery.data?.gym.name ?? statisticsQuery.data?.gym.name ?? "Im Gym"}</h2>
        </div>
        {occupancyPending ? (
          <span className="today-skeleton today-skeleton--count" aria-label="Auslastung wird geladen" />
        ) : occupancyError ? (
          <span className="today-status today-status--error">Nicht verfügbar</span>
        ) : currentVisitorCount !== null ? (
          <div className="today-current-count">
            <strong>{Math.round(currentVisitorCount)}</strong>
            <span>Aktuelle Stunde</span>
          </div>
        ) : (
          <span className="today-status">Keine aktuelle Messung</span>
        )}
      </div>

      <div className="today-tabs" role="tablist" aria-label="Auslastungszeitraum">
        <button id="occupancy-tab-today" type="button" role="tab" aria-controls="occupancy-panel" aria-selected={view === "today"} onClick={() => setView("today")}>Heute</button>
        <button id="occupancy-tab-typical" type="button" role="tab" aria-controls="occupancy-panel" aria-selected={view === "typical"} onClick={() => setView("typical")}>Typisch</button>
      </div>

      {view === "typical" ? (
        <div className="today-weekday-picker" aria-label="Wochentag wählen">
          {weekdays.map((day) => (
            <button type="button" aria-pressed={selectedWeekday === day.value} aria-label={day.long} onClick={() => setSelectedWeekday(day.value)} key={day.value}>
              {day.short}
            </button>
          ))}
        </div>
      ) : null}

      <div id="occupancy-panel" role="tabpanel" aria-labelledby={`occupancy-tab-${view}`}>
        {statisticsQuery.isPending ? (
          <div className="today-chart-skeleton" aria-label="Auslastungsverlauf wird geladen"><span /><span /><span /><span /><span /><span /></div>
        ) : statisticsQuery.isError ? (
          <div className="today-inline-error">
            Verlauf konnte nicht geladen werden.
            <button type="button" onClick={() => void statisticsQuery.refetch()}><RotateCcw size={14} /> Erneut versuchen</button>
          </div>
        ) : statisticsQuery.data ? (
          <OccupancyChart statistics={statisticsQuery.data} view={view} weekday={selectedWeekday} />
        ) : null}
      </div>
    </article>
  );
}

export default function TodayPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [startError, setStartError] = useState("");
  const [cardioOpen, setCardioOpen] = useState(false);
  const weekStart = currentWeekStart();
  const todayKey = localDeviceDateKey();
  const planQuery = useQuery({
    queryKey: ["trainingPlan"],
    queryFn: fetchTrainingPlan,
    initialData: fallbackPlan as TrainingDay[]
  });
  const logsQuery = useQuery({ queryKey: ["workoutLogs"], queryFn: fetchWorkoutLogs });
  const plansQuery = useQuery({ queryKey: ["trainingPlans"], queryFn: fetchTrainingPlans });
  const activeWorkoutQuery = useQuery({ queryKey: ["activeWorkout"], queryFn: fetchActiveWorkout });
  const scheduleQuery = useQuery({
    queryKey: ["trainingSchedule", weekStart],
    queryFn: () => fetchTrainingSchedule(weekStart)
  });
  const data = planQuery.data;
  const workoutLogs = logsQuery.data ?? [];
  const activePlanId = plansQuery.data?.activeTrainingPlanId ?? null;
  const activePlan = plansQuery.data?.plans.find((plan) => plan.id === activePlanId);
  const activePlanLogs = activePlanId ? workoutLogs.filter((log) => log.trainingDay?.trainingPlanId === activePlanId) : workoutLogs;
  const sortedPlanLogs = [...activePlanLogs].sort((a, b) => new Date(b.performedAt).getTime() - new Date(a.performedAt).getTime());
  const activeWorkout = activeWorkoutQuery.data?.activeWorkout ?? null;
  const todaySlot = scheduleQuery.data?.slots.find((slot) => slot.date === todayKey);
  const fallbackToday = data.find((day) => day.weekday === currentWeekday()) ?? null;
  const scheduledDay = todaySlot?.trainingDay ?? fallbackToday;
  const todayStatus: TrainingScheduleStatus = todaySlot?.status ?? (scheduledDay ? "planned" : "rest");
  const displayDay = activeWorkout?.trainingDay ?? scheduledDay;
  const duration = estimatedMinutes(scheduledDay, activeWorkout?.trainingDay.exercises);
  const lastWorkout = sortedPlanLogs[0];
  const lastSummary = workoutSummary(lastWorkout);

  const startMutation = useMutation({
    mutationFn: ({ trainingDayId, scheduledForDate }: { trainingDayId: string; scheduledForDate: string | null }) =>
      startActiveWorkout(trainingDayId, scheduledForDate),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["activeWorkout"] }),
        queryClient.invalidateQueries({ queryKey: ["trainingSchedule"] })
      ]);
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

  const skipMutation = useMutation({
    mutationFn: ({ date, trainingDayId }: { date: string; trainingDayId: string }) => skipScheduledTraining(date, trainingDayId),
    onSuccess: async () => {
      setStartError("");
      await queryClient.invalidateQueries({ queryKey: ["trainingSchedule"] });
    },
    onError: (error) => setStartError(error instanceof Error ? error.message : "Training konnte nicht übersprungen werden")
  });

  const unskipMutation = useMutation({
    mutationFn: unskipScheduledTraining,
    onSuccess: async () => {
      setStartError("");
      await queryClient.invalidateQueries({ queryKey: ["trainingSchedule"] });
    },
    onError: (error) => setStartError(error instanceof Error ? error.message : "Skip konnte nicht aufgehoben werden")
  });

  const cardioMutation = useMutation({
    mutationFn: createCardioLog,
    onSuccess: async ({ cardioLog }) => {
      queryClient.setQueryData<CardioLog[]>(["cardioLogs"], (current) => current
        ? [cardioLog, ...current.filter((entry) => entry.id !== cardioLog.id)]
          .sort((left, right) => new Date(right.performedAt).getTime() - new Date(left.performedAt).getTime())
        : current);
      setCardioOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["cardioLogs"] });
      showToast("Cardioeintrag gespeichert.");
    }
  });

  function startTraining(trainingDay: TrainingDay, scheduledForDate: string | null) {
    setStartError("");
    if (!trainingDay.id) {
      navigate("/log");
      return;
    }
    startMutation.mutate({ trainingDayId: trainingDay.id, scheduledForDate });
  }

  const statusLabels: Record<TrainingScheduleStatus, string> = {
    rest: "Ruhetag",
    planned: "Geplant",
    active: "Läuft",
    completed: "Erledigt",
    skipped: "Übersprungen"
  };
  const completedThisWeek = scheduleQuery.data?.slots.filter((slot) => slot.status === "completed").length ?? 0;
  const plannedThisWeek = scheduleQuery.data?.slots.filter((slot) => slot.trainingDay).length ?? data.filter((day) => day.weekday).length;

  return (
    <section className="page today-page">
      <header className="today-greeting">
        <p>{greeting()}</p>
        <h1>Was steht heute an?</h1>
      </header>

      {planQuery.isError || plansQuery.isError ? (
        <div className="today-inline-error today-inline-error--top">Dein Trainingsplan konnte nicht vollständig geladen werden.</div>
      ) : null}

      {activeWorkout && displayDay ? (
        <article className={`today-hero ${activeWorkout ? "today-hero--active" : ""}`}>
          <div className="today-hero-glow" aria-hidden="true" />
          <span className="today-kicker">Training läuft</span>
          <p className="today-plan-name">{plansQuery.isPending ? "Plan wird geladen …" : activePlan?.name ?? "Aktiver Trainingsplan"}</p>
          <h2>{displayDay.title}</h2>
          <p className="today-focus">{displayDay.focus}</p>
          <div className="today-hero-meta">
            <span><Dumbbell size={17} /> {displayDay.exercises.length} Übungen</span>
            <span><Clock3 size={17} /> ca. {duration} Min.</span>
          </div>
          <button
            className="today-primary-action"
            type="button"
            disabled={startMutation.isPending}
            onClick={() => navigate("/log")}
          >
            Training fortsetzen
            <ArrowRight size={19} />
          </button>
          <small>Zeitschätzung aus Übungen und Sätzen</small>
          {startError ? <p className="today-start-error" role="alert">{startError}</p> : null}
        </article>
      ) : displayDay ? (
        <article className={`today-hero today-hero--${todayStatus}`}>
          <div className="today-hero-glow" aria-hidden="true" />
          <span className="today-kicker">Heute · {statusLabels[todayStatus]}</span>
          <p className="today-plan-name">{plansQuery.isPending ? "Plan wird geladen …" : activePlan?.name ?? "Aktiver Trainingsplan"}</p>
          <h2>{displayDay.title}</h2>
          <p className="today-focus">{displayDay.focus}</p>
          <div className="today-hero-meta">
            <span><Dumbbell size={17} /> {displayDay.exercises.length} Übungen</span>
            <span><Clock3 size={17} /> ca. {duration} Min.</span>
          </div>
          <div className="today-hero-actions">
            {todayStatus === "planned" ? (
              <button className="today-primary-action" disabled={startMutation.isPending || !todaySlot || !scheduledDay} onClick={() => scheduledDay && startTraining(scheduledDay, todaySlot?.date ?? null)} type="button">
                {startMutation.isPending ? "Wird gestartet …" : "Training starten"}<ArrowRight size={19} />
              </button>
            ) : null}
            {todayStatus === "completed" && todaySlot?.workoutLogId ? (
              <button className="today-primary-action" onClick={() => navigate(`/history/${todaySlot.workoutLogId}`)} type="button"><CircleCheck size={19} /> Training ansehen</button>
            ) : null}
            {todayStatus === "skipped" && todaySlot ? (
              <button className="today-primary-action" disabled={unskipMutation.isPending} onClick={() => unskipMutation.mutate(todaySlot.date)} type="button"><RotateCcw size={18} /> Skip aufheben</button>
            ) : null}
            <button className="secondary-button today-other-workout" onClick={() => navigate("/log")} type="button">Andere Einheit wählen</button>
            {todayStatus === "planned" && todaySlot?.trainingDay?.id ? (
              <button className="today-skip-workout" disabled={skipMutation.isPending} onClick={() => skipMutation.mutate({ date: todaySlot.date, trainingDayId: todaySlot.trainingDay!.id! })} type="button"><SkipForward size={18} /> Heute überspringen</button>
            ) : null}
          </div>
          {startError ? <p className="today-start-error" role="alert">{startError}</p> : null}
        </article>
      ) : (
        <article className="today-card today-empty-plan">
          <span className="today-kicker">Heute</span>
          <h2>Ruhetag</h2>
          <p>Für heute ist keine Einheit fest eingeplant. Du kannst trotzdem trainieren.</p>
          <button onClick={() => navigate("/log")} type="button">Andere Einheit wählen <ArrowRight size={16} /></button>
        </article>
      )}

      <article className="today-card today-cardio">
        <div className="today-cardio-icon"><HeartPulse size={22} /></div>
        <div>
          <span className="today-kicker">Cardio</span>
          <h2>Cardio nachtragen</h2>
          <p>Laufband, Rudern, Stepper oder Fahrrad</p>
        </div>
        <button onClick={() => {
          cardioMutation.reset();
          setCardioOpen(true);
        }} type="button">Cardio eintragen</button>
      </article>

      <OccupancyCard />

      <section className="today-section" aria-labelledby="cycle-title">
        <div className="today-section-heading">
          <div>
            <span className="today-kicker">Wochenplan</span>
            <h2 id="cycle-title">Diese Woche</h2>
          </div>
          <strong>{completedThisWeek}/{plannedThisWeek}</strong>
        </div>
        {scheduleQuery.data ? (
          <div className="today-cycle today-week-grid" style={{ "--cycle-columns": 7 } as React.CSSProperties}>
            {scheduleQuery.data.slots.map((slot) => {
              const completed = slot.status === "completed";
              const current = slot.date === todayKey;
              return (
                <div className={`today-cycle-day is-${slot.status} ${completed ? "is-complete" : ""} ${current ? "is-current" : ""}`} key={slot.date}>
                  <span>{completed ? "✓" : weekdayLabel(slot.weekday).slice(0, 2)}</span>
                  <strong>{slot.trainingDay?.title ?? "Ruhe"}</strong>
                  <small title={statusLabels[slot.status]}>{statusLabels[slot.status]}</small>
                </div>
              );
            })}
          </div>
        ) : scheduleQuery.isError ? (
          <p className="today-inline-error">Wochenplan konnte nicht geladen werden.</p>
        ) : (
          <p className="today-muted-empty">Wochenplan wird geladen …</p>
        )}
      </section>

      <section className="today-section" aria-labelledby="last-title">
        <div className="today-section-heading">
          <div>
            <span className="today-kicker">Rückblick</span>
            <h2 id="last-title">Letztes Training</h2>
          </div>
          {lastWorkout ? <time dateTime={lastWorkout.performedAt}>{formatShortDate(lastWorkout.performedAt)}</time> : null}
        </div>
        {logsQuery.isPending ? (
          <div className="today-card today-last-skeleton" aria-label="Letztes Training wird geladen"><span /><span /><span /></div>
        ) : logsQuery.isError ? (
          <div className="today-inline-error">Letztes Training konnte nicht geladen werden.</div>
        ) : lastWorkout && lastSummary ? (
          <Link className="today-card today-last-workout" to={`/history/${lastWorkout.id}`}>
            <div className="today-last-title">
              <div><Dumbbell size={19} /></div>
              <span><strong>{lastWorkout.trainingDay?.title ?? "Freies Training"}</strong><small>{lastWorkout.trainingDay?.focus ?? "Abgeschlossen"}</small></span>
              <ArrowRight size={18} />
            </div>
            <div className="today-last-stats">
              <span><strong>{lastSummary.workingSets}</strong><small>Arbeitssätze</small></span>
              <span><strong>{new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 }).format(lastSummary.volume)} kg</strong><small>Arbeitsvolumen</small></span>
              <span><strong>{lastWorkout.durationMinutes ? `${lastWorkout.durationMinutes} Min.` : "–"}</strong><small>Dauer</small></span>
              <span><strong>{lastSummary.exercises}</strong><small>Übungen</small></span>
            </div>
          </Link>
        ) : (
          <div className="today-card today-muted-empty">Noch kein abgeschlossenes Training in diesem Plan.</div>
        )}
      </section>

      <CardioEntryDialog
        error={cardioMutation.error instanceof Error ? cardioMutation.error.message : cardioMutation.error ? "Cardioeintrag konnte nicht gespeichert werden." : undefined}
        onClose={() => setCardioOpen(false)}
        onSubmit={(input) => cardioMutation.mutate(input)}
        open={cardioOpen}
        pending={cardioMutation.isPending}
      />
    </section>
  );
}
