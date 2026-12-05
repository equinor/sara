import type { BenchmarkFilterDefinition } from "../../../../api/benchmarkClient";
import type {
  BenchmarkFilterState,
  NumericRangeFilterValue,
} from "./benchmarkFilterEngine";

const TOP_FILTER_PREFIX = "f_";
const MIN_SUFFIX = "_min";
const MAX_SUFFIX = "_max";
const INCLUDE_NEGATIVE_PARAM = "f_neg";

function parseFiniteNumber(raw: string | null): number | null {
  if (raw === null || raw.trim() === "") return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseTopLevelFilters(
  searchParams: URLSearchParams,
  filters: BenchmarkFilterDefinition[]
): BenchmarkFilterState {
  const categorical: Record<string, string[]> = {};
  const numeric: Record<string, NumericRangeFilterValue> = {};

  for (const filter of filters) {
    if (filter.type === "categorical") {
      const values = Array.from(
        new Set(
          searchParams
            .getAll(`${TOP_FILTER_PREFIX}${filter.key}`)
            .filter((value) => value.length > 0)
        )
      );
      if (values.length > 0) {
        categorical[filter.key] = values;
      }
    } else if (filter.type === "numeric_range") {
      const min = parseFiniteNumber(
        searchParams.get(`${TOP_FILTER_PREFIX}${filter.key}${MIN_SUFFIX}`)
      );
      const max = parseFiniteNumber(
        searchParams.get(`${TOP_FILTER_PREFIX}${filter.key}${MAX_SUFFIX}`)
      );
      if (min !== null || max !== null) {
        numeric[filter.key] = { min, max };
      }
    }
  }

  return {
    categorical,
    numeric,
    includeNegativeImages: searchParams.get(INCLUDE_NEGATIVE_PARAM) !== "0",
  };
}

export function buildTopLevelFilterSearchParams(
  current: URLSearchParams,
  nextState: BenchmarkFilterState
): URLSearchParams {
  const next = new URLSearchParams(current);

  const existingTopKeys = Array.from(next.keys()).filter((key) =>
    key.startsWith(TOP_FILTER_PREFIX)
  );
  for (const key of existingTopKeys) {
    next.delete(key);
  }

  for (const [key, values] of Object.entries(nextState.categorical)) {
    for (const value of values) {
      if (value.length > 0) {
        next.append(`${TOP_FILTER_PREFIX}${key}`, value);
      }
    }
  }

  for (const [key, range] of Object.entries(nextState.numeric)) {
    if (range.min !== null && Number.isFinite(range.min)) {
      next.set(`${TOP_FILTER_PREFIX}${key}${MIN_SUFFIX}`, String(range.min));
    }
    if (range.max !== null && Number.isFinite(range.max)) {
      next.set(`${TOP_FILTER_PREFIX}${key}${MAX_SUFFIX}`, String(range.max));
    }
  }

  if (!nextState.includeNegativeImages) {
    next.set(INCLUDE_NEGATIVE_PARAM, "0");
  }

  next.delete("page");
  return next;
}
