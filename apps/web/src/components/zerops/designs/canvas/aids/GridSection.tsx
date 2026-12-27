/**
 * Layout grid in the properties of a page or a frame: its grids, each columns, rows or an even
 * grid, with their count, gutter and margin, written on the element's `data-grid`. One quiet ink
 * draws every grid; ⌃G shows and hides them, and writing one shows them.
 */
import {
  GRID_ATTRIBUTE,
  newGrid,
  readGrids,
  writeGrids,
  type GridKind,
  type LayoutGrid,
} from "@t3tools/shared/design/grids";
import {
  Columns3Icon,
  Grid3x3Icon,
  MinusIcon,
  MoveHorizontalIcon,
  MoveVerticalIcon,
  PanelLeftIcon,
  PanelTopIcon,
  PlusIcon,
  Rows3Icon,
} from "lucide-react";

import type { ReactNode } from "react";

import { ScrubField } from "~/components/ui/scrub-field";

import { attributeEdit, sharedOf } from "../../inspector/inspector.logic";
import {
  ChoiceSelect,
  IconPress,
  InspectorRow,
  InspectorSection,
  PlainValue,
  type InspectorHands,
} from "../../inspector/InspectorParts";
import { layoutGuidesShown } from "./aidsShown";

const KINDS: ReadonlyArray<{ readonly value: GridKind; readonly label: string }> = [
  { value: "columns", label: "Columns" },
  { value: "rows", label: "Rows" },
  { value: "grid", label: "Grid" },
];

export function GridSection({ hands }: { readonly hands: InspectorHands }) {
  const { elements, mayEdit } = hands;
  const written = sharedOf(
    elements,
    (element) => element.node.attributes.get(GRID_ATTRIBUTE) ?? "",
  );
  const first = elements[0];
  if (first === undefined) return null;
  const grids = written === null ? [] : readGrids(written);
  const width = Number.parseFloat(first.computed.width ?? "") || 1440;
  const page = first.node.tag === "body";
  const put = (next: ReadonlyArray<LayoutGrid>) => {
    // The grid this person writes is shown to them: the guides come on with it.
    if (next.length > 0 && !layoutGuidesShown.read()) layoutGuidesShown.toggle();
    hands.edit(attributeEdit(elements, GRID_ATTRIBUTE, writeGrids(next)));
  };
  const change = (index: number, grid: LayoutGrid) =>
    put(grids.map((each, at) => (at === index ? grid : each)));
  const number = (
    name: string,
    label: ReactNode,
    value: number,
    least: number,
    onSet: (value: number) => void,
  ) =>
    mayEdit ? (
      <ScrubField
        label={label}
        min={least}
        name={name}
        onCommit={(next) => {
          const read = Number.parseFloat(next);
          if (Number.isFinite(read)) onSet(Math.max(least, Math.round(read)));
        }}
        unit=""
        value={String(value)}
      />
    ) : (
      <PlainValue label={label}>{value}</PlainValue>
    );
  return (
    <InspectorSection
      actions={
        <IconPress
          icon={<PlusIcon />}
          name="Add a layout grid"
          onPress={() => put([...grids, newGrid("columns", width, page)])}
        />
      }
      title="Layout grid"
    >
      {written === null ? <PlainValue>Mixed: each has its own grids</PlainValue> : null}
      {grids
        .map((grid, index) => ({ grid, index, place: `grid-${String(index)}` }))
        .map(({ grid, index, place }) => {
          const across = grid.kind !== "rows";
          return (
            // The grids have no names of their own: a grid's place in the list is its identity.
            <div className="contents" key={place}>
              <InspectorRow>
                <ChoiceSelect
                  choices={KINDS}
                  disabled={!mayEdit}
                  name="Kind of grid"
                  onChoose={(kind) => change(index, newGrid(kind, width, page))}
                  value={grid.kind}
                />
                {grid.kind === "grid"
                  ? number("Size", <Grid3x3Icon />, grid.size, 1, (size) =>
                      change(index, { ...grid, size }),
                    )
                  : number(
                      across ? "Columns" : "Rows",
                      across ? <Columns3Icon /> : <Rows3Icon />,
                      grid.count,
                      1,
                      (count) => change(index, { ...grid, count }),
                    )}
                <IconPress
                  icon={<MinusIcon />}
                  name="Remove the grid"
                  onPress={() => put(grids.filter((_, at) => at !== index))}
                />
              </InspectorRow>
              {grid.kind === "grid" ? null : (
                <InspectorRow>
                  {number(
                    "Gutter",
                    across ? <MoveHorizontalIcon /> : <MoveVerticalIcon />,
                    grid.gutter,
                    0,
                    (gutter) => change(index, { ...grid, gutter }),
                  )}
                  {number(
                    "Margin",
                    across ? <PanelLeftIcon /> : <PanelTopIcon />,
                    grid.margin,
                    0,
                    (margin) => change(index, { ...grid, margin }),
                  )}
                </InspectorRow>
              )}
            </div>
          );
        })}
    </InspectorSection>
  );
}
