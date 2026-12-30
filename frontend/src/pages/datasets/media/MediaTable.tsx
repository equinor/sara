import { useState } from "react";
import { Button, Table } from "@equinor/eds-core-react";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import type { MediaEntry, MediaFilters } from "../../../api/mediaClient";
import { TableScroller } from "../../../components/Styles";
import MediaPreview from "./MediaPreview";
import { percent, StageBadge } from "./MediaStats";

const columns = {
  name: "Name",
  type: "Type",
  split: "Split",
  stage: "Stage",
  frameCount: "Frames",
  annotationCount: "Annotations",
  progress: "Progress",
  source: "Source",
  remaining: "Remaining",
  negatives: "Negative frames",
  resolution: "Resolution",
  duration: "Duration (s)",
  fps: "FPS",
  classes: "Classes",
  fileName: "Filename",
  updated: "Last updated",
  submittedBy: "Submitted by",
  reviewedBy: "Reviewed by",
};
type Column = keyof typeof columns;
const optional = (Object.keys(columns) as Column[]).slice(7);
const actions = { Unlabelled: "Start", Ongoing: "Continue", Review: "Review", Labelled: "Open" };

const Scroll = styled(TableScroller)`
  table {
    width: 100%;
    font-variant-numeric: tabular-nums;
  }
  td,
  th {
    white-space: nowrap;
  }
  td {
    padding-block: 0.4rem;
  }
  tbody tr {
    cursor: pointer;
  }
  tbody tr:hover td,
  tbody tr[data-selected="true"] td {
    background: ${tokens.colors.ui.background__light.hex};
  }
  tbody tr[data-selected="true"] td:first-child {
    box-shadow: inset 3px 0 ${tokens.colors.interactive.primary__resting.hex};
  }
  progress {
    accent-color: ${tokens.colors.interactive.primary__resting.hex};
    width: 5rem;
    margin-right: 0.5rem;
  }
  button[data-sort] {
    border: 0;
    color: inherit;
    font: inherit;
    cursor: pointer;
    background: transparent;
    padding: 0.4rem 0;
  }
  .filename {
    display: block;
    max-width: 22rem;
    overflow: hidden;
    text-overflow: ellipsis;
  }
`;
const Options = styled.details`
  font-size: 0.875rem;
  margin-bottom: 0.75rem;
  summary {
    cursor: pointer;
    width: fit-content;
    color: ${tokens.colors.interactive.primary__resting.hex};
  }
  div {
    display: flex;
    gap: 0.5rem 1rem;
    flex-wrap: wrap;
    padding: 0.75rem 0;
  }
  label {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
`;

function value(item: MediaEntry, key: Column) {
  switch (key) {
    case "name":
    case "fileName":
      return (
        <span className="filename" title={item.fileName}>
          {item[key]}
        </span>
      );
    case "stage":
      return <StageBadge stage={item.stage} />;
    case "progress":
      return (
        <span
          title={`${item.completed} of ${item.frameCount} complete · ${item.remaining} remaining`}
        >
          <progress
            aria-label={`${item.name} progress`}
            value={item.completed}
            max={item.frameCount}
          />
          {percent(item.completed, item.frameCount)}
        </span>
      );
    case "resolution":
      return `${item.width}×${item.height}`;
    case "classes":
      return item.classes.join(", ") || "—";
    case "updated":
      return item.workflow ? (
        <span title={item.workflow.updatedBy}>
          {new Date(item.workflow.updatedAt).toLocaleString()}
        </span>
      ) : (
        "—"
      );
    case "submittedBy":
    case "reviewedBy":
      return item.workflow?.[key] ?? "—";
    default:
      return item[key]?.toLocaleString() ?? "—";
  }
}

interface Props {
  path: string;
  items: MediaEntry[];
  filters: MediaFilters;
  update: (changes: MediaFilters) => void;
  open: (split: string, image: number) => void;
  locked: boolean;
  selected?: string;
}

export default function MediaTable({
  path,
  items,
  filters,
  update,
  open,
  locked,
  selected,
}: Props) {
  const [extra, setExtra] = useState<Column[]>(() =>
    optional.filter((key) => localStorage.getItem(`labelling.column.${key}`) === "true"),
  );
  const visible = (Object.keys(columns) as Column[]).filter(
    (key) => !optional.includes(key) || extra.includes(key),
  );
  const sort = filters.sortBy ?? "stage";
  const descending = filters.order === "desc";
  function toggle(key: Column, show: boolean) {
    setExtra(show ? [...extra, key] : extra.filter((c) => c !== key));
    localStorage.setItem(`labelling.column.${key}`, String(show));
    if (!show && sort === key) update({ sortBy: "", order: "" });
  }
  return (
    <>
      <Options>
        <summary>Columns</summary>
        <div>
          {optional.map((key) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={extra.includes(key)}
                onChange={(e) => toggle(key, e.target.checked)}
              />
              {columns[key]}
            </label>
          ))}
        </div>
      </Options>
      <Scroll>
        <Table>
          <Table.Head>
            <Table.Row>
              <Table.Cell>Preview</Table.Cell>
              {visible.map((key) => (
                <Table.Cell
                  key={key}
                  aria-sort={sort === key ? (descending ? "descending" : "ascending") : undefined}
                >
                  {["classes", "submittedBy", "reviewedBy"].includes(key) ? (
                    columns[key]
                  ) : (
                    <button
                      data-sort
                      onClick={() =>
                        update({ sortBy: key, order: sort === key && !descending ? "desc" : "asc" })
                      }
                    >
                      {columns[key]} {sort === key ? (descending ? "↓" : "↑") : "↕"}
                    </button>
                  )}
                </Table.Cell>
              ))}
              <Table.Cell>Action</Table.Cell>
            </Table.Row>
          </Table.Head>
          <Table.Body>
            {items.map((item) => {
              const id = `${item.split}:${item.resumeId}`;
              return (
                <Table.Row
                  key={id}
                  data-selected={selected === id}
                  onClick={() => open(item.split, item.resumeId)}
                >
                  <Table.Cell>
                    <MediaPreview path={path} item={item} />
                  </Table.Cell>
                  {visible.map((key) => (
                    <Table.Cell key={key}>{value(item, key)}</Table.Cell>
                  ))}
                  <Table.Cell>
                    <Button variant="ghost" aria-label={`Open ${item.name}`}>
                      {locked ? "Open" : actions[item.stage]}
                    </Button>
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table>
      </Scroll>
    </>
  );
}
