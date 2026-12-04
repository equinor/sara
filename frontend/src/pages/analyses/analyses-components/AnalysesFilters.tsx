import type { AnalysisParams } from "../../../api/client";
import DateTimeRangeFilter from "../../../components/DateTimeRangeFilter";
import FilterPanel, { FilterItem, hasActiveFilters } from "../../../components/FilterPanel";
import { FilterSearch } from "../../../components/Styles";

interface AnalysesFiltersProps {
  filters: AnalysisParams;
  setFilters: (filters: Partial<AnalysisParams>) => void;
}

export default function AnalysesFilters({ filters, setFilters }: AnalysesFiltersProps) {
  return (
    <FilterPanel
      hasFilters={hasActiveFilters(filters)}
      onClear={() =>
        setFilters({
          name: undefined,
          analysisGroupId: undefined,
          inspectionRecordId: undefined,
          createdSince: undefined,
          createdUntil: undefined,
        })
      }
    >
      <FilterItem>
        <FilterSearch
          id="analyses-name"
          label="Name"
          placeholder="Name"
          value={filters.name ?? ""}
          onChange={(e) => setFilters({ name: (e.target as HTMLInputElement).value })}
        />
      </FilterItem>
      <FilterItem>
        <FilterSearch
          id="analyses-group-id"
          label="Group ID"
          placeholder="Group ID (uuid)"
          value={filters.analysisGroupId ?? ""}
          onChange={(e) =>
            setFilters({ analysisGroupId: (e.target as HTMLInputElement).value })
          }
        />
      </FilterItem>
      <FilterItem>
        <FilterSearch
          id="analyses-inspection-record-id"
          label="Inspection Record ID"
          placeholder="Inspection Record ID (uuid)"
          value={filters.inspectionRecordId ?? ""}
          onChange={(e) =>
            setFilters({ inspectionRecordId: (e.target as HTMLInputElement).value })
          }
        />
      </FilterItem>
      <DateTimeRangeFilter
        idPrefix="analyses-created"
        sinceLabel="Created since"
        untilLabel="Created until"
        sinceValue={filters.createdSince}
        untilValue={filters.createdUntil}
        onSinceChange={(createdSince) => setFilters({ createdSince })}
        onUntilChange={(createdUntil) => setFilters({ createdUntil })}
      />
    </FilterPanel>
  );
}
