import { Button, Checkbox, Icon, Typography } from "@equinor/eds-core-react";
import { visibility, visibility_off } from "@equinor/eds-icons";
import { tokens } from "@equinor/eds-tokens";
import styled from "styled-components";
import type { BenchmarkCocoAnnotation as Annotation } from "../../api/benchmarkClient";
import { FilterSelect } from "../../components/Styles";
import { geometry } from "./objects";

Icon.add({ visibility, visibility_off });

const Panel = styled.aside`
  display: flex;
  flex-direction: column;
  overflow: auto;
  padding: 0.9rem;
  gap: 0.75rem;
  font-size: 0.875rem;
  > section {
    flex: 1;
    overflow-y: auto;
    min-height: 5rem;
  }
  footer {
    border-top: 1px solid ${tokens.colors.ui.background__medium.hex};
    padding-top: 0.8rem;
  }
  input[type="range"] {
    width: 100%;
    margin: 0.75rem 0 0;
  }
`;

const Row = styled.div<{ $active: boolean }>`
  display: flex;
  align-items: center;
  border-radius: 4px;
  margin-bottom: 0.25rem;
  background: ${(p) => (p.$active ? tokens.colors.ui.background__light.hex : "transparent")};
  border-left: 3px solid
    ${(p) => (p.$active ? "#e5a324" : tokens.colors.interactive.primary__resting.hex)};
  > button:first-child {
    flex: 1;
    text-align: left;
    background: transparent;
    border: 0;
    cursor: pointer;
    color: inherit;
    font: inherit;
    padding: 0.55rem;
  }
  small {
    display: block;
    margin-top: 0.25rem;
    color: ${tokens.colors.text.static_icons__secondary.hex};
  }
`;

interface Props {
  objects: Annotation[];
  selected?: Annotation;
  hidden: Set<number>;
  select: (item?: Annotation) => void;
  hover: (item?: Annotation) => void;
  toggle: (id: number) => void;
  boxes: boolean;
  masks: boolean;
  opacity: number;
  category: string;
  categories: string[];
  setBoxes: (show: boolean) => void;
  setMasks: (show: boolean) => void;
  setOpacity: (opacity: number) => void;
  setCategory: (value: string) => void;
  emptyText: string;
}

export default function ObjectPanel({
  objects,
  selected,
  hidden,
  select,
  hover,
  toggle,
  boxes,
  masks,
  opacity,
  category,
  categories,
  setBoxes,
  setMasks,
  setOpacity,
  setCategory,
  emptyText,
}: Props) {
  return (
    <Panel>
      <Typography variant="h5">Objects · {objects.length}</Typography>
      {categories.length > 1 && (
        <FilterSelect
          label="Category"
          id="dataset-category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All categories</option>
          {categories.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </FilterSelect>
      )}
      <section>
        {!objects.length && <Typography variant="body_short">{emptyText}</Typography>}
        {objects.map((item) => {
          const shown = !hidden.has(item.id);
          const active = selected === item;
          return (
            <Row
              key={item.id}
              $active={active}
              onMouseEnter={() => hover(item)}
              onMouseLeave={() => hover()}
            >
              <button aria-pressed={active} onClick={() => select(active ? undefined : item)}>
                {item.categoryName} #{item.id}
                <small>
                  {geometry(item)}{" "}
                  {item.bbox && ` · ${item.bbox.slice(2).map(Math.round).join(" × ")} px`}
                </small>
                {active && item.area != null && (
                  <small>Area: {Math.round(item.area).toLocaleString()} px²</small>
                )}
              </button>
              <Button
                variant="ghost_icon"
                aria-label={`${shown ? "Hide" : "Show"} object ${item.id}`}
                onClick={() => toggle(item.id)}
              >
                <Icon name={shown ? "visibility" : "visibility_off"} size={18} />
              </Button>
            </Row>
          );
        })}
      </section>
      <footer>
        <Typography variant="h6">Display</Typography>
        <Checkbox label="Boxes" checked={boxes} onChange={(e) => setBoxes(e.target.checked)} />
        <Checkbox label="Masks" checked={masks} onChange={(e) => setMasks(e.target.checked)} />
        <div>
          <label>
            Mask opacity · {opacity}%
            <input
              type="range"
              min={0}
              max={100}
              disabled={!masks}
              value={opacity}
              onChange={(e) => setOpacity(e.target.valueAsNumber)}
            />
          </label>
        </div>
      </footer>
    </Panel>
  );
}
