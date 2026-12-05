import { Button, Typography } from "@equinor/eds-core-react";
import styled from "styled-components";
import type {
  BenchmarkImageResult,
  BenchmarkPerImageColumn,
} from "../../../../api/benchmarkClient";
import StatusChip from "../../../../components/StatusChip";
import { formatMetricValue } from "../benchmarkFormatting";

const HeaderContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-bottom: 1rem;
`;

const HeaderBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
`;

const HeaderGroup = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
`;

export type ImageSequencingMode = "filtered" | "video";

interface BenchmarkImageHeaderBarProps {
  runId: string;
  columns: BenchmarkPerImageColumn[];
  summary?: BenchmarkImageResult | null;
  videoName?: string | null;
  frameIndex?: number | null;
  positionLabel?: string | null;
  sequencingMode: ImageSequencingMode;
  canEnterVideoSequencing: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  onBack: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleSequencingMode: () => void;
}

export default function BenchmarkImageHeaderBar({
  runId,
  columns,
  summary,
  videoName,
  frameIndex,
  positionLabel,
  sequencingMode,
  canEnterVideoSequencing,
  hasPrev,
  hasNext,
  onBack,
  onPrev,
  onNext,
  onToggleSequencingMode,
}: BenchmarkImageHeaderBarProps) {
  const videoParts = [
    ...(videoName ? [`Video: ${videoName}`] : []),
    ...(frameIndex !== null && frameIndex !== undefined ? [`Frame ${frameIndex}`] : []),
  ];
  const summaryText = [
    ...videoParts,
    ...(summary
      ? [
          ...columns.map(
            (col) => `${col.label}: ${formatMetricValue(summary.values[col.key], col.format)}`
          ),
          ...(summary.false_positive ? ["FP"] : []),
        ]
      : []),
  ].join(" · ");

  return (
    <HeaderContainer>
      <HeaderBar>
        <HeaderGroup>
          <Button variant="ghost" onClick={onBack}>
            ← Back to {runId}
          </Button>
          {summary && (
            <StatusChip status={summary.passed ? "Succeeded" : "Failed"} />
          )}
        </HeaderGroup>

        <HeaderGroup>
          {sequencingMode === "video" ? (
            <Button variant="contained" onClick={onToggleSequencingMode}>
              Back to filtered sequencing
            </Button>
          ) : (
            canEnterVideoSequencing && (
              <Button variant="outlined" onClick={onToggleSequencingMode}>
                Go to video sequencing
              </Button>
            )
          )}
          {positionLabel && (
            <Typography variant="meta">{positionLabel}</Typography>
          )}
          <Button variant="outlined" disabled={!hasPrev} onClick={onPrev}>
            ← Previous
          </Button>
          <Button variant="outlined" disabled={!hasNext} onClick={onNext}>
            Next →
          </Button>
        </HeaderGroup>
      </HeaderBar>

      {summaryText && <Typography variant="body_short">{summaryText}</Typography>}
    </HeaderContainer>
  );
}
