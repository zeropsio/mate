/** Where the selection stands and how big it is, how it lays out what it holds, and its corners. */
import type { NodeId, ScreenEdit, ScreenNode } from "@t3tools/shared/design/model";
import {
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
  ArrowDownIcon,
  ArrowRightIcon,
  Columns3Icon,
  CropIcon,
  LayoutGridIcon,
  MoveHorizontalIcon,
  PinIcon,
  RotateCwIcon,
  ScanIcon,
  SquareDashedIcon,
  SquareIcon,
  StretchHorizontalIcon,
  WrapTextIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { Dot } from "~/components/ui/dot";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { readColumns, writeColumns } from "./css.logic";
import {
  ALIGN_TO,
  alignEdits,
  cornersEdit,
  cornersOf,
  freePlacementEdits,
  isPlacedFreely,
  layoutEdits,
  layoutOf,
  padEdit,
  padOf,
  paddingEdit,
  paddingOf,
  placeOf,
  ALIGN_NAMES_BY_SIDE,
  sharedOf,
  variableOf,
  sidesShapeOf,
  sizingEdit,
  strokeWidthEdit,
  strokeWidthsOf,
  sizingOf,
  spacesBetween,
  styleEdit,
  type AlignTo,
  type Axis,
  type LayoutMode,
  type Sizing,
} from "./inspector.logic";
import {
  ChoiceSelect,
  Choices,
  IconPress,
  InspectorRow,
  InspectorSection,
  NumberProp,
  TogglePress,
  type InspectorHands,
} from "./InspectorParts";

const ALIGN_ICONS = {
  x: [
    <AlignStartVerticalIcon key="s" />,
    <AlignCenterVerticalIcon key="c" />,
    <AlignEndVerticalIcon key="e" />,
  ],
  y: [
    <AlignStartHorizontalIcon key="s" />,
    <AlignCenterHorizontalIcon key="c" />,
    <AlignEndHorizontalIcon key="e" />,
  ],
} as const;
const ALIGN_NAMES = {
  x: [ALIGN_NAMES_BY_SIDE.left, ALIGN_NAMES_BY_SIDE.center, ALIGN_NAMES_BY_SIDE.right],
  y: [ALIGN_NAMES_BY_SIDE.top, ALIGN_NAMES_BY_SIDE.middle, ALIGN_NAMES_BY_SIDE.bottom],
} as const;

const SIZINGS: ReadonlyArray<{ readonly value: Sizing; readonly label: string }> = [
  { value: "fixed", label: "Fixed" },
  { value: "fill", label: "Fill" },
  { value: "hug", label: "Hug" },
];

/** Every edit of a list, in order: aligning several freely placed elements moves each its own way. */
const editAll = (hands: InspectorHands, edits: ReadonlyArray<ScreenEdit>) => {
  for (const edit of edits) hands.edit(edit);
};

export function PositionSection({ hands }: { readonly hands: InspectorHands }) {
  const { elements, mayEdit } = hands;
  const free = elements.every(isPlacedFreely);
  const inLayout = elements.some((element) => element.parent !== null);
  const sizing = (axis: Axis) => sharedOf(elements, (element) => sizingOf(element, axis));
  const place = (axis: "x" | "y") => (
    <NumberProp
      disabled={!free}
      hands={hands}
      label={axis === "x" ? "X" : "Y"}
      name={axis === "x" ? "X" : "Y"}
      property={axis === "x" ? "left" : "top"}
      read={(element) => `${placeOf(element)[axis]}px`}
    />
  );
  return (
    <InspectorSection title="Position">
      <InspectorRow acts bar="position.align" label="Align">
        <span className="flex w-full justify-between">
          {(["x", "y"] as const).flatMap((axis) =>
            ALIGN_TO.map((to: AlignTo, index) => {
              const edits = alignEdits(elements, axis, to);
              return (
                <IconPress
                  disabled={!mayEdit || edits === null}
                  icon={ALIGN_ICONS[axis][index]}
                  key={`${axis}-${to}`}
                  name={ALIGN_NAMES[axis][index] ?? to}
                  onPress={() => edits !== null && editAll(hands, edits)}
                  reason="Its parent's layout places it along this way"
                />
              );
            }),
          )}
        </span>
      </InspectorRow>
      <InspectorRow label="Place">
        {place("x")}
        {place("y")}
        <TogglePress
          disabled={!mayEdit || !inLayout}
          icon={<PinIcon />}
          name={free ? "Back into its parent's layout" : "Place it freely"}
          onPressedChange={(pressed) => editAll(hands, freePlacementEdits(elements, pressed))}
          pressed={free}
        />
      </InspectorRow>
      <InspectorRow bar="position.size" label="Size">
        <NumberProp
          hands={hands}
          label="W"
          min={0}
          name="Width"
          property="width"
          read={(element) => `${Math.round(element.box.width * 100) / 100}px`}
          variables="length"
        />
        <NumberProp
          hands={hands}
          label="H"
          min={0}
          name="Height"
          property="height"
          read={(element) => `${Math.round(element.box.height * 100) / 100}px`}
          variables="length"
        />
      </InspectorRow>
      <InspectorRow label="Resizing">
        {(["width", "height"] as const).map((axis) => (
          <ChoiceSelect
            choices={SIZINGS}
            disabled={!mayEdit}
            key={axis}
            name={axis === "width" ? "Width resizing" : "Height resizing"}
            onChoose={(next) => hands.edit(sizingEdit(elements, axis, next))}
            value={sizing(axis)}
          />
        ))}
      </InspectorRow>
      <InspectorRow label="Rotation">
        <NumberProp
          hands={hands}
          label={<RotateCwIcon />}
          name="Rotation"
          property="rotate"
          read={(element) => {
            const rotate = element.computed.rotate ?? "none";
            return rotate === "none" ? "0deg" : rotate;
          }}
          unit="deg"
        />
      </InspectorRow>
    </InspectorSection>
  );
}

const LAYOUTS: ReadonlyArray<{
  readonly value: LayoutMode;
  readonly label: string;
  readonly icon: ReactNode;
}> = [
  { value: "none", label: "No layout", icon: <SquareIcon /> },
  { value: "row", label: "Row", icon: <ArrowRightIcon /> },
  { value: "column", label: "Column", icon: <ArrowDownIcon /> },
  { value: "wrap", label: "Wrap", icon: <WrapTextIcon /> },
  { value: "grid", label: "Grid", icon: <LayoutGridIcon /> },
];

export function LayoutSection({
  hands,
  nodes,
}: {
  readonly hands: InspectorHands;
  /** The screen's elements: what the laid-out ones hold, kept as it stood when the flow turns. */
  readonly nodes: ReadonlyMap<NodeId, ScreenNode>;
}) {
  const { elements, mayEdit } = hands;
  const mode = sharedOf(elements, layoutOf);
  const laidOut = mode !== null && mode !== "none";
  return (
    <InspectorSection title="Layout">
      <InspectorRow bar="layout.flow" label="Flow">
        <Choices
          choices={LAYOUTS}
          disabled={!mayEdit}
          name="Layout"
          onChoose={(next) => hands.edit(layoutEdits(elements, next, nodes))}
          value={mode}
        />
      </InspectorRow>
      {laidOut ? (
        <>
          <InspectorRow label="Align">
            <AlignmentPad hands={hands} mode={mode} />
            <span className="min-w-0 flex-1" />
            {mode === "grid" ? null : (
              <span className="self-end">
                <TogglePress
                  disabled={!mayEdit}
                  icon={<StretchHorizontalIcon />}
                  name="Space between"
                  onPressedChange={(pressed) => {
                    const first = elements[0];
                    if (first === undefined) return;
                    hands.edit(padEdit(elements, mode, padOf(first), pressed));
                  }}
                  pressed={elements.every(spacesBetween)}
                />
              </span>
            )}
          </InspectorRow>
          <InspectorRow bar="layout.gap" label="Gap">
            <NumberProp
              hands={hands}
              label={<MoveHorizontalIcon />}
              min={0}
              name="Gap"
              property="column-gap"
              read={(element) => {
                const gap = element.computed["column-gap"] ?? "0px";
                return gap === "normal" ? "0px" : gap;
              }}
              variables="length"
              write={(value) =>
                styleEdit(elements, { gap: value, "row-gap": null, "column-gap": null })
              }
            />
            {mode === "grid" ? (
              <NumberProp
                hands={hands}
                label={<Columns3Icon />}
                min={1}
                name="Columns"
                property="grid-template-columns"
                read={(element) =>
                  String(readColumns(element.computed["grid-template-columns"] ?? ""))
                }
                unit=""
                write={(value) =>
                  styleEdit(elements, {
                    "grid-template-columns": writeColumns(Number.parseFloat(value)),
                  })
                }
              />
            ) : null}
          </InspectorRow>
        </>
      ) : null}
      {mode !== null ? <SidesRow hands={hands} kind="padding" /> : null}
      {mode !== null ? (
        <InspectorRow label="Clip">
          {/* What reaches past the element's edges is cut off there, as a frame clips. */}
          <TogglePress
            disabled={!mayEdit}
            icon={<CropIcon />}
            name="Clip content"
            onPressedChange={(pressed) =>
              hands.edit(styleEdit(elements, { overflow: pressed ? "hidden" : null }))
            }
            pressed={elements.every((element) =>
              /^(?:hidden|clip)/u.test(element.computed["overflow"] ?? ""),
            )}
          />
        </InspectorRow>
      ) : null}
    </InspectorSection>
  );
}

/** The 3 × 3 pad: where the children stand along and across the layout. */
function AlignmentPad({
  hands,
  mode,
}: {
  readonly hands: InspectorHands;
  readonly mode: LayoutMode;
}) {
  const { elements, mayEdit } = hands;
  const cell = sharedOf(elements, (element) => {
    const at = padOf(element);
    return `${at.x}${at.y}`;
  });
  const between = elements.every(spacesBetween);
  const rows = ["top", "middle", "bottom"] as const;
  const columns = ["left", "centre", "right"] as const;
  return (
    <ToggleGroup
      aria-label="Where the children stand"
      className="grid shrink-0 grid-cols-3"
      disabled={!mayEdit}
      onValueChange={(values: ReadonlyArray<unknown>) => {
        const picked = values[0];
        if (typeof picked !== "string") return;
        const x = Number(picked[0]) as 0 | 1 | 2;
        const y = Number(picked[1]) as 0 | 1 | 2;
        hands.edit(padEdit(elements, mode, { x, y }, between));
      }}
      value={cell === null ? [] : [cell]}
    >
      {rows.flatMap((row, y) =>
        columns.map((column, x) => {
          const id = `${x}${y}`;
          const name =
            y === 1 && x === 1
              ? "Centre"
              : y === 1
                ? `Middle ${column}`
                : `${row[0]!.toUpperCase()}${row.slice(1)} ${column === "centre" ? "" : column}`.trim();
          return (
            <Tooltip key={id}>
              <TooltipTrigger render={<ToggleGroupItem aria-label={name} value={id} />}>
                {cell === id ? <Dot size="md" tone="current" /> : <Dot size="sm" tone="neutral" />}
              </TooltipTrigger>
              <TooltipPopup>{name}</TooltipPopup>
            </Tooltip>
          );
        }),
      )}
    </ToggleGroup>
  );
}

const SIDES = {
  padding: {
    read: paddingOf,
    write: paddingEdit,
    property: "padding-top",
    properties: ["padding-top", "padding-right", "padding-bottom", "padding-left"],
    name: "Padding",
    icon: <ScanIcon />,
    apart: "Padding per side",
    each: [
      ["Top", "T"],
      ["Right", "R"],
      ["Bottom", "B"],
      ["Left", "L"],
    ],
  },
  corners: {
    read: cornersOf,
    write: cornersEdit,
    property: "border-top-left-radius",
    properties: [
      "border-top-left-radius",
      "border-top-right-radius",
      "border-bottom-right-radius",
      "border-bottom-left-radius",
    ],
    name: "Radius",
    icon: <SquareDashedIcon />,
    apart: "Radius per corner",
    each: [
      ["Top left", "↖"],
      ["Top right", "↗"],
      ["Bottom right", "↘"],
      ["Bottom left", "↙"],
    ],
  },
  stroke: {
    read: strokeWidthsOf,
    write: strokeWidthEdit,
    property: "border-top-width",
    properties: [
      "border-top-width",
      "border-right-width",
      "border-bottom-width",
      "border-left-width",
    ],
    name: "Width",
    icon: <SquareIcon />,
    apart: "Width per side",
    each: [
      ["Top", "T"],
      ["Right", "R"],
      ["Bottom", "B"],
      ["Left", "L"],
    ],
  },
} as const;

/**
 * Padding, corners or a stroke's width: one field while every side is the same, two (padding:
 * vertical and horizontal), or one per side once the person asks for it or the file has them.
 */
export function SidesRow({
  hands,
  kind,
}: {
  readonly hands: InspectorHands;
  readonly kind: "padding" | "corners" | "stroke";
}) {
  const { elements, mayEdit } = hands;
  const read = SIDES[kind].read;
  const write = SIDES[kind].write;
  // A side's value may hold a space (an uneven corner reads `22px 16px`): joined apart from it.
  const sides = sharedOf(elements, (element) => read(element).join("|"))?.split("|") as
    | [string, string, string, string]
    | undefined;
  // Every side set by one of the design's variables (`rounded-pot`: the four corners from one
  // radius) is one field that names it, whatever the variable's value spreads over the sides.
  const oneVariable =
    sharedOf(elements, (element) => {
      const each = SIDES[kind].properties.map((property) => variableOf(element, property));
      const own = each[0] !== null && hands.tokens.some((token) => token.name === each[0]);
      return own && each.every((variable) => variable === each[0]) ? each[0]! : null;
    }) ?? null;
  const shape = oneVariable !== null || sides === undefined ? "one" : sidesShapeOf(sides);
  const [apart, setApart] = useState(shape === "four");
  // Only padding has a two-value form; a stroke or corners set two ways show each side.
  const each = apart || shape === "four" || (kind !== "padding" && shape === "two");
  const setAt = (indexes: ReadonlyArray<number>) => (value: string) => {
    const first = elements[0];
    const base = sides ?? (first === undefined ? ["0px", "0px", "0px", "0px"] : read(first));
    const next = base.map((side, index) => (indexes.includes(index) ? value : side)) as [
      string,
      string,
      string,
      string,
    ];
    return write(elements, next);
  };
  const words = SIDES[kind];
  const field = (indexes: ReadonlyArray<number>, name: string, label: ReactNode, at: number) => (
    <NumberProp
      hands={hands}
      key={name}
      label={label}
      min={0}
      name={name}
      property={words.property}
      read={(element) => read(element)[at] ?? "0px"}
      {...(kind === "corners"
        ? {
            keywords: ["full"],
            from: Math.round(
              Math.min(elements[0]?.box.width ?? 0, elements[0]?.box.height ?? 0) / 2,
            ),
          }
        : {})}
      {...(each || kind === "stroke" ? {} : { variables: "length" as const })}
      {...(oneVariable === null || elements[0] === undefined
        ? {}
        : {
            // Let go of, each side keeps what it measures, an uneven corner its two radii.
            detach: () => {
              const [one, two, three, four] = SIDES[kind].properties.map(
                (property) => elements[0]?.computed[property] ?? "0px",
              );
              return write(elements, [one!, two!, three!, four!]);
            },
          })}
      write={setAt(indexes)}
    />
  );
  const fields = each
    ? words.each.map(([name, label], index) => field([index], name, label, index))
    : kind === "padding" && shape === "two"
      ? [field([0, 2], "Vertical", "V", 0), field([1, 3], "Horizontal", "H", 1)]
      : [field([0, 1, 2, 3], words.name, words.icon, 0)];
  const toggle = (
    <TogglePress
      disabled={!mayEdit || (each && !apart)}
      icon={<ScanIcon />}
      name={words.apart}
      onPressedChange={setApart}
      pressed={each}
    />
  );
  return (
    <InspectorRow bar="corners.radius" label={words.name}>
      {each ? <span className="grid min-w-0 flex-1 grid-cols-2 gap-1.5">{fields}</span> : fields}
      {toggle}
    </InspectorRow>
  );
}

export function CornersSection({ hands }: { readonly hands: InspectorHands }) {
  return (
    <InspectorSection title="Corners">
      <SidesRow hands={hands} kind="corners" />
    </InspectorSection>
  );
}
