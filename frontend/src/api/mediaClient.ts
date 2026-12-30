import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, type PagedResponse } from "./client";
import { datasetPath, type DatasetImage } from "./datasetClient";
import { pagedListsKey } from "./queries";
import { usePagedList } from "../utils/usePagedList";
import { apiUrl } from "../utils/routing";

export const stages = ["Unlabelled", "Ongoing", "Review", "Labelled"] as const;
export type Stage = (typeof stages)[number];
export interface MediaEntry {
  split: string;
  name: string;
  fileName: string;
  type: "Video" | "Image";
  stage: Stage;
  source: string;
  imageId: number;
  previewId: number;
  resumeId: number;
  frameCount: number;
  completed: number;
  negatives: number;
  remaining: number;
  annotationCount: number;
  fps?: number;
  duration?: number;
  width: number;
  height: number;
  classes: string[];
  workflow?: { updatedAt: string; updatedBy: string; submittedBy?: string; reviewedBy?: string };
}

export interface MediaSummary {
  status: "draft" | "published";
  splits: string[];
  images: number;
  videos: number;
  frames: number;
  annotations: number;
  completed: number;
  approved: number;
  negatives: number;
  stages: Partial<Record<Stage, number>>;
  classes: string[];
  resolutions: string[];
}

export interface MediaDetail {
  status: MediaSummary["status"];
  current: MediaEntry;
  frames: (DatasetImage & {
    id: number;
    split: string;
    revision: string;
    complete: boolean;
    negative: boolean;
  })[];
  offset: number;
  total: number;
}

interface MediaPage extends PagedResponse<MediaEntry> {
  next: { split: string; resumeId: number } | null;
}

export const filterKeys = [
  "split",
  "stage",
  "source",
  "type",
  "search",
  "contents",
  "category",
  "resolution",
  "minFrames",
  "maxFrames",
  "minProgress",
  "maxProgress",
  "minAnnotations",
  "maxAnnotations",
  "sortBy",
  "order",
] as const;
export type MediaFilters = Partial<Record<(typeof filterKeys)[number], string>>;
export const mediaPath = (dataset: string, version: string) =>
  apiUrl(`/api${datasetPath(dataset)}/versions/${encodeURIComponent(version)}`);
export const splitPath = (path: string, split: string) =>
  `${path}/splits/${encodeURIComponent(split)}`;
const resource = (path: string) => `dataset-media:${path}` as const;
const mediaKey = (path: string) => ["sara", "datasets", path, "media"];

export function useMediaSummary(path: string) {
  return useQuery({
    queryKey: [...mediaKey(path), "summary"],
    queryFn: ({ signal }) => apiFetch<MediaSummary>(`${path}/media/summary`, { signal }),
    staleTime: 30_000,
  });
}

export function useMediaList(path: string) {
  return usePagedList<MediaEntry, MediaFilters, MediaPage>(
    resource(path),
    "labelling.pageSize",
    filterKeys,
    async (pageNumber, pageSize, filters, signal) => {
      const params = new URLSearchParams({
        pageNumber: String(pageNumber),
        pageSize: String(pageSize),
      });
      for (const key of filterKeys) if (filters[key]) params.set(key, filters[key]);
      return apiFetch<MediaPage>(`${path}/media?${params}`, { signal });
    },
  );
}

export function useMediaDetail(path: string, params: URLSearchParams) {
  const split = params.get("mediaSplit") ?? params.get("split") ?? "";
  const item = params.get("item") ?? params.get("image");
  const query = new URLSearchParams();
  for (const key of filterKeys) if (params.has(key)) query.set(key, params.get(key)!);
  const url = `${splitPath(path, split)}/media/${encodeURIComponent(item ?? "")}?${query}`;
  return useQuery({
    queryKey: [...mediaKey(path), url],
    queryFn: ({ signal }) => apiFetch<MediaDetail>(url, { signal }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    gcTime: 60_000,
  });
}

export function useRefreshMedia(path: string) {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: [...pagedListsKey, resource(path)] }),
      client.invalidateQueries({ queryKey: ["sara", "datasets"] }),
    ]);
}

export function useLabellingAction(path: string) {
  const refresh = useRefreshMedia(path);
  return useMutation({
    mutationFn: ({
      split,
      ...change
    }: {
      split: string;
      imageId: number;
      revision: string;
      action: string;
    }) =>
      apiFetch<void>(`${splitPath(path, split)}/labelling`, {
        method: "POST",
        body: JSON.stringify(change),
      }),
    onSuccess: refresh,
  });
}
