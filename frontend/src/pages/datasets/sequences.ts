import type { DatasetImage } from "../../api/datasetClient";

export interface Sequence {
  name: string;
  key: string;
  frames: DatasetImage[];
  video: boolean;
}

export function groupSequences(images: DatasetImage[]): Sequence[] {
  const groups = new Map<string, Sequence>();
  for (const image of images) {
    const video = image.videoId != null;
    const key = video ? `video-${image.videoId}` : "images";
    if (!groups.has(key)) {
      const name = video ? image.videoName || `Video ${image.videoId}` : "Images";
      groups.set(key, { name, key, frames: [], video });
    }
    groups.get(key)!.frames.push(image);
  }
  for (const group of groups.values()) {
    if (group.video) {
      group.frames.sort((a, b) => (a.frameIndex ?? a.id!) - (b.frameIndex ?? b.id!));
    }
  }
  return [...groups.values()];
}

export function mediaKey(image: DatasetImage) {
  return image.id == null ? image.fileName : String(image.id);
}
