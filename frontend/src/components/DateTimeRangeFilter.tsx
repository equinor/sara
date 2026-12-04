import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import DateTimeFilterInput from "./DateTimeFilterInput";

const RangeContainer = styled.div`
  display: grid;
  grid-template-columns: minmax(185px, 1fr) auto minmax(185px, 1fr);
  gap: 0.5rem 0.75rem;
  align-items: end;
  flex: 2 1 390px;
  max-width: 480px;
  min-width: 0;

  @media (max-width: 560px) {
    grid-template-columns: 1fr;
    flex-basis: 100%;
    max-width: 100%;
  }
`;

const RangeSeparator = styled.span`
  align-self: end;
  padding-bottom: 0.65rem;
  color: ${tokens.colors.text.static_icons__tertiary.hex};
  font-size: 0.8rem;

  @media (max-width: 560px) {
    display: none;
  }
`;

const ValidationMessage = styled.span`
  grid-column: 1 / -1;
  color: ${tokens.colors.interactive.danger__text.hex};
  font-size: 0.75rem;
`;

function isDateTimeRangeInvalid(since: string | undefined, until: string | undefined): boolean {
  return Boolean(since && until && new Date(since) > new Date(until));
}

interface DateTimeRangeFilterProps {
  idPrefix: string;
  sinceLabel: string;
  untilLabel: string;
  sinceValue: string | undefined;
  untilValue: string | undefined;
  onSinceChange: (value: string | undefined) => void;
  onUntilChange: (value: string | undefined) => void;
}

export default function DateTimeRangeFilter({
  idPrefix,
  sinceLabel,
  untilLabel,
  sinceValue,
  untilValue,
  onSinceChange,
  onUntilChange,
}: DateTimeRangeFilterProps) {
  const invalidRange = isDateTimeRangeInvalid(sinceValue, untilValue);
  const errorId = `${idPrefix}-date-error`;

  return (
    <RangeContainer>
      <DateTimeFilterInput
        id={`${idPrefix}-since`}
        label={sinceLabel}
        value={sinceValue}
        onChange={onSinceChange}
      />
      <RangeSeparator>to</RangeSeparator>
      <DateTimeFilterInput
        id={`${idPrefix}-until`}
        label={untilLabel}
        value={untilValue}
        onChange={onUntilChange}
        aria-invalid={invalidRange}
        variant={invalidRange ? "error" : undefined}
        aria-describedby={invalidRange ? errorId : undefined}
      />
      {invalidRange && (
        <ValidationMessage id={errorId} role="alert">
          {untilLabel} must not be earlier than {sinceLabel.toLowerCase()}.
        </ValidationMessage>
      )}
    </RangeContainer>
  );
}
