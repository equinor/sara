import { useLayoutEffect, useState } from "react";
import {
  useBenchmarkImageBlob,
  useBenchmarkReferenceImageBlob,
} from "../../../../api/benchmarkClient";

function useBlobObjectUrl(blob: Blob | undefined): string | null {
  const [entry, setEntry] = useState<{ blob: Blob; url: string } | null>(null);

  useLayoutEffect(() => {
    if (!blob) {
      setEntry(null);
      return;
    }

    const url = URL.createObjectURL(blob);
    setEntry({ blob, url });
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [blob]);

  return entry && entry.blob === blob ? entry.url : null;
}

function getQueryErrorMessage(error: Error | null): string | null {
  if (!error) return null;
  return error instanceof Error ? error.message : "Failed to load image";
}

export function useBenchmarkImageObjectUrl(
  datasetId: string,
  version: string,
  split: string,
  runId: string,
  imageId: number | null
) {
  const query = useBenchmarkImageBlob(datasetId, version, split, runId, imageId);
  const imageUrl = useBlobObjectUrl(query.data);

  return {
    imageUrl,
    imageError: getQueryErrorMessage(query.error),
    isLoaded: Boolean(query.data),
    isFetching: query.isFetching,
    refetch: query.refetch,
  };
}

export function useBenchmarkReferenceImageObjectUrl(
  datasetId: string,
  version: string,
  split: string,
  runId: string,
  imageId: number | null,
  enabled: boolean
) {
  const query = useBenchmarkReferenceImageBlob(
    datasetId,
    version,
    split,
    runId,
    imageId,
    enabled
  );
  const imageUrl = useBlobObjectUrl(query.data);

  return {
    imageUrl,
    imageError: getQueryErrorMessage(query.error),
    isLoaded: Boolean(query.data),
    isFetching: query.isFetching,
    refetch: query.refetch,
  };
}
