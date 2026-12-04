import type { AnalysisGroupParams, AnalysisGroupStatus } from "../../../api/client";
import DateTimeRangeFilter from "../../../components/DateTimeRangeFilter";
import FilterPanel, { FilterItem, hasActiveFilters } from "../../../components/FilterPanel";
import { FilterSearch, FilterSelect } from "../../../components/Styles";

const STATUSES: AnalysisGroupStatus[] = ["Pending", "Complete", "TimedOut"];

interface AnalysisGroupsFiltersProps {
  filters: AnalysisGroupParams;
  setFilters: (filters: Partial<AnalysisGroupParams>) => void;
}

export default function AnalysisGroupsFilters({
  filters,
  setFilters,
}: AnalysisGroupsFiltersProps) {
  return (
    <FilterPanel
      hasFilters={hasActiveFilters(filters)}
      onClear={() =>
        setFilters({
          groupId: undefined,
          status: undefined,
          timeoutSince: undefined,
          timeoutUntil: undefined,
        })
      }
    >
      <FilterItem>
        <FilterSearch
          id="analysis-groups-group-id"
          label="Group ID"
          placeholder="Group ID"
          value={filters.groupId ?? ""}
          onChange={(e) => setFilters({ groupId: (e.target as HTMLInputElement).value })}
        />
      </FilterItem>
      <FilterItem>
        <FilterSelect
          id="analysis-groups-status"
          label="Status"
          value={filters.status ?? ""}
          onChange={(e) =>
            setFilters({
              status: (e.target.value || undefined) as AnalysisGroupStatus | undefined,
            })
          }
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </FilterSelect>
      </FilterItem>
      <DateTimeRangeFilter
        idPrefix="analysis-groups-timeout"
        sinceLabel="Timeout since"
        untilLabel="Timeout until"
        sinceValue={filters.timeoutSince}
        untilValue={filters.timeoutUntil}
        onSinceChange={(timeoutSince) => setFilters({ timeoutSince })}
        onUntilChange={(timeoutUntil) => setFilters({ timeoutUntil })}
      />
    </FilterPanel>
  );
}
