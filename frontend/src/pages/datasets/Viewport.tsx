import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Button, Icon, Progress } from "@equinor/eds-core-react";
import { fullscreen, mouse, pan_tool, select_all, zoom_in, zoom_out } from "@equinor/eds-icons";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import type { BenchmarkCocoAnnotation as Annotation } from "../../api/benchmarkClient";
import type { DatasetImage } from "../../api/datasetClient";
import AnnotationOverlay from "../../components/AnnotationOverlay";
import type { OverlayColor } from "../../utils/cocoMask";
import { pickObject } from "./objects";
import { frameStatus } from "./sequences";
import FrameCanvas from "./FrameCanvas";

Icon.add({ fullscreen, mouse, pan_tool, select_all, zoom_in, zoom_out });

const Tools = styled.div`
  display: flex;
  align-items: center;
  flex-direction: column;
  padding: 0.5rem 0.25rem;
  gap: 0.4rem;
  overflow-y: auto;
  button[aria-pressed="true"] {
    background: ${tokens.colors.interactive.primary__hover_alt.hex};
  }
  span {
    font-size: 0.72rem;
  }
  hr {
    width: 75%;
    border: 0;
    border-top: 1px solid ${tokens.colors.ui.background__medium.hex};
  }
`;

const Stage = styled.div`
  container-type: size;
  position: relative;
  display: grid;
  place-items: center;
  overflow: hidden;
  user-select: none;
  touch-action: none;
  background: #182126;
  color: white;
  canvas:first-child {
    display: block;
    width: 100%;
    max-height: 100cqh;
    object-fit: contain;
  }
  small {
    position: absolute;
    bottom: 0.65rem;
    left: 0.75rem;
    padding: 0.25rem 0.5rem;
    border-radius: 4px;
    background: #111a;
    pointer-events: none;
    max-width: 90%;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
`;

const fit = { zoom: 1, x: 0, y: 0 };

function useViewport() {
  const stage = useRef<HTMLDivElement>(null);
  const [view, setView] = useState(fit);
  const [pan, setPan] = useState(false);
  const drag = useRef<{ x: number; y: number } | null>(null);

  function zoom(factor: number, x = 0, y = 0) {
    setView((prev) => {
      const next = Math.min(16, Math.max(1, prev.zoom * factor));
      const ratio = next / prev.zoom;
      return next === 1
        ? fit
        : { zoom: next, x: x + (prev.x - x) * ratio, y: y + (prev.y - y) * ratio };
    });
  }
  useEffect(() => {
    const element = stage.current!;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      const rect = element.getBoundingClientRect();
      zoom(
        Math.exp(-e.deltaY * 0.002),
        e.clientX - rect.left - rect.width / 2,
        e.clientY - rect.top - rect.height / 2,
      );
    }
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, []);

  function start(e: PointerEvent<HTMLDivElement>) {
    if (!pan && e.button !== 1) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX - view.x, y: e.clientY - view.y };
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (drag.current)
      setView({ ...view, x: e.clientX - drag.current.x, y: e.clientY - drag.current.y });
  }
  return {
    stage,
    view,
    pan,
    setPan,
    zoom,
    reset: () => setView(fit),
    start,
    move,
    stop: () => {
      drag.current = null;
    },
  };
}

interface Props {
  image: DatasetImage;
  bitmap?: ImageBitmap;
  loading: boolean;
  objects: Annotation[];
  highlight?: Annotation;
  select: (item?: Annotation) => void;
  boxes: boolean;
  masks: boolean;
  opacity: number;
  error?: string;
  onFullscreen: () => void;
}

export default function Viewport({
  image,
  bitmap,
  loading,
  objects,
  highlight,
  select,
  boxes,
  masks,
  opacity,
  error,
  onFullscreen,
}: Props) {
  const { stage, view, pan, setPan, zoom, reset, start, move, stop } = useViewport();
  const width = image.width || bitmap?.width;
  const height = image.height || bitmap?.height;
  const layers = useMemo(() => {
    const alpha = Math.round((255 * opacity) / 100);
    const normal: OverlayColor = { fill: [0, 200, 154, alpha], stroke: "#29efbc" };
    const active: OverlayColor = { fill: [255, 193, 42, alpha], stroke: "#ffd15b" };
    return [
      { color: normal, annotations: objects.filter((item) => item !== highlight) },
      { color: active, annotations: objects.filter((item) => item === highlight) },
    ];
  }, [objects, highlight, opacity]);

  function tool(icon: string, title: string, action: () => void, pressed?: boolean) {
    return (
      <Button
        variant="ghost_icon"
        title={title}
        aria-label={title}
        aria-pressed={pressed}
        onClick={action}
      >
        <Icon name={icon} />
      </Button>
    );
  }

  return (
    <>
      <Tools aria-label="Viewer tools">
        {tool("mouse", "Select object", () => setPan(false), !pan)}
        {tool("pan_tool", "Pan", () => setPan(true), pan)}
        <hr />
        {tool("zoom_in", "Zoom in", () => zoom(1.25))}
        <span>{Math.round(view.zoom * 100)}%</span>
        {tool("zoom_out", "Zoom out", () => zoom(0.8))}
        {tool("select_all", "Fit image", reset)}
        {tool("fullscreen", "Toggle fullscreen", onFullscreen)}
      </Tools>
      <Stage
        ref={stage}
        style={{ cursor: pan ? "grab" : "default" }}
        onPointerDown={start}
        onPointerMove={move}
        onLostPointerCapture={stop}
      >
        {error ? (
          <div role="alert">{error}</div>
        ) : !bitmap ? (
          <Progress.Circular size={32} />
        ) : (
          <div
            style={{
              position: "relative",
              width: width && height ? `min(100cqw, ${(100 * width) / height}cqh)` : "100cqw",
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
            }}
            onClick={(e) => {
              if (pan || !width || !height) return;
              const rect = e.currentTarget.getBoundingClientRect();
              select(
                pickObject(
                  objects,
                  ((e.clientX - rect.left) * width) / rect.width,
                  ((e.clientY - rect.top) * height) / rect.height,
                  boxes,
                  masks,
                ),
              );
            }}
          >
            <FrameCanvas bitmap={bitmap} name={image.fileName} />
            {image.id !== null && width && height && (
              <AnnotationOverlay
                width={width}
                height={height}
                layers={layers}
                showBoxes={boxes}
                showMasks={masks}
              />
            )}
          </div>
        )}
        <small>
          {image.labelStatus && (
            <strong style={{ textTransform: "capitalize" }}>
              {frameStatus(image)} ·{" "}
            </strong>
          )}
          {image.fileName} {width && height ? ` · ${width} × ${height}` : ""}{" "}
          {loading && !error && " · Loading…"}
        </small>
      </Stage>
    </>
  );
}
