import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "./client";
import { datasetPath, sourcePath } from "./datasetClient";
import { apiUrl } from "../utils/routing";

export interface SplitSummary {
  name: string;
  images: number;
  annotations: number;
  reviewed: number;
  inProgress: number;
}

interface VersionSummary {
  status: "draft" | "published";
  description?: string;
  parentVersion?: string;
  createdAt?: string;
  createdBy?: string;
  splits: SplitSummary[];
}

export interface MediaSource {
  name: string;
  video: boolean;
  preview?: string;
  images: number;
  existing: number;
  reviewed: number;
  inProgress: number;
  split?: string;
}

interface SourceCatalog {
  revision: string;
  sources: MediaSource[];
  missing: number;
}

export interface DraftRequest {
  version: string;
  description: string;
  parentVersion: string | null;
  includeAnnotations: boolean;
  revision: string;
  selections: Record<string, string>;
}

function versionsPath(id: string) {
  return apiUrl(`/api${datasetPath(id)}/versions`);
}

export function useVersionSummary(id: string, version: string, enabled: boolean) {
  const path = `${versionsPath(id)}/${encodeURIComponent(version)}/summary`;
  return useQuery({
    queryKey: ["sara", "datasets", path],
    queryFn: ({ signal }) => apiFetch<VersionSummary>(path, { signal }),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useSourceCatalog(id: string, parentVersion: string, enabled = true) {
  const query = parentVersion ? `?${new URLSearchParams({ parentVersion })}` : "";
  const path = `${sourcePath(id)}/catalog${query}`;
  return useQuery({
    queryKey: ["sara", "datasets", path],
    queryFn: ({ signal }) => apiFetch<SourceCatalog>(path, { signal }),
    enabled,
    refetchOnWindowFocus: false,
  });
}

export function useCreateVersion(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (request: DraftRequest) =>
      apiFetch<{ version: string }>(versionsPath(id), {
        method: "POST",
        body: JSON.stringify(request),
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["sara", "benchmarks", "datasets"] }),
  });
}
