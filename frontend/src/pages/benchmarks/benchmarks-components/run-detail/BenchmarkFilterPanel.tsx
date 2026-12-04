import { useEffect, useState } from "react";
import { Button, Checkbox, TextField } from "@equinor/eds-core-react";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import type {
  BenchmarkFilterDefinition,
  BenchmarkFilterPreset,
  BenchmarkImageResult,
} from "../../../../api/benchmarkClient";
import DashboardPanel from "../../../../components/DashboardPanel";
import {
  ControlChip,
  ControlChipGroup,
  ControlFooterRow,
  ControlSectionLabel,
  ControlSummaryText,
} from "./BenchmarkControlStyles";
import {
  extractCategoricalOptions,
  hasActiveFilters,
  hasActiveInstanceFilters,
  type BenchmarkFilterState,
  type NumericRangeFilterValue,
} from "./benchmarkFilterEngine";

const FilterGrid = styled.div`
  display: flex;
  flex-direction: column;
  gap: 1rem;
`;

const FilterSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
`;

const SectionHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem;
`;

const ChipCount = styled.span`
  color: ${tokens.colors.text.static_icons__tertiary.hex};
  font-size: 0.75rem;
`;

const RangeRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.75rem;
`;

const RangeInputBox = styled.div`
  width: 140px;
`;

interface BenchmarkFilterPanelProps {
  filters: BenchmarkFilterDefinition[];
  allItems: BenchmarkImageResult[];
  filteredItemCount: number;
  matchingInstanceCount: number;
  totalInstanceCount: number;
  state: BenchmarkFilterState;
  onChange: (next: BenchmarkFilterState) => void;
}

function toDisplayValue(value: number | null, format?: string | null): string {
  if (value === null) return "";
  if (format === "percent") {
    return String(Number((value * 100).toPrecision(6)));
  }
  return String(value);
}

function fromDisplayValue(raw: string, format?: string | null): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return format === "percent" ? parsed / 100 : parsed;
}

function presetMatchesRange(
  preset: BenchmarkFilterPreset,
  range?: NumericRangeFilterValue
): boolean {
  const curMin = range?.min ?? null;
  const curMax = range?.max ?? null;
  const targetMin = preset.min ?? null;
  const targetMax = preset.max ?? null;
  return curMin === targetMin && curMax === targetMax;
}

interface NumericBoundInputProps {
  id: string;
  label: string;
  value: number | null;
  format?: string | null;
  onChangeValue: (next: number | null) => void;
}

function NumericBoundInput({
  id,
  label,
  value,
  format,
  onChangeValue,
}: NumericBoundInputProps) {
  const [draft, setDraft] = useState(() => toDisplayValue(value, format));

  useEffect(() => {
    const parsedDraft = fromDisplayValue(draft, format);
    if (parsedDraft !== value) {
      setDraft(toDisplayValue(value, format));
    }
  }, [value, format]);

  return (
    <RangeInputBox>
      <TextField
        id={id}
        label={label}
        type="number"
        step={format === "percent" ? "0.1" : "any"}
        min={0}
        value={draft}
        placeholder="Any"
        onChange={(e) => {
          const nextRaw = e.target.value;
          setDraft(nextRaw);
          onChangeValue(fromDisplayValue(nextRaw, format));
        }}
      />
    </RangeInputBox>
  );
}

export default function BenchmarkFilterPanel({
  filters,
  allItems,
  filteredItemCount,
  matchingInstanceCount,
  totalInstanceCount,
  state,
  onChange,
}: BenchmarkFilterPanelProps) {
  if (filters.length === 0) return null;

  const active = hasActiveFilters(state);
  const instanceFilterActive = hasActiveInstanceFilters(filters, state);

  const toggleCategoricalValue = (key: string, value: string) => {
    const current = state.categorical[key] ?? [];
    const nextValues = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value];
    onChange({
      ...state,
      categorical: {
        ...state.categorical,
        [key]: nextValues,
      },
    });
  };

  const clearCategoricalKey = (key: string) => {
    const nextCat = { ...state.categorical };
    delete nextCat[key];
    onChange({ ...state, categorical: nextCat });
  };

  const updateNumericRange = (
    key: string,
    nextRange: NumericRangeFilterValue
  ) => {
    const nextNumeric = { ...state.numeric };
    if (nextRange.min === null && nextRange.max === null) {
      delete nextNumeric[key];
    } else {
      nextNumeric[key] = nextRange;
    }
    onChange({ ...state, numeric: nextNumeric });
  };

  const handleReset = () => {
    onChange({
      categorical: {},
      numeric: {},
      includeNegativeImages: true,
    });
  };

  const title = active ? "Filters (active)" : "Filters";

  return (
    <DashboardPanel title={title}>
      <FilterGrid>
        {filters.map((filter) => {
          if (filter.type === "categorical") {
            const options = extractCategoricalOptions(allItems, filter);
            if (options.length === 0) return null;
            const selected = state.categorical[filter.key] ?? [];
            return (
              <FilterSection key={filter.key}>
                <SectionHeader>
                  <ControlSectionLabel variant="body_short">
                    {filter.label}
                  </ControlSectionLabel>
                  {selected.length > 0 && (
                    <Button
                      variant="ghost"
                      onClick={() => clearCategoricalKey(filter.key)}
                    >
                      Show all ({options.length})
                    </Button>
                  )}
                </SectionHeader>
                <ControlChipGroup>
                  {options.map((opt) => {
                    const isSelected = selected.includes(opt.value);
                    return (
                      <ControlChip
                        key={opt.value}
                        type="button"
                        $active={isSelected}
                        onClick={() =>
                          toggleCategoricalValue(filter.key, opt.value)
                        }
                      >
                        <span>{opt.value}</span>
                        <ChipCount>({opt.count})</ChipCount>
                      </ControlChip>
                    );
                  })}
                </ControlChipGroup>
              </FilterSection>
            );
          }

          if (filter.type === "numeric_range") {
            const range = state.numeric[filter.key] ?? { min: null, max: null };
            const unitSuffix = filter.format === "percent" ? " (%)" : "";
            return (
              <FilterSection key={filter.key}>
                <ControlSectionLabel variant="body_short">
                  {filter.label}
                </ControlSectionLabel>
                {filter.presets && filter.presets.length > 0 && (
                  <ControlChipGroup>
                    {filter.presets.map((preset) => (
                      <ControlChip
                        key={preset.label}
                        type="button"
                        $active={presetMatchesRange(preset, range)}
                        onClick={() =>
                          updateNumericRange(filter.key, {
                            min: preset.min ?? null,
                            max: preset.max ?? null,
                          })
                        }
                      >
                        {preset.label}
                      </ControlChip>
                    ))}
                  </ControlChipGroup>
                )}
                <RangeRow>
                  <NumericBoundInput
                    id={`filter-${filter.key}-min`}
                    label={`Min${unitSuffix}`}
                    value={range.min}
                    format={filter.format}
                    onChangeValue={(min) =>
                      updateNumericRange(filter.key, { ...range, min })
                    }
                  />
                  <NumericBoundInput
                    id={`filter-${filter.key}-max`}
                    label={`Max${unitSuffix}`}
                    value={range.max}
                    format={filter.format}
                    onChangeValue={(max) =>
                      updateNumericRange(filter.key, { ...range, max })
                    }
                  />
                </RangeRow>
              </FilterSection>
            );
          }

          return null;
        })}

        <ControlFooterRow>
          <ControlSummaryText variant="meta">
            Showing {filteredItemCount} / {allItems.length} images
            {totalInstanceCount > 0
              ? ` · ${matchingInstanceCount} / ${totalInstanceCount} GT instances`
              : ""}
          </ControlSummaryText>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
            {instanceFilterActive && (
              <Checkbox
                label="Include negative (0-instance) images"
                checked={state.includeNegativeImages}
                onChange={(e) =>
                  onChange({
                    ...state,
                    includeNegativeImages: e.target.checked,
                  })
                }
              />
            )}
            {active && (
              <Button variant="ghost" onClick={handleReset}>
                Reset filters
              </Button>
            )}
          </div>
        </ControlFooterRow>
      </FilterGrid>
    </DashboardPanel>
  );
}
