import { useMemo, useRef } from "react";
import { useOutletContext, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Icon, Progress, Typography } from "@equinor/eds-core-react";
import { refresh } from "@equinor/eds-icons";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import type { BenchmarkDataset } from "../../api/benchmarkClient";
import { useDatasetVersion, useSplitImages } from "../../api/datasetClient";
import { ErrorText, FilterSelect, Surface } from "../../components/Styles";
import { groupSequences, mediaKey } from "./sequences";
import SourceBrowser from "./SourceBrowser";
import Viewer from "./Viewer";
import { DatasetStatus } from "./DatasetStatus";

Icon.add({ refresh });

const Workspace = styled(Surface)`
  height: max(470px, calc(100dvh - 270px));
  accent-color: ${tokens.colors.interactive.primary__resting.hex};
  display: flex;
  flex-direction: column;
  overflow: hidden;
  &:fullscreen {
    height: 100dvh;
  }
`;

const Controls = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.75rem;
  padding: 0.5rem 0.75rem;
  border-bottom: 1px solid ${tokens.colors.ui.background__medium.hex};
  > div {
    width: 13rem;
  }
  > button:last-child {
    margin-left: auto;
  }
`;

export default function LabellingPage() {
  const project = useOutletContext<BenchmarkDataset>();
  const [params, setParams] = useSearchParams();
  const workspace = useRef<HTMLDivElement>(null);
  const client = useQueryClient();
  const version = params.get("version") ?? "";
  const folder = params.get("folder") ?? "raw-source-data";
  const metadata = useDatasetVersion(project.id, version, params.get("split"));
  const info = metadata.data;
  function fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void workspace.current?.requestFullscreen();
  }
  function choose(value: string) {
    if (value === "raw-source-data" || value === "processed-source-data")
      setParams({ folder: value });
    else setParams({ version: value });
  }

  return (
    <Workspace ref={workspace}>
      <Controls>
        <FilterSelect
          id="media-source"
          label="View"
          value={version || folder}
          onChange={(e) => choose(e.target.value)}
        >
          <optgroup label="Source media">
            <option value="raw-source-data">Raw source data</option>
            <option value="processed-source-data">Processed source data</option>
          </optgroup>
          {project.versions.length > 0 && (
            <optgroup label="Dataset versions">
              {project.versions.map((v) => (
                <option key={v} value={v}>
                  Dataset · {v}
                </option>
              ))}
            </optgroup>
          )}
        </FilterSelect>
        {info && (
          <>
            <FilterSelect
              id="dataset-split"
              label="Split"
              value={info.split}
              style={{ width: "7rem" }}
              onChange={(e) => setParams({ version, split: e.target.value })}
            >
              {info.splits.map((split) => (
                <option key={split}>{split}</option>
              ))}
            </FilterSelect>
            <DatasetStatus status={info.status} />
            <progress
              aria-label="Labelling progress"
              value={info.reviewedImages}
              max={Math.max(info.totalImages, 1)}
            />
            <Typography variant="body_short">
              {info.reviewedImages} / {info.totalImages} reviewed
            </Typography>
          </>
        )}
        {!version && params.has("file") && (
          <Button
            variant="ghost"
            onClick={() => {
              const query = new URLSearchParams(params);
              query.delete("file");
              setParams(query);
            }}
          >
            ← Browse media
          </Button>
        )}
        <Button
          variant="ghost_icon"
          aria-label="Refresh dataset"
          title="Refresh dataset"
          onClick={() => client.invalidateQueries({ queryKey: ["sara", "datasets"] })}
        >
          <Icon name="refresh" />
        </Button>
      </Controls>
      {!version ? (
        <SourceBrowser
          key={folder}
          datasetId={project.id}
          folder={folder}
          onFullscreen={fullscreen}
        />
      ) : metadata.error ? (
        <ErrorText>{metadata.error.message}</ErrorText>
      ) : !info ? (
        <Progress.Circular size={32} />
      ) : (
        <SplitViewer
          key={metadata.splitPath}
          path={metadata.splitPath}
          revision={info.revision}
          onFullscreen={fullscreen}
        />
      )}
    </Workspace>
  );
}

function SplitViewer({
  path,
  revision,
  onFullscreen,
}: {
  path: string;
  revision: string;
  onFullscreen: () => void;
}) {
  const [params, setParams] = useSearchParams();
  const imageKey = params.get("image");
  const images = useSplitImages(path, revision);
  const status = params.get("labels") ?? "all";
  const groups = useMemo(
    () =>
      groupSequences(
        (images.data ?? []).filter((item) => status === "all" || item.labelStatus === status),
      ),
    [images.data, status],
  );
  const sequence =
    groups.find((group) => group.frames.some((frame) => mediaKey(frame) === imageKey)) ?? groups[0];
  const changeImage = (image: string) => {
    const query = new URLSearchParams(params);
    query.set("image", image);
    setParams(query, { replace: true });
  };
  if (images.error) return <ErrorText>{images.error.message}</ErrorText>;
  if (images.isLoading) return <Progress.Circular size={32} />;
  const index = sequence?.frames.findIndex((frame) => mediaKey(frame) === imageKey) ?? -1;
  return (
    <>
      <Controls>
        <FilterSelect
          id="label-status"
          label="Label status"
          value={status}
          onChange={(e) => {
            const query = new URLSearchParams(params);
            query.set("labels", e.target.value);
            query.delete("image");
            setParams(query, { replace: true });
          }}
        >
          <option value="all">All statuses</option>
          <option value="reviewed">Reviewed</option>
          <option value="in_progress">In progress</option>
          <option value="unlabelled">Unlabelled</option>
        </FilterSelect>
        {groups.length > 1 && (
          <FilterSelect
            id="sequence"
            label="Sequence"
            value={sequence.key}
            style={{ width: "min(28rem, 80vw)" }}
            onChange={(e) =>
              changeImage(mediaKey(groups.find((group) => group.key === e.target.value)!.frames[0]))
            }
          >
            {groups.map((group) => (
              <option key={group.key} value={group.key}>
                {group.name} · {group.frames.length}
              </option>
            ))}
          </FilterSelect>
        )}
      </Controls>
      {imageKey && index < 0 && (
        <ErrorText>Image missing. Showing first available image.</ErrorText>
      )}
      {sequence ? (
        <Viewer
          key={sequence.key}
          path={path}
          revision={revision}
          sequence={sequence}
          index={Math.max(0, index)}
          onChange={changeImage}
          onFullscreen={onFullscreen}
        />
      ) : (
        <Typography variant="body_short" style={{ margin: "1rem" }}>
          No images match this status in the selected split.
        </Typography>
      )}
    </>
  );
}
