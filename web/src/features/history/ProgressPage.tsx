import { useQuery } from "@tanstack/react-query";
import { Activity, Dumbbell, Gauge } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchExerciseProgress } from "../../core/api/client";
import type { ProgressRange } from "../../core/models/types";
import { HistoryTabs } from "./HistoryTabs";
import { ProgressChart, type ProgressMetric } from "./ProgressChart";
import "./history.css";

const ranges: Array<{ value: ProgressRange; label: string }> = [
  { value: "4w", label: "4 W." },
  { value: "12w", label: "12 W." },
  { value: "26w", label: "26 W." },
  { value: "all", label: "Gesamt" }
];

const metrics: Array<{ value: ProgressMetric; label: string }> = [
  { value: "maxWeightKg", label: "Gewicht" },
  { value: "volumeKg", label: "Volumen" },
  { value: "estimatedOneRepMaxKg", label: "e1RM" }
];

function formatKg(value: number | null | undefined) {
  return value == null ? "–" : `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(value)} kg`;
}

export default function ProgressPage() {
  const [range, setRange] = useState<ProgressRange>("12w");
  const [metric, setMetric] = useState<ProgressMetric>("maxWeightKg");
  const [selectedKey, setSelectedKey] = useState("");
  const query = useQuery({
    queryKey: ["exerciseProgress", range],
    queryFn: () => fetchExerciseProgress(range)
  });
  const exercises = query.data?.exercises ?? [];
  const selected = exercises.find((exercise) => exercise.key === selectedKey) ?? exercises[0];

  useEffect(() => {
    if (exercises.length > 0 && !exercises.some((exercise) => exercise.key === selectedKey)) {
      setSelectedKey(exercises[0].key);
    }
  }, [exercises, selectedKey]);

  const latest = selected?.points[selected.points.length - 1];
  const recent = [...(selected?.points ?? [])].reverse().slice(0, 10);

  return (
    <section className="page history-page progress-page">
      <p className="eyebrow">Logbuch</p>
      <h1>Fortschritt</h1>
      <HistoryTabs />

      <div className="progress-controls">
        <label>Übung<select disabled={query.isPending || exercises.length === 0} onChange={(event) => setSelectedKey(event.target.value)} value={selected?.key ?? ""}>
          {exercises.map((exercise) => <option key={exercise.key} value={exercise.key}>{exercise.name}</option>)}
        </select></label>
        <div aria-label="Zeitraum" className="progress-segments progress-ranges" role="group">
          {ranges.map((option) => <button aria-pressed={range === option.value} key={option.value} onClick={() => setRange(option.value)} type="button">{option.label}</button>)}
        </div>
      </div>

      {query.isPending ? <p className="muted">Fortschritt wird geladen …</p> : null}
      {query.isError ? <p className="error">{query.error instanceof Error ? query.error.message : "Fortschritt konnte nicht geladen werden."}</p> : null}
      {!query.isPending && !query.isError && exercises.length === 0 ? <p className="notice">Noch keine Arbeitssätze mit Gewicht erfasst.</p> : null}

      {selected ? (
        <>
          <div className="progress-latest-stats">
            <span><Dumbbell size={17} /><strong>{formatKg(latest?.maxWeightKg)}</strong><small>Gewicht</small></span>
            <span><Activity size={17} /><strong>{formatKg(latest?.volumeKg)}</strong><small>Volumen</small></span>
            <span><Gauge size={17} /><strong>{formatKg(latest?.estimatedOneRepMaxKg)}</strong><small>gesch. 1RM</small></span>
          </div>

          <section className="progress-panel" aria-labelledby="progress-chart-title">
            <div className="progress-panel-heading">
              <div><span>Entwicklung</span><h2 id="progress-chart-title">{selected.name}</h2></div>
              <div aria-label="Messwert" className="progress-segments progress-metrics" role="group">
                {metrics.map((option) => <button aria-pressed={metric === option.value} key={option.value} onClick={() => setMetric(option.value)} type="button">{option.label}</button>)}
              </div>
            </div>
            <ProgressChart metric={metric} points={selected.points} />
          </section>

          <section className="progress-sessions" aria-labelledby="progress-sessions-title">
            <h2 id="progress-sessions-title">Letzte Messpunkte</h2>
            {recent.length > 0 ? recent.map((point) => (
              <Link className="progress-session-row" key={point.workoutLogId} to={`/history/${point.workoutLogId}`}>
                <time dateTime={point.performedAt}>{new Date(point.performedAt).toLocaleDateString("de-DE", { day: "2-digit", month: "short", year: "numeric" })}</time>
                <span><strong>{formatKg(point.maxWeightKg)}</strong><small>Gewicht</small></span>
                <span><strong>{formatKg(point.volumeKg)}</strong><small>Volumen</small></span>
                <span><strong>{formatKg(point.estimatedOneRepMaxKg)}</strong><small>e1RM</small></span>
              </Link>
            )) : <p className="progress-chart-empty">Keine Messpunkte in diesem Zeitraum.</p>}
          </section>
        </>
      ) : null}
    </section>
  );
}
