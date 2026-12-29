import type { BenchmarkCocoAnnotation as Annotation } from "../../api/benchmarkClient";
import { decodeCompressedRleCounts } from "../../utils/cocoMask";

export function geometry(annotation: Annotation) {
  const seg = annotation.segmentation;
  if (Array.isArray(seg) && seg.length) return "Polygon";
  return seg && !Array.isArray(seg) ? "Mask" : "Box";
}

function insideMask({ segmentation }: Annotation, x: number, y: number) {
  if (!segmentation) return false;
  if (Array.isArray(segmentation)) {
    return segmentation.some((polygon) => {
      let inside = false;
      for (let i = 0, j = polygon.length - 2; i < polygon.length; j = i, i += 2) {
        const y1 = polygon[i + 1];
        const y2 = polygon[j + 1];
        if (y1 > y === y2 > y) continue;
        const crossingX = polygon[i] + ((polygon[j] - polygon[i]) * (y - y1)) / (y2 - y1);
        if (x < crossingX) inside = !inside;
      }
      return inside;
    });
  }
  const counts =
    typeof segmentation.counts === "string"
      ? decodeCompressedRleCounts(segmentation.counts)
      : segmentation.counts;
  let offset = Math.floor(x) * segmentation.size[0] + Math.floor(y);
  for (let run = 0; run < counts.length; run++) {
    offset -= counts[run];
    if (offset < 0) return run % 2 === 1;
  }
  return false;
}

export function pickObject(
  objects: Annotation[],
  x: number,
  y: number,
  boxes: boolean,
  masks: boolean,
) {
  const hits = objects
    .filter(({ bbox }) => {
      if (!bbox) return masks;
      const [left, top, width, height] = bbox;
      return x >= left && x <= left + width && y >= top && y <= top + height;
    })
    .reverse();
  const mask = masks ? hits.find((item) => insideMask(item, x, y)) : undefined;
  return mask ?? (boxes ? hits.find((item) => item.bbox) : undefined);
}
