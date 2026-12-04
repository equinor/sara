import { useState } from "react";
import { Button, Icon, Typography } from "@equinor/eds-core-react";
import { external_link, refresh } from "@equinor/eds-icons";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import type {
  InspectionRecord,
  InspectionRecordPreview as InspectionRecordPreviewData,
  InspectionRecordPreviewMediaType,
} from "../../../api/client";
import { useInspectionRecordPreview } from "../../../api/queries";
import { ErrorText, Surface } from "../../../components/Styles";

Icon.add({ external_link, refresh });

const PreviewCard = styled(Surface)`
  display: flex;
  flex-direction: column;
  padding: 0.75rem 1rem 1rem;
  gap: 0.75rem;
`;

const PreviewHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-height: 2rem;
`;

const PreviewTitleGroup = styled.div`
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  min-width: 0;
`;

const MediaTypeCaption = styled(Typography).attrs({ variant: "caption" })`
  color: ${tokens.colors.text.static_icons__tertiary.hex};
`;

const MediaStage = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 260px;
  border-radius: ${tokens.shape.corners.borderRadius};
  background: ${tokens.colors.ui.background__light.hex};
  overflow: hidden;
`;

const PreviewImage = styled.img`
  display: block;
  max-width: 100%;
  max-height: 520px;
  object-fit: contain;
`;

const PreviewVideo = styled.video`
  display: block;
  width: 100%;
  max-height: 520px;
  background: #000;
`;

const StatusBox = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 0.75rem;
  padding: 2rem 1.25rem;
`;

const MutedText = styled(Typography)`
  color: ${tokens.colors.text.static_icons__tertiary.hex};
`;

const ErrorActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.5rem;
`;

function resolvePreviewMediaType(
  inspectionType: string | null | undefined
): InspectionRecordPreviewMediaType | null {
  switch (inspectionType?.trim().toLowerCase()) {
    case "image":
      return "Image";
    case "video":
      return "Video";
    default:
      return null;
  }
}

function PreviewPlaceholder({ message }: { message: string }) {
  return (
    <StatusBox>
      <MutedText variant="body_short">{message}</MutedText>
    </StatusBox>
  );
}

function PreviewErrorState({
  message,
  fallbackUrl,
  onRetry,
  retrying,
}: {
  message: string;
  fallbackUrl?: string;
  onRetry: () => void;
  retrying: boolean;
}) {
  return (
    <StatusBox role="alert">
      <ErrorText variant="body_short">{message}</ErrorText>
      <ErrorActions>
        <Button variant="outlined" onClick={onRetry} disabled={retrying}>
          <Icon name="refresh" />
          Retry
        </Button>
        {fallbackUrl && (
          <Button
            variant="ghost"
            as="a"
            href={fallbackUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open file
            <Icon name="external_link" />
          </Button>
        )}
      </ErrorActions>
    </StatusBox>
  );
}

function PreviewMedia({
  preview,
  inspectionId,
  onMediaError,
}: {
  preview: InspectionRecordPreviewData;
  inspectionId: string;
  onMediaError: () => void;
}) {
  if (preview.mediaType === "Video") {
    return (
      <PreviewVideo
        key={preview.url}
        src={preview.url}
        controls
        preload="metadata"
        playsInline
        onError={onMediaError}
      />
    );
  }

  return (
    <PreviewImage
      key={preview.url}
      src={preview.url}
      alt={`Inspection record ${inspectionId}`}
      onError={onMediaError}
    />
  );
}

function formatUnsupportedTypeMessage(inspectionType: string | null | undefined): string {
  if (!inspectionType) return "Preview is not supported for this inspection record.";
  return `Preview is not supported for type "${inspectionType}".`;
}

interface InspectionRecordPreviewProps {
  record: InspectionRecord;
}

export default function InspectionRecordPreview({ record }: InspectionRecordPreviewProps) {
  const supportedType = resolvePreviewMediaType(record.inspectionType);
  const { data: preview, error, isPending, isFetching, refetch } = useInspectionRecordPreview(
    record.id,
    supportedType !== null
  );
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const hasMediaError = Boolean(preview && failedUrl === preview.url);

  const handleRetry = () => {
    setFailedUrl(null);
    void refetch();
  };

  const renderContent = () => {
    if (!supportedType) {
      return <PreviewPlaceholder message={formatUnsupportedTypeMessage(record.inspectionType)} />;
    }
    if (isPending) {
      return <PreviewPlaceholder message="Loading preview…" />;
    }
    if (error || !preview) {
      return (
        <PreviewErrorState
          message="Preview unavailable for this inspection record."
          onRetry={handleRetry}
          retrying={isFetching}
        />
      );
    }
    if (hasMediaError) {
      return (
        <PreviewErrorState
          message={`Could not load ${preview.mediaType.toLowerCase()} preview.`}
          fallbackUrl={preview.url}
          onRetry={handleRetry}
          retrying={isFetching}
        />
      );
    }
    return (
      <PreviewMedia
        preview={preview}
        inspectionId={record.inspectionId}
        onMediaError={() => setFailedUrl(preview.url)}
      />
    );
  };

  return (
    <PreviewCard>
      <PreviewHeader>
        <PreviewTitleGroup>
          <Typography variant="h5">Preview</Typography>
          {record.inspectionType && <MediaTypeCaption>{record.inspectionType}</MediaTypeCaption>}
        </PreviewTitleGroup>
        {supportedType && preview && !hasMediaError && (
          <Button
            variant="ghost"
            as="a"
            href={preview.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open
            <Icon name="external_link" />
          </Button>
        )}
      </PreviewHeader>
      <MediaStage>{renderContent()}</MediaStage>
    </PreviewCard>
  );
}
