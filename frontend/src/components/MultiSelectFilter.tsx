import { Autocomplete } from "@equinor/eds-core-react";
import styled from "styled-components";

const Wrapper = styled.div`
  min-width: 0;
  width: 100%;
`;

interface MultiSelectFilterProps {
  id: string;
  label: string;
  placeholder: string;
  options: string[];
  selected: string[];
  loading?: boolean;
  onChange: (selected: string[]) => void;
}

export default function MultiSelectFilter({
  id,
  label,
  placeholder,
  options,
  selected,
  loading,
  onChange,
}: MultiSelectFilterProps) {
  const mergedOptions = Array.from(new Set([...options, ...selected])).sort((a, b) =>
    a.localeCompare(b)
  );

  return (
    <Wrapper>
      <Autocomplete
        id={id}
        label={label}
        placeholder={selected.length === 0 ? placeholder : undefined}
        options={mergedOptions}
        selectedOptions={selected}
        multiple
        selectionDisplay="summary"
        loading={loading}
        autoWidth
        onOptionsChange={({ selectedItems }) => onChange(selectedItems)}
      />
    </Wrapper>
  );
}
