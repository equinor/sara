import { Chip, Table, Typography } from "@equinor/eds-core-react";
import type { InspectionResult } from "../../../api/client";
import { TableScroller } from "../../../components/Styles";
import { formatAnalysisType } from "../../../utils/formatAnalysisType";

interface InspectionRecordResultsProps {
  results: InspectionResult[] | undefined;
}

export enum DetectionState {
  Detection = "Detection",
  NoDetection = "No detection",
  Unknown = "Unknown",
}

const DETECTION_VARIANT: Record<DetectionState, "default" | "active" | "error"> = {
  [DetectionState.Detection]: "error",
  [DetectionState.NoDetection]: "active",
  [DetectionState.Unknown]: "default",
};

function DetectionChip({ detection }: { detection: boolean | null | undefined }) {
  const state =
    detection == null ? DetectionState.Unknown : detection ? DetectionState.Detection : DetectionState.NoDetection;
  return <Chip variant={DETECTION_VARIANT[state]}>{state}</Chip>;
}

function formatValue(result: InspectionResult): string {
  if (result.value == null) return "–";
  const value =
    result.decimalPlaces == null ? result.value.toString() : result.value.toFixed(result.decimalPlaces);
  return result.unit ? `${value} ${result.unit}` : value;
}

export default function InspectionRecordResults({ results }: InspectionRecordResultsProps) {
  const rows = results ?? [];
  return (
    <>
      <Typography variant="h5" style={{ marginBottom: "0.5rem" }}>
        Results
      </Typography>
      <TableScroller>
        <Table>
          <Table.Head>
            <Table.Row>
              <Table.Cell>Type</Table.Cell>
              <Table.Cell>Source</Table.Cell>
              <Table.Cell>Detection</Table.Cell>
              <Table.Cell>Value</Table.Cell>
              <Table.Cell>Confidence</Table.Cell>
              <Table.Cell>Warning</Table.Cell>
              <Table.Cell>Created</Table.Cell>
            </Table.Row>
          </Table.Head>
          <Table.Body>
            {rows.length === 0 ? (
              <Table.Row>
                <Table.Cell colSpan={7}>No results.</Table.Cell>
              </Table.Row>
            ) : (
              rows.map((r) => (
                <Table.Row key={r.id}>
                  <Table.Cell>{formatAnalysisType(r.analysisType)}</Table.Cell>
                  <Table.Cell>{r.source}</Table.Cell>
                  <Table.Cell>
                    <DetectionChip detection={r.detection} />
                  </Table.Cell>
                  <Table.Cell>{formatValue(r)}</Table.Cell>
                  <Table.Cell>{r.confidence == null ? "–" : `${Math.round(r.confidence * 100)}%`}</Table.Cell>
                  <Table.Cell>{r.warning ?? "–"}</Table.Cell>
                  <Table.Cell>{new Date(r.createdAt).toLocaleString()}</Table.Cell>
                </Table.Row>
              ))
            )}
          </Table.Body>
        </Table>
      </TableScroller>
    </>
  );
}
