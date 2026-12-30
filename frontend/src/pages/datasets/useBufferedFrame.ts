import { useLayoutEffect, useMemo, useState } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { imageOptions, annotationOptions, type DatasetImage } from "../../api/datasetClient";
import type { Sequence } from "./sequences";

const decodedBudget = 96 * 1024 * 1024;
const maxPending = 4;

function windowFrames(
  { frames, video }: Sequence,
  index: number,
  playing: boolean,
  estimate?: ImageBitmap,
) {
  const behind = video && !playing ? 5 : 3;
  const ahead = video ? (playing ? 12 : 5) : 3;
  const framesToLoad = new Set<DatasetImage>();
  let remaining = decodedBudget;
  function include(image?: DatasetImage) {
    if (!image || framesToLoad.has(image)) return;
    const size =
      (image.width || estimate?.width || 3840) * (image.height || estimate?.height || 2160) * 4;
    if (framesToLoad.size && size > remaining) return;
    framesToLoad.add(image);
    remaining -= size;
  }
  include(frames[index]);
  for (let distance = 1; distance <= ahead; distance++) {
    include(frames[index + distance]);
    if (distance <= behind) include(frames[index - distance]);
  }
  return [...framesToLoad];
}

export function useBufferedFrame(
  path: string,
  revision: string,
  sequence: Sequence,
  index: number,
  playing: boolean,
) {
  const target = sequence.frames[index];
  const client = useQueryClient();
  const estimate = client.getQueryData(imageOptions(target.path ?? path, target.fileName).queryKey);
  const frames = useMemo(
    () => windowFrames(sequence, index, playing, estimate),
    [sequence, index, playing, estimate],
  );
  const [annotations] = useQueries({
    queries: (sequence.video ? [target] : frames.slice(0, 3)).map((frame) =>
      annotationOptions(frame.path ?? path, frame.revision ?? revision, frame),
    ),
  });
  let pending = 0;
  const queries = frames.map((frame, i) => {
    const options = imageOptions(frame.path ?? path, frame.fileName);
    const state = client.getQueryState(options.queryKey);
    const needsFetch = !state || state.status === "pending";
    if (needsFetch) pending++;
    return {
      ...options,
      enabled: !needsFetch || pending <= maxPending,
      refetchInterval: i === 0 ? 30_000 : (false as const),
      refetchOnWindowFocus: i === 0,
    };
  });
  const [current] = useQueries({ queries });
  const [last, setLast] = useState<{
    image: DatasetImage;
    bitmap: ImageBitmap;
    annotations: typeof annotations.data;
  }>();
  const bitmap = current.data;
  const ready = !!bitmap && (target.id === null || !!annotations.data);
  useLayoutEffect(() => {
    if (ready) setLast({ image: target, bitmap, annotations: annotations.data });
  }, [ready, target, bitmap, annotations.data]);
  return {
    image: ready ? target : (last?.image ?? target),
    bitmap: ready ? bitmap : last?.bitmap,
    ready,
    annotations: ready ? annotations.data : last?.annotations,
    error: current.error?.message ?? annotations.error?.message,
  };
}
