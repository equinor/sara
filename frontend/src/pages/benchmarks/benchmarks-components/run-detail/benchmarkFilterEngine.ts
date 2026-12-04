import type {
  BenchmarkCellValue,
  BenchmarkChartBucket,
  BenchmarkChartDefinition,
  BenchmarkEvaluation,
  BenchmarkFilterDefinition,
  BenchmarkImageResult,
  BenchmarkInstanceResult,
  BenchmarkMetrics,
  BenchmarkSummaryMetric,
} from "../../../../api/benchmarkClient";

export interface NumericRangeFilterValue {
  min: number | null;
  max: number | null;
}

export interface BenchmarkFilterState {
  categorical: Record<string, string[]>;
  numeric: Record<string, NumericRangeFilterValue>;
  includeNegativeImages: boolean;
}

export const EMPTY_FILTER_STATE: BenchmarkFilterState = {
  categorical: {},
  numeric: {},
  includeNegativeImages: true,
};

export interface CategoricalOption {
  value: string;
  count: number;
}

export interface FilteredBenchmarkResult {
  items: BenchmarkImageResult[];
  matchingInstances: BenchmarkInstanceResult[];
  totalInstances: number;
  isFiltered: boolean;
  hasInstanceFilter: boolean;
}

export type GroupedBarMetricKey =
  | "person_recall"
  | "mean_coverage"
  | "covered_missed"
  | "pass_rate"
  | "bg_masked"
  | "fp_rate";

export interface GroupedBarDatum {
  group: string;
  bucket?: NumericRangeFilterValue;
  imageCount: number;
  passedImages: number;
  positiveImages: number;
  negativeImages: number;
  falsePositiveImages: number;
  totalInstances: number;
  coveredInstances: number;
  missedInstances: number;
  personRecall: number | null;
  passRate: number | null;
  meanCoverage: number | null;
  bgMasked: number | null;
  fpRate: number | null;
}

export interface GroupedBarDataset {
  data: GroupedBarDatum[];
  hasImageMetrics: boolean;
}

function asNumber(value: BenchmarkCellValue): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asString(value: BenchmarkCellValue): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return null;
}

function matchesNumericRange(
  value: number | null,
  range: NumericRangeFilterValue
): boolean {
  if (value === null) return false;
  if (range.min !== null && value < range.min) return false;
  if (range.max !== null && value > range.max) return false;
  return true;
}

export function isNumericRangeActive(range?: NumericRangeFilterValue): boolean {
  return Boolean(range && (range.min !== null || range.max !== null));
}

export function hasActiveFilters(state: BenchmarkFilterState): boolean {
  const hasCat = Object.values(state.categorical).some((vals) => vals.length > 0);
  const hasNum = Object.values(state.numeric).some(isNumericRangeActive);
  return hasCat || hasNum;
}

export function hasActiveInstanceFilters(
  filters: BenchmarkFilterDefinition[],
  state: BenchmarkFilterState
): boolean {
  return filters.some((filter) => {
    if (filter.scope !== "instance") return false;
    if (filter.type === "categorical") {
      return (state.categorical[filter.key]?.length ?? 0) > 0;
    }
    if (filter.type === "numeric_range") {
      return isNumericRangeActive(state.numeric[filter.key]);
    }
    return false;
  });
}

export function extractCategoricalOptions(
  items: BenchmarkImageResult[],
  filter: BenchmarkFilterDefinition
): CategoricalOption[] {
  const counts = new Map<string, number>();

  if (filter.scope === "instance") {
    for (const item of items) {
      for (const instance of item.instances ?? []) {
        const val = asString(instance.attributes?.[filter.key]);
        if (val !== null) {
          counts.set(val, (counts.get(val) ?? 0) + 1);
        }
      }
    }
  } else {
    for (const item of items) {
      const val = asString(item.attributes?.[filter.key]);
      if (val !== null) {
        counts.set(val, (counts.get(val) ?? 0) + 1);
      }
    }
  }

  return Array.from(counts.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([value, count]) => ({ value, count }));
}

function matchesImageFilters(
  item: BenchmarkImageResult,
  imageFilters: BenchmarkFilterDefinition[],
  state: BenchmarkFilterState
): boolean {
  for (const filter of imageFilters) {
    if (filter.type === "categorical") {
      const selected = state.categorical[filter.key];
      if (selected && selected.length > 0) {
        const val = asString(item.attributes?.[filter.key]);
        if (val === null || !selected.includes(val)) return false;
      }
    } else if (filter.type === "numeric_range") {
      const range = state.numeric[filter.key];
      if (isNumericRangeActive(range)) {
        const raw = item.attributes?.[filter.key] ?? item.values[filter.key];
        if (!matchesNumericRange(asNumber(raw), range)) return false;
      }
    }
  }
  return true;
}

function matchesInstanceFilters(
  instance: BenchmarkInstanceResult,
  instanceFilters: BenchmarkFilterDefinition[],
  state: BenchmarkFilterState
): boolean {
  for (const filter of instanceFilters) {
    if (filter.type === "categorical") {
      const selected = state.categorical[filter.key];
      if (selected && selected.length > 0) {
        const val = asString(instance.attributes?.[filter.key]);
        if (val === null || !selected.includes(val)) return false;
      }
    } else if (filter.type === "numeric_range") {
      const range = state.numeric[filter.key];
      if (isNumericRangeActive(range)) {
        const raw =
          instance.attributes?.[filter.key] ?? instance.values?.[filter.key];
        if (!matchesNumericRange(asNumber(raw), range)) return false;
      }
    }
  }
  return true;
}

function projectImageForInstances(
  item: BenchmarkImageResult,
  matchedInstances: BenchmarkInstanceResult[]
): BenchmarkImageResult {
  const gtPeople = matchedInstances.length;
  const coveredPeople = matchedInstances.filter((inst) => inst.covered).length;
  const missedPeople = gtPeople - coveredPeople;
  const coverages = matchedInstances
    .map((inst) => asNumber(inst.values?.coverage))
    .filter((cov): cov is number => cov !== null);
  const minPersonCoverage = coverages.length > 0 ? Math.min(...coverages) : null;
  const avgPersonCoverage =
    coverages.length > 0
      ? coverages.reduce((sum, val) => sum + val, 0) / coverages.length
      : null;

  const missed = missedPeople > 0;

  return {
    ...item,
    passed: !missed,
    missed,
    false_positive: false,
    instances: matchedInstances,
    values: {
      ...item.values,
      gt_people: gtPeople,
      covered_people: coveredPeople,
      missed_people: missedPeople,
      min_person_coverage: minPersonCoverage,
      person_coverage:
        gtPeople === (item.instances?.length ?? 0)
          ? item.values.person_coverage
          : avgPersonCoverage,
    },
  };
}

export function applyBenchmarkFilters(
  items: BenchmarkImageResult[],
  filters: BenchmarkFilterDefinition[],
  state: BenchmarkFilterState
): FilteredBenchmarkResult {
  const imageFilters = filters.filter((f) => f.scope !== "instance");
  const instanceFilters = filters.filter((f) => f.scope === "instance");
  const isFiltered = hasActiveFilters(state);
  const hasInstanceFilter = hasActiveInstanceFilters(filters, state);

  let totalInstances = 0;
  for (const item of items) {
    totalInstances += item.instances?.length ?? 0;
  }

  if (!isFiltered) {
    const allInstances: BenchmarkInstanceResult[] = [];
    for (const item of items) {
      if (item.instances) allInstances.push(...item.instances);
    }
    return {
      items,
      matchingInstances: allInstances,
      totalInstances,
      isFiltered: false,
      hasInstanceFilter: false,
    };
  }

  const filteredItems: BenchmarkImageResult[] = [];
  const matchingInstances: BenchmarkInstanceResult[] = [];

  for (const item of items) {
    if (!matchesImageFilters(item, imageFilters, state)) {
      continue;
    }

    if (!hasInstanceFilter) {
      filteredItems.push(item);
      if (item.instances) matchingInstances.push(...item.instances);
      continue;
    }

    const originalInstances = item.instances ?? [];
    if (originalInstances.length === 0) {
      if (state.includeNegativeImages) {
        filteredItems.push(item);
      }
      continue;
    }

    const matched = originalInstances.filter((inst) =>
      matchesInstanceFilters(inst, instanceFilters, state)
    );
    if (matched.length === 0) {
      continue;
    }

    matchingInstances.push(...matched);
    filteredItems.push(projectImageForInstances(item, matched));
  }

  return {
    items: filteredItems,
    matchingInstances,
    totalInstances,
    isFiltered: true,
    hasInstanceFilter,
  };
}

function meanOf(values: (number | null)[]): number | null {
  const valid = values.filter((v): v is number => v !== null);
  if (valid.length === 0) return null;
  return valid.reduce((sum, v) => sum + v, 0) / valid.length;
}

function recomputeSummaryMetric(
  metric: BenchmarkSummaryMetric,
  stats: {
    coveredPeople: number;
    totalPeople: number;
    meanPersonCoverage: number | null;
    meanMinCoverage: number | null;
    meanBgMasked: number | null;
    meanIou: number | null;
    tp: number;
    fn: number;
    fp: number;
    tn: number;
  }
): BenchmarkSummaryMetric {
  switch (metric.key) {
    case "person_recall":
      return {
        ...metric,
        value: stats.totalPeople > 0 ? stats.coveredPeople / stats.totalPeople : null,
        subtitle: `${stats.coveredPeople} / ${stats.totalPeople} people`,
      };
    case "mean_person_coverage":
      return {
        ...metric,
        value: stats.meanPersonCoverage,
        subtitle:
          stats.meanMinCoverage !== null
            ? `Min avg ${(stats.meanMinCoverage * 100).toFixed(1)}%`
            : null,
      };
    case "mean_background_masked_fraction":
      return {
        ...metric,
        value: stats.meanBgMasked,
        subtitle: `FP ${stats.fp} / TN ${stats.tn}`,
      };
    case "mean_iou":
      return {
        ...metric,
        value: stats.meanIou,
        subtitle: `Images TP ${stats.tp} / FN ${stats.fn}`,
      };
    default:
      return metric;
  }
}

export function recomputeFilteredMetrics(
  baseMetrics: BenchmarkMetrics,
  filtered: FilteredBenchmarkResult
): BenchmarkMetrics {
  if (!filtered.isFiltered) {
    return baseMetrics;
  }

  let tp = 0;
  let fn = 0;
  let fp = 0;
  let tn = 0;
  let totalPeople = 0;
  let coveredPeople = 0;

  const positiveCoverages: (number | null)[] = [];
  const positiveMinCoverages: (number | null)[] = [];
  const positiveIous: (number | null)[] = [];
  const bgMaskedValues: (number | null)[] = [];

  for (const item of filtered.items) {
    const gtPeople = asNumber(item.values.gt_people) ?? item.instances?.length ?? 0;
    const itemCovered =
      asNumber(item.values.covered_people) ??
      (item.instances ? item.instances.filter((i) => i.covered).length : 0);

    bgMaskedValues.push(asNumber(item.values.background_masked_fraction));

    if (gtPeople > 0) {
      totalPeople += gtPeople;
      coveredPeople += itemCovered;
      if (item.missed) fn += 1;
      else tp += 1;

      positiveCoverages.push(asNumber(item.values.person_coverage));
      positiveMinCoverages.push(asNumber(item.values.min_person_coverage));
      positiveIous.push(asNumber(item.values.mean_iou));
    } else if (item.false_positive) {
      fp += 1;
    } else {
      tn += 1;
    }
  }

  const stats = {
    coveredPeople,
    totalPeople,
    meanPersonCoverage: meanOf(positiveCoverages),
    meanMinCoverage: meanOf(positiveMinCoverages),
    meanBgMasked: meanOf(bgMaskedValues),
    meanIou: meanOf(positiveIous),
    tp,
    fn,
    fp,
    tn,
  };

  const evaluations: Record<string, BenchmarkEvaluation> = {};
  for (const [name, evaluation] of Object.entries(baseMetrics.evaluations)) {
    if (
      evaluation.labels.length === 2 &&
      evaluation.confusion_matrix.length === 2
    ) {
      evaluations[name] = {
        ...evaluation,
        confusion_matrix: [
          [tp, fn],
          [fp, tn],
        ],
      };
    } else {
      evaluations[name] = evaluation;
    }
  }

  return {
    ...baseMetrics,
    summary_metrics: baseMetrics.summary_metrics.map((metric) =>
      recomputeSummaryMetric(metric, stats)
    ),
    evaluations,
  };
}

export function resolveGroupingLabel(
  chart: BenchmarkChartDefinition,
  filters: BenchmarkFilterDefinition[]
): string {
  if (chart.label) return chart.label;
  const matchingFilter = filters.find(
    (f) => f.key === chart.attribute && f.scope === chart.scope
  );
  if (matchingFilter) return matchingFilter.label;
  return chart.title;
}

function findMatchingBucketIndex(
  value: number,
  buckets: BenchmarkChartBucket[]
): number {
  for (let i = 0; i < buckets.length; i++) {
    const min = buckets[i].min ?? null;
    const max = buckets[i].max ?? null;
    const aboveMin = min === null || value >= min;
    const belowMax =
      max === null || (i === buckets.length - 1 ? value <= max : value < max);
    if (aboveMin && belowMax) return i;
  }
  return -1;
}

function aggregateImageGroup(
  group: string,
  groupItems: BenchmarkImageResult[],
  bucket?: NumericRangeFilterValue
): GroupedBarDatum {
  let passedImages = 0;
  let positiveImages = 0;
  let negativeImages = 0;
  let falsePositiveImages = 0;
  let totalInstances = 0;
  let coveredInstances = 0;
  const coverages: (number | null)[] = [];
  const bgValues: (number | null)[] = [];

  for (const item of groupItems) {
    if (item.passed) passedImages += 1;
    bgValues.push(asNumber(item.values.background_masked_fraction));
    const gtPeople = asNumber(item.values.gt_people) ?? item.instances?.length ?? 0;
    const itemCovered =
      asNumber(item.values.covered_people) ??
      (item.instances ? item.instances.filter((i) => i.covered).length : 0);

    if (gtPeople > 0) {
      positiveImages += 1;
      totalInstances += gtPeople;
      coveredInstances += itemCovered;
      coverages.push(asNumber(item.values.person_coverage));
    } else {
      negativeImages += 1;
      if (item.false_positive) falsePositiveImages += 1;
    }
  }

  return {
    group,
    bucket,
    imageCount: groupItems.length,
    passedImages,
    positiveImages,
    negativeImages,
    falsePositiveImages,
    totalInstances,
    coveredInstances,
    missedInstances: totalInstances - coveredInstances,
    personRecall: totalInstances > 0 ? coveredInstances / totalInstances : null,
    passRate: groupItems.length > 0 ? passedImages / groupItems.length : null,
    meanCoverage: meanOf(coverages),
    bgMasked: meanOf(bgValues),
    fpRate: negativeImages > 0 ? falsePositiveImages / negativeImages : null,
  };
}

function aggregateInstanceGroup(
  group: string,
  groupInstances: BenchmarkInstanceResult[],
  bucket?: NumericRangeFilterValue
): GroupedBarDatum {
  let coveredInstances = 0;
  const coverages: (number | null)[] = [];

  for (const instance of groupInstances) {
    if (instance.covered) coveredInstances += 1;
    coverages.push(asNumber(instance.values?.coverage));
  }

  const totalInstances = groupInstances.length;
  return {
    group,
    bucket,
    imageCount: 0,
    passedImages: 0,
    positiveImages: 0,
    negativeImages: 0,
    falsePositiveImages: 0,
    totalInstances,
    coveredInstances,
    missedInstances: totalInstances - coveredInstances,
    personRecall: totalInstances > 0 ? coveredInstances / totalInstances : null,
    passRate: null,
    meanCoverage: meanOf(coverages),
    bgMasked: null,
    fpRate: null,
  };
}

function groupByBuckets<T>(
  records: T[],
  buckets: BenchmarkChartBucket[],
  getValue: (record: T) => number | null,
  aggregate: (
    group: string,
    groupRecords: T[],
    bucket: NumericRangeFilterValue
  ) => GroupedBarDatum
): GroupedBarDatum[] {
  const grouped: T[][] = buckets.map(() => []);
  for (const record of records) {
    const val = getValue(record);
    if (val === null) continue;
    const idx = findMatchingBucketIndex(val, buckets);
    if (idx !== -1) grouped[idx].push(record);
  }
  return buckets.map((bucket, idx) =>
    aggregate(bucket.label, grouped[idx], {
      min: bucket.min ?? null,
      max: bucket.max ?? null,
    })
  );
}

function groupByCategory<T>(
  records: T[],
  getKey: (record: T) => string | null,
  aggregate: (group: string, groupRecords: T[]) => GroupedBarDatum
): GroupedBarDatum[] {
  const grouped = new Map<string, T[]>();
  for (const record of records) {
    const key = getKey(record);
    if (key === null) continue;
    const list = grouped.get(key);
    if (list) list.push(record);
    else grouped.set(key, [record]);
  }
  return Array.from(grouped.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([group, groupRecords]) => aggregate(group, groupRecords));
}

export function computeGroupedBarData(
  chart: BenchmarkChartDefinition,
  items: BenchmarkImageResult[],
  instances: BenchmarkInstanceResult[]
): GroupedBarDataset {
  const buckets = chart.buckets && chart.buckets.length > 0 ? chart.buckets : null;

  if (chart.scope === "instance") {
    const data = buckets
      ? groupByBuckets(
          instances,
          buckets,
          (inst) => asNumber(inst.attributes?.[chart.attribute] ?? inst.values?.[chart.attribute]),
          aggregateInstanceGroup
        )
      : groupByCategory(
          instances,
          (inst) => asString(inst.attributes?.[chart.attribute]),
          aggregateInstanceGroup
        );
    return { data, hasImageMetrics: false };
  }

  const data = buckets
    ? groupByBuckets(
        items,
        buckets,
        (item) => asNumber(item.attributes?.[chart.attribute] ?? item.values[chart.attribute]),
        aggregateImageGroup
      )
    : groupByCategory(
        items,
        (item) => asString(item.attributes?.[chart.attribute]),
        aggregateImageGroup
      );
  return { data, hasImageMetrics: true };
}
