import type { AnalysisRunParams, AnalysisRunStatus } from "../../../api/client";
import DateTimeRangeFilter from "../../../components/DateTimeRangeFilter";
import FilterPanel, { FilterItem, hasActiveFilters } from "../../../components/FilterPanel";
import { ErrorText, FilterSearch, FilterSelect } from "../../../components/Styles";
import { formatAnalysisType } from "../../../utils/formatAnalysisType";

const STATUSES: AnalysisRunStatus[] = ["Pending", "InProgress", "Succeeded", "Failed"];

interface AnalysisRunsFiltersProps {
  filters: AnalysisRunParams;
  setFilters: (filters: Partial<AnalysisRunParams>) => void;
  analysisTypes: string[];
  configuredAnalysesError: Error | null;
}

export default function AnalysisRunsFilters({
  filters,
  setFilters,
  analysisTypes,
  configuredAnalysesError,
}: AnalysisRunsFiltersProps) {
  return (
    <FilterPanel
      hasFilters={hasActiveFilters(filters)}
      onClear={() =>
        setFilters({
          analysisId: undefined,
          analysisType: undefined,
          status: undefined,
          startedSince: undefined,
          startedUntil: undefined,
        })
      }
      footer={
        configuredAnalysesError && (
          <ErrorText variant="body_short" role="alert">
            Failed to load configured analyses: {configuredAnalysesError.message}
          </ErrorText>
        )
      }
    >
      <FilterItem>
        <FilterSearch
          id="analysis-runs-analysis-id"
          label="Analysis ID"
          placeholder="UUID"
          value={filters.analysisId ?? ""}
          onChange={(e) => setFilters({ analysisId: (e.target as HTMLInputElement).value })}
        />
      </FilterItem>
      <FilterItem>
        <FilterSelect
          id="analysis-runs-analysis-type"
          label="Analysis name"
          value={filters.analysisType ?? ""}
          onChange={(event) =>
            setFilters({ analysisType: event.target.value || undefined })
          }
        >
          <option value="">All analyses</option>
          {analysisTypes.map((analysisType) => (
            <option key={analysisType} value={analysisType}>
              {formatAnalysisType(analysisType)}
            </option>
          ))}
        </FilterSelect>
      </FilterItem>
      <FilterItem>
        <FilterSelect
          id="analysis-runs-status"
          label="Status"
          value={filters.status ?? ""}
          onChange={(e) =>
            setFilters({
              status: (e.target.value || undefined) as AnalysisRunStatus | undefined,
            })
          }
        >
          <option value="">All statuses</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </FilterSelect>
      </FilterItem>
      <DateTimeRangeFilter
        idPrefix="analysis-runs-started"
        sinceLabel="Started since"
        untilLabel="Started until"
        sinceValue={filters.startedSince}
        untilValue={filters.startedUntil}
        onSinceChange={(startedSince) => setFilters({ startedSince })}
        onUntilChange={(startedUntil) => setFilters({ startedUntil })}
      />
    </FilterPanel>
  );
}
