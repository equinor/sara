import { useState } from "react";
import { Link, useOutletContext } from "react-router";
import { Button, Icon, Table, Typography } from "@equinor/eds-core-react";
import { add, chevron_down, chevron_right, lock } from "@equinor/eds-icons";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import type { BenchmarkDataset } from "../../api/benchmarkClient";
import { labellingPath, supportsLabelling } from "../../api/datasetClient";
import { useSourceCatalog, useVersionSummary } from "../../api/versionClient";
import { ErrorText, Surface, TableScroller } from "../../components/Styles";
import { benchmarkProjectPath } from "../benchmarks/benchmarks-components/benchmarkFormatting";
import { DatasetStatus } from "./DatasetStatus";
import VersionWizard from "./wizard/VersionWizard";

Icon.add({ add, chevron_down, chevron_right, lock });

const Row = styled.div`
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
  justify-content: space-between;
`;

const Summary = styled(Surface)`
  margin: 0.75rem 0 1.75rem;
  padding: 1.25rem;
  display: grid;
  gap: 1.25rem;
  dl {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem 3rem;
    margin: 0;
  }
  dt {
    font-size: 0.875rem;
    color: ${tokens.colors.text.static_icons__secondary.hex};
  }
  dd {
    font-size: 1.25rem;
    margin: 0.25rem 0 0;
    font-weight: 500;
  }
`;

const Versions = styled(TableScroller)`
  margin-top: 0.75rem;
  table {
    width: 100%;
  }
  td {
    white-space: nowrap;
  }
  td[colspan] {
    white-space: normal;
    overflow-wrap: anywhere;
    padding-block: 0.75rem;
    p:last-child { margin-bottom: 0; }
  }
  progress {
    accent-color: ${tokens.colors.interactive.primary__resting.hex};
    width: 7rem;
  }
  tr[data-new="true"] td {
    background: ${tokens.colors.ui.background__light.hex};
  }
`;

const Inline = styled.div`
  display: flex;
  align-items: center;
  gap: 0.5rem;
`;

export default function ProjectOverview() {
  const project = useOutletContext<BenchmarkDataset>();
  const supported = supportsLabelling(project.format);
  const catalog = useSourceCatalog(project.id, "", supported);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState("");
  const videos = catalog.data?.sources.filter((s) => s.video);
  const images = catalog.data?.sources.filter((s) => !s.video);
  const versions = [...project.versions].sort((a, b) =>
    b.localeCompare(a, undefined, { numeric: true }),
  );
  return (
    <>
      <Button as={Link} to="/datasets" variant="ghost">
        ← Datasets
      </Button>
      <Summary>
        <Row>
          <Typography variant="h3">{project.label}</Typography>
          {supported && (
            <Button
              as={Link}
              to={labellingPath(project.id, { folder: "raw-source-data" })}
              variant="outlined"
            >
              Browse source media
            </Button>
          )}
        </Row>
        {project.description && <Typography variant="body_long">{project.description}</Typography>}
        <dl>
          <div>
            <dt>Format</dt>
            <dd>{project.format === "kwcoco" ? "kwCOCO" : project.format.toUpperCase()}</dd>
          </div>
          {!!videos?.length && (
            <>
              <div>
                <dt>Source videos</dt>
                <dd>{videos.length}</dd>
              </div>
              <div>
                <dt>Extracted frames</dt>
                <dd>{videos.reduce((n, v) => n + v.images, 0).toLocaleString()}</dd>
              </div>
            </>
          )}
          {images && (images.length > 0 || !videos?.length) && (
            <div>
              <dt>Source images</dt>
              <dd>{images.length.toLocaleString()}</dd>
            </div>
          )}
          <div>
            <dt>Dataset versions</dt>
            <dd>{versions.length}</dd>
          </div>
        </dl>
        {catalog.error && <ErrorText>{catalog.error.message}</ErrorText>}
      </Summary>
      <Row>
        <Typography variant="h4">Dataset versions</Typography>
        {supported && (
          <Button onClick={() => setCreating(true)}>
            <Icon name="add" />
            Create new version
          </Button>
        )}
      </Row>
      {created && (
        <Inline role="status">
          Created draft {created}.
          <Button as={Link} variant="ghost" to={labellingPath(project.id, { version: created })}>
            Open labelling
          </Button>
        </Inline>
      )}
      <Versions>
        {versions.length === 0 ? (
          <Typography>No versions yet.</Typography>
        ) : (
          <Table>
            <Table.Head>
              <Table.Row>
                <Table.Cell>Version</Table.Cell>
                {supported && (
                  <>
                    <Table.Cell>Status</Table.Cell>
                    <Table.Cell>Splits</Table.Cell>
                    <Table.Cell>Images / frames</Table.Cell>
                    <Table.Cell>Annotations</Table.Cell>
                  <Table.Cell>Approval progress</Table.Cell>
                  </>
                )}
                <Table.Cell>Actions</Table.Cell>
              </Table.Row>
            </Table.Head>
            <Table.Body>
              {versions.map((version) => (
                <VersionRow
                  key={version}
                  project={project}
                  version={version}
                  created={created === version}
                />
              ))}
            </Table.Body>
          </Table>
        )}
      </Versions>
      {creating && (
        <VersionWizard
          project={project}
          onClose={() => setCreating(false)}
          onCreated={(version) => {
            setCreated(version);
            setCreating(false);
          }}
        />
      )}
    </>
  );
}

function VersionRow({
  project,
  version,
  created,
}: {
  project: BenchmarkDataset;
  version: string;
  created: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const supported = supportsLabelling(project.format);
  const { data, error } = useVersionSummary(project.id, version, supported);
  const splits = data?.splits ?? [];
  const names = splits.map((s) => s.name);
  const split = names.includes(project.defaultSplit)
    ? project.defaultSplit
    : (names[0] ?? project.defaultSplit);
  const params: Record<string, string> = { version };
  if (!supported || names.length) params.split = split;
  const total = splits.reduce((n, s) => n + s.images, 0);
  const reviewed = splits.reduce((n, s) => n + s.reviewed, 0);
  const pending = splits.reduce((n, s) => n + s.inProgress, 0);
  const percent = Math.min(reviewed < total ? 99 : 100, Math.round((100 * reviewed) / (total || 1)));
  const breakdown = `${reviewed} reviewed · ${pending} in progress · ${total - reviewed - pending} unlabelled`;
  return (
    <>
      <Table.Row data-new={created}>
        <Table.Cell>
          {supported ? (
            <Button
              variant="ghost"
              aria-expanded={expanded}
              disabled={!data}
              onClick={() => setExpanded(!expanded)}
            >
              <Icon name={expanded ? "chevron_down" : "chevron_right"} />
              {version}
            </Button>
          ) : (
            version
          )}
        </Table.Cell>
        {supported &&
          (data ? (
            <>
              <Table.Cell>
                <Inline>
                  {data.status === "published" && <Icon name="lock" size={16} />}
                  <DatasetStatus status={data.status} />
                </Inline>
              </Table.Cell>
              <Table.Cell>{names.join(", ")}</Table.Cell>
              <Table.Cell>{total.toLocaleString()}</Table.Cell>
              <Table.Cell>
                {splits.reduce((n, s) => n + s.annotations, 0).toLocaleString()}
              </Table.Cell>
              <Table.Cell>
                <Inline title={breakdown}>
                  <progress aria-label={breakdown} max={total || 1} value={reviewed} />
                  {percent}%
                </Inline>
              </Table.Cell>
            </>
          ) : (
            <Table.Cell colSpan={5}>
              {error ? <ErrorText>{error.message}</ErrorText> : "Loading…"}
            </Table.Cell>
          ))}
        <Table.Cell>
          <Inline>
            {supported && (
              <Button as={Link} variant="ghost" to={labellingPath(project.id, { version })}>
                Labelling
              </Button>
            )}
            <Button
              as={Link}
              variant="ghost"
              to={`${benchmarkProjectPath(project.id)}?${new URLSearchParams(params)}`}
            >
              Benchmarks
            </Button>
          </Inline>
        </Table.Cell>
      </Table.Row>
      {expanded && data && (
        <Table.Row>
          <Table.Cell colSpan={7}>
            {data.description && <Typography variant="body_long">{data.description}</Typography>}
            <Typography variant="body_short">
              {[
                data.parentVersion && `Based on ${data.parentVersion}`,
                data.createdAt && `Created ${new Date(data.createdAt).toLocaleString()}`,
                data.createdBy,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Typography>
            {splits.map((s) => (
              <p key={s.name}>
                <strong>{s.name}</strong> · {s.images} images · {s.annotations} annotations ·{" "}
                {s.reviewed} reviewed · {s.inProgress} in progress ·{" "}
                {s.images - s.reviewed - s.inProgress} unlabelled
              </p>
            ))}
          </Table.Cell>
        </Table.Row>
      )}
    </>
  );
}
