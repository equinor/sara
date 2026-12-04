import type {
  BenchmarkChartDefinition,
  BenchmarkFilterDefinition,
  BenchmarkImageResult,
  BenchmarkInstanceResult,
} from "../../../../api/benchmarkClient";
import DashboardPanel from "../../../../components/DashboardPanel";
import {
  computeGroupedBarData,
  isNumericRangeActive,
  resolveGroupingLabel,
  type BenchmarkFilterState,
  type GroupedBarDatum,
  type NumericRangeFilterValue,
} from "./benchmarkFilterEngine";
import BenchmarkGroupedBarChart from "./BenchmarkGroupedBarChart";

function isBucketFilterSelected(
  current: NumericRangeFilterValue | undefined,
  bucket: NumericRangeFilterValue
): boolean {
  return (
    isNumericRangeActive(current) &&
    (current?.min ?? null) === bucket.min &&
    (current?.max ?? null) === bucket.max
  );
}

interface BenchmarkChartsPanelProps {
  chart: BenchmarkChartDefinition | null;
  filters: BenchmarkFilterDefinition[];
  filteredItems: BenchmarkImageResult[];
  matchingInstances: BenchmarkInstanceResult[];
  filterState: BenchmarkFilterState;
  onFilterChange: (next: BenchmarkFilterState) => void;
}

export default function BenchmarkChartsPanel({
  chart,
  filters,
  filteredItems,
  matchingInstances,
  filterState,
  onFilterChange,
}: BenchmarkChartsPanelProps) {
  if (!chart) return null;

  const isFilterable = filters.some((filter) => filter.key === chart.attribute);
  const dataset = computeGroupedBarData(chart, filteredItems, matchingInstances);
  const groupingLabel = resolveGroupingLabel(chart, filters);

  const isGroupSelected = (datum: GroupedBarDatum): boolean => {
    if (datum.bucket) {
      return isBucketFilterSelected(filterState.numeric[chart.attribute], datum.bucket);
    }
    return (filterState.categorical[chart.attribute] ?? []).includes(datum.group);
  };

  const toggleGroupFilter = (datum: GroupedBarDatum) => {
    if (!isFilterable) return;

    if (datum.bucket) {
      const isSame = isBucketFilterSelected(
        filterState.numeric[chart.attribute],
        datum.bucket
      );
      const nextNumeric = { ...filterState.numeric };
      if (isSame) {
        delete nextNumeric[chart.attribute];
      } else {
        nextNumeric[chart.attribute] = {
          min: datum.bucket.min,
          max: datum.bucket.max,
        };
      }
      onFilterChange({ ...filterState, numeric: nextNumeric });
      return;
    }

    const current = filterState.categorical[chart.attribute] ?? [];
    const next = current.includes(datum.group)
      ? current.filter((value) => value !== datum.group)
      : [...current, datum.group];
    onFilterChange({
      ...filterState,
      categorical: {
        ...filterState.categorical,
        [chart.attribute]: next,
      },
    });
  };

  return (
    <DashboardPanel
      title={`Grouped by ${groupingLabel}`}
      style={{ marginBottom: "1rem" }}
    >
      <BenchmarkGroupedBarChart
        dataset={dataset}
        isGroupSelected={isGroupSelected}
        onToggleGroup={isFilterable ? toggleGroupFilter : undefined}
      />
    </DashboardPanel>
  );
}
