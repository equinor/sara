import styled from "styled-components";
import type {
  BenchmarkChartDefinition,
  BenchmarkFilterDefinition,
} from "../../../../api/benchmarkClient";
import DashboardPanel from "../../../../components/DashboardPanel";
import {
  ControlChip,
  ControlChipGroup,
  ControlFooterRow,
  ControlSectionLabel,
  ControlSummaryText,
} from "./BenchmarkControlStyles";
import { resolveGroupingLabel } from "./benchmarkFilterEngine";

const PanelBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 1rem;
`;

const GroupSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
`;

interface BenchmarkGroupByPanelProps {
  charts: BenchmarkChartDefinition[];
  filters: BenchmarkFilterDefinition[];
  selectedChartId: string | null;
  onChange: (chartId: string | null) => void;
}

export default function BenchmarkGroupByPanel({
  charts,
  filters,
  selectedChartId,
  onChange,
}: BenchmarkGroupByPanelProps) {
  if (charts.length === 0) return null;

  const activeChart = charts.find((chart) => chart.id === selectedChartId) ?? null;
  const activeLabel = activeChart
    ? resolveGroupingLabel(activeChart, filters)
    : null;
  const title = activeChart ? "Group by (active)" : "Group by";

  return (
    <DashboardPanel title={title}>
      <PanelBody>
        <GroupSection>
          <ControlSectionLabel variant="body_short">
            Dimension
          </ControlSectionLabel>
          <ControlChipGroup>
            <ControlChip
              type="button"
              $active={selectedChartId === null}
              aria-pressed={selectedChartId === null}
              onClick={() => onChange(null)}
            >
              None
            </ControlChip>
            {charts.map((chart) => {
              const isSelected = chart.id === selectedChartId;
              return (
                <ControlChip
                  key={chart.id}
                  type="button"
                  $active={isSelected}
                  aria-pressed={isSelected}
                  onClick={() => onChange(isSelected ? null : chart.id)}
                >
                  {resolveGroupingLabel(chart, filters)}
                </ControlChip>
              );
            })}
          </ControlChipGroup>
        </GroupSection>

        <ControlFooterRow>
          <ControlSummaryText variant="meta">
            {activeLabel
              ? `Plotting metrics grouped by ${activeLabel}.`
              : "Choose a dimension to plot grouped metrics."}
          </ControlSummaryText>
        </ControlFooterRow>
      </PanelBody>
    </DashboardPanel>
  );
}
