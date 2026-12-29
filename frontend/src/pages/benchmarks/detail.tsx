import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { Button, Typography } from "@equinor/eds-core-react";
import styled from "styled-components";
import {
  useBenchmarkDatasets,
  useBenchmarkPredictionPoints,
  useBenchmarkRunDetail,
} from "../../api/benchmarkClient";
import DashboardPanel from "../../components/DashboardPanel";
import PageHeader from "../../components/PageHeader";
import { ErrorText } from "../../components/Styles";
import {
  benchmarkProjectPath,
  benchmarkRunDetailPath,
} from "./benchmarks-components/benchmarkFormatting";
import BenchmarkChartsPanel from "./benchmarks-components/run-detail/BenchmarkChartsPanel";
import BenchmarkConfusionMatrixPanel from "./benchmarks-components/run-detail/BenchmarkConfusionMatrixPanel";
import {
  applyBenchmarkFilters,
  recomputeFilteredMetrics,
  type BenchmarkFilterState,
} from "./benchmarks-components/run-detail/benchmarkFilterEngine";
import {
  buildTopLevelFilterSearchParams,
  parseTopLevelFilters,
} from "./benchmarks-components/run-detail/benchmarkFilterParams";
import BenchmarkFilterPanel from "./benchmarks-components/run-detail/BenchmarkFilterPanel";
import BenchmarkGroupByPanel from "./benchmarks-components/run-detail/BenchmarkGroupByPanel";
import BenchmarkPerImageTable from "./benchmarks-components/run-detail/BenchmarkPerImageTable";
import { resolveOrderedPerImageRows } from "./benchmarks-components/run-detail/benchmarkPerImageTableLogic";
import BenchmarkPredictionScatterPanel from "./benchmarks-components/run-detail/BenchmarkPredictionScatterPanel";
import BenchmarkRunMetadataPanel from "./benchmarks-components/run-detail/BenchmarkRunMetadataPanel";
import { BenchmarkStatus } from "../datasets/DatasetStatus";
import BenchmarkRunSummaryCards from "./benchmarks-components/run-detail/BenchmarkRunSummaryCards";

const ControlsRow = styled.div<{ $hasTwoColumns: boolean }>`
  display: grid;
  grid-template-columns: ${(p) =>
    p.$hasTwoColumns ? "minmax(0, 2fr) minmax(240px, 1fr)" : "1fr"};
  gap: 1rem;
  margin-bottom: 1rem;
  align-items: stretch;

  @media (max-width: 900px) {
    grid-template-columns: 1fr;
  }
`;

export default function BenchmarkDetailPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { datasetId = "", version = "", split = "", runId = "" } = useParams();
  const [groupByChartId, setGroupByChartId] = useState<string | null>(null);

  useEffect(() => {
    setGroupByChartId(null);
  }, [datasetId, version, split, runId]);

  const datasetsQuery = useBenchmarkDatasets();
  const detailQuery = useBenchmarkRunDetail(datasetId, version, split, runId);
  const detail = detailQuery.data;
  const predictionPointsQuery = useBenchmarkPredictionPoints(
    datasetId,
    version,
    split,
    runId,
    Boolean(detail?.hasPredictions)
  );
  const projectLabel =
    datasetsQuery.data?.find((d) => d.id.toLowerCase() === datasetId.toLowerCase())
      ?.label ?? datasetId;

  const allItems = detail?.perImage?.items ?? [];
  const filters = detail?.perImage?.filters ?? [];
  const charts = detail?.perImage?.charts ?? [];
  const activeChart = charts.find((c) => c.id === groupByChartId) ?? null;
  const showFilters = Boolean(detail?.perImage && filters.length > 0);
  const showGroupBy = Boolean(detail?.perImage && charts.length > 0);

  const filterState = useMemo(
    () => parseTopLevelFilters(searchParams, filters),
    [searchParams, filters]
  );

  const handleFilterStateChange = (nextState: BenchmarkFilterState) => {
    setSearchParams(
      (current) => buildTopLevelFilterSearchParams(current, nextState),
      { replace: true }
    );
  };

  const filteredResult = useMemo(
    () => applyBenchmarkFilters(allItems, filters, filterState),
    [allItems, filters, filterState]
  );

  const matchingTableItems = useMemo(
    () => resolveOrderedPerImageRows(detail?.perImage, searchParams),
    [detail?.perImage, searchParams]
  );

  const effectiveMetrics = useMemo(() => {
    if (!detail?.metrics) return null;
    return recomputeFilteredMetrics(detail.metrics, filteredResult);
  }, [detail?.metrics, filteredResult]);

  const evalEntries = Object.entries(effectiveMetrics?.evaluations ?? {});

  const handleSelectImage = (imageId: number) => {
    navigate(
      `${benchmarkRunDetailPath(datasetId, version, split, runId)}/images/${imageId}${location.search}`
    );
  };

  const handleRefresh = () => {
    void detailQuery.refetch();
    if (detail?.hasPredictions) {
      void predictionPointsQuery.refetch();
    }
  };

  return (
    <PageHeader
      title={`Benchmark: ${runId}`}
      loading={detailQuery.isFetching}
      onRefresh={handleRefresh}
    >
      <BenchmarkStatus dataset={detail?.run?.dataset} />
      <div style={{ marginBottom: "1rem" }}>
        <Button
          variant="ghost"
          onClick={() =>
            navigate(datasetId ? `${benchmarkProjectPath(datasetId)}?${new URLSearchParams({version, split})}` : "/datasets")
          }
        >
          ← Back to {projectLabel || "Benchmarks"}
        </Button>
      </div>

      {detailQuery.error && (
        <ErrorText variant="body_short" style={{ marginBottom: "1rem" }}>
          {detailQuery.error.message}
        </ErrorText>
      )}
      {detail?.error && (
        <ErrorText variant="body_short" style={{ marginBottom: "1rem" }}>
          {detail.error}
        </ErrorText>
      )}

      {detail?.run && <BenchmarkRunMetadataPanel run={detail.run} />}

      {(showFilters || showGroupBy) && (
        <ControlsRow $hasTwoColumns={showFilters && showGroupBy}>
          {showFilters && (
            <BenchmarkFilterPanel
              filters={filters}
              allItems={allItems}
              filteredItemCount={filteredResult.items.length}
              matchingInstanceCount={filteredResult.matchingInstances.length}
              totalInstanceCount={filteredResult.totalInstances}
              state={filterState}
              onChange={handleFilterStateChange}
            />
          )}
          {showGroupBy && (
            <BenchmarkGroupByPanel
              charts={charts}
              filters={filters}
              selectedChartId={groupByChartId}
              onChange={setGroupByChartId}
            />
          )}
        </ControlsRow>
      )}

      {detail?.run && effectiveMetrics && (
        <BenchmarkRunSummaryCards metrics={effectiveMetrics} />
      )}

      {activeChart && (
        <BenchmarkChartsPanel
          chart={activeChart}
          filters={filters}
          filteredItems={filteredResult.items}
          matchingInstances={filteredResult.matchingInstances}
          filterState={filterState}
          onFilterChange={handleFilterStateChange}
        />
      )}

      {detail?.hasPredictions && (
        <BenchmarkPredictionScatterPanel
          points={predictionPointsQuery.data}
          isLoading={predictionPointsQuery.isPending}
          errorMessage={predictionPointsQuery.error?.message}
          matchingItems={matchingTableItems}
          configuration={detail.run?.configuration}
          onSelectImage={handleSelectImage}
        />
      )}

      {detail?.run && effectiveMetrics && (
        <>
          {evalEntries.map(([name, evaluation]) => (
            <BenchmarkConfusionMatrixPanel
              key={name}
              name={name}
              evaluation={evaluation}
            />
          ))}
        </>
      )}

      {detail?.perImage ? (
        <BenchmarkPerImageTable
          columns={detail.perImage.columns}
          items={filteredResult.items}
          onSelectImage={handleSelectImage}
        />
      ) : (
        detail && (
          <DashboardPanel title="Per-image results">
            <Typography variant="body_short">
              No per-image breakdown was recorded for this run.
            </Typography>
          </DashboardPanel>
        )
      )}
    </PageHeader>
  );
}
