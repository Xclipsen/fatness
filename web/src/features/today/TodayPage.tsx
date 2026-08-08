import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ArrowRight, Clock3, Dumbbell, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ActiveWorkoutConflictError,
  fetchActiveWorkout,
  fetchCurrentOccupancy,
  fetchOccupancyStatistics,
  fetchTrainingPlan,
  fetchTrainingPlans,
  fetchWorkoutLogs,
  startActiveWorkout
} from "../../core/api/client";
import type { GymOccupancyStatistics, TrainingDay, WorkoutLog } from "../../core/models/types";
import { nextTrainingDay } from "../../core/models/date";
import fallbackPlan from "../../data/training_plan.json";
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

function greeting() {
  const hour = new Date().getHours();
  if (hour < 11) return "Guten Morgen";
  if (hour < 18) return "Hallo";
  return "Guten Abend";
}

function formatShortDate(value: string | Date) {
  return new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "short" }).format(new Date(value));
}

function formatTime(value: string | Date, timezone?: string) {
  return new Intl.DateTimeFormat("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone
  }).format(new Date(value));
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

function relativeFreshness(observedAt: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(observedAt).getTime()) / 60_000));
  if (minutes < 1) return { label: "gerade aktualisiert", stale: false };
  if (minutes <= 15) return { label: `vor ${minutes} Min.`, stale: false };
  return { label: `veraltet · vor ${minutes} Min.`, stale: true };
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

export function hourlyOccupancy(
  observations: GymOccupancyStatistics["observedHistory"],
  timezone: string,
  date = new Date()
) {
  const dateKey = localDateKey(date, timezone);
  const groups = new Map<number, number[]>();

  for (const observation of observations) {
    if (localDateKey(observation.observedAt, timezone) !== dateKey) continue;
    const parts = new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone: timezone
    }).formatToParts(new Date(observation.observedAt));
    const minuteOfDay = Number(parts.find((part) => part.type === "hour")?.value) * 60;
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
  const timezone = statistics.gym.timezone;
  const today = hourlyOccupancy(statistics.observedHistory, timezone);
  const typical = statistics.historicalAggregate.buckets.filter((bucket) => bucket.dayOfWeek === weekday);
  const values = view === "today" ? today.map((bucket) => bucket.averageVisitors) : typical.map((bucket) => bucket.averageVisitors);
  const maximum = Math.max(1, ...values);
  const coverage = typical.reduce((sum, bucket) => sum + bucket.sampleCount, 0);
  const todaySampleCount = today.reduce((sum, bucket) => sum + bucket.sampleCount, 0);

  if (values.length === 0) {
    return <div className="today-occupancy-empty">Für diese Auswahl liegen noch keine Messungen vor.</div>;
  }

  return (
    <figure className="today-chart-wrap">
      <div
        className={`today-chart ${view === "today" ? "today-chart--observations" : ""}`}
        role="img"
        aria-label={view === "today"
          ? `${today.length} Stundenmittel aus ${todaySampleCount} tatsächlichen Messungen von heute, höchster Mittelwert ${maximum} Besucher`
          : `Historischer Verlauf für ${weekdays[weekday - 1].long} mit ${coverage} Stichproben`}
      >
        {values.map((value, index) => {
          const label = view === "today"
            ? `${minuteLabel(today[index].minuteOfDay)}: durchschnittlich ${value} Besucher, mindestens ${today[index].minimumVisitors}, höchstens ${today[index].maximumVisitors}, aus ${today[index].sampleCount} Messungen`
            : `${minuteLabel(typical[index].minuteOfDay)}: durchschnittlich ${value} Besucher aus ${typical[index].sampleCount} Messungen`;
          return (
            <span className="today-chart-bar" style={{ height: `${Math.max(3, (value / maximum) * 100)}%` }} key={view === "today" ? today[index].minuteOfDay : typical[index].minuteOfDay}>
              <span className="today-sr-only">{label}</span>
            </span>
          );
        })}
      </div>
      <div className="today-chart-axis" aria-hidden="true">
        <span>{view === "today" ? minuteLabel(today[0].minuteOfDay) : minuteLabel(typical[0].minuteOfDay)}</span>
        <span>{view === "today" ? minuteLabel(today[today.length - 1].minuteOfDay) : minuteLabel(typical[typical.length - 1].minuteOfDay)}</span>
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
    refetchInterval: 5 * 60_000
  });
  const statisticsQuery = useQuery({
    queryKey: ["occupancy", "statistics", 56, 60],
    queryFn: () => fetchOccupancyStatistics(56, 60),
    refetchInterval: 5 * 60_000
  });
  const timezone = currentQuery.data?.gym.timezone ?? statisticsQuery.data?.gym.timezone ?? "Europe/Berlin";
  const [selectedWeekday, setSelectedWeekday] = useState(() => isoWeekday(new Date(), timezone));
  const freshness = currentQuery.data?.current ? relativeFreshness(currentQuery.data.current.observedAt) : null;

  return (
    <article className="today-card today-occupancy">
      <div className="today-occupancy-head">
        <div>
          <span className="today-kicker"><Activity size={14} /> Studioauslastung</span>
          <h2>{currentQuery.data?.gym.name ?? "Im Gym"}</h2>
        </div>
        {currentQuery.isPending ? (
          <span className="today-skeleton today-skeleton--count" aria-label="Auslastung wird geladen" />
        ) : currentQuery.isError ? (
          <span className="today-status today-status--error">Nicht verfügbar</span>
        ) : currentQuery.data.current ? (
          <div className="today-current-count">
            <strong>{currentQuery.data.current.visitorCount}</strong>
            <span>Besucher</span>
          </div>
        ) : (
          <span className="today-status">Keine aktuelle Messung</span>
        )}
      </div>

      {freshness ? (
        <p className={`today-freshness ${freshness.stale ? "today-freshness--stale" : ""}`}>
          <span /> Stand {formatTime(currentQuery.data!.current!.observedAt, timezone)}, {freshness.label}
        </p>
      ) : null}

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
  const [startError, setStartError] = useState("");
  const planQuery = useQuery({
    queryKey: ["trainingPlan"],
    queryFn: fetchTrainingPlan,
    initialData: fallbackPlan as TrainingDay[]
  });
  const logsQuery = useQuery({ queryKey: ["workoutLogs"], queryFn: fetchWorkoutLogs });
  const plansQuery = useQuery({ queryKey: ["trainingPlans"], queryFn: fetchTrainingPlans });
  const activeWorkoutQuery = useQuery({ queryKey: ["activeWorkout"], queryFn: fetchActiveWorkout });
  const data = planQuery.data;
  const workoutLogs = logsQuery.data ?? [];
  const activePlanId = plansQuery.data?.activeTrainingPlanId ?? null;
  const activePlan = plansQuery.data?.plans.find((plan) => plan.id === activePlanId);
  const activePlanLogs = activePlanId ? workoutLogs.filter((log) => log.trainingDay?.trainingPlanId === activePlanId) : workoutLogs;
  const sortedPlanLogs = [...activePlanLogs].sort((a, b) => new Date(b.performedAt).getTime() - new Date(a.performedAt).getTime());
  const day = nextTrainingDay(data, activePlanLogs.length);
  const activeWorkout = activeWorkoutQuery.data?.activeWorkout ?? null;
  const displayDay = activeWorkout?.trainingDay ?? day;
  const cycleLength = data.length;
  const completedInCycle = cycleLength > 0 ? activePlanLogs.length % cycleLength : 0;
  const cycleNumber = cycleLength > 0 ? Math.floor(activePlanLogs.length / cycleLength) + 1 : 1;
  const duration = estimatedMinutes(day, activeWorkout?.trainingDay.exercises);
  const lastWorkout = sortedPlanLogs[0];
  const lastSummary = workoutSummary(lastWorkout);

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

  return (
    <section className="page today-page">
      <header className="today-greeting">
        <p>{greeting()}</p>
        <h1>Was steht heute an?</h1>
      </header>

      {planQuery.isError || plansQuery.isError ? (
        <div className="today-inline-error today-inline-error--top">Dein Trainingsplan konnte nicht vollständig geladen werden.</div>
      ) : null}

      {displayDay ? (
        <article className={`today-hero ${activeWorkout ? "today-hero--active" : ""}`}>
          <div className="today-hero-glow" aria-hidden="true" />
          <span className="today-kicker">{activeWorkout ? "Training läuft" : "Als Nächstes"}</span>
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
            onClick={() => activeWorkout ? navigate("/log") : startTraining(day!)}
          >
            {activeWorkout ? "Training fortsetzen" : startMutation.isPending ? "Wird gestartet …" : "Training starten"}
            <ArrowRight size={19} />
          </button>
          <small>Zeitschätzung aus Übungen und Sätzen</small>
          {startError ? <p className="today-start-error" role="alert">{startError}</p> : null}
        </article>
      ) : (
        <article className="today-card today-empty-plan">
          <h2>Kein Training geplant</h2>
          <p>Lege einen Trainingstag an, um deine nächste Einheit zu starten.</p>
          <Link to="/plan">Plan öffnen <ArrowRight size={16} /></Link>
        </article>
      )}

      <OccupancyCard />

      <section className="today-section" aria-labelledby="cycle-title">
        <div className="today-section-heading">
          <div>
            <span className="today-kicker">Planfortschritt</span>
            <h2 id="cycle-title">Zyklus {cycleNumber}</h2>
          </div>
          <strong>{completedInCycle}/{cycleLength}</strong>
        </div>
        {cycleLength > 0 ? (
          <div className="today-cycle" style={{ "--cycle-columns": cycleLength } as React.CSSProperties}>
            {[...data].sort((a, b) => a.sortOrder - b.sortOrder).map((trainingDay, index) => {
              const completed = index < completedInCycle;
              const current = index === completedInCycle;
              return (
                <div className={`today-cycle-day ${completed ? "is-complete" : ""} ${current ? "is-current" : ""}`} key={trainingDay.id ?? `${trainingDay.weekday}-${index}`}>
                  <span>{completed ? "✓" : index + 1}</span>
                  <strong>{trainingDay.title}</strong>
                  <small>{completed ? "Erledigt" : current ? activeWorkout ? "Läuft" : "Als Nächstes" : "Offen"}</small>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="today-muted-empty">Noch keine Einheiten in diesem Plan.</p>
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
    </section>
  );
}
