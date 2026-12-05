import { useMemo } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import {
  useBenchmarkImageComparison,
  useBenchmarkRunDetail,
} from "../../api/benchmarkClient";
import PageHeader from "../../components/PageHeader";
import { ErrorText } from "../../components/Styles";
import { benchmarkRunDetailPath } from "./benchmarks-components/benchmarkFormatting";
import BenchmarkAnnotationsTable from "./benchmarks-components/image-comparison/BenchmarkAnnotationsTable";
import BenchmarkComparisonViewer from "./benchmarks-components/image-comparison/BenchmarkComparisonViewer";
import BenchmarkImageHeaderBar from "./benchmarks-components/image-comparison/BenchmarkImageHeaderBar";
import {
  useBenchmarkImageObjectUrl,
  useBenchmarkReferenceImageObjectUrl,
} from "./benchmarks-components/image-comparison/useBenchmarkImageObjectUrl";
import { usePrefetchBenchmarkImage } from "./benchmarks-components/image-comparison/usePrefetchBenchmarkImage";
import {
  buildPerImageSearchParams,
  parsePageSize,
} from "./benchmarks-components/run-detail/benchmarkPerImageParams";
import { resolveOrderedPerImageRows } from "./benchmarks-components/run-detail/benchmarkPerImageTableLogic";

function formatSearchString(params: URLSearchParams): string {
  const serialized = params.toString();
  return serialized ? `?${serialized}` : "";
}

export default function BenchmarkImageDetailPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    datasetId = "",
    version = "",
    split = "",
    runId = "",
    imageId: imageIdParam = "",
  } = useParams();
  const parsedId = Number(imageIdParam);
  const imageId = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;

  const runDetailQuery = useBenchmarkRunDetail(datasetId, version, split, runId);
  const comparisonQuery = useBenchmarkImageComparison(
    datasetId,
    version,
    split,
    runId,
    imageId
  );
  const comparison = comparisonQuery.data;
  const hasReference = Boolean(comparison?.reference);

  const mainImage = useBenchmarkImageObjectUrl(
    datasetId,
    version,
    split,
    runId,
    imageId
  );
  const referenceImage = useBenchmarkReferenceImageObjectUrl(
    datasetId,
    version,
    split,
    runId,
    imageId,
    hasReference
  );

  const orderedImageIds = useMemo(
    () =>
      resolveOrderedPerImageRows(runDetailQuery.data?.perImage, searchParams).map(
        (item) => item.image_id
      ),
    [runDetailQuery.data?.perImage, searchParams]
  );
  const currentIndex = imageId === null ? -1 : orderedImageIds.indexOf(imageId);
  const prevIndex = currentIndex > 0 ? currentIndex - 1 : -1;
  const nextIndex =
    currentIndex >= 0 && currentIndex < orderedImageIds.length - 1
      ? currentIndex + 1
      : -1;
  const prevImageId = prevIndex >= 0 ? orderedImageIds[prevIndex] : null;
  const nextImageId = nextIndex >= 0 ? orderedImageIds[nextIndex] : null;
  const positionLabel =
    currentIndex >= 0
      ? `${currentIndex + 1} / ${orderedImageIds.length}`
      : null;

  usePrefetchBenchmarkImage(
    datasetId,
    version,
    split,
    runId,
    nextImageId,
    Boolean(
      comparison &&
        mainImage.isLoaded &&
        (!hasReference || referenceImage.isLoaded)
    )
  );

  const runPath = benchmarkRunDetailPath(datasetId, version, split, runId);
  const pageSize = parsePageSize(searchParams.get("pageSize"));

  const buildTargetQueryString = (targetIndex: number) => {
    if (targetIndex < 0) return formatSearchString(searchParams);
    const targetPage = Math.floor(targetIndex / pageSize) + 1;
    const updatedParams = buildPerImageSearchParams(searchParams, {
      page: targetPage,
    });
    return formatSearchString(updatedParams);
  };

  const handleRefresh = () => {
    void comparisonQuery.refetch();
    void mainImage.refetch();
    if (hasReference) {
      void referenceImage.refetch();
    }
  };

  const isLoading =
    comparisonQuery.isFetching ||
    mainImage.isFetching ||
    (hasReference && referenceImage.isFetching);

  return (
    <PageHeader
      title={
        comparison
          ? `${comparison.fileName} (#${comparison.imageId})`
          : `Image #${imageIdParam}`
      }
      loading={isLoading}
      onRefresh={handleRefresh}
    >
      <BenchmarkImageHeaderBar
        runId={runId}
        columns={comparison?.summaryColumns ?? []}
        summary={comparison?.summary}
        videoName={comparison?.videoName}
        frameIndex={comparison?.frameIndex}
        positionLabel={positionLabel}
        hasPrev={prevImageId !== null}
        hasNext={nextImageId !== null}
        onBack={() =>
          navigate(`${runPath}${buildTargetQueryString(currentIndex)}`)
        }
        onPrev={() =>
          prevImageId !== null &&
          navigate(
            `${runPath}/images/${prevImageId}${buildTargetQueryString(prevIndex)}`
          )
        }
        onNext={() =>
          nextImageId !== null &&
          navigate(
            `${runPath}/images/${nextImageId}${buildTargetQueryString(nextIndex)}`
          )
        }
      />

      {(comparisonQuery.error ||
        mainImage.imageError ||
        referenceImage.imageError) && (
        <ErrorText variant="body_short" style={{ marginBottom: "1rem" }}>
          {comparisonQuery.error?.message ??
            mainImage.imageError ??
            referenceImage.imageError}
        </ErrorText>
      )}

      <BenchmarkComparisonViewer
        comparison={comparison}
        imageUrl={mainImage.imageUrl}
        referenceImageUrl={referenceImage.imageUrl}
      />

      {comparison && (
        <BenchmarkAnnotationsTable
          groundTruth={comparison.groundTruth}
          predictions={comparison.predictions}
        />
      )}
    </PageHeader>
  );
}
