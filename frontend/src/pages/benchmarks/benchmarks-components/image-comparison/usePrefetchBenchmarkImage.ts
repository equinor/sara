import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  benchmarkImageBlobQueryOptions,
  benchmarkImageComparisonQueryOptions,
  benchmarkReferenceImageBlobQueryOptions,
} from "../../../../api/benchmarkClient";

export function usePrefetchBenchmarkImage(
  datasetId: string,
  version: string,
  split: string,
  runId: string,
  nextImageId: number | null,
  enabled: boolean
) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (
      !enabled ||
      !datasetId ||
      !version ||
      !split ||
      !runId ||
      nextImageId === null
    ) {
      return;
    }

    let cancelled = false;
    const comparisonOptions = benchmarkImageComparisonQueryOptions(
      datasetId,
      version,
      split,
      runId,
      nextImageId
    );
    const imageOptions = benchmarkImageBlobQueryOptions(
      datasetId,
      version,
      split,
      runId,
      nextImageId
    );

    void queryClient.prefetchQuery(imageOptions);
    void queryClient
      .fetchQuery(comparisonOptions)
      .then((comparison) => {
        if (cancelled || !comparison?.reference) return;
        return queryClient.prefetchQuery(
          benchmarkReferenceImageBlobQueryOptions(
            datasetId,
            version,
            split,
            runId,
            nextImageId
          )
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [queryClient, datasetId, version, split, runId, nextImageId, enabled]);
}
