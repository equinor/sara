import type { NumericRangeFilterValue } from "./benchmarkFilterEngine";

export type ImageOutcomeFilter = "all" | "failed" | "missed" | "fp" | "passed";
export type SortDirection = "asc" | "desc";

export interface PerImageSortState {
  key: string;
  direction: SortDirection;
}

export type ColumnRangeFilterMap = Record<string, NumericRangeFilterValue>;

export const PAGE_SIZE_OPTIONS = [25, 50, 100];
export const DEFAULT_PAGE_NUMBER = 1;

const DEFAULT_OUTCOME_FILTER: ImageOutcomeFilter = "all";
const DEFAULT_PAGE_SIZE = 25;
const COLUMN_FILTER_PREFIX = "col_";
const MIN_SUFFIX = "_min";
const MAX_SUFFIX = "_max";

const VALID_OUTCOME_FILTERS: ReadonlySet<string> = new Set<ImageOutcomeFilter>([
  "all",
  "failed",
  "missed",
  "fp",
  "passed",
]);

export function parseOutcomeFilter(raw: string | null): ImageOutcomeFilter {
  const normalized = raw?.toLowerCase() ?? "";
  return VALID_OUTCOME_FILTERS.has(normalized)
    ? (normalized as ImageOutcomeFilter)
    : DEFAULT_OUTCOME_FILTER;
}

export function parsePageNumber(raw: string | null): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 1
    ? Math.floor(parsed)
    : DEFAULT_PAGE_NUMBER;
}

export function parsePageSize(raw: string | null): number {
  const parsed = Number(raw);
  return PAGE_SIZE_OPTIONS.includes(parsed) ? parsed : DEFAULT_PAGE_SIZE;
}

export function parseSearchQuery(raw: string | null): string {
  return raw ?? "";
}

export function parseSortState(raw: string | null): PerImageSortState | null {
  if (!raw) return null;
  const separatorIndex = raw.lastIndexOf(":");
  if (separatorIndex <= 0) return null;
  const key = raw.slice(0, separatorIndex).trim();
  const direction = raw.slice(separatorIndex + 1).trim().toLowerCase();
  if (!key || (direction !== "asc" && direction !== "desc")) return null;
  return { key, direction };
}

export function cycleSortState(
  current: PerImageSortState | null,
  columnKey: string
): PerImageSortState | null {
  if (!current || current.key !== columnKey) {
    return { key: columnKey, direction: "asc" };
  }
  if (current.direction === "asc") {
    return { key: columnKey, direction: "desc" };
  }
  return null;
}

export function parseColumnFilters(
  searchParams: URLSearchParams,
  validColumnKeys: ReadonlySet<string>
): ColumnRangeFilterMap {
  const result: ColumnRangeFilterMap = {};

  for (const [paramKey, rawValue] of searchParams.entries()) {
    if (!paramKey.startsWith(COLUMN_FILTER_PREFIX)) continue;

    let columnKey: string | null = null;
    let bound: "min" | "max" | null = null;
    if (paramKey.endsWith(MIN_SUFFIX)) {
      columnKey = paramKey.slice(COLUMN_FILTER_PREFIX.length, -MIN_SUFFIX.length);
      bound = "min";
    } else if (paramKey.endsWith(MAX_SUFFIX)) {
      columnKey = paramKey.slice(COLUMN_FILTER_PREFIX.length, -MAX_SUFFIX.length);
      bound = "max";
    }

    if (!columnKey || !bound || !validColumnKeys.has(columnKey)) continue;

    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) continue;

    const existing = result[columnKey] ?? { min: null, max: null };
    existing[bound] = parsed;
    result[columnKey] = existing;
  }

  return result;
}

function applyColumnFilterParams(
  next: URLSearchParams,
  columnFilters: ColumnRangeFilterMap
) {
  const existingKeys = Array.from(next.keys()).filter((key) =>
    key.startsWith(COLUMN_FILTER_PREFIX)
  );
  for (const key of existingKeys) {
    next.delete(key);
  }

  for (const [columnKey, range] of Object.entries(columnFilters)) {
    if (range.min !== null && Number.isFinite(range.min)) {
      next.set(`${COLUMN_FILTER_PREFIX}${columnKey}${MIN_SUFFIX}`, String(range.min));
    }
    if (range.max !== null && Number.isFinite(range.max)) {
      next.set(`${COLUMN_FILTER_PREFIX}${columnKey}${MAX_SUFFIX}`, String(range.max));
    }
  }
}

export function buildPerImageSearchParams(
  current: URLSearchParams,
  updates: {
    filter?: ImageOutcomeFilter;
    page?: number;
    pageSize?: number;
    sort?: PerImageSortState | null;
    columnFilters?: ColumnRangeFilterMap;
    search?: string;
  }
): URLSearchParams {
  const next = new URLSearchParams(current);

  if (updates.filter !== undefined) {
    if (updates.filter === DEFAULT_OUTCOME_FILTER) next.delete("filter");
    else next.set("filter", updates.filter);
  }

  if (updates.page !== undefined) {
    if (!Number.isFinite(updates.page) || updates.page <= DEFAULT_PAGE_NUMBER) {
      next.delete("page");
    } else {
      next.set("page", String(Math.floor(updates.page)));
    }
  }

  if (updates.pageSize !== undefined) {
    if (updates.pageSize === DEFAULT_PAGE_SIZE) next.delete("pageSize");
    else next.set("pageSize", String(updates.pageSize));
  }

  if (updates.sort !== undefined) {
    if (updates.sort === null) next.delete("sort");
    else next.set("sort", `${updates.sort.key}:${updates.sort.direction}`);
  }

  if (updates.columnFilters !== undefined) {
    applyColumnFilterParams(next, updates.columnFilters);
  }

  if (updates.search !== undefined) {
    if (updates.search === "") next.delete("q");
    else next.set("q", updates.search);
  }

  return next;
}
