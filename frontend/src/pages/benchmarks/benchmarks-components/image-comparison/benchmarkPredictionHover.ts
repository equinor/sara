import type { CSSProperties } from "react";
import type { BenchmarkCocoAnnotation } from "../../../../api/benchmarkClient";
import type { OverlayColor } from "../../../../utils/cocoMask";
import { formatNumber, formatPercent } from "../benchmarkFormatting";

export interface OverlayLayer {
  annotations: BenchmarkCocoAnnotation[];
  color: OverlayColor;
}

export interface HoverablePredictionBox {
  annotation: BenchmarkCocoAnnotation;
  bbox: [number, number, number, number];
  area: number;
  color: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function extractHoverablePredictionBoxes(
  layers: OverlayLayer[]
): HoverablePredictionBox[] {
  const boxes: HoverablePredictionBox[] = [];
  for (const layer of layers) {
    for (const annotation of layer.annotations) {
      if (annotation.score == null || !Number.isFinite(annotation.score)) {
        continue;
      }
      if (!annotation.bbox || annotation.bbox.length !== 4) {
        continue;
      }
      const [x, y, w, h] = annotation.bbox;
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(w) ||
        !Number.isFinite(h) ||
        w <= 0 ||
        h <= 0
      ) {
        continue;
      }
      boxes.push({
        annotation,
        bbox: [x, y, w, h],
        area: w * h,
        color: layer.color.stroke,
      });
    }
  }
  return boxes;
}

export function findHoveredPredictionBox(
  boxes: HoverablePredictionBox[],
  imageX: number,
  imageY: number
): HoverablePredictionBox | null {
  let bestMatch: HoverablePredictionBox | null = null;
  for (const box of boxes) {
    const [x, y, w, h] = box.bbox;
    if (imageX >= x && imageX <= x + w && imageY >= y && imageY <= y + h) {
      if (!bestMatch || box.area < bestMatch.area) {
        bestMatch = box;
      }
    }
  }
  return bestMatch;
}

export function computeBoxOutlineStyle(
  bbox: [number, number, number, number],
  width: number,
  height: number
): CSSProperties {
  const [x, y, w, h] = bbox;
  return {
    left: `${(x / width) * 100}%`,
    top: `${(y / height) * 100}%`,
    width: `${(w / width) * 100}%`,
    height: `${(h / height) * 100}%`,
  };
}

export function computeTooltipPosition(
  bbox: [number, number, number, number],
  width: number,
  height: number
): CSSProperties {
  const [x, y, w, h] = bbox;
  const leftPct = (x / width) * 100;
  const topPct = (y / height) * 100;
  const rightEdgePct = ((x + w) / width) * 100;
  const bottomEdgePct = ((y + h) / height) * 100;

  const style: CSSProperties = {};
  if (leftPct > 65) {
    style.right = `max(4px, ${clamp(100 - rightEdgePct, 0, 95)}%)`;
  } else {
    style.left = `max(4px, ${clamp(leftPct, 0, 95)}%)`;
  }

  if (topPct >= 12) {
    style.bottom = `calc(${clamp(100 - topPct, 0, 100)}% + 6px)`;
  } else if (bottomEdgePct <= 88) {
    style.top = `calc(${clamp(bottomEdgePct, 0, 100)}% + 6px)`;
  } else {
    style.top = `calc(${clamp(topPct, 0, 90)}% + 6px)`;
  }

  return style;
}

export function formatPredictionTooltip(
  annotation: BenchmarkCocoAnnotation
): string {
  return `${annotation.categoryName} (#${annotation.id}) · ${formatPercent(annotation.score)} (${formatNumber(annotation.score, 3)})`;
}
