import type {
  BenchmarkPredictionPoint,
  BenchmarkRunConfiguration,
} from "../../../../api/benchmarkClient";

export type ScatterXScale = "log" | "linear";
export type ScatterXMetric = "size" | "brightness";

export interface ScatterPlotMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ScatterTick {
  value: number;
  label: string;
  position: number;
}

interface ScatterXAxisConfig {
  xAxisLabel: string;
  xTicks: ScatterTick[];
  mapX: (value: number) => number;
}

export interface ScatterGeometry {
  width: number;
  height: number;
  margins: ScatterPlotMargins;
  plotWidth: number;
  plotHeight: number;
  xMetric: ScatterXMetric;
  xAxisLabel: string;
  xTicks: ScatterTick[];
  yTicks: ScatterTick[];
  mapX: (value: number) => number;
  mapY: (score: number) => number;
}

export interface ProjectedScatterPoint {
  point: BenchmarkPredictionPoint;
  x: number;
  y: number;
}

export const SCATTER_TP_COLOR = "#009e4f";
export const SCATTER_FP_COLOR = "#dc2626";
export const SCATTER_PLOT_HEIGHT = 340;

const PLOT_MARGINS: ScatterPlotMargins = {
  top: 18,
  right: 24,
  bottom: 46,
  left: 58,
};

const LOG_CANDIDATE_TICKS = [
  0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100,
];
const LINEAR_CEILING_STEPS = [1, 2, 5, 10, 20, 25, 40, 50, 75, 100];
const BRIGHTNESS_MIN = 0;
const BRIGHTNESS_MAX = 255;
const BRIGHTNESS_TICK_VALUES = [0, 50, 100, 150, 200, 255];
const Y_TICK_VALUES = [0, 0.2, 0.4, 0.6, 0.8, 1];
const MIN_X_TICK_SPACING_PX = 44;
const HIT_RADIUS_PX = 12;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function hasMeanBrightness(
  point: BenchmarkPredictionPoint
): point is BenchmarkPredictionPoint & { meanBrightness: number } {
  return (
    typeof point.meanBrightness === "number" &&
    Number.isFinite(point.meanBrightness)
  );
}

export function formatBrightnessValue(brightness: number): string {
  return `${brightness.toFixed(1)} / 255`;
}

export function formatAreaPercentTick(percent: number): string {
  if (percent >= 1) return `${Number(percent.toFixed(1))}%`;
  if (percent >= 0.1) return `${Number(percent.toFixed(2))}%`;
  return `${Number(percent.toFixed(3))}%`;
}

export function formatAreaPercentDetail(relativeArea: number): string {
  const percent = relativeArea * 100;
  if (percent >= 10) return `${percent.toFixed(1)}%`;
  if (percent >= 1) return `${percent.toFixed(2)}%`;
  return `${percent.toFixed(3)}%`;
}

export function extractConfidenceThreshold(
  configuration?: BenchmarkRunConfiguration | null
): number | null {
  if (!configuration) return null;
  const raw =
    configuration.confidence_threshold ?? configuration["confidence-threshold"];
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0 && raw < 1) {
    return raw;
  }
  return null;
}

function computeLogDomain(points: BenchmarkPredictionPoint[]): [number, number] {
  const positivePercents = points
    .map((p) => p.relativeArea * 100)
    .filter((pct) => Number.isFinite(pct) && pct > 0);
  if (positivePercents.length === 0) {
    return [0.05, 100];
  }

  const minObserved = Math.min(...positivePercents);
  const maxObserved = Math.max(...positivePercents);

  let xMin = LOG_CANDIDATE_TICKS[0];
  for (const candidate of LOG_CANDIDATE_TICKS) {
    if (candidate <= minObserved) {
      xMin = candidate;
    }
  }

  let xMax = LOG_CANDIDATE_TICKS[LOG_CANDIDATE_TICKS.length - 1];
  for (const candidate of LOG_CANDIDATE_TICKS) {
    if (candidate >= maxObserved) {
      xMax = candidate;
      break;
    }
  }

  if (xMax <= xMin) {
    const nextIndex = Math.min(
      LOG_CANDIDATE_TICKS.indexOf(xMin) + 1,
      LOG_CANDIDATE_TICKS.length - 1
    );
    xMax = LOG_CANDIDATE_TICKS[nextIndex];
    if (xMax <= xMin) {
      xMin = LOG_CANDIDATE_TICKS[Math.max(0, nextIndex - 1)];
    }
  }

  return [xMin, xMax];
}

function computeLinearDomain(
  points: BenchmarkPredictionPoint[]
): [number, number] {
  const maxObserved = points.reduce(
    (max, p) => Math.max(max, p.relativeArea * 100),
    0
  );
  if (maxObserved <= 0) {
    return [0, 20];
  }

  for (const ceiling of LINEAR_CEILING_STEPS) {
    if (ceiling >= maxObserved) {
      return [0, ceiling];
    }
  }
  return [0, 100];
}

function thinTicksBySpacing(ticks: ScatterTick[]): ScatterTick[] {
  const kept: ScatterTick[] = [];
  for (const tick of ticks) {
    const previous = kept[kept.length - 1];
    if (!previous || Math.abs(tick.position - previous.position) >= MIN_X_TICK_SPACING_PX) {
      kept.push(tick);
    }
  }
  return kept;
}

function buildSizeXAxis(
  points: BenchmarkPredictionPoint[],
  xScale: ScatterXScale,
  plotWidth: number
): ScatterXAxisConfig {
  const [xMinPct, xMaxPct] =
    xScale === "log" ? computeLogDomain(points) : computeLinearDomain(points);
  const logMin = xScale === "log" ? Math.log10(xMinPct) : 0;
  const logSpan = xScale === "log" ? Math.log10(xMaxPct) - logMin : 1;

  const mapX = (percent: number): number => {
    const safe = clamp(percent, xMinPct, xMaxPct);
    const ratio =
      xScale === "log"
        ? (Math.log10(safe) - logMin) / logSpan
        : (safe - xMinPct) / Math.max(1e-9, xMaxPct - xMinPct);
    return PLOT_MARGINS.left + ratio * plotWidth;
  };

  const rawXTicks: ScatterTick[] =
    xScale === "log"
      ? LOG_CANDIDATE_TICKS.filter((v) => v >= xMinPct && v <= xMaxPct).map(
          (value) => ({
            value,
            label: formatAreaPercentTick(value),
            position: mapX(value),
          })
        )
      : Array.from({ length: 6 }, (_, index) => {
          const value = xMinPct + ((xMaxPct - xMinPct) * index) / 5;
          return {
            value,
            label: formatAreaPercentTick(value),
            position: mapX(value),
          };
        });

  return {
    xAxisLabel: `Prediction size (% of image${xScale === "log" ? ", log scale" : ""})`,
    xTicks: thinTicksBySpacing(rawXTicks),
    mapX,
  };
}

function buildBrightnessXAxis(plotWidth: number): ScatterXAxisConfig {
  const mapX = (brightness: number): number => {
    const safe = clamp(brightness, BRIGHTNESS_MIN, BRIGHTNESS_MAX);
    const ratio = (safe - BRIGHTNESS_MIN) / (BRIGHTNESS_MAX - BRIGHTNESS_MIN);
    return PLOT_MARGINS.left + ratio * plotWidth;
  };

  const rawXTicks: ScatterTick[] = BRIGHTNESS_TICK_VALUES.map((value) => ({
    value,
    label: String(value),
    position: mapX(value),
  }));

  return {
    xAxisLabel: "Average predicted box brightness (0–255)",
    xTicks: thinTicksBySpacing(rawXTicks),
    mapX,
  };
}

export function buildScatterGeometry(
  points: BenchmarkPredictionPoint[],
  xMetric: ScatterXMetric,
  xScale: ScatterXScale,
  width: number,
  height = SCATTER_PLOT_HEIGHT
): ScatterGeometry {
  const plotWidth = Math.max(1, width - PLOT_MARGINS.left - PLOT_MARGINS.right);
  const plotHeight = Math.max(1, height - PLOT_MARGINS.top - PLOT_MARGINS.bottom);
  const xAxis =
    xMetric === "brightness"
      ? buildBrightnessXAxis(plotWidth)
      : buildSizeXAxis(points, xScale, plotWidth);

  const mapY = (score: number): number => {
    const safe = clamp(score, 0, 1);
    return PLOT_MARGINS.top + (1 - safe) * plotHeight;
  };

  const yTicks: ScatterTick[] = Y_TICK_VALUES.map((value) => ({
    value,
    label: `${Math.round(value * 100)}%`,
    position: mapY(value),
  }));

  return {
    width,
    height,
    margins: PLOT_MARGINS,
    plotWidth,
    plotHeight,
    xMetric,
    xAxisLabel: xAxis.xAxisLabel,
    xTicks: xAxis.xTicks,
    yTicks,
    mapX: xAxis.mapX,
    mapY,
  };
}

export function projectScatterPoints(
  points: BenchmarkPredictionPoint[],
  geometry: ScatterGeometry
): ProjectedScatterPoint[] {
  const projected: ProjectedScatterPoint[] = [];
  for (const point of points) {
    if (geometry.xMetric === "brightness") {
      if (!hasMeanBrightness(point)) continue;
      projected.push({
        point,
        x: geometry.mapX(point.meanBrightness),
        y: geometry.mapY(point.score),
      });
    } else {
      projected.push({
        point,
        x: geometry.mapX(point.relativeArea * 100),
        y: geometry.mapY(point.score),
      });
    }
  }
  return projected;
}

export function findNearestScatterPoint(
  projected: ProjectedScatterPoint[],
  pointerX: number,
  pointerY: number
): ProjectedScatterPoint | null {
  let best: ProjectedScatterPoint | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const item of projected) {
    const distance = Math.hypot(item.x - pointerX, item.y - pointerY);
    if (distance > HIT_RADIUS_PX) continue;

    const priorityDistance = item.point.isTruePositive
      ? distance
      : distance - 2;
    if (priorityDistance < bestScore) {
      best = item;
      bestScore = priorityDistance;
    }
  }

  return best;
}

function drawGridAndAxes(
  ctx: CanvasRenderingContext2D,
  geometry: ScatterGeometry,
  confidenceThreshold: number | null
) {
  const { margins, plotWidth, plotHeight, xTicks, yTicks } = geometry;
  const plotRight = margins.left + plotWidth;
  const plotBottom = margins.top + plotHeight;

  ctx.strokeStyle = "#ececec";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const tick of xTicks) {
    const x = Math.round(tick.position) + 0.5;
    ctx.moveTo(x, margins.top);
    ctx.lineTo(x, plotBottom);
  }
  for (const tick of yTicks) {
    const y = Math.round(tick.position) + 0.5;
    ctx.moveTo(margins.left, y);
    ctx.lineTo(plotRight, y);
  }
  ctx.stroke();

  if (confidenceThreshold !== null) {
    const thresholdY = Math.round(geometry.mapY(confidenceThreshold)) + 0.5;
    ctx.save();
    ctx.strokeStyle = "#6f6f6f";
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(margins.left, thresholdY);
    ctx.lineTo(plotRight, thresholdY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#565656";
    ctx.font = "11px sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillText(
      `conf ${confidenceThreshold}`,
      plotRight - 4,
      thresholdY - 3
    );
    ctx.restore();
  }

  ctx.strokeStyle = "#bdbdbd";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(margins.left + 0.5, margins.top);
  ctx.lineTo(margins.left + 0.5, plotBottom + 0.5);
  ctx.lineTo(plotRight, plotBottom + 0.5);
  ctx.stroke();

  ctx.fillStyle = "#565656";
  ctx.font = "11px sans-serif";

  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (const tick of xTicks) {
    ctx.fillText(tick.label, tick.position, plotBottom + 7);
  }

  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (const tick of yTicks) {
    ctx.fillText(tick.label, margins.left - 8, tick.position);
  }

  ctx.fillStyle = "#3d3d3d";
  ctx.font = "12px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillText(
    geometry.xAxisLabel,
    margins.left + plotWidth / 2,
    geometry.height - 4
  );

  ctx.save();
  ctx.translate(15, margins.top + plotHeight / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("Prediction confidence", 0, 0);
  ctx.restore();
}

export function drawScatterCanvas(
  ctx: CanvasRenderingContext2D,
  geometry: ScatterGeometry,
  projected: ProjectedScatterPoint[],
  hovered: ProjectedScatterPoint | null,
  confidenceThreshold: number | null
) {
  ctx.clearRect(0, 0, geometry.width, geometry.height);
  drawGridAndAxes(ctx, geometry, confidenceThreshold);

  ctx.fillStyle = "rgba(0, 158, 79, 0.45)";
  ctx.strokeStyle = "rgba(0, 112, 60, 0.65)";
  ctx.lineWidth = 1;
  for (const item of projected) {
    if (!item.point.isTruePositive) continue;
    ctx.beginPath();
    ctx.arc(item.x, item.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle = "rgba(220, 38, 38, 0.75)";
  ctx.strokeStyle = "rgba(153, 27, 27, 0.9)";
  ctx.lineWidth = 1;
  for (const item of projected) {
    if (item.point.isTruePositive) continue;
    ctx.beginPath();
    ctx.arc(item.x, item.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  if (hovered) {
    const color = hovered.point.isTruePositive
      ? SCATTER_TP_COLOR
      : SCATTER_FP_COLOR;
    ctx.beginPath();
    ctx.arc(hovered.x, hovered.y, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(hovered.x, hovered.y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
}
