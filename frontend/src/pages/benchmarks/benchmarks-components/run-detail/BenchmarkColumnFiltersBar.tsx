import { useEffect, useState } from "react";
import { Button, TextField, Typography } from "@equinor/eds-core-react";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import type {
  BenchmarkMetricFormat,
  BenchmarkPerImageColumn,
} from "../../../../api/benchmarkClient";
import type { NumericRangeFilterValue } from "./benchmarkFilterEngine";
import type { ColumnRangeFilterMap } from "./benchmarkPerImageParams";
import {
  fromColumnDisplayValue,
  getColumnInputConfig,
  hasActiveColumnFilters,
  toColumnDisplayValue,
} from "./benchmarkPerImageTableLogic";

const Container = styled.div`
  margin-bottom: 1rem;
  padding: 0.75rem;
  border: 1px solid ${tokens.colors.ui.background__medium.hex};
  border-radius: ${tokens.shape.corners.borderRadius};
  background: ${tokens.colors.ui.background__light.hex};
`;

const HeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
`;

const SectionTitle = styled(Typography)`
  font-weight: 600;
`;

const ColumnsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(168px, 1fr));
  gap: 0.65rem;
`;

const ColumnCard = styled.div<{ $active: boolean }>`
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.45rem 0.55rem;
  border-radius: ${tokens.shape.corners.borderRadius};
  border: 1px solid
    ${(p) =>
      p.$active
        ? tokens.colors.interactive.primary__resting.hex
        : tokens.colors.ui.background__medium.hex};
  background: ${tokens.colors.ui.background__default.hex};
`;

const ColumnLabel = styled(Typography)`
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const BoundsRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 0.35rem;

  > * {
    min-width: 0;
  }

  input {
    box-sizing: border-box;
    min-width: 0;
    width: 100%;
  }
`;

interface ColumnBoundInputProps {
  id: string;
  placeholder: string;
  ariaLabel: string;
  value: number | null;
  format: BenchmarkMetricFormat;
  onChangeValue: (next: number | null) => void;
}

function ColumnBoundInput({
  id,
  placeholder,
  ariaLabel,
  value,
  format,
  onChangeValue,
}: ColumnBoundInputProps) {
  const [draft, setDraft] = useState(() => toColumnDisplayValue(value, format));
  const config = getColumnInputConfig(format);

  useEffect(() => {
    const parsedDraft = fromColumnDisplayValue(draft, format);
    if (parsedDraft !== value) {
      setDraft(toColumnDisplayValue(value, format));
    }
  }, [value, format]);

  return (
    <TextField
      id={id}
      aria-label={ariaLabel}
      type="number"
      step={config.step}
      min={config.minAttr}
      value={draft}
      placeholder={placeholder}
      onChange={(e) => {
        const nextRaw = e.target.value;
        setDraft(nextRaw);
        onChangeValue(fromColumnDisplayValue(nextRaw, format));
      }}
    />
  );
}

interface BenchmarkColumnFiltersBarProps {
  columns: BenchmarkPerImageColumn[];
  filters: ColumnRangeFilterMap;
  onChange: (next: ColumnRangeFilterMap) => void;
}

export default function BenchmarkColumnFiltersBar({
  columns,
  filters,
  onChange,
}: BenchmarkColumnFiltersBarProps) {
  if (columns.length === 0) return null;

  const active = hasActiveColumnFilters(filters);

  const updateColumnRange = (
    key: string,
    nextRange: NumericRangeFilterValue
  ) => {
    const nextFilters = { ...filters };
    if (nextRange.min === null && nextRange.max === null) {
      delete nextFilters[key];
    } else {
      nextFilters[key] = nextRange;
    }
    onChange(nextFilters);
  };

  return (
    <Container>
      <HeaderRow>
        <SectionTitle variant="caption">
          Column filters{active ? " (active)" : ""}
        </SectionTitle>
        {active && (
          <Button variant="ghost" onClick={() => onChange({})}>
            Clear column filters
          </Button>
        )}
      </HeaderRow>
      <ColumnsGrid>
        {columns.map((col) => {
          const range = filters[col.key] ?? { min: null, max: null };
          const isColActive = range.min !== null || range.max !== null;
          const { unitSuffix } = getColumnInputConfig(col.format);
          const heading = `${col.label}${unitSuffix}`;

          return (
            <ColumnCard key={col.key} $active={isColActive}>
              <ColumnLabel variant="meta" title={heading}>
                {heading}
              </ColumnLabel>
              <BoundsRow>
                <ColumnBoundInput
                  id={`per-image-col-${col.key}-min`}
                  placeholder="Min"
                  ariaLabel={`${heading} min`}
                  value={range.min}
                  format={col.format}
                  onChangeValue={(min) =>
                    updateColumnRange(col.key, { ...range, min })
                  }
                />
                <ColumnBoundInput
                  id={`per-image-col-${col.key}-max`}
                  placeholder="Max"
                  ariaLabel={`${heading} max`}
                  value={range.max}
                  format={col.format}
                  onChangeValue={(max) =>
                    updateColumnRange(col.key, { ...range, max })
                  }
                />
              </BoundsRow>
            </ColumnCard>
          );
        })}
      </ColumnsGrid>
    </Container>
  );
}
