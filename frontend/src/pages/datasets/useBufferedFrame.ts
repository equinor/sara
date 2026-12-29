import { useLayoutEffect, useMemo, useState } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { imageOptions, useAnnotations, type DatasetImage } from "../../api/datasetClient";
import type { Sequence } from "./sequences";

const decodedBudget = 96 * 1024 * 1024;
const maxPending = 4;

function windowNames(
  { frames, video }: Sequence,
  index: number,
  playing: boolean,
  estimate?: ImageBitmap,
) {
  const behind = video && !playing ? 5 : 3;
  const ahead = video ? (playing ? 12 : 5) : 3;
  const names = new Set<string>();
  let remaining = decodedBudget;
  function include(image?: DatasetImage) {
    if (!image || names.has(image.fileName)) return;
    const size =
      (image.width || estimate?.width || 3840) * (image.height || estimate?.height || 2160) * 4;
    if (names.size && size > remaining) return;
    names.add(image.fileName);
    remaining -= size;
  }
  include(frames[index]);
  for (let distance = 1; distance <= ahead; distance++) {
    include(frames[index + distance]);
    if (distance <= behind) include(frames[index - distance]);
  }
  return [...names];
}

export function useBufferedFrame(
  path: string,
  revision: string,
  sequence: Sequence,
  index: number,
  playing: boolean,
) {
  const target = sequence.frames[index];
  const annotations = useAnnotations(path, revision, target);
  const client = useQueryClient();
  const estimate = client.getQueryData(imageOptions(path, target.fileName).queryKey);
  const names = useMemo(
    () => windowNames(sequence, index, playing, estimate),
    [sequence, index, playing, estimate],
  );
  let pending = 0;
  const queries = names.map((name, i) => {
    const options = imageOptions(path, name);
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
  const [last, setLast] = useState<{ image: DatasetImage; bitmap: ImageBitmap }>();
  const bitmap = current.data;
  const ready = !!bitmap && (target.id === null || !!annotations.data);
  useLayoutEffect(() => {
    if (ready) setLast({ image: target, bitmap });
  }, [ready, target, bitmap]);
  return {
    image: ready ? target : (last?.image ?? target),
    bitmap: ready ? bitmap : last?.bitmap,
    ready,
    annotations: annotations.data,
    error: current.error?.message ?? annotations.error?.message,
  };
}
