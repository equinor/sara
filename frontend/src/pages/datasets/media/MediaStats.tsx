import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import { stages, type MediaSummary, type Stage } from "../../../api/mediaClient";
import { statusColors, Surface } from "../../../components/Styles";

const colors = {
  Unlabelled: statusColors.default,
  Ongoing: statusColors.info,
  Review: statusColors.warning,
  Labelled: statusColors.success,
};

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
  gap: 0.75rem;
  margin: 0.75rem 0;
  font-variant-numeric: tabular-nums;
  section,
  button {
    padding: 0.85rem 1rem;
    font-size: 0.9rem;
  }
  strong {
    display: block;
    font-size: 1.5rem;
    font-weight: 500;
    margin: 0.35rem 0;
  }
  small {
    display: block;
    font-size: 0.85rem;
    color: ${tokens.colors.text.static_icons__secondary.hex};
  }
  progress {
    width: 100%;
    accent-color: ${tokens.colors.interactive.primary__resting.hex};
  }
  button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    cursor: pointer;
    font-family: inherit;
    strong {
      font-size: 1.15rem;
      margin: 0;
    }
    &:hover {
      background: ${tokens.colors.ui.background__light.hex};
    }
    &[aria-pressed="true"] {
      outline: 2px solid ${tokens.colors.interactive.primary__resting.hex};
    }
  }
`;

const Badge = styled.span<{ $stage: Stage }>`
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-weight: 500;
  color: ${({ $stage }) => colors[$stage].text};
  &::before {
    content: "";
    width: 0.65rem;
    height: 0.65rem;
    border-radius: 50%;
    background: ${({ $stage }) => colors[$stage].accent};
  }
`;

export function StageBadge({ stage }: { stage: Stage }) {
  return <Badge $stage={stage}>{stage}</Badge>;
}

export function percent(done: number, total: number) {
  if (!total) return "—";
  return `${Math.min(done < total ? 99 : 100, Math.round((done * 100) / total))}%`;
}

export default function MediaStats({
  summary: s,
  stage,
  select,
}: {
  summary: MediaSummary;
  stage?: string;
  select: (stage: string) => void;
}) {
  return (
    <>
      <Grid>
        <Surface as="section">
          Labelling progress
          <strong>{percent(s.completed, s.frames)}</strong>
          <progress aria-label="Labelling progress" max={s.frames || 1} value={s.completed} />
          <small>
            {s.completed.toLocaleString()} / {s.frames.toLocaleString()} images and frames
          </small>
        </Surface>
        <Surface as="section">
          Approval progress
          <strong>{percent(s.approved, s.frames)}</strong>
          <progress aria-label="Approval progress" max={s.frames || 1} value={s.approved} />
          <small>
            {s.approved.toLocaleString()} approved · {(s.frames - s.approved).toLocaleString()}{" "}
            remaining
          </small>
        </Surface>
        <Surface as="section">
          Media
          <strong>{(s.images + s.videos).toLocaleString()}</strong>
          <small>
            {s.images.toLocaleString()} images · {s.videos.toLocaleString()} videos
          </small>
        </Surface>
        <Surface as="section">
          Annotations
          <strong>{s.annotations.toLocaleString()}</strong>
          <small>
            {(s.completed - s.negatives).toLocaleString()} positive · {s.negatives.toLocaleString()}{" "}
            confirmed negative
          </small>
        </Surface>
      </Grid>
      <Grid>
        {stages.map((value) => (
          <Surface
            as="button"
            key={value}
            aria-pressed={value === stage}
            onClick={() => select(value === stage ? "" : value)}
          >
            <StageBadge stage={value} />
            <strong>{(s.stages[value] ?? 0).toLocaleString()}</strong>
          </Surface>
        ))}
      </Grid>
    </>
  );
}
