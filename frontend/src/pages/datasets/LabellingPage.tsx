import { useRef, useState } from "react";
import { useOutletContext, useSearchParams } from "react-router";
import { Button } from "@equinor/eds-core-react";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import type { BenchmarkDataset } from "../../api/benchmarkClient";
import { mediaPath } from "../../api/mediaClient";
import { FilterSelect, Surface } from "../../components/Styles";
import SourceBrowser from "./SourceBrowser";
import MediaOverview, { type ReturnPosition } from "./media/MediaOverview";
import MediaViewer from "./media/MediaViewer";

const Workspace = styled(Surface)`
  height: max(470px, calc(100dvh - 270px));
  accent-color: ${tokens.colors.interactive.primary__resting.hex};
  display: flex;
  flex-direction: column;
  overflow: hidden;
  &:fullscreen {
    height: 100dvh;
  }
  > header {
    > strong {
      overflow-wrap: anywhere;
    }
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
    padding: 0.5rem 0.75rem;
    border-bottom: 1px solid ${tokens.colors.ui.background__medium.hex};
    > div {
      width: 14rem;
    }
  }
`;

export default function LabellingPage() {
  const project = useOutletContext<BenchmarkDataset>();
  const [params, setParams] = useSearchParams();
  const workspace = useRef<HTMLDivElement>(null);
  const [position, remember] = useState<ReturnPosition>();
  const versions = [...project.versions].sort((a, b) =>
    b.localeCompare(a, undefined, { numeric: true }),
  );
  const version = params.get("version") || versions[0];
  const folder =
    params.get("folder") ?? (!version || params.has("file") ? "raw-source-data" : null);
  function fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void workspace.current?.requestFullscreen();
  }
  if (folder) {
    const browse = (name: string) =>
      setParams(version ? { version, folder: name } : { folder: name });
    return (
      <Workspace ref={workspace}>
        <header>
          {version && (
            <Button variant="ghost" onClick={() => setParams({ version })}>
              ← Labelling
            </Button>
          )}
          <FilterSelect
            id="media-source"
            label="Source media"
            value={folder}
            onChange={(e) => browse(e.target.value)}
          >
            <option value="raw-source-data">Raw source data</option>
            <option value="processed-source-data">Processed source data</option>
          </FilterSelect>
          {params.has("file") && (
            <Button
              variant="ghost"
              onClick={() => {
                const url = new URLSearchParams(params);
                url.delete("file");
                setParams(url);
              }}
            >
              ← Browse media
            </Button>
          )}
        </header>
        <SourceBrowser
          key={folder}
          datasetId={project.id}
          folder={folder}
          onFullscreen={fullscreen}
        />
      </Workspace>
    );
  }
  const path = mediaPath(project.id, version);
  if (params.has("image"))
    return (
      <Workspace ref={workspace}>
        <MediaViewer key={path} path={path} version={version} onFullscreen={fullscreen} />
      </Workspace>
    );
  return (
    <MediaOverview
      key={path}
      path={path}
      versions={versions}
      version={version}
      position={position}
      remember={remember}
    />
  );
}
