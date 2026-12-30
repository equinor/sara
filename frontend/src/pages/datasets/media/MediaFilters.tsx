import { useEffect, useState } from "react";
import { Button, TextField } from "@equinor/eds-core-react";
import styled from "styled-components";
import { filterKeys, stages, type MediaFilters, type MediaSummary } from "../../../api/mediaClient";
import { FilterBar, FilterSearch, FilterSelect } from "../../../components/Styles";

const Bar = styled(FilterBar)`
  margin: 1rem 0 0.75rem;
  > * {
    flex: 1 1 8rem;
  }
  > :first-child {
    flex-basis: 16rem;
  }
  > button {
    flex: none;
  }
`;

const ranges = [
  ["minFrames", "Min frames"],
  ["maxFrames", "Max frames"],
  ["minAnnotations", "Min annotations"],
  ["maxAnnotations", "Max annotations"],
  ["minProgress", "Min progress %"],
  ["maxProgress", "Max progress %"],
] as const;

interface Props {
  summary: MediaSummary;
  filters: MediaFilters;
  update: (changes: MediaFilters) => void;
}

export default function Filters({ summary, filters, update }: Props) {
  const [expanded, expand] = useState(
    () =>
      !!(
        filters.category ||
        filters.resolution ||
        filters.contents ||
        ranges.some(([k]) => filters[k])
      ),
  );
  const [search, setSearch] = useState(filters.search ?? "");
  useEffect(() => setSearch(filters.search ?? ""), [filters.search]);
  useEffect(() => {
    if (search === (filters.search ?? "")) return;
    const timer = window.setTimeout(() => update({ search }), 300);
    return () => window.clearTimeout(timer);
  }, [search, filters.search, update]);

  function select(key: keyof MediaFilters, label: string, options: readonly string[]) {
    return (
      <FilterSelect
        id={`media-${key}`}
        label={label}
        value={filters[key] ?? ""}
        onChange={(e) => update({ [key]: e.target.value })}
      >
        <option value="">All</option>
        {options.map((value) => (
          <option key={value}>{value}</option>
        ))}
      </FilterSelect>
    );
  }
  return (
    <>
      <Bar>
        <FilterSearch
          label="Search media"
          id="media-search"
          placeholder="Name or filename"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {select("type", "Type", ["Image", "Video"])}
        {select("split", "Split", summary.splits)}
        {select("stage", "Stage", stages)}
        {select("source", "Source", ["Real", "Synthetic", "Unknown"])}
        <Button variant="outlined" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          More filters
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setSearch("");
            update(Object.fromEntries(filterKeys.map((key) => [key, ""])));
          }}
        >
          Reset
        </Button>
      </Bar>
      {expanded && (
        <Bar>
          <FilterSelect
            label="Contents"
            id="media-contents"
            value={filters.contents ?? ""}
            onChange={(e) => update({ contents: e.target.value })}
          >
            <option value="">All</option>
            <option value="positive">Has annotations</option>
            <option value="negative">Confirmed negatives only</option>
          </FilterSelect>
          {select("category", "Class", summary.classes)}
          {select("resolution", "Resolution", summary.resolutions)}
          {ranges.map(([key, label]) => (
            <TextField
              key={key}
              id={key}
              label={label}
              type="number"
              min={0}
              max={key.endsWith("Progress") ? 100 : undefined}
              value={filters[key] ?? ""}
              onChange={(e) => update({ [key]: e.target.value })}
            />
          ))}
        </Bar>
      )}
    </>
  );
}
