import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Button, Progress } from "@equinor/eds-core-react";
import {
  splitPath,
  useMediaDetail,
  useLabellingAction,
  useRefreshMedia,
  type MediaDetail,
} from "../../../api/mediaClient";
import { ErrorText } from "../../../components/Styles";
import { DatasetStatus } from "../DatasetStatus";
import Viewer from "../Viewer";
import { StageBadge } from "./MediaStats";

function Actions({
  path,
  detail,
  index,
  disabled,
}: {
  path: string;
  detail: MediaDetail;
  index: number;
  disabled: boolean;
}) {
  const mutation = useLabellingAction(path);
  const frame = detail.frames[index];
  const { current } = detail;
  const editable = current.stage === "Ongoing" || current.stage === "Unlabelled";
  function action(name: string, label: string, blocked = false) {
    return (
      <Button
        variant={name === "approve" || name === "submit" ? "contained" : "outlined"}
        disabled={blocked || disabled || mutation.isPending}
        onClick={() =>
          mutation.mutate({
            split: frame.split,
            imageId: frame.id,
            revision: frame.revision,
            action: name,
          })
        }
      >
        {label}
      </Button>
    );
  }
  return (
    <>
      {editable &&
        !frame.annotationCount &&
        (frame.negative
          ? action("undo", "Undo negative")
          : action("confirm", "Confirm no objects"))}
      {editable && action("submit", "Submit for review", current.remaining > 0)}
      {current.stage === "Review" && (
        <>
          {action("reject", "Request changes")}
          {action("approve", "Approve")}
        </>
      )}
      {current.stage === "Labelled" && action("reopen", "Reopen")}
      {mutation.error && <ErrorText role="alert">{mutation.error.message}</ErrorText>}
    </>
  );
}

interface Props {
  path: string;
  version: string;
  onFullscreen: () => void;
}

export default function MediaViewer({ path, version, onFullscreen }: Props) {
  const [params, setParams] = useSearchParams();
  const [readyFile, setReadyFile] = useState<string>();
  const query = useMediaDetail(path, params);
  const refresh = useRefreshMedia(path);
  const detail = query.data;
  const current = detail?.current;
  const sequence = useMemo(
    () =>
      detail && {
        name: detail.current.name,
        key:
          detail.current.type === "Video"
            ? `${detail.current.split}:${detail.current.imageId}`
            : "images",
        frames: detail.frames.map((f) => ({ ...f, path: splitPath(path, f.split) })),
        video: detail.current.type === "Video",
        offset: detail.offset,
        total: detail.total,
      },
    [detail, path],
  );
  function back() {
    const url = new URLSearchParams(params);
    for (const key of ["mediaSplit", "image", "item"]) url.delete(key);
    setParams(url, { replace: true });
  }
  const goBack = (
    <Button variant="ghost" onClick={back}>
      ← Back to media
    </Button>
  );
  if (query.error)
    return (
      <>
        {goBack}
        <ErrorText>{query.error.message}</ErrorText>
      </>
    );
  if (!detail || !current || !sequence)
    return (
      <>
        {goBack}
        <Progress.Circular size={32} />
      </>
    );
  const id = sequence.video ? Number(params.get("image")) : current.imageId;
  const index = detail.frames.findIndex((f) => f.id === id && f.split === current.split);
  if (index < 0)
    return (
      <>
        {goBack}
        <ErrorText>Frame unavailable.</ErrorText>
      </>
    );
  const frame = detail.frames[index];
  const change = (image: string, target: number) => {
    const url = new URLSearchParams(params);
    if (sequence.video) url.set("item", params.get("item") ?? String(id));
    else url.delete("item");
    url.set("image", image);
    url.set("mediaSplit", detail.frames[target].split);
    setParams(url, { replace: true });
  };
  return (
    <>
      <header>
        {goBack}
        <strong title={current.fileName}>{current.name}</strong>
        <span>
          {version} · {current.split}
        </span>
        <DatasetStatus status={detail.status} />
        <StageBadge stage={current.stage} />
        <span>
          {current.completed} / {current.frameCount} complete
        </span>
        {detail.status === "draft" && (
          <Actions
            key={`${frame.split}:${frame.id}:${frame.revision}`}
            path={path}
            detail={detail}
            index={index}
            disabled={readyFile !== frame.fileName || query.isPlaceholderData}
          />
        )}
        <Button variant="ghost" onClick={() => refresh()}>
          Refresh
        </Button>
      </header>
      <Viewer
        key={sequence.key}
        path={splitPath(path, frame.split)}
        revision={frame.revision}
        sequence={sequence}
        index={index}
        onChange={change}
        onReady={setReadyFile}
        onFullscreen={onFullscreen}
      />
    </>
  );
}
