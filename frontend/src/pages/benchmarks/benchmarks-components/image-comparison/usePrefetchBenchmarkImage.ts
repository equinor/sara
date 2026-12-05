import { useEffect } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  benchmarkImageBlobQueryOptions,
  benchmarkImageComparisonQueryOptions,
  benchmarkReferenceImageBlobQueryOptions,
} from "../../../../api/benchmarkClient";

function prefetchBenchmarkImageEntry(
  queryClient: QueryClient,
  datasetId: string,
  version: string,
  split: string,
  runId: string,
  targetImageId: number,
  isCancelled: () => boolean
) {
  void queryClient.prefetchQuery(
    benchmarkImageBlobQueryOptions(datasetId, version, split, runId, targetImageId)
  );
  void queryClient
    .fetchQuery(
      benchmarkImageComparisonQueryOptions(
        datasetId,
        version,
        split,
        runId,
        targetImageId
      )
    )
    .then((comparison) => {
      if (isCancelled() || !comparison?.reference) return;
      return queryClient.prefetchQuery(
        benchmarkReferenceImageBlobQueryOptions(
          datasetId,
          version,
          split,
          runId,
          targetImageId
        )
      );
    })
    .catch(() => {});
}

export function usePrefetchBenchmarkImages(
  datasetId: string,
  version: string,
  split: string,
  runId: string,
  imageIds: ReadonlyArray<number | null>,
  enabled: boolean
) {
  const queryClient = useQueryClient();
  const targetIdsKey = imageIds
    .filter((id): id is number => id !== null)
    .join(",");

  useEffect(() => {
    if (!enabled || !datasetId || !version || !split || !runId || !targetIdsKey) {
      return;
    }

    let cancelled = false;
    const uniqueTargetIds = Array.from(
      new Set(targetIdsKey.split(",").map(Number))
    );

    for (const targetImageId of uniqueTargetIds) {
      prefetchBenchmarkImageEntry(
        queryClient,
        datasetId,
        version,
        split,
        runId,
        targetImageId,
        () => cancelled
      );
    }

    return () => {
      cancelled = true;
    };
  }, [queryClient, datasetId, version, split, runId, targetIdsKey, enabled]);
}
