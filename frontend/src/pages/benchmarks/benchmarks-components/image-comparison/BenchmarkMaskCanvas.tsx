import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { Typography } from "@equinor/eds-core-react";
import styled from "styled-components";
import { drawCocoAnnotations, type OverlayColor } from "../../../../utils/cocoMask";
import {
  computeBoxOutlineStyle,
  computeTooltipPosition,
  extractHoverablePredictionBoxes,
  findHoveredPredictionBox,
  formatPredictionTooltip,
  type HoverablePredictionBox,
  type OverlayLayer,
} from "./benchmarkPredictionHover";

export type { OverlayLayer };

export const GT_COLOR: OverlayColor = {
  fill: [0, 170, 90, 110],
  stroke: "#00c864",
};

export const PRED_COLOR: OverlayColor = {
  fill: [235, 0, 80, 110],
  stroke: "#ff2a6d",
};

export const REF_COLOR: OverlayColor = {
  fill: [0, 180, 216, 100],
  stroke: "#00d4ff",
};

export const LegendSwatch = styled.span<{ $color: string }>`
  display: inline-block;
  width: 12px;
  height: 12px;
  border-radius: 2px;
  background: ${(p) => p.$color};
  margin-right: 0.35rem;
  vertical-align: middle;
`;

const StageWrapper = styled.div`
  position: relative;
  width: 100%;
  background: #111;
  border-radius: 4px;
  overflow: hidden;
`;

const BaseImage = styled.img`
  display: block;
  width: 100%;
  height: auto;
`;

const OverlayCanvas = styled.canvas`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
`;

const HoveredBoxOutline = styled.div<{ $color: string }>`
  position: absolute;
  pointer-events: none;
  box-sizing: border-box;
  border: 2px solid #ffffff;
  box-shadow: 0 0 0 2px ${(p) => p.$color};
  border-radius: 2px;
  z-index: 1;
`;

const HoverTooltip = styled.div`
  position: absolute;
  pointer-events: none;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.25rem 0.55rem;
  border-radius: 4px;
  background: rgba(17, 24, 39, 0.92);
  color: #ffffff;
  font-size: 0.75rem;
  font-weight: 500;
  line-height: 1.3;
  white-space: nowrap;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
  border: 1px solid rgba(255, 255, 255, 0.2);
`;

const TooltipSwatch = styled.span<{ $color: string }>`
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  background: ${(p) => p.$color};
  flex-shrink: 0;
`;

interface BenchmarkMaskCanvasProps {
  title?: string;
  imageUrl: string;
  width: number;
  height: number;
  layers: OverlayLayer[];
  showMasks: boolean;
  showBoxes: boolean;
}

export default function BenchmarkMaskCanvas({
  title,
  imageUrl,
  width,
  height,
  layers,
  showMasks,
  showBoxes,
}: BenchmarkMaskCanvasProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredBox, setHoveredBox] = useState<HoverablePredictionBox | null>(
    null
  );

  const hoverableBoxes = useMemo(
    () =>
      showBoxes || showMasks ? extractHoverablePredictionBoxes(layers) : [],
    [layers, showBoxes, showMasks]
  );

  useEffect(() => {
    setHoveredBox(null);
  }, [imageUrl, hoverableBoxes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    for (const layer of layers) {
      drawCocoAnnotations(ctx, width, height, layer.annotations, layer.color, {
        showMasks,
        showBoxes,
      });
    }
  }, [width, height, layers, showMasks, showBoxes]);

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    if (hoverableBoxes.length === 0 || width <= 0 || height <= 0) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const imageX = ((event.clientX - rect.left) / rect.width) * width;
    const imageY = ((event.clientY - rect.top) / rect.height) * height;
    const match = findHoveredPredictionBox(hoverableBoxes, imageX, imageY);
    setHoveredBox((previous) => (previous === match ? previous : match));
  };

  const handleMouseLeave = () => {
    setHoveredBox(null);
  };

  return (
    <div>
      {title && (
        <Typography variant="h6" style={{ marginBottom: "0.4rem" }}>
          {title}
        </Typography>
      )}
      <StageWrapper
        ref={stageRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      >
        <BaseImage src={imageUrl} alt={title ?? "Benchmark image"} />
        <OverlayCanvas ref={canvasRef} />
        {hoveredBox && width > 0 && height > 0 && (
          <>
            <HoveredBoxOutline
              $color={hoveredBox.color}
              style={computeBoxOutlineStyle(hoveredBox.bbox, width, height)}
            />
            <HoverTooltip
              style={computeTooltipPosition(hoveredBox.bbox, width, height)}
            >
              <TooltipSwatch $color={hoveredBox.color} />
              {formatPredictionTooltip(hoveredBox.annotation)}
            </HoverTooltip>
          </>
        )}
      </StageWrapper>
    </div>
  );
}
