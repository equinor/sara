import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Icon } from "@equinor/eds-core-react";
import { chevron_left, chevron_right, pause, play, view_carousel } from "@equinor/eds-icons";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import { imageOptions } from "../../api/datasetClient";
import FrameCanvas from "./FrameCanvas";
import { frameStatus, type Sequence } from "./sequences";

Icon.add({ chevron_left, chevron_right, pause, play, view_carousel });

const Controls = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  padding: 0.5rem 0.75rem;
  font-size: 0.875rem;
  border-top: 1px solid ${tokens.colors.ui.background__medium.hex};
  > div {
    flex: 1;
    min-width: 0;
  }
  input[type="range"] {
    width: 100%;
    margin: 0;
  }
  input[type="number"],
  select {
    color: inherit;
    border: none;
    background: ${tokens.colors.ui.background__light.hex};
    padding: 0.4rem;
  }
  input[type="number"] {
    width: 4.5rem;
  }
`;

const Filmstrip = styled.div`
  display: flex;
  gap: 0.5rem;
  justify-content: center;
  padding-bottom: 0.5rem;
  button {
    padding: 2px;
    border: 2px solid transparent;
    background: none;
    cursor: pointer;
  }
  button[aria-current="true"] {
    border-color: ${tokens.colors.interactive.primary__resting.hex};
  }
  canvas {
    display: block;
    width: 5rem;
    height: 3rem;
    object-fit: cover;
  }
`;

function Thumbnail({ path, fileName }: { path: string; fileName: string }) {
  const image = useQuery(imageOptions(path, fileName));
  return image.data ? (
    <FrameCanvas bitmap={image.data} name={fileName} thumbnail />
  ) : (
    <span>{image.error ? "Unavailable" : "…"}</span>
  );
}

interface Props {
  path: string;
  sequence: Sequence;
  index: number;
  playing: boolean;
  fps: number;
  setFps: (fps: number) => void;
  jump: (index: number) => void;
  togglePlayback: () => void;
}

export default function Timeline({
  path,
  sequence,
  index,
  playing,
  fps,
  setFps,
  jump,
  togglePlayback,
}: Props) {
  const { video, frames } = sequence;
  const windowed = !video && sequence.total != null;
  const unfinished = video ? frames.findIndex((f, i) => i > index && !f.complete) : -1;
  const next = unfinished >= 0 ? unfinished : frames.findIndex((f, i) => i < index && !f.complete);
  const [filmstrip, setFilmstrip] = useState(false);
  const first = Math.max(0, Math.min(index - 3, frames.length - 7));
  const markers = useMemo(
    () =>
      frames.map(
        (frame, i) =>
          frame.labelStatus && (
            <rect
              key={i}
              x={i}
              width="1"
              height="4"
              fill={
                frame.labelStatus === "reviewed"
                  ? tokens.colors.interactive.primary__resting.hex
                  : frame.complete || frame.labelStatus === "in_progress"
                    ? tokens.colors.interactive.warning__resting.hex
                    : tokens.colors.ui.background__medium.hex
              }
            >
              <title>
                {frameStatus(frame)} · {frame.annotationCount} objects
              </title>
            </rect>
          ),
      ),
    [frames],
  );

  return (
    <>
      <Controls>
        <Button
          variant="ghost_icon"
          aria-label="Previous"
          title="Previous (←)"
          disabled={!index}
          onClick={() => jump(index - 1)}
        >
          <Icon name="chevron_left" />
        </Button>
        {video && (
          <Button
            variant="ghost_icon"
            aria-label={playing ? "Pause" : "Play"}
            title="Play / pause (Space)"
            onClick={togglePlayback}
          >
            <Icon name={playing ? "pause" : "play"} />
          </Button>
        )}
        <Button
          variant="ghost_icon"
          aria-label="Next"
          title="Next (→)"
          disabled={index === frames.length - 1}
          onClick={() => jump(index + 1)}
        >
          <Icon name="chevron_right" />
        </Button>
        {windowed ? (
          <span>
            Image {(sequence.offset ?? 0) + index + 1} / {sequence.total}
          </span>
        ) : (
          <label>
            {video ? "Frame" : "Image"}{" "}
            <input
              key={index}
              type="number"
              min={1}
              max={frames.length}
              defaultValue={index + 1}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              onBlur={(e) => {
                const target = e.target.valueAsNumber;
                if (Number.isInteger(target) && target >= 1 && target <= frames.length)
                  jump(target - 1);
                else e.target.value = String(index + 1);
              }}
            />{" "}
            / {frames.length}
          </label>
        )}
        <div>
          {!windowed && (
            <>
              <input
                aria-label="Seek"
                type="range"
                min={0}
                max={frames.length - 1}
                value={index}
                onChange={(e) => jump(e.target.valueAsNumber)}
              />
              <svg
                width="100%"
                height="4"
                viewBox={`0 0 ${frames.length} 4`}
                preserveAspectRatio="none"
                role="img"
                aria-label="Frame review status"
              >
                <title>Reviewed, in progress and unlabelled frames</title>
                {markers}
              </svg>
            </>
          )}
        </div>
        {video && next >= 0 && (
          <Button variant="ghost" onClick={() => jump(next)}>
            Next unfinished frame
          </Button>
        )}
        {video ? (
          <select
            aria-label="Playback speed"
            value={fps}
            onChange={(e) => setFps(Number(e.target.value))}
          >
            {[1, 2, 5, 10].map((speed) => (
              <option key={speed} value={speed}>
                {speed} fps
              </option>
            ))}
          </select>
        ) : (
          <Button
            variant="ghost_icon"
            aria-label="Toggle filmstrip"
            aria-pressed={filmstrip}
            onClick={() => setFilmstrip(!filmstrip)}
          >
            <Icon name="view_carousel" />
          </Button>
        )}
      </Controls>
      {filmstrip && (
        <Filmstrip>
          {frames.slice(first, first + 7).map((frame, i) => (
            <button
              key={frame.fileName}
              title={frame.fileName}
              aria-current={first + i === index}
              onClick={() => jump(first + i)}
            >
              <Thumbnail path={frame.path ?? path} fileName={frame.fileName} />
            </button>
          ))}
        </Filmstrip>
      )}
    </>
  );
}
