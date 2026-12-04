export type ImageOutcomeFilter = "all" | "failed" | "missed" | "fp" | "passed";

export const PAGE_SIZE_OPTIONS = [25, 50, 100];
export const DEFAULT_PAGE_NUMBER = 1;

const DEFAULT_OUTCOME_FILTER: ImageOutcomeFilter = "all";
const DEFAULT_PAGE_SIZE = 25;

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

export function buildPerImageSearchParams(
  current: URLSearchParams,
  updates: {
    filter?: ImageOutcomeFilter;
    page?: number;
    pageSize?: number;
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

  return next;
}
