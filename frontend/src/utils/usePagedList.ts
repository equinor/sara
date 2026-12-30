import { useCallback, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import type { PagedResponse } from "../api/client";
import { pagedListsKey, type PagedResource } from "../api/queries";

export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];
const DEFAULT_PAGE_SIZE = 25;

function readStoredPageSize(key: string): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return DEFAULT_PAGE_SIZE;
    const n = Number(raw);
    return PAGE_SIZE_OPTIONS.includes(n) ? n : DEFAULT_PAGE_SIZE;
  } catch {
    return DEFAULT_PAGE_SIZE;
  }
}

/**
 * URL-backed pagination + filter state, paired with a data fetcher.
 * `filterKeys` are the URL query params that count as filters.
 */
const EMPTY_ARRAY_KEYS: readonly string[] = [];

export function usePagedList<T, F extends object, R extends PagedResponse<T> = PagedResponse<T>>(
  resource: PagedResource,
  storageKey: string,
  filterKeys: readonly (keyof F & string)[],
  fetcher: (
    pageNumber: number,
    pageSize: number,
    filters: F,
    signal?: AbortSignal
  ) => Promise<R>,
  arrayFilterKeys?: readonly (keyof F & string)[]
) {
  const [searchParams, setSearchParams] = useSearchParams();
  const arrayKeySet = useMemo(
    () => new Set<string>(arrayFilterKeys ?? EMPTY_ARRAY_KEYS),
    [arrayFilterKeys]
  );

  const pageNumber = useMemo(() => {
    const n = Number(searchParams.get("page"));
    return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
  }, [searchParams]);

  const pageSize = useMemo(() => {
    const fromUrl = Number(searchParams.get("pageSize"));
    if (PAGE_SIZE_OPTIONS.includes(fromUrl)) return fromUrl;
    return readStoredPageSize(storageKey);
  }, [searchParams, storageKey]);

  const filters = useMemo<F>(() => {
    const obj = {} as Record<string, string | string[] | undefined>;
    for (const key of filterKeys) {
      if (arrayKeySet.has(key)) {
        const values = searchParams.getAll(key).filter(Boolean);
        obj[key] = values.length > 0 ? values : undefined;
      } else {
        obj[key] = searchParams.get(key) || undefined;
      }
    }
    return obj as F;
  }, [searchParams, filterKeys, arrayKeySet]);

  const query = useQuery({
    queryKey: [...pagedListsKey, resource, { pageNumber, pageSize, filters }],
    queryFn: ({ signal }) => fetcher(pageNumber, pageSize, filters, signal),
  });

  useEffect(() => {
    if (searchParams.get("pageSize") !== String(pageSize)) {
      const next = new URLSearchParams(searchParams);
      next.set("pageSize", String(pageSize));
      if (!next.get("page")) next.set("page", "1");
      setSearchParams(next, { replace: true });
    }
  }, [pageSize, searchParams, setSearchParams]);

  const updateParams = useCallback(
    (updates: Record<string, string | number | null>) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, value] of Object.entries(updates)) {
        if (value === null) next.delete(key);
        else next.set(key, String(value));
      }
      setSearchParams(next);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [searchParams, setSearchParams]
  );

  const setPage = useCallback(
    (p: number) => {
      if (p !== pageNumber) updateParams({ page: p });
    },
    [pageNumber, updateParams]
  );

  const setPageSize = useCallback(
    (s: number) => {
      try {
        localStorage.setItem(storageKey, String(s));
      } catch { /* ignore */ }
      updateParams({ pageSize: s, page: 1 });
    },
    [storageKey, updateParams]
  );

  const setFilters = useCallback(
    (next: Partial<F>) => {
      const url = new URLSearchParams(searchParams);
      for (const key of filterKeys) {
        if (!Object.prototype.hasOwnProperty.call(next, key)) continue;
        const v = next[key];
        url.delete(key);
        if (Array.isArray(v)) {
          for (const item of v) {
            if (item != null && item !== "") url.append(key, String(item));
          }
        } else if (v != null && v !== "") {
          url.set(key, String(v));
        }
      }
      url.set("page", "1");
      setSearchParams(url);
    },
    [searchParams, setSearchParams, filterKeys]
  );

  return {
    response: query.data ?? null,
    loading: query.isFetching,
    initialLoading: query.isPending,
    error: query.error?.message ?? null,
    pageNumber,
    pageSize,
    filters,
    setPage,
    setPageSize,
    setFilters,
    refetch: async () => {
      await query.refetch();
    },
  };
}
