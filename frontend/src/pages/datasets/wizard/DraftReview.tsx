import { Table, Typography } from "@equinor/eds-core-react";
import type { MediaSource } from "../../../api/versionClient";
import { TableScroller } from "../../../components/Styles";

interface Props {
  version: string;
  description: string;
  parent: string;
  copy: boolean;
  sources: MediaSource[];
  selected: Record<string, string>;
}

export default function DraftReview({
  version,
  description,
  parent,
  copy,
  sources,
  selected,
}: Props) {
  const splits = [...new Set(Object.values(selected))];
  const videos = sources.filter((source) => source.video).length;
  const total = sources.reduce((n, s) => n + s.images, 0);
  const inherited = sources.reduce((n, s) => n + s.existing, 0);
  return (
    <>
      <Typography variant="h5">{version} · Draft</Typography>
      <p>
        {parent
          ? `Based on ${parent}${copy ? " with annotations" : " without annotations"}`
          : "Starting from scratch"}
      </p>
      {description && <p style={{ overflowWrap: "anywhere" }}>{description}</p>}
      <p>
        {videos > 0 && `${videos} videos · `}
        {total} images / frames · {inherited} existing · {total - inherited} new
      </p>
      <TableScroller>
        <Table style={{ width: "100%" }}>
          <Table.Head>
            <Table.Row>
              {["Split", "Total", "Reviewed", "In progress", "Unlabelled"].map((name) => (
                <Table.Cell key={name}>{name}</Table.Cell>
              ))}
            </Table.Row>
          </Table.Head>
          <Table.Body>
            {splits.map((split) => {
              const items = sources.filter((s) => selected[s.name] === split);
              const count = items.reduce((n, s) => n + s.images, 0);
              const reviewed = copy ? items.reduce((n, s) => n + s.reviewed, 0) : 0;
              const pending = copy ? items.reduce((n, s) => n + s.inProgress, 0) : 0;
              return (
                <Table.Row key={split}>
                  <Table.Cell>{split}</Table.Cell>
                  <Table.Cell>{count}</Table.Cell>
                  <Table.Cell>{reviewed}</Table.Cell>
                  <Table.Cell>{pending}</Table.Cell>
                  <Table.Cell>{count - reviewed - pending}</Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table>
      </TableScroller>
      <p>Only reviewed images can be benchmarked. Draft results are provisional.</p>
    </>
  );
}
