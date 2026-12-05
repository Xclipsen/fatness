import type { ExerciseProgressPoint } from "../../core/models/types";

export type ProgressMetric = "maxWeightKg" | "volumeKg" | "estimatedOneRepMaxKg";

const WIDTH = 320;
const HEIGHT = 150;
const PADDING_X = 18;
const PADDING_Y = 16;

export function chartCoordinates(points: ExerciseProgressPoint[], metric: ProgressMetric) {
  const values = points.flatMap((point, index) => {
    const value = point[metric];
    return value == null ? [] : [{ index, value }];
  });
  if (values.length === 0) return [];
  const minimum = Math.min(...values.map((point) => point.value));
  const maximum = Math.max(...values.map((point) => point.value));
  const spread = Math.max(1, maximum - minimum);
  const denominator = Math.max(1, points.length - 1);
  return values.map((point) => ({
    ...point,
    x: PADDING_X + (point.index / denominator) * (WIDTH - PADDING_X * 2),
    y: HEIGHT - PADDING_Y - ((point.value - minimum) / spread) * (HEIGHT - PADDING_Y * 2)
  }));
}

function metricLabel(metric: ProgressMetric) {
  return metric === "maxWeightKg" ? "Gewicht" : metric === "volumeKg" ? "Volumen" : "geschätztes 1RM";
}

function formatValue(metric: ProgressMetric, value: number) {
  const formatted = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(value);
  return `${formatted} kg${metric === "volumeKg" ? " Volumen" : ""}`;
}

export function ProgressChart({ points, metric }: { points: ExerciseProgressPoint[]; metric: ProgressMetric }) {
  const coordinates = chartCoordinates(points, metric);
  if (coordinates.length === 0) return <div className="progress-chart-empty">Für diesen Zeitraum liegen keine passenden Gewichtsdaten vor.</div>;
  const firstDate = new Date(points[coordinates[0].index].performedAt);
  const lastDate = new Date(points[coordinates[coordinates.length - 1].index].performedAt);

  return (
    <figure className="progress-chart-wrap">
      <svg aria-label={`${metricLabel(metric)} über ${coordinates.length} Trainings`} className="progress-chart" role="img" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
        <line className="progress-chart-grid" x1={PADDING_X} x2={WIDTH - PADDING_X} y1={HEIGHT / 2} y2={HEIGHT / 2} />
        {coordinates.length > 1 ? <polyline className="progress-chart-line" fill="none" points={coordinates.map((point) => `${point.x},${point.y}`).join(" ")} /> : null}
        {coordinates.map((point) => {
          const source = points[point.index];
          return (
            <circle className="progress-chart-dot" cx={point.x} cy={point.y} key={`${source.workoutLogId}-${metric}`} r="4">
              <title>{new Date(source.performedAt).toLocaleDateString("de-DE")}: {formatValue(metric, point.value)}</title>
            </circle>
          );
        })}
      </svg>
      <figcaption><span>{firstDate.toLocaleDateString("de-DE", { day: "2-digit", month: "short" })}</span><span>{lastDate.toLocaleDateString("de-DE", { day: "2-digit", month: "short" })}</span></figcaption>
    </figure>
  );
}
