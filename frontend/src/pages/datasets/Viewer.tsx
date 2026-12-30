import { useEffect, useMemo, useState } from "react";
import styled from "styled-components";
import type { BenchmarkCocoAnnotation as Annotation } from "../../api/benchmarkClient";
import { useBufferedFrame } from "./useBufferedFrame";
import { mediaKey, type Sequence } from "./sequences";
import ObjectPanel from "./ObjectPanel";
import Timeline from "./Timeline";
import Viewport from "./Viewport";

const Workbench = styled.div`
  display: grid;
  grid-template-columns: 3.25rem minmax(0, 1fr) clamp(14rem, 20vw, 20rem);
  flex: 1;
  min-height: 0;
  grid-template-rows: minmax(0, 1fr);
  @media (max-width: 720px) {
    grid-template-columns: 3rem minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) 9rem;
    aside {
      grid-column: span 2;
    }
  }
`;

interface Props {
  path: string;
  revision: string;
  sequence: Sequence;
  index: number;
  onChange: (key: string, index: number) => void;
  onReady?: (image?: string) => void;
  onFullscreen: () => void;
}

export default function Viewer({
  path,
  revision,
  sequence,
  index,
  onChange,
  onFullscreen,
  onReady,
}: Props) {
  const { frames, video } = sequence;
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [fps, setFps] = useState(5);
  const playing = playhead !== null;
  const current = Math.min(playhead ?? index, frames.length - 1);
  const { image, bitmap, ready, error, annotations } = useBufferedFrame(
    path,
    revision,
    sequence,
    current,
    playing,
  );
  const [selected, select] = useState<Annotation>();
  const [hovered, hover] = useState<Annotation>();
  const [hidden, setHidden] = useState(new Set<number>());
  const [filter, setCategory] = useState("");
  const [boxes, setBoxes] = useState(true);
  const [masks, setMasks] = useState(true);
  const [opacity, setOpacity] = useState(40);

  useEffect(() => {
    onReady?.(ready && !error && !playing ? image.fileName : undefined);
  }, [onReady, image.fileName, playing, ready, error]);

  useEffect(() => {
    select(undefined);
    hover(undefined);
    setHidden(new Set());
  }, [image.fileName]);

  const categories = useMemo(
    () => [
      ...new Set(
        Object.values(annotations ?? {})
          .flat()
          .map((item) => item.categoryName),
      ),
    ],
    [annotations],
  );
  const category = categories.includes(filter) ? filter : "";
  const objects = useMemo(() => {
    const items = image.id == null ? [] : (annotations?.[image.id] ?? []);
    return category ? items.filter((item) => item.categoryName === category) : items;
  }, [image, annotations, category]);
  const visible = useMemo(() => objects.filter((item) => !hidden.has(item.id)), [objects, hidden]);
  const toggle = (id: number) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  function jump(target: number) {
    if (!frames[target]) return;
    setPlayhead(null);
    onChange(mediaKey(frames[target]), target);
  }
  function togglePlayback() {
    if (playing) jump(current);
    else if (video) setPlayhead(current === frames.length - 1 ? 0 : current);
  }

  useEffect(() => {
    if (!playing) return;
    if (error || current === frames.length - 1) {
      jump(current);
      return;
    }
    if (!ready) return;
    const timer = window.setTimeout(() => setPlayhead(current + 1), 1000 / fps);
    return () => window.clearTimeout(timer);
  }, [playing, current, ready, fps, error, frames]);

  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input, select, textarea, [role="tab"], [contenteditable]')
      )
        return;
      if (event.key === "ArrowLeft") jump(current - 1);
      else if (event.key === "ArrowRight") jump(current + 1);
      else if (event.key === " " && video && !(event.target instanceof HTMLButtonElement))
        togglePlayback();
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  });

  const emptyText =
    image.id == null
      ? "Source preview. Select a dataset version to see its annotations."
      : !annotations
        ? "Loading objects…"
        : image.labelStatus === "unlabelled"
          ? "Awaiting labelling"
          : "No objects on this frame";
  return (
    <>
      <Workbench>
        <Viewport
          {...{ image, bitmap, select, boxes, masks, opacity, onFullscreen, error }}
          loading={!ready}
          objects={visible}
          highlight={hovered ?? selected}
        />
        <ObjectPanel
          {...{
            objects,
            selected,
            hidden,
            select,
            hover,
            toggle,
            boxes,
            masks,
            opacity,
            category,
            categories,
            setBoxes,
            setMasks,
            setOpacity,
            setCategory,
            emptyText,
          }}
        />
      </Workbench>
      <Timeline
        {...{ path, sequence, playing, fps, setFps, jump, togglePlayback }}
        index={current}
      />
    </>
  );
}
