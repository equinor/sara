import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import { Typography } from "@equinor/eds-core-react";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import type {
  BenchmarkImageResult,
  BenchmarkPredictionPoint,
  BenchmarkRunConfiguration,
} from "../../../../api/benchmarkClient";
import DashboardPanel from "../../../../components/DashboardPanel";
import SegmentedToggle from "../../../../components/SegmentedToggle";
import { formatNumber, formatPercent } from "../benchmarkFormatting";
import { getRowVideoName } from "./benchmarkPerImageTableLogic";
import {
  buildScatterGeometry,
  drawScatterCanvas,
  extractConfidenceThreshold,
  findNearestScatterPoint,
  formatAreaPercentDetail,
  formatBrightnessValue,
  hasMeanBrightness,
  projectScatterPoints,
  SCATTER_FP_COLOR,
  SCATTER_PLOT_HEIGHT,
  SCATTER_TP_COLOR,
  type ProjectedScatterPoint,
  type ScatterXMetric,
  type ScatterXScale,
} from "./benchmarkPredictionScatterLogic";

const PanelBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
`;

const HeaderRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
`;

const ControlsGroup = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
`;

const SeriesToggleButton = styled.button<{ $active: boolean; $color: string }>`
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.25rem 0.6rem;
  border-radius: 999px;
  border: 1px solid
    ${(p) => (p.$active ? p.$color : tokens.colors.ui.background__medium.hex)};
  background: ${(p) =>
    p.$active ? "rgba(0, 0, 0, 0.03)" : "transparent"};
  color: ${(p) =>
    p.$active
      ? tokens.colors.text.static_icons__default.hex
      : tokens.colors.text.static_icons__tertiary.hex};
  font-size: 0.78rem;
  font-weight: 500;
  cursor: pointer;
  opacity: ${(p) => (p.$active ? 1 : 0.6)};

  &:hover {
    opacity: 1;
  }
`;

const LegendDot = styled.span<{ $color: string }>`
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: ${(p) => p.$color};
  flex-shrink: 0;
`;

const CanvasContainer = styled.div<{ $clickable: boolean }>`
  position: relative;
  width: 100%;
  height: ${SCATTER_PLOT_HEIGHT}px;
  cursor: ${(p) => (p.$clickable ? "pointer" : "default")};
`;

const PlotCanvas = styled.canvas`
  display: block;
  width: 100%;
  height: 100%;
`;

const TooltipCard = styled.div`
  position: absolute;
  pointer-events: none;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 200px;
  max-width: 300px;
  padding: 0.45rem 0.65rem;
  border-radius: 6px;
  background: rgba(17, 24, 39, 0.94);
  color: #ffffff;
  font-size: 0.75rem;
  line-height: 1.35;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  border: 1px solid rgba(255, 255, 255, 0.16);
`;

const TooltipHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-weight: 600;
`;

const TooltipMeta = styled.div`
  color: rgba(255, 255, 255, 0.78);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const FooterHint = styled(Typography)`
  color: ${tokens.colors.text.static_icons__tertiary.hex};
`;

const X_METRIC_OPTIONS: { value: ScatterXMetric; label: string }[] = [
  { value: "size", label: "Confidence vs. size" },
  { value: "brightness", label: "Confidence vs. brightness" },
];

const X_SCALE_OPTIONS: { value: ScatterXScale; label: string }[] = [
  { value: "log", label: "Log X" },
  { value: "linear", label: "Linear X" },
];

function computeScatterTooltipStyle(
  hovered: ProjectedScatterPoint,
  containerWidth: number,
  containerHeight: number
): CSSProperties {
  const style: CSSProperties = {};
  if (hovered.x > containerWidth * 0.62) {
    style.right = `${Math.max(8, containerWidth - hovered.x + 12)}px`;
  } else {
    style.left = `${Math.max(8, hovered.x + 12)}px`;
  }

  if (hovered.y < 120) {
    style.top = `${Math.max(8, hovered.y + 12)}px`;
  } else {
    style.bottom = `${Math.max(8, containerHeight - hovered.y + 12)}px`;
  }
  return style;
}

function formatImageLocation(
  point: BenchmarkPredictionPoint,
  imageRow?: BenchmarkImageResult
): string {
  if (!imageRow) return `Image #${point.imageId}`;
  const videoName = getRowVideoName(imageRow);
  const frameIndex = imageRow.attributes?.frame_index;
  if (videoName && typeof frameIndex === "number") {
    return `${videoName} · Frame ${frameIndex} (#${point.imageId})`;
  }
  if (videoName) {
    return `${videoName} (#${point.imageId})`;
  }
  return `${imageRow.file_name} (#${point.imageId})`;
}

interface BenchmarkPredictionScatterPanelProps {
  points: BenchmarkPredictionPoint[] | undefined;
  isLoading: boolean;
  errorMessage?: string | null;
  matchingItems: BenchmarkImageResult[];
  configuration?: BenchmarkRunConfiguration | null;
  onSelectImage: (imageId: number) => void;
}

export default function BenchmarkPredictionScatterPanel({
  points,
  isLoading,
  errorMessage,
  matchingItems,
  configuration,
  onSelectImage,
}: BenchmarkPredictionScatterPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(760);
  const [xMetric, setXMetric] = useState<ScatterXMetric>("size");
  const [xScale, setXScale] = useState<ScatterXScale>("log");
  const [showTp, setShowTp] = useState(true);
  const [showFp, setShowFp] = useState(true);
  const [hovered, setHovered] = useState<ProjectedScatterPoint | null>(null);

  const imageById = useMemo(() => {
    const map = new Map<number, BenchmarkImageResult>();
    for (const item of matchingItems) {
      map.set(item.image_id, item);
    }
    return map;
  }, [matchingItems]);

  const hasAnyBrightnessData = useMemo(
    () => Boolean(points?.some(hasMeanBrightness)),
    [points]
  );

  const matchingPoints = useMemo(() => {
    if (!points || points.length === 0) return [];
    if (matchingItems.length === 0) return [];
    return points.filter((point) => imageById.has(point.imageId));
  }, [points, matchingItems.length, imageById]);

  const metricPoints = useMemo(
    () =>
      xMetric === "brightness"
        ? matchingPoints.filter(hasMeanBrightness)
        : matchingPoints,
    [matchingPoints, xMetric]
  );

  const hasPlottedPoints = metricPoints.length > 0;

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const updateWidth = () => {
      const nextWidth = Math.round(element.getBoundingClientRect().width);
      if (nextWidth > 0) {
        setContainerWidth(nextWidth);
      }
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(element);
    return () => observer.disconnect();
  }, [isLoading, hasPlottedPoints]);

  const { tpCount, fpCount } = useMemo(() => {
    let tp = 0;
    let fp = 0;
    for (const point of metricPoints) {
      if (point.isTruePositive) tp += 1;
      else fp += 1;
    }
    return { tpCount: tp, fpCount: fp };
  }, [metricPoints]);

  const visiblePoints = useMemo(
    () =>
      metricPoints.filter((point) =>
        point.isTruePositive ? showTp : showFp
      ),
    [metricPoints, showTp, showFp]
  );

  const geometry = useMemo(
    () =>
      buildScatterGeometry(
        metricPoints,
        xMetric,
        xScale,
        containerWidth,
        SCATTER_PLOT_HEIGHT
      ),
    [metricPoints, xMetric, xScale, containerWidth]
  );

  const projectedPoints = useMemo(
    () => projectScatterPoints(visiblePoints, geometry),
    [visiblePoints, geometry]
  );

  const confidenceThreshold = useMemo(
    () => extractConfidenceThreshold(configuration),
    [configuration]
  );

  useEffect(() => {
    setHovered(null);
  }, [projectedPoints]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || containerWidth <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(containerWidth * dpr);
    canvas.height = Math.round(SCATTER_PLOT_HEIGHT * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawScatterCanvas(
      ctx,
      geometry,
      projectedPoints,
      hovered,
      confidenceThreshold
    );
  }, [containerWidth, geometry, projectedPoints, hovered, confidenceThreshold]);

  if (errorMessage) {
    return null;
  }

  if (!isLoading && (!points || points.length === 0)) {
    return null;
  }

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const element = containerRef.current;
    if (!element || projectedPoints.length === 0) return;
    const rect = element.getBoundingClientRect();
    const pointerX = event.clientX - rect.left;
    const pointerY = event.clientY - rect.top;
    const match = findNearestScatterPoint(projectedPoints, pointerX, pointerY);
    setHovered((previous) => (previous === match ? previous : match));
  };

  const handleMouseLeave = () => {
    setHovered(null);
  };

  const handleClick = () => {
    if (hovered) {
      onSelectImage(hovered.point.imageId);
    }
  };

  const panelTitle =
    xMetric === "size"
      ? "Prediction confidence vs. size"
      : "Prediction confidence vs. box brightness";

  const emptyStateMessage =
    xMetric === "brightness" && !hasAnyBrightnessData
      ? "No predicted box brightness data was recorded for this run."
      : "No predictions match the current filters.";

  return (
    <DashboardPanel title={panelTitle} style={{ marginBottom: "1rem" }}>
      {isLoading ? (
        <Typography variant="body_short">
          Loading prediction scatter plot…
        </Typography>
      ) : (
        <PanelBody>
          <HeaderRow>
            <ControlsGroup>
              <SegmentedToggle<ScatterXMetric>
                value={xMetric}
                onChange={setXMetric}
                options={X_METRIC_OPTIONS}
              />
              {xMetric === "size" && (
                <SegmentedToggle<ScatterXScale>
                  value={xScale}
                  onChange={setXScale}
                  options={X_SCALE_OPTIONS}
                />
              )}
              <SeriesToggleButton
                type="button"
                $active={showTp}
                $color={SCATTER_TP_COLOR}
                aria-pressed={showTp}
                onClick={() => setShowTp((v) => !v)}
              >
                <LegendDot $color={SCATTER_TP_COLOR} />
                Successful ({tpCount})
              </SeriesToggleButton>
              <SeriesToggleButton
                type="button"
                $active={showFp}
                $color={SCATTER_FP_COLOR}
                aria-pressed={showFp}
                onClick={() => setShowFp((v) => !v)}
              >
                <LegendDot $color={SCATTER_FP_COLOR} />
                False positive ({fpCount})
              </SeriesToggleButton>
            </ControlsGroup>

            <Typography variant="meta">
              {metricPoints.length} predictions across {matchingItems.length}{" "}
              matching images
            </Typography>
          </HeaderRow>

          {metricPoints.length === 0 ? (
            <Typography variant="body_short">{emptyStateMessage}</Typography>
          ) : (
            <CanvasContainer
              ref={containerRef}
              $clickable={hovered !== null}
              onMouseMove={handleMouseMove}
              onMouseLeave={handleMouseLeave}
              onClick={handleClick}
            >
              <PlotCanvas ref={canvasRef} />
              {hovered && (
                <TooltipCard
                  style={computeScatterTooltipStyle(
                    hovered,
                    containerWidth,
                    SCATTER_PLOT_HEIGHT
                  )}
                >
                  <TooltipHeader>
                    <LegendDot
                      $color={
                        hovered.point.isTruePositive
                          ? SCATTER_TP_COLOR
                          : SCATTER_FP_COLOR
                      }
                    />
                    {hovered.point.isTruePositive
                      ? "Successful prediction"
                      : "False positive"}
                  </TooltipHeader>
                  <div>
                    Confidence: {formatPercent(hovered.point.score)} (
                    {formatNumber(hovered.point.score, 3)})
                  </div>
                  <div>
                    Prediction size:{" "}
                    {formatAreaPercentDetail(hovered.point.relativeArea)} of
                    image
                  </div>
                  {hasMeanBrightness(hovered.point) && (
                    <div>
                      Box brightness:{" "}
                      {formatBrightnessValue(hovered.point.meanBrightness)}
                    </div>
                  )}
                  <div>
                    Max bbox IoU: {formatNumber(hovered.point.maxIou, 3)}
                  </div>
                  <TooltipMeta>
                    {formatImageLocation(
                      hovered.point,
                      imageById.get(hovered.point.imageId)
                    )}
                  </TooltipMeta>
                  <TooltipMeta>Click point to inspect image</TooltipMeta>
                </TooltipCard>
              )}
            </CanvasContainer>
          )}

          <FooterHint variant="meta">
            Hover a point for details · Click a point to open that image ·
            Successful predictions overlap a ground-truth person (bbox IoU ≥
            0.1).
          </FooterHint>
        </PanelBody>
      )}
    </DashboardPanel>
  );
}
