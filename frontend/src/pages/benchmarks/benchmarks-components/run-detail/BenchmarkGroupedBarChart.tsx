import { useState } from "react";
import { Typography } from "@equinor/eds-core-react";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import SegmentedToggle from "../../../../components/SegmentedToggle";
import { formatPercent } from "../benchmarkFormatting";
import type {
  GroupedBarDataset,
  GroupedBarDatum,
  GroupedBarMetricKey,
} from "./benchmarkFilterEngine";

const COVERED_COLOR = "#007079";
const WARNING_COLOR = "#ad6200";
const MISSED_COLOR = "#eb0000";

const ChartCard = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
`;

const HeaderRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
`;

const Legend = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.9rem;
  font-size: 0.8rem;
  color: ${tokens.colors.text.static_icons__tertiary.hex};
`;

const LegendItem = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
`;

const LegendSwatch = styled.span<{ $color: string }>`
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
  background: ${(p) => p.$color};
`;

const BarsContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
`;

const BarRow = styled.button<{ $selected: boolean; $interactive: boolean }>`
  display: grid;
  grid-template-columns: minmax(140px, 240px) 1fr 145px;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  padding: 0.35rem 0.5rem;
  border-radius: 6px;
  border: 1px solid
    ${(p) =>
      p.$selected
        ? tokens.colors.interactive.primary__resting.hex
        : "transparent"};
  background: ${(p) =>
    p.$selected
      ? tokens.colors.interactive.primary__selected_highlight.hex
      : "transparent"};
  text-align: left;
  cursor: ${(p) => (p.$interactive ? "pointer" : "default")};

  &:hover {
    background: ${(p) =>
      p.$interactive ? tokens.colors.ui.background__light.hex : "transparent"};
  }
`;

const GroupLabel = styled.span`
  font-size: 0.85rem;
  color: ${tokens.colors.text.static_icons__default.hex};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const BarTrack = styled.div`
  display: flex;
  width: 100%;
  height: 18px;
  border-radius: 4px;
  background: ${tokens.colors.ui.background__light.hex};
  overflow: hidden;
`;

const BarSegment = styled.div<{ $percent: number; $color: string }>`
  height: 100%;
  width: ${(p) => `${Math.max(0, Math.min(100, p.$percent))}%`};
  background: ${(p) => p.$color};
  transition: width 160ms ease;
`;

const MetricReadout = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  font-size: 0.82rem;
  line-height: 1.25;
  color: ${tokens.colors.text.static_icons__default.hex};
`;

const SubCount = styled.span`
  font-size: 0.72rem;
  color: ${tokens.colors.text.static_icons__tertiary.hex};
`;

const Hint = styled(Typography)`
  color: ${tokens.colors.text.static_icons__tertiary.hex};
`;

const INSTANCE_METRIC_OPTIONS: { value: GroupedBarMetricKey; label: string }[] = [
  { value: "person_recall", label: "Person Recall" },
  { value: "mean_coverage", label: "Avg Coverage" },
  { value: "covered_missed", label: "Covered / Missed" },
];

const IMAGE_METRIC_OPTIONS: { value: GroupedBarMetricKey; label: string }[] = [
  ...INSTANCE_METRIC_OPTIONS,
  { value: "pass_rate", label: "Image Pass Rate" },
  { value: "bg_masked", label: "Bg Masked" },
  { value: "fp_rate", label: "FP Rate" },
];

interface PercentBarMetric {
  value: number | null;
  detail: string;
  lowerIsBetter: boolean;
}

function extractPercentMetric(
  datum: GroupedBarDatum,
  metric: Exclude<GroupedBarMetricKey, "covered_missed">,
  hasImageMetrics: boolean
): PercentBarMetric {
  switch (metric) {
    case "person_recall":
      return {
        value: datum.personRecall,
        detail:
          datum.totalInstances > 0
            ? `${datum.coveredInstances}/${datum.totalInstances} people`
            : hasImageMetrics
              ? `${datum.imageCount} neg img`
              : "0 people",
        lowerIsBetter: false,
      };
    case "mean_coverage":
      return {
        value: datum.meanCoverage,
        detail: hasImageMetrics
          ? `${datum.positiveImages} pos img`
          : `${datum.totalInstances} people`,
        lowerIsBetter: false,
      };
    case "pass_rate":
      return {
        value: datum.passRate,
        detail: `${datum.passedImages}/${datum.imageCount} img`,
        lowerIsBetter: false,
      };
    case "bg_masked":
      return {
        value: datum.bgMasked,
        detail: `${datum.imageCount} img`,
        lowerIsBetter: true,
      };
    case "fp_rate":
      return {
        value: datum.fpRate,
        detail: `${datum.falsePositiveImages}/${datum.negativeImages} neg`,
        lowerIsBetter: true,
      };
  }
}

function resolveBarColor(value: number | null, lowerIsBetter: boolean): string {
  if (value === null) return tokens.colors.ui.background__medium.hex;
  if (lowerIsBetter) {
    if (value <= 0.05) return COVERED_COLOR;
    if (value <= 0.15) return WARNING_COLOR;
    return MISSED_COLOR;
  }
  if (value >= 0.9) return COVERED_COLOR;
  if (value >= 0.7) return WARNING_COLOR;
  return MISSED_COLOR;
}

interface GroupedBarRowItemProps {
  datum: GroupedBarDatum;
  metric: GroupedBarMetricKey;
  hasImageMetrics: boolean;
  maxInstances: number;
  selected: boolean;
  interactive: boolean;
  onToggle?: (datum: GroupedBarDatum) => void;
}

function GroupedBarRowItem({
  datum,
  metric,
  hasImageMetrics,
  maxInstances,
  selected,
  interactive,
  onToggle,
}: GroupedBarRowItemProps) {
  if (metric === "covered_missed") {
    const coveredPct = (datum.coveredInstances / maxInstances) * 100;
    const missedPct = (datum.missedInstances / maxInstances) * 100;
    const detail = `${datum.coveredInstances} cov · ${datum.missedInstances} miss`;
    return (
      <BarRow
        type="button"
        $selected={selected}
        $interactive={interactive}
        onClick={() => onToggle?.(datum)}
        title={`${datum.group}: ${datum.totalInstances} people (${detail})`}
      >
        <GroupLabel>{datum.group}</GroupLabel>
        <BarTrack>
          {datum.coveredInstances > 0 && (
            <BarSegment $percent={coveredPct} $color={COVERED_COLOR} />
          )}
          {datum.missedInstances > 0 && (
            <BarSegment $percent={missedPct} $color={MISSED_COLOR} />
          )}
        </BarTrack>
        <MetricReadout>
          <strong>{datum.totalInstances} people</strong>
          <SubCount>{detail}</SubCount>
        </MetricReadout>
      </BarRow>
    );
  }

  const { value, detail, lowerIsBetter } = extractPercentMetric(
    datum,
    metric,
    hasImageMetrics
  );
  const percent = value !== null ? value * 100 : 0;
  const color = resolveBarColor(value, lowerIsBetter);
  return (
    <BarRow
      type="button"
      $selected={selected}
      $interactive={interactive}
      onClick={() => onToggle?.(datum)}
      title={`${datum.group}: ${formatPercent(value)} (${detail})`}
    >
      <GroupLabel>{datum.group}</GroupLabel>
      <BarTrack>
        <BarSegment $percent={percent} $color={color} />
      </BarTrack>
      <MetricReadout>
        <strong>{formatPercent(value)}</strong>
        <SubCount>{detail}</SubCount>
      </MetricReadout>
    </BarRow>
  );
}

interface BenchmarkGroupedBarChartProps {
  dataset: GroupedBarDataset;
  isGroupSelected: (datum: GroupedBarDatum) => boolean;
  onToggleGroup?: (datum: GroupedBarDatum) => void;
}

export default function BenchmarkGroupedBarChart({
  dataset,
  isGroupSelected,
  onToggleGroup,
}: BenchmarkGroupedBarChartProps) {
  const [selectedMetric, setSelectedMetric] =
    useState<GroupedBarMetricKey>("person_recall");

  const metricOptions = dataset.hasImageMetrics
    ? IMAGE_METRIC_OPTIONS
    : INSTANCE_METRIC_OPTIONS;
  const metric = metricOptions.some((opt) => opt.value === selectedMetric)
    ? selectedMetric
    : "person_recall";

  if (dataset.data.length === 0) {
    return (
      <ChartCard>
        <Typography variant="body_short">
          No grouped data matches the current filters.
        </Typography>
      </ChartCard>
    );
  }

  const maxInstances = Math.max(
    1,
    ...dataset.data.map((datum) => datum.totalInstances)
  );
  const interactive = Boolean(onToggleGroup);

  return (
    <ChartCard>
      <HeaderRow>
        <SegmentedToggle<GroupedBarMetricKey>
          value={metric}
          onChange={setSelectedMetric}
          options={metricOptions}
        />
        {metric === "covered_missed" && (
          <Legend>
            <LegendItem>
              <LegendSwatch $color={COVERED_COLOR} />
              Covered
            </LegendItem>
            <LegendItem>
              <LegendSwatch $color={MISSED_COLOR} />
              Missed
            </LegendItem>
          </Legend>
        )}
      </HeaderRow>

      <BarsContainer>
        {dataset.data.map((datum) => (
          <GroupedBarRowItem
            key={datum.group}
            datum={datum}
            metric={metric}
            hasImageMetrics={dataset.hasImageMetrics}
            maxInstances={maxInstances}
            selected={isGroupSelected(datum)}
            interactive={interactive}
            onToggle={onToggleGroup}
          />
        ))}
      </BarsContainer>

      {interactive && (
        <Hint variant="meta">Click a bar to toggle that filter.</Hint>
      )}
    </ChartCard>
  );
}
