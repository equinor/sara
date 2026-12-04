import { Button, Icon, Table } from "@equinor/eds-core-react";
import { external_link } from "@equinor/eds-icons";
import type { NavigateFunction } from "react-router";
import styled from "styled-components";
import type { InspectionRecord, Orientation, Position } from "../../../api/client";
import { getAppConfig } from "../../../authConfig";
import BlobLocation from "../../../components/BlobLocation";
import { TableScroller } from "../../../components/Styles";

Icon.add({ external_link });

const MetadataTable = styled(Table)`
  width: 100%;

  td {
    height: auto;
    padding-top: 0.65rem;
    padding-bottom: 0.65rem;
    vertical-align: top;
  }

  td:first-child {
    white-space: nowrap;
    width: 1%;
  }

  td:last-child {
    overflow-wrap: anywhere;
    word-break: break-word;
  }
`;

const fmt = (n: number) => n.toFixed(3);

function flotillaMissionUrl(
  installationCode: string | null | undefined,
  inspectionId: string | null | undefined,
  flotillaMissionId: string | null | undefined
): string | null {
  const base = getAppConfig().flotillaBaseUrl;
  if (!base || !installationCode) return null;
  // Prefer linking to the mission run page (resolves by Flotilla mission id),
  // highlighting the specific inspection via the query param when available.
  if (flotillaMissionId) {
    const url = `${base}/${encodeURIComponent(installationCode)}/mission/${encodeURIComponent(flotillaMissionId)}`;
    return inspectionId
      ? `${url}?inspectionId=${encodeURIComponent(inspectionId)}`
      : url;
  }
  // Fallback for older records without a mission id: the inspection-only route.
  if (!inspectionId) return null;
  return `${base}/${encodeURIComponent(installationCode)}/mission-simple?inspectionId=${encodeURIComponent(inspectionId)}`;
}

function formatPosition(p: Position | null | undefined): string {
  if (!p) return "–";
  return `x=${fmt(p.x)}, y=${fmt(p.y)}, z=${fmt(p.z)}`;
}

function formatOrientation(o: Orientation | null | undefined): string {
  if (!o) return "–";
  return `x=${fmt(o.x)}, y=${fmt(o.y)}, z=${fmt(o.z)}, w=${fmt(o.w)}`;
}

interface InspectionRecordMetadataProps {
  record: InspectionRecord;
  navigate: NavigateFunction;
}

export default function InspectionRecordMetadata({ record, navigate }: InspectionRecordMetadataProps) {
  const flotillaUrl = flotillaMissionUrl(record.installationCode, record.inspectionId, record.flotillaMissionId);

  return (
    <TableScroller>
      <MetadataTable>
        <Table.Body>
          <Table.Row>
            <Table.Cell>ID</Table.Cell>
            <Table.Cell>{record.id}</Table.Cell>
          </Table.Row>
          <Table.Row>
            <Table.Cell>Installation</Table.Cell>
            <Table.Cell>{record.installationCode}</Table.Cell>
          </Table.Row>
          {flotillaUrl && (
            <Table.Row>
              <Table.Cell>Flotilla</Table.Cell>
              <Table.Cell>
                <Button
                  variant="ghost"
                  href={flotillaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View mission in Flotilla
                  <Icon name="external_link" />
                </Button>
              </Table.Cell>
            </Table.Row>
          )}
          <Table.Row>
            <Table.Cell>Tag</Table.Cell>
            <Table.Cell>{record.tag ?? "–"}</Table.Cell>
          </Table.Row>
          <Table.Row>
            <Table.Cell>Type</Table.Cell>
            <Table.Cell>{record.inspectionType ?? "–"}</Table.Cell>
          </Table.Row>
          <Table.Row>
            <Table.Cell>Description</Table.Cell>
            <Table.Cell>{record.inspectionDescription ?? "–"}</Table.Cell>
          </Table.Row>
          <Table.Row>
            <Table.Cell>Robot</Table.Cell>
            <Table.Cell>{record.robotName ?? "–"}</Table.Cell>
          </Table.Row>
          <Table.Row>
            <Table.Cell>Created</Table.Cell>
            <Table.Cell>{new Date(record.createdAt).toLocaleString()}</Table.Cell>
          </Table.Row>
          <Table.Row>
            <Table.Cell>Timestamp</Table.Cell>
            <Table.Cell>
              {record.timestamp ? new Date(record.timestamp).toLocaleString() : "–"}
            </Table.Cell>
          </Table.Row>
          <Table.Row>
            <Table.Cell>Blob</Table.Cell>
            <Table.Cell>
              <BlobLocation loc={record.blobStorageLocation} />
            </Table.Cell>
          </Table.Row>
          <Table.Row>
            <Table.Cell>Target Position</Table.Cell>
            <Table.Cell>{formatPosition(record.targetPosition)}</Table.Cell>
          </Table.Row>
          <Table.Row>
            <Table.Cell>Robot Pose</Table.Cell>
            <Table.Cell>
              {record.robotPose ? (
                <>
                  <div>pos: {formatPosition(record.robotPose.position)}</div>
                  <div>orient: {formatOrientation(record.robotPose.orientation)}</div>
                </>
              ) : (
                "–"
              )}
            </Table.Cell>
          </Table.Row>
          <Table.Row>
            <Table.Cell>Analysis Group</Table.Cell>
            <Table.Cell>
              {record.analysisGroupId ? (
                <Button
                  variant="ghost"
                  onClick={() => navigate(`/analysis-groups/${record.analysisGroupId}`)}
                >
                  {record.analysisGroupId}
                </Button>
              ) : (
                "–"
              )}
            </Table.Cell>
          </Table.Row>
        </Table.Body>
      </MetadataTable>
    </TableScroller>
  );
}
