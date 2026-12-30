import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Button, Icon, Progress, Search, Typography } from "@equinor/eds-core-react";
import { image, play_circle_outlined } from "@equinor/eds-icons";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import { sourcePath, useSources, useVideoPreview } from "../../api/datasetClient";
import { ErrorText } from "../../components/Styles";
import { type Sequence } from "./sequences";
import Viewer from "./Viewer";

Icon.add({ image, play_circle_outlined });

const Browser = styled.section`
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
  header,
  footer {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 1rem;
    padding: 0.75rem 1rem;
  }
  header > div {
    max-width: 25rem;
  }
  footer {
    justify-content: flex-end;
    border-top: 1px solid ${tokens.colors.ui.background__medium.hex};
  }
  article {
    overflow: auto;
    flex: 1;
    padding: 0 1rem;
  }
  article > button {
    display: flex;
    gap: 0.75rem;
    padding: 0.85rem;
    align-items: center;
    border: none;
    border-bottom: 1px solid ${tokens.colors.ui.background__medium.hex};
    width: 100%;
    text-align: left;
    font: inherit;
    background: transparent;
    color: ${tokens.colors.interactive.primary__resting.hex};
    cursor: pointer;
    overflow-wrap: anywhere;
    &:hover {
      background: ${tokens.colors.ui.background__light.hex};
    }
    svg {
      flex: none;
    }
    small {
      margin-left: auto;
      color: ${tokens.colors.text.static_icons__secondary.hex};
    }
  }
  video {
    width: 100%;
    min-height: 0;
    flex: 1;
    background: #182126;
  }
`;

function isVideo(name: string) {
  return name.toLowerCase().endsWith(".mp4");
}

export function VideoPreview({ path, fileName }: { path: string; fileName: string }) {
  const preview = useVideoPreview(path, fileName);
  const [failed, setFailed] = useState(false);
  return (
    <Browser>
      <header>
        <Typography variant="body_short">{fileName}</Typography>
      </header>
      {preview.error || failed ? (
        <ErrorText>Video unavailable. Check the file and browser codec support.</ErrorText>
      ) : preview.data ? (
        <video
          src={preview.data.url}
          controls
          playsInline
          preload="metadata"
          onError={() => setFailed(true)}
        />
      ) : (
        <Progress.Circular size={32} />
      )}
    </Browser>
  );
}

export default function SourceBrowser({
  datasetId,
  folder,
  onFullscreen,
}: {
  datasetId: string;
  folder: string;
  onFullscreen: () => void;
}) {
  const [params, setParams] = useSearchParams();
  const path = sourcePath(datasetId);
  const file = params.get("file");
  const cursor = params.get("cursor") ?? "";
  const [previous, setPrevious] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const sources = useSources(path, folder, cursor);
  const names = sources.data?.names ?? [];
  const sequence = useMemo<Sequence>(
    () => ({
      name: folder,
      key: folder,
      video: false,
      frames: names
        .filter((name) => !isVideo(name))
        .map((fileName) => ({ id: null, fileName, annotationCount: 0 })),
    }),
    [folder, names],
  );
  const index = sequence.frames.findIndex((item) => item.fileName === file);
  const next = sources.data?.continuationToken;
  const filtered = names.filter((name) => name.toLowerCase().includes(search.toLowerCase()));
  function open(name: string, replace = false) {
    const query = new URLSearchParams(params);
    query.set("file", name);
    setParams(query, { replace });
  }
  function page(cursor: string) {
    const query = new URLSearchParams(params);
    query.set("folder", folder);
    query.set("cursor", cursor);
    setParams(query);
  }
  if (sources.error) return <ErrorText>{sources.error.message}</ErrorText>;
  if (sources.isLoading) return <Progress.Circular size={32} />;
  if (file && names.includes(file) && isVideo(file))
    return <VideoPreview key={file} path={path} fileName={file} />;
  if (index >= 0)
    return (
      <Viewer
        path={path}
        revision="source"
        sequence={sequence}
        index={index}
        onChange={(name) => open(name, true)}
        onFullscreen={onFullscreen}
      />
    );
  return (
    <Browser>
      <header>
        <Search
          aria-label="Filter this page"
          placeholder="Filter this page"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Typography variant="body_short">
          {datasetId}/{folder}/ · {filtered.length} {filtered.length === 1 ? "file" : "files"} on
          this page
        </Typography>
      </header>
      <article>
        {file && <ErrorText>File no longer on this page.</ErrorText>}
        {!filtered.length && (
          <Typography variant="body_short">
            {search ? "No matching media." : "No supported images or MP4 files here yet."}
          </Typography>
        )}
        {filtered.map((name) => (
          <button key={name} onClick={() => open(name)}>
            <Icon name={isVideo(name) ? "play_circle_outlined" : "image"} />
            {name.slice(folder.length + 1)}
            <small>{isVideo(name) ? "Video" : "Image"}</small>
          </button>
        ))}
      </article>
      {(cursor || next) && (
        <footer>
          <Button
            variant="ghost"
            disabled={!cursor}
            onClick={() => {
              page(previous[previous.length - 1] ?? "");
              setPrevious(previous.slice(0, -1));
            }}
          >
            Previous page
          </Button>
          <Button
            variant="outlined"
            disabled={!next}
            onClick={() => {
              if (next) {
                setPrevious([...previous, cursor]);
                page(next);
              }
            }}
          >
            Next page
          </Button>
        </footer>
      )}
    </Browser>
  );
}
