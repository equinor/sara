import { useState } from "react";
import { Button, Checkbox, Dialog, Progress, TextField, Typography } from "@equinor/eds-core-react";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import type { BenchmarkDataset } from "../../../api/benchmarkClient";
import { useCreateVersion, useSourceCatalog } from "../../../api/versionClient";
import { ErrorText, FilterSelect } from "../../../components/Styles";
import MediaPicker from "./MediaPicker";
import DraftReview from "./DraftReview";

const Steps = styled.ol`
  display: flex;
  gap: 0.5rem;
  padding: 0;
  margin: 0 0 1.25rem;
  list-style: none;
  li {
    flex: 1;
    font-size: 0.9rem;
    padding-bottom: 0.6rem;
    border-bottom: 3px solid ${tokens.colors.ui.background__medium.hex};
  }
  li[aria-current] {
    font-weight: 500;
    color: ${tokens.colors.interactive.primary__resting.hex};
    border-color: currentColor;
  }
`;

const Fields = styled.div`
  display: grid;
  gap: 1.25rem;
  padding: 0.25rem 0;
`;

const Actions = styled(Dialog.Actions)`
  display: flex;
  align-items: center;
  justify-self: end;
  justify-content: flex-end;
  gap: 0.75rem;
`;

function nextVersion(versions: string[]) {
  const latest = Math.max(
    0,
    ...versions.filter((v) => /^v\d+$/.test(v)).map((v) => Number(v.slice(1))),
  );
  return `v${String(latest + 1).padStart(3, "0")}`;
}

interface Props {
  project: BenchmarkDataset;
  onClose: () => void;
  onCreated: (version: string) => void;
}

export default function VersionWizard({ project, onClose, onCreated }: Props) {
  const [step, setStep] = useState(0);
  const [version, setVersion] = useState(() => nextVersion(project.versions));
  const [description, setDescription] = useState("");
  const [parent, setParent] = useState(project.versions[0] ?? "");
  const [copy, setCopy] = useState(true);
  const [selection, setSelection] = useState<Record<string, string>>();
  const catalog = useSourceCatalog(project.id, parent);
  const create = useCreateVersion(project.id);
  const sources = catalog.data?.sources ?? [];
  const selected =
    selection ?? Object.fromEntries(sources.filter((s) => s.split).map((s) => [s.name, s.split!]));
  const included = sources.filter((s) => selected[s.name]);
  const includeAnnotations = Boolean(parent && copy);
  const versionError = project.versions.includes(version)
    ? "Version already exists."
    : !/^v\d{3,9}$/.test(version)
      ? "Use v followed by 3–9 digits, for example v003."
      : "";
  const busy = create.isPending;
  const valid =
    !versionError &&
    !!catalog.data &&
    !catalog.error &&
    !catalog.isFetching &&
    (step === 0 || included.length > 0);

  function advance() {
    if (!valid || !catalog.data || busy) return;
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    create.mutate(
      {
        version,
        description,
        parentVersion: parent || null,
        includeAnnotations,
        revision: catalog.data.revision,
        selections: selected,
      },
      { onSuccess: (result) => onCreated(result.version) },
    );
  }

  return (
    <Dialog
      open
      onClose={() => !busy && onClose()}
      isDismissable={!busy}
      dialogRef={(dialog) => dialog?.setAttribute("aria-label", "Create dataset version")}
      style={{ width: "min(52rem, 94vw)", maxWidth: "94vw" }}
    >
      <Dialog.Header>
        <Dialog.Title>Create dataset version · {project.label}</Dialog.Title>
      </Dialog.Header>
      <Dialog.CustomContent>
        <Steps>
          {["Version details", "Select media", "Review"].map((label, index) => (
            <li key={label} aria-current={step === index ? "step" : undefined}>
              {index + 1}. {label}
            </li>
          ))}
        </Steps>
        {step === 0 && (
          <Fields>
            <TextField
              id="draft-version"
              label="Version"
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              variant={versionError ? "error" : undefined}
              helperText={versionError || "New versions are always created as drafts."}
            />
            <TextField
              id="draft-description"
              label="Description (optional)"
              value={description}
              maxLength={1000}
              placeholder="What changes in this version?"
              onChange={(e) => setDescription(e.target.value)}
            />
            <FilterSelect
              id="draft-parent"
              label="Starting point"
              value={parent}
              onChange={(e) => {
                setParent(e.target.value);
                setSelection(undefined);
              }}
            >
              <option value="">Start from scratch</option>
              {project.versions.map((v) => (
                <option key={v} value={v}>
                  Based on {v}
                </option>
              ))}
            </FilterSelect>
            {parent && (
              <Checkbox
                label="Include existing annotations and review status"
                checked={copy}
                onChange={(e) => setCopy(e.target.checked)}
              />
            )}
          </Fields>
        )}
        {step === 1 && (
          <>
            {!!catalog.data?.missing && (
              <ErrorText>
                {catalog.data.missing} parent images are no longer available and will be excluded.
              </ErrorText>
            )}
            <MediaPicker
              id={project.id}
              sources={sources}
              selected={selected}
              onChange={setSelection}
              defaultSplit={project.defaultSplit}
            />
          </>
        )}
        {step === 2 && (
          <DraftReview
            version={version}
            parent={parent}
            description={description}
            sources={included}
            selected={selected}
            copy={includeAnnotations}
          />
        )}
        {step > 0 && versionError && <ErrorText>{versionError}</ErrorText>}
        {catalog.error && <ErrorText>{catalog.error.message}</ErrorText>}
        {create.error && <ErrorText role="alert">{create.error.message}</ErrorText>}
        {busy && <Typography role="status">Verifying media and saving the draft…</Typography>}
      </Dialog.CustomContent>
      <Actions>
        {(busy || catalog.isFetching) && <Progress.Circular size={24} />}
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        {step > 0 && (
          <Button
            variant="outlined"
            disabled={busy}
            onClick={() => {
              create.reset();
              setStep(step - 1);
            }}
          >
            Back
          </Button>
        )}
        <Button disabled={!valid || busy} onClick={advance}>
          {step === 2 ? "Create version" : "Next"}
        </Button>
      </Actions>
    </Dialog>
  );
}
