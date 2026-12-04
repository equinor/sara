import type { InspectionRecordParams } from "../../../api/client";
import DateTimeRangeFilter from "../../../components/DateTimeRangeFilter";
import FilterPanel, { FilterItem, hasActiveFilters } from "../../../components/FilterPanel";
import MultiSelectFilter from "../../../components/MultiSelectFilter";
import { ErrorText, FilterSearch } from "../../../components/Styles";

interface InspectionRecordFiltersProps {
  filters: InspectionRecordParams;
  setFilters: (filters: Partial<InspectionRecordParams>) => void;
  inspectionTypes: string[];
  robotNames: string[];
  filterOptionsLoading: boolean;
  filterOptionsError: Error | null;
}

export default function InspectionRecordFilters({
  filters,
  setFilters,
  inspectionTypes,
  robotNames,
  filterOptionsLoading,
  filterOptionsError,
}: InspectionRecordFiltersProps) {
  return (
    <FilterPanel
      hasFilters={hasActiveFilters(filters)}
      onClear={() =>
        setFilters({
          inspectionId: undefined,
          tag: undefined,
          installationCode: undefined,
          inspectionTypes: undefined,
          robotNames: undefined,
          minCreationTime: undefined,
          maxCreationTime: undefined,
        })
      }
      footer={
        filterOptionsError && (
          <ErrorText variant="body_short" role="alert">
            Failed to load filter options: {filterOptionsError.message}
          </ErrorText>
        )
      }
    >
      <FilterItem>
        <FilterSearch
          id="inspection-records-inspection-id"
          label="Inspection ID"
          placeholder="Inspection ID"
          value={filters.inspectionId ?? ""}
          onChange={(e) =>
            setFilters({ inspectionId: (e.target as HTMLInputElement).value })
          }
        />
      </FilterItem>
      <FilterItem>
        <FilterSearch
          id="inspection-records-tag"
          label="Tag"
          placeholder="Tag"
          value={filters.tag ?? ""}
          onChange={(e) => setFilters({ tag: (e.target as HTMLInputElement).value })}
        />
      </FilterItem>
      <FilterItem>
        <FilterSearch
          id="inspection-records-installation"
          label="Installation"
          placeholder="Installation"
          value={filters.installationCode ?? ""}
          onChange={(e) =>
            setFilters({ installationCode: (e.target as HTMLInputElement).value })
          }
        />
      </FilterItem>
      <FilterItem>
        <MultiSelectFilter
          id="inspection-records-type"
          label="Type"
          placeholder="All types"
          options={inspectionTypes}
          selected={filters.inspectionTypes ?? []}
          loading={filterOptionsLoading}
          onChange={(selected) =>
            setFilters({ inspectionTypes: selected.length > 0 ? selected : undefined })
          }
        />
      </FilterItem>
      <FilterItem>
        <MultiSelectFilter
          id="inspection-records-robot"
          label="Robot"
          placeholder="All robots"
          options={robotNames}
          selected={filters.robotNames ?? []}
          loading={filterOptionsLoading}
          onChange={(selected) =>
            setFilters({ robotNames: selected.length > 0 ? selected : undefined })
          }
        />
      </FilterItem>
      <DateTimeRangeFilter
        idPrefix="inspection-records-created"
        sinceLabel="Created since"
        untilLabel="Created until"
        sinceValue={filters.minCreationTime}
        untilValue={filters.maxCreationTime}
        onSinceChange={(minCreationTime) => setFilters({ minCreationTime })}
        onUntilChange={(maxCreationTime) => setFilters({ maxCreationTime })}
      />
    </FilterPanel>
  );
}
