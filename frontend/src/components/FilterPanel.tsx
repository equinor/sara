import type { ReactNode } from "react";
import { Typography } from "@equinor/eds-core-react";
import styled from "styled-components";
import { ClearFiltersButton } from "./Styles";

const Panel = styled.div`
  margin-bottom: 1rem;
  padding-bottom: 0.25rem;
`;

const Controls = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 0.75rem;

  > :not(button) {
    min-width: 0;
  }

  > button {
    flex: 0 0 auto;
  }
`;

export const FilterItem = styled.div`
  flex: 1 1 180px;
  max-width: 240px;
  min-width: 0;

  @media (max-width: 560px) {
    flex-basis: 100%;
    max-width: 100%;
  }
`;

export function hasActiveFilters(filters: object): boolean {
  return Object.values(filters).some((value) =>
    Array.isArray(value) ? value.length > 0 : value != null && value !== ""
  );
}

interface FilterPanelProps {
  hasFilters: boolean;
  onClear: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

export default function FilterPanel({ hasFilters, onClear, children, footer }: FilterPanelProps) {
  return (
    <Panel>
      <Typography variant="caption" style={{ display: "block", marginBottom: "0.65rem" }}>
        Filters
      </Typography>
      <Controls>
        {children}
        {hasFilters && (
          <ClearFiltersButton variant="ghost" onClick={onClear}>
            Clear filters
          </ClearFiltersButton>
        )}
      </Controls>
      {footer}
    </Panel>
  );
}
