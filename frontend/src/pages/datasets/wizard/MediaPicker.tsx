import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Checkbox, Search, Typography } from "@equinor/eds-core-react";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import { fetchAuthenticatedBlob } from "../../../api/client";
import { sourcePath } from "../../../api/datasetClient";
import type { MediaSource } from "../../../api/versionClient";
import { FilterSelect, Surface } from "../../../components/Styles";
import { useBlobObjectUrl } from "../../../components/useBlobObjectUrl";
import { VideoPreview } from "../SourceBrowser";

const Tools = styled.div`
  display: flex;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
  > div {
    flex: 1;
    min-width: 10rem;
  }
`;

const Grid = styled.div`
  display: grid;
  gap: 0.75rem;
  grid-template-columns: repeat(auto-fill, minmax(min(13rem, 100%), 1fr));
  overflow: auto;
  max-height: 40vh;
  margin: 0.75rem 0;
`;

const Card = styled(Surface)`
  padding: 0.5rem;
  display: grid;
  gap: 0.4rem;
  align-content: start;
  ${Tools} {
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0;
  }
  &[data-selected="true"] {
    border-color: ${tokens.colors.interactive.primary__resting.hex};
  }
  label {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  img {
    width: 100%;
    height: clamp(5rem, 14vh, 9rem);
    object-fit: contain;
    background: ${tokens.colors.ui.background__light.hex};
  }
`;

const splits = ["train", "val", "test"];
const pageSize = 12;

function Thumbnail({ path, name }: { path: string; name: string }) {
  const image = useQuery({
    queryKey: ["sara", "datasets", "thumbnail", path, name],
    queryFn: ({ signal }) =>
      fetchAuthenticatedBlob(`${path}/image?${new URLSearchParams({ fileName: name })}`, signal),
    gcTime: 0,
    retry: false,
  });
  const url = useBlobObjectUrl(image.data);
  return image.error ? <small>Preview unavailable</small> : <img src={url ?? undefined} alt="" />;
}

interface Props {
  id: string;
  sources: MediaSource[];
  selected: Record<string, string>;
  defaultSplit: string;
  onChange: (selection: Record<string, string>) => void;
}

export default function MediaPicker({ id, sources, selected, defaultSplit, onChange }: Props) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(0);
  const [preview, setPreview] = useState("");
  const path = sourcePath(id);
  const included = sources.filter((s) => selected[s.name]);
  const filtered = sources.filter(
    (source) =>
      source.name.toLowerCase().includes(search.toLowerCase()) &&
      (filter === "all" || Boolean(selected[source.name]) === (filter === "included")),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * pageSize, (current + 1) * pageSize);
  const available = filtered.filter((s) => s.images > 0);
  const all = available.length > 0 && available.every((s) => selected[s.name]);

  function toggle(items: MediaSource[], checked: boolean) {
    const next = { ...selected };
    for (const item of items) {
      if (checked) next[item.name] ??= item.split || defaultSplit;
      else delete next[item.name];
    }
    onChange(next);
  }

  if (preview)
    return (
      <>
        <Button variant="ghost" onClick={() => setPreview("")}>
          ← Back to media
        </Button>
        <div style={{ display: "flex", height: "42vh" }}>
          <VideoPreview path={path} fileName={preview} />
        </div>
      </>
    );

  return (
    <>
      <Tools>
        <Search
          aria-label="Search media"
          placeholder="Search media"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
        <FilterSelect
          id="media-filter"
          label="Show"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(0);
          }}
        >
          <option value="all">All media</option>
          <option value="included">Included</option>
          <option value="excluded">Not included</option>
        </FilterSelect>
      </Tools>
      <Tools>
        <Checkbox
          label={`All matching (${available.length})`}
          checked={all}
          disabled={!available.length}
          onChange={(e) => toggle(available, e.target.checked)}
        />
        <FilterSelect
          id="batch-split"
          label="Set split for included media"
          value=""
          disabled={!included.length}
          onChange={(e) =>
            onChange(Object.fromEntries(included.map((s) => [s.name, e.target.value])))
          }
        >
          <option value="" disabled>
            Choose split
          </option>
          {splits.map((split) => (
            <option key={split}>{split}</option>
          ))}
        </FilterSelect>
      </Tools>
      {!visible.length && <Typography>No matching source media.</Typography>}
      <Grid key={current}>
        {visible.map((source, index) => (
          <Card key={source.name} data-selected={Boolean(selected[source.name])}>
            {source.preview && <Thumbnail path={path} name={source.preview} />}
            <Checkbox
              label={source.name.slice("raw-source-data/".length)}
              checked={Boolean(selected[source.name])}
              disabled={!source.images}
              onChange={(e) => toggle([source], e.target.checked)}
            />
            {source.video && (
              <Tools>
                <small>
                  {source.images ? `${source.images} frames` : "Awaiting extracted frames"}
                  {source.existing > 0 && source.existing < source.images && ` · ${source.existing} inherited`}
                </small>
                <Button variant="ghost" onClick={() => setPreview(source.name)}>
                  Preview
                </Button>
              </Tools>
            )}
            {selected[source.name] && (
              <FilterSelect
                id={`media-split-${index}`}
                label="Split"
                value={selected[source.name]}
                onChange={(e) => onChange({ ...selected, [source.name]: e.target.value })}
              >
                {splits.map((split) => (
                  <option key={split}>{split}</option>
                ))}
              </FilterSelect>
            )}
          </Card>
        ))}
      </Grid>
      <Tools>
        <Typography variant="body_short">
          {included.length} selected · {included.reduce((n, s) => n + s.images, 0)} images / frames
        </Typography>
        {pages > 1 && (
          <>
            <Button variant="ghost" disabled={!current} onClick={() => setPage(current - 1)}>
              Previous
            </Button>
            {current + 1} / {pages}
            <Button
              variant="ghost"
              disabled={current + 1 === pages}
              onClick={() => setPage(current + 1)}
            >
              Next page
            </Button>
          </>
        )}
      </Tools>
    </>
  );
}
