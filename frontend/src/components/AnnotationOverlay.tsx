import { useLayoutEffect, useRef } from "react";
import type { BenchmarkCocoAnnotation } from "../api/benchmarkClient";
import { drawCocoAnnotations, type OverlayColor } from "../utils/cocoMask";

interface Props {
  width: number;
  height: number;
  layers: { annotations: BenchmarkCocoAnnotation[]; color: OverlayColor }[];
  showBoxes: boolean;
  showMasks: boolean;
}

export default function AnnotationOverlay({ width, height, layers, showBoxes, showMasks }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || !width || !height) return;
    ctx.clearRect(0, 0, width, height);
    for (const layer of layers) {
      if (layer.annotations.length) {
        drawCocoAnnotations(ctx, width, height, layer.annotations, layer.color, {
          showMasks,
          showBoxes,
        });
      }
    }
  }, [width, height, layers, showBoxes, showMasks]);
  return (
    <canvas
      ref={canvas}
      width={width}
      height={height}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
      }}
    />
  );
}
