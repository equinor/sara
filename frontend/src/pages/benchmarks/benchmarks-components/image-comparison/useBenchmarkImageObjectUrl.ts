import { useBlobObjectUrl } from "../../../../components/useBlobObjectUrl";
import {
  useBenchmarkImageBlob,
  useBenchmarkReferenceImageBlob,
} from "../../../../api/benchmarkClient";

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
