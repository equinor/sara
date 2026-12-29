import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import type { BenchmarkRunMetadata } from "../../api/benchmarkClient";

type Status = "draft" | "published" | null | undefined;

const Badge = styled.span<{ $status: Status }>`
  display: inline-block;
  padding: 0.2rem 0.55rem;
  font-size: 0.82rem;
  font-weight: 500;
  white-space: nowrap;
  border-radius: 1rem;
  background: ${({ $status }) => ($status === "draft" ? "#fff0cc" : tokens.colors.ui.background__light.hex)};
  color: ${({ $status }) => ($status === "draft" ? tokens.colors.interactive.warning__text.hex : tokens.colors.text.static_icons__default.hex)};
`;

const Notice = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.75rem;
  position: sticky;
  top: 0;
  z-index: 5;
  margin-bottom: 1rem;
  background: ${tokens.colors.ui.background__default.hex};
  border-bottom: 1px solid ${tokens.colors.ui.background__medium.hex};
  padding: 0.5rem 0;
  font-size: 0.9rem;
`;

export function DatasetStatus({ status, result = false }: { status: Status; result?: boolean }) {
  const draft = result ? "Draft · provisional" : "Draft";
  return (
    <Badge $status={status}>
      {status === "draft"
        ? draft
        : status === "published"
          ? "Published · locked"
          : "Status not recorded"}
    </Badge>
  );
}

export function BenchmarkStatus({ dataset }: { dataset?: BenchmarkRunMetadata["dataset"] }) {
  if (!dataset) return null;
  return (
    <Notice>
      <DatasetStatus status={dataset.status} result />
      <span>
        {dataset.id} / {dataset.version} / {dataset.split}
      </span>
      {dataset.status === "draft" && (
        <strong>Run on a draft. Do not compare with published results.</strong>
      )}
      {dataset.total_images != null && dataset.reviewed_images != null && (
        <span>
          {dataset.reviewed_images} / {dataset.total_images} reviewed at run time
        </span>
      )}
    </Notice>
  );
}
