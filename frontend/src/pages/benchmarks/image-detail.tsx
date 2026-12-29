import { useMemo } from "react";
import { Button } from "@equinor/eds-core-react";
import { labellingPath, supportsLabelling } from "../../api/datasetClient";
import { BenchmarkStatus } from "../datasets/DatasetStatus";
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
import BenchmarkImageHeaderBar, {
  type ImageSequencingMode,
} from "./benchmarks-components/image-comparison/BenchmarkImageHeaderBar";
import {
  useBenchmarkImageObjectUrl,
  useBenchmarkReferenceImageObjectUrl,
} from "./benchmarks-components/image-comparison/useBenchmarkImageObjectUrl";
import { usePrefetchBenchmarkImages } from "./benchmarks-components/image-comparison/usePrefetchBenchmarkImage";
import {
  buildPerImageSearchParams,
  parsePageSize,
} from "./benchmarks-components/run-detail/benchmarkPerImageParams";
import {
  getRowVideoName,
  resolveOrderedPerImageRows,
  resolveVideoSequenceRows,
} from "./benchmarks-components/run-detail/benchmarkPerImageTableLogic";

const SEQUENCE_MODE_PARAM = "seq";
const VIDEO_SEQUENCE_MODE = "video";
const RETURN_IMAGE_PARAM = "from";

function formatSearchString(params: URLSearchParams): string {
  const serialized = params.toString();
  return serialized ? `?${serialized}` : "";
}

function parsePositiveInt(raw: string | null): number | null {
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function buildVideoSequenceParams(
  current: URLSearchParams,
  returnImageId: number
): URLSearchParams {
  const next = new URLSearchParams(current);
  next.set(SEQUENCE_MODE_PARAM, VIDEO_SEQUENCE_MODE);
  next.set(RETURN_IMAGE_PARAM, String(returnImageId));
  return next;
}

function stripVideoSequenceParams(current: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(current);
  next.delete(SEQUENCE_MODE_PARAM);
  next.delete(RETURN_IMAGE_PARAM);
  return next;
}

function resolveReturnImageId(
  returnFromParam: number | null,
  currentImageId: number | null,
  filteredImageIds: number[]
): number | null {
  if (returnFromParam !== null) {
    if (
      filteredImageIds.length === 0 ||
      filteredImageIds.includes(returnFromParam)
    ) {
      return returnFromParam;
    }
  }
  if (currentImageId !== null && filteredImageIds.includes(currentImageId)) {
    return currentImageId;
  }
  if (filteredImageIds.length > 0) {
    return filteredImageIds[0];
  }
  return returnFromParam ?? currentImageId;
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
  const imageId = parsePositiveInt(imageIdParam);

  const sequencingMode: ImageSequencingMode =
    searchParams.get(SEQUENCE_MODE_PARAM) === VIDEO_SEQUENCE_MODE
      ? "video"
      : "filtered";
  const returnImageId = parsePositiveInt(searchParams.get(RETURN_IMAGE_PARAM));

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

  const perImage = runDetailQuery.data?.perImage;
  const currentVideoName = useMemo(() => {
    const row =
      imageId !== null
        ? perImage?.items.find((item) => item.image_id === imageId)
        : undefined;
    return (row ? getRowVideoName(row) : null) ?? comparison?.videoName ?? null;
  }, [perImage?.items, imageId, comparison?.videoName]);

  const filteredImageIds = useMemo(
    () =>
      resolveOrderedPerImageRows(perImage, searchParams).map(
        (item) => item.image_id
      ),
    [perImage, searchParams]
  );

  const videoImageIds = useMemo(
    () =>
      resolveVideoSequenceRows(perImage, currentVideoName).map(
        (item) => item.image_id
      ),
    [perImage, currentVideoName]
  );

  const activeImageIds =
    sequencingMode === "video" ? videoImageIds : filteredImageIds;
  const currentIndex = imageId === null ? -1 : activeImageIds.indexOf(imageId);
  const prevIndex = currentIndex > 0 ? currentIndex - 1 : -1;
  const nextIndex =
    currentIndex >= 0 && currentIndex < activeImageIds.length - 1
      ? currentIndex + 1
      : -1;
  const prevImageId = prevIndex >= 0 ? activeImageIds[prevIndex] : null;
  const nextImageId = nextIndex >= 0 ? activeImageIds[nextIndex] : null;
  const positionLabel =
    currentIndex >= 0
      ? `${currentIndex + 1} / ${activeImageIds.length}`
      : null;
  const canEnterVideoSequencing = videoImageIds.length > 1;

  usePrefetchBenchmarkImages(
    datasetId,
    version,
    split,
    runId,
    sequencingMode === "video" ? [nextImageId, prevImageId] : [nextImageId],
    Boolean(
      comparison &&
        mainImage.isLoaded &&
        (!hasReference || referenceImage.isLoaded)
    )
  );

  const runPath = benchmarkRunDetailPath(datasetId, version, split, runId);
  const pageSize = parsePageSize(searchParams.get("pageSize"));

  const buildFilteredQueryString = (
    baseParams: URLSearchParams,
    targetIndex: number
  ) => {
    if (targetIndex < 0) return formatSearchString(baseParams);
    const targetPage = Math.floor(targetIndex / pageSize) + 1;
    const updatedParams = buildPerImageSearchParams(baseParams, {
      page: targetPage,
    });
    return formatSearchString(updatedParams);
  };

  const handleBackToRun = () => {
    const baseParams = stripVideoSequenceParams(searchParams);
    const anchorImageId =
      sequencingMode === "video"
        ? resolveReturnImageId(returnImageId, imageId, filteredImageIds)
        : imageId;
    const anchorIndex =
      anchorImageId !== null ? filteredImageIds.indexOf(anchorImageId) : -1;
    navigate(`${runPath}${buildFilteredQueryString(baseParams, anchorIndex)}`);
  };

  const handleStepToImage = (targetImageId: number | null, targetIndex: number) => {
    if (targetImageId === null) return;
    const queryString =
      sequencingMode === "video"
        ? formatSearchString(searchParams)
        : buildFilteredQueryString(searchParams, targetIndex);
    navigate(`${runPath}/images/${targetImageId}${queryString}`);
  };

  const handleToggleSequencingMode = () => {
    if (sequencingMode === "filtered") {
      if (!canEnterVideoSequencing || imageId === null) return;
      const nextParams = buildVideoSequenceParams(searchParams, imageId);
      navigate(`${runPath}/images/${imageId}${formatSearchString(nextParams)}`);
      return;
    }

    const baseParams = stripVideoSequenceParams(searchParams);
    const targetImageId = resolveReturnImageId(
      returnImageId,
      imageId,
      filteredImageIds
    );
    if (targetImageId === null) {
      navigate(`${runPath}${formatSearchString(baseParams)}`);
      return;
    }

    const targetIndex = filteredImageIds.indexOf(targetImageId);
    navigate(
      `${runPath}/images/${targetImageId}${buildFilteredQueryString(baseParams, targetIndex)}`
    );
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
      <BenchmarkStatus dataset={runDetailQuery.data?.run?.dataset} />
      {comparison && supportsLabelling(comparison.format) && (
        <Button variant="ghost" onClick={() => navigate(labellingPath(datasetId, {version, split, image: imageIdParam}))}>
          Open in labelling
        </Button>
      )}
      <BenchmarkImageHeaderBar
        runId={runId}
        columns={comparison?.summaryColumns ?? []}
        summary={comparison?.summary}
        videoName={comparison?.videoName}
        frameIndex={comparison?.frameIndex}
        positionLabel={positionLabel}
        sequencingMode={sequencingMode}
        canEnterVideoSequencing={canEnterVideoSequencing}
        hasPrev={prevImageId !== null}
        hasNext={nextImageId !== null}
        onBack={handleBackToRun}
        onPrev={() => handleStepToImage(prevImageId, prevIndex)}
        onNext={() => handleStepToImage(nextImageId, nextIndex)}
        onToggleSequencingMode={handleToggleSequencingMode}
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
