import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, fetchAuthenticatedBlob } from "./client";
import type { BenchmarkCocoAnnotation } from "./benchmarkClient";
import { apiUrl } from "../utils/routing";

interface DatasetVersion {
  status: "draft" | "published";
  splits: string[];
  split: string;
  revision: string;
  reviewedImages: number;
  totalImages: number;
}

export interface DatasetImage {
  id: number | null;
  fileName: string;
  width?: number;
  height?: number;
  videoId?: number | null;
  videoName?: string | null;
  frameIndex?: number | null;
  annotationCount: number;
  labelStatus?: "reviewed" | "in_progress" | "unlabelled";
}

export function supportsLabelling(format: string) {
  return format === "coco" || format === "kwcoco";
}

export function datasetPath(datasetId: string) {
  return `/datasets/${encodeURIComponent(datasetId)}`;
}

export function labellingPath(datasetId: string, params?: Record<string, string>) {
  const query = params ? `?${new URLSearchParams(params)}` : "";
  return `${datasetPath(datasetId)}/labelling${query}`;
}

export function useDatasetVersion(datasetId: string, version: string, split: string | null) {
  const path = apiUrl(
    `/api/datasets/${encodeURIComponent(datasetId)}/versions/${encodeURIComponent(version)}`,
  );
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["sara", "datasets", path, split],
    initialData: () => {
      const initial = client.getQueryData<DatasetVersion>(["sara", "datasets", path, null]);
      return initial?.split === split ? initial : undefined;
    },
    queryFn: ({ signal }) =>
      apiFetch<DatasetVersion>(split ? `${path}?${new URLSearchParams({ split })}` : path, {
        signal,
      }),
    enabled: Boolean(version),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
  const splitPath = query.data ? `${path}/splits/${encodeURIComponent(query.data.split)}` : "";
  return { ...query, splitPath };
}

export function useSplitImages(path: string, revision: string) {
  return useQuery({
    queryKey: ["sara", "datasets", path, "images", revision],
    queryFn: ({ signal }) => apiFetch<DatasetImage[]>(`${path}/images`, { signal }),
    staleTime: Infinity,
    gcTime: 30_000,
  });
}

interface SourcePage {
  names: string[];
  continuationToken?: string;
}

export function sourcePath(datasetId: string) {
  return apiUrl(`/api/datasets/${encodeURIComponent(datasetId)}/sources`);
}

export function useSources(path: string, folder: string, cursor: string) {
  return useQuery({
    queryKey: ["sara", "datasets", path, folder, cursor],
    queryFn: ({ signal }) =>
      apiFetch<SourcePage>(`${path}?${new URLSearchParams({ folder, cursor })}`, { signal }),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useVideoPreview(path: string, fileName: string) {
  return useQuery({
    queryKey: ["sara", "datasets", path, "video", fileName],
    queryFn: ({ signal }) =>
      apiFetch<{ url: string }>(`${path}/video?${new URLSearchParams({ fileName })}`, { signal }),
    staleTime: 45 * 60_000,
    gcTime: 0,
  });
}

export function useAnnotations(path: string, revision: string, image?: DatasetImage) {
  const videoId = image?.videoId;
  const query = videoId == null ? "" : `?videoId=${videoId}`;
  return useQuery({
    queryKey: ["sara", "datasets", path, "annotations", revision, videoId],
    queryFn: ({ signal }) =>
      apiFetch<Record<number, BenchmarkCocoAnnotation[]>>(`${path}/annotations${query}`, {
        signal,
      }),
    enabled: image?.id != null,
    staleTime: Infinity,
    gcTime: 30_000,
  });
}

export function imageOptions(path: string, fileName: string) {
  return queryOptions({
    queryKey: ["sara", "datasets", path, "media", fileName],
    queryFn: async ({ signal }) => {
      const blob = await fetchAuthenticatedBlob(
        `${path}/image?${new URLSearchParams({ fileName })}`,
        signal,
      );
      signal.throwIfAborted();
      return createImageBitmap(blob);
    },
    staleTime: 30_000,
    gcTime: 0,
    retry: false,
  });
}
