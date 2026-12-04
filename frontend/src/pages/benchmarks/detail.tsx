import { useLocation, useNavigate, useParams } from "react-router";
import { Button, Typography } from "@equinor/eds-core-react";
import {
  useBenchmarkDatasets,
  useBenchmarkRunDetail,
} from "../../api/benchmarkClient";
import DashboardPanel from "../../components/DashboardPanel";
import PageHeader from "../../components/PageHeader";
import { ErrorText } from "../../components/Styles";
import {
  benchmarkProjectPath,
  benchmarkRunDetailPath,
} from "./benchmarks-components/benchmarkFormatting";
import BenchmarkConfusionMatrixPanel from "./benchmarks-components/run-detail/BenchmarkConfusionMatrixPanel";
import BenchmarkPerImageTable from "./benchmarks-components/run-detail/BenchmarkPerImageTable";
import BenchmarkRunMetadataPanel from "./benchmarks-components/run-detail/BenchmarkRunMetadataPanel";
import BenchmarkRunSummaryCards from "./benchmarks-components/run-detail/BenchmarkRunSummaryCards";

export default function BenchmarkDetailPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { datasetId = "", version = "", split = "", runId = "" } = useParams();

  const datasetsQuery = useBenchmarkDatasets();
  const detailQuery = useBenchmarkRunDetail(datasetId, version, split, runId);
  const detail = detailQuery.data;
  const projectLabel =
    datasetsQuery.data?.find((d) => d.id.toLowerCase() === datasetId.toLowerCase())
      ?.label ?? datasetId;

  const evalEntries = Object.entries(detail?.metrics?.evaluations ?? {});

  const handleSelectImage = (imageId: number) => {
    navigate(
      `${benchmarkRunDetailPath(datasetId, version, split, runId)}/images/${imageId}${location.search}`
    );
  };

  return (
    <PageHeader
      title={`Benchmark: ${runId}`}
      loading={detailQuery.isFetching}
      onRefresh={() => detailQuery.refetch()}
    >
      <div style={{ marginBottom: "1rem" }}>
        <Button
          variant="ghost"
          onClick={() =>
            navigate(datasetId ? benchmarkProjectPath(datasetId) : "/benchmarks")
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

      {detail?.run && detail?.metrics && (
        <>
          <BenchmarkRunSummaryCards metrics={detail.metrics} />
          <BenchmarkRunMetadataPanel run={detail.run} />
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
          items={detail.perImage.items}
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
