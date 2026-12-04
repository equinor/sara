import { Typography } from "@equinor/eds-core-react";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";

export const ControlSectionLabel = styled(Typography)`
  font-weight: 600;
`;

export const ControlChipGroup = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
`;

export const ControlChip = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  font-size: 0.8125rem;
  line-height: 1.3;
  cursor: pointer;
  border: 1px solid
    ${(p) =>
      p.$active
        ? tokens.colors.interactive.primary__resting.hex
        : tokens.colors.ui.background__medium.hex};
  background: ${(p) =>
    p.$active
      ? tokens.colors.interactive.primary__selected_highlight.hex
      : tokens.colors.ui.background__default.hex};
  color: ${(p) =>
    p.$active
      ? tokens.colors.interactive.primary__resting.hex
      : tokens.colors.text.static_icons__default.hex};
  font-weight: ${(p) => (p.$active ? 600 : 400)};
  transition: background 120ms ease, border-color 120ms ease;

  &:hover {
    border-color: ${tokens.colors.interactive.primary__resting.hex};
  }
`;

export const ControlFooterRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding-top: 0.5rem;
  border-top: 1px solid ${tokens.colors.ui.background__medium.hex};
`;

export const ControlSummaryText = styled(Typography)`
  color: ${tokens.colors.text.static_icons__tertiary.hex};
`;
