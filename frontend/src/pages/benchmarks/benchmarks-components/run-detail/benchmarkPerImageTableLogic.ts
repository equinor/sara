import type {
  BenchmarkCellValue,
  BenchmarkImageResult,
  BenchmarkMetricFormat,
  BenchmarkPerImageColumn,
} from "../../../../api/benchmarkClient";
import type { NumericRangeFilterValue } from "./benchmarkFilterEngine";
import type {
  ColumnRangeFilterMap,
  PerImageSortState,
} from "./benchmarkPerImageParams";

const NUMERIC_FORMATS: ReadonlySet<BenchmarkMetricFormat> = new Set([
  "integer",
  "percent",
  "number",
  "celsius",
  "pixels",
]);

export interface ColumnInputConfig {
  unitSuffix: string;
  step: string;
  minAttr?: number;
  scaleFactor: number;
}

export function isNumericColumn(column: BenchmarkPerImageColumn): boolean {
  return NUMERIC_FORMATS.has(column.format);
}

export function getColumnInputConfig(format: BenchmarkMetricFormat): ColumnInputConfig {
  switch (format) {
    case "percent":
      return { unitSuffix: " (%)", step: "0.1", minAttr: 0, scaleFactor: 100 };
    case "integer":
      return { unitSuffix: "", step: "1", minAttr: 0, scaleFactor: 1 };
    case "pixels":
      return { unitSuffix: " (px)", step: "1", minAttr: 0, scaleFactor: 1 };
    case "celsius":
      return { unitSuffix: " (°C)", step: "0.1", scaleFactor: 1 };
    default:
      return { unitSuffix: "", step: "0.01", minAttr: 0, scaleFactor: 1 };
  }
}

export function toColumnDisplayValue(
  value: number | null,
  format: BenchmarkMetricFormat
): string {
  if (value === null) return "";
  const { scaleFactor } = getColumnInputConfig(format);
  if (scaleFactor === 1) return String(value);
  return String(Number((value * scaleFactor).toPrecision(6)));
}

export function fromColumnDisplayValue(
  raw: string,
  format: BenchmarkMetricFormat
): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  const { scaleFactor } = getColumnInputConfig(format);
  return scaleFactor === 1 ? parsed : Number((parsed / scaleFactor).toPrecision(12));
}

function asFiniteNumber(value: BenchmarkCellValue): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function matchesNumericBound(
  value: number | null,
  range: NumericRangeFilterValue
): boolean {
  if (value === null) return false;
  if (range.min !== null && value < range.min) return false;
  if (range.max !== null && value > range.max) return false;
  return true;
}

export function hasActiveColumnFilters(filters: ColumnRangeFilterMap): boolean {
  return Object.values(filters).some(
    (range) => range.min !== null || range.max !== null
  );
}

export function matchesColumnFilters(
  row: BenchmarkImageResult,
  numericColumns: BenchmarkPerImageColumn[],
  columnFilters: ColumnRangeFilterMap
): boolean {
  for (const col of numericColumns) {
    const range = columnFilters[col.key];
    if (!range || (range.min === null && range.max === null)) continue;
    if (!matchesNumericBound(asFiniteNumber(row.values[col.key]), range)) {
      return false;
    }
  }
  return true;
}

function getRowSortValue(
  row: BenchmarkImageResult,
  columnKey: string
): number | string | null {
  switch (columnKey) {
    case "image_id":
      return row.image_id;
    case "video":
      return typeof row.attributes?.video === "string" ? row.attributes.video : null;
    case "frame_index":
      return asFiniteNumber(row.attributes?.frame_index);
    case "file_name":
      return row.file_name;
    case "status":
      return row.passed ? 1 : 0;
    default: {
      const value = row.values[columnKey];
      if (typeof value === "number" && Number.isFinite(value)) return value;
      if (typeof value === "boolean") return value ? 1 : 0;
      if (typeof value === "string") return value;
      return null;
    }
  }
}

export function sortPerImageRows(
  rows: BenchmarkImageResult[],
  sort: PerImageSortState | null
): BenchmarkImageResult[] {
  if (!sort) return rows;

  const multiplier = sort.direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const valA = getRowSortValue(a, sort.key);
    const valB = getRowSortValue(b, sort.key);

    if (valA === null && valB === null) return a.image_id - b.image_id;
    if (valA === null) return 1;
    if (valB === null) return -1;

    let cmp = 0;
    if (typeof valA === "number" && typeof valB === "number") {
      cmp = valA - valB;
    } else {
      cmp = String(valA).localeCompare(String(valB));
    }

    if (cmp !== 0) return cmp * multiplier;
    return a.image_id - b.image_id;
  });
}
