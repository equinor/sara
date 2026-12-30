import type { DatasetImage } from "../../api/datasetClient";

export interface Sequence {
  name: string;
  key: string;
  frames: DatasetImage[];
  video: boolean;
  offset?: number;
  total?: number;
}

export function mediaKey(image: DatasetImage) {
  return image.id == null ? image.fileName : String(image.id);
}

export function frameStatus(image: DatasetImage) {
  if (image.labelStatus === "reviewed") return "Labelled";
  if (image.negative) return "Confirmed negative";
  if (image.complete || image.labelStatus === "in_progress") return "Ongoing";
  return "Unlabelled";
}
