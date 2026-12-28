/** Where the selection stands and how big it is, how it lays out what it holds, and its corners. */
import type { NodeId, Point, ScreenEdit, ScreenNode } from "@t3tools/shared/design/model";
import {
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
  ArrowDownIcon,
  ArrowRightIcon,
  ChevronDownIcon,
  Link2Icon,
  Columns3Icon,
  LayoutGridIcon,
  MoveHorizontalIcon,
  MoveVerticalIcon,
  PinIcon,
  RotateCwIcon,
  ScanIcon,
  SquareIcon,
  SquareRoundCornerIcon,
  StretchHorizontalIcon,
  WrapTextIcon,
} from "lucide-react";
import { use, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { ScrubField } from "~/components/ui/scrub-field";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "~/components/ui/menu";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { amongOf, spacedEdits } from "../canvas/spaceAmong";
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
  keepRatioEdits,
  keptRatioOf,
  placeOf,
  sizeEdit,
  sizeOf,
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
  Choices,
  IconPress,
  InspectorLooksOnly,
  InspectorRow,
  InspectorSection,
  NumberProp,
  PlainValue,
  SwitchRow,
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

/**
 * How a size is kept, at its field's end: the word where it fills or hugs, none where the number
 * itself is the size; a press on it offers the three.
 */
function SizingPress({ hands, axis }: { readonly hands: InspectorHands; readonly axis: Axis }) {
  const { elements, mayEdit } = hands;
  const looks = use(InspectorLooksOnly);
  const sizing = sharedOf(elements, (element) => sizingOf(element, axis));
  const word = SIZINGS.find((each) => each.value === sizing)?.label ?? "Mixed";
  // One who only looks reads how the size is kept as a quiet word after its number.
  if (looks) {
    return sizing === "fixed" ? null : <span className="ps-1.5 text-muted-foreground">{word}</span>;
  }
  return (
    <Menu>
      <MenuTrigger
        disabled={!mayEdit}
        render={
          // Out of the Tab order: X, Y, W and H are walked by Tab, as in every design tool.
          <Button
            aria-label={axis === "width" ? "Width resizing" : "Height resizing"}
            size="2xs"
            tabIndex={-1}
            variant="ghost-muted"
          />
        }
      >
        {/* The word alone where there is one: a number of four digits needs the arrow's room.
            Several that differ say Mixed in the number already: the press says no more. */}
        {sizing === "fixed" || sizing === null ? <ChevronDownIcon /> : word}
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuRadioGroup
          onValueChange={(next: unknown) => {
            const picked = SIZINGS.find((each) => each.value === next);
            if (picked !== undefined) hands.edit(sizingEdit(elements, axis, picked.value));
          }}
          value={sizing}
        >
          {SIZINGS.map((each) => (
            <MenuRadioItem closeOnClick key={each.value} value={each.value}>
              {each.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}

/**
 * Several things standing free side by side in one parent: the room between each two, one
 * number, as the handles in their gaps pull it (1.17). Written as each one's own place, one change.
 */
function SpaceBetween({ hands }: { readonly hands: InspectorHands }) {
  const { elements, mayEdit } = hands;
  const parent = elements[0]?.node.parent;
  const among =
    elements.length > 1 &&
    elements.every((element) => element.node.parent === parent && !element.node.id.includes("/"))
      ? amongOf(
          elements.map((element) => ({
            node: element.node.id,
            box: element.box,
            position: element.computed.position ?? "",
            left: element.computed.left,
            top: element.computed.top,
            parentBox: element.parent?.box ?? null,
          })),
        )
      : null;
  if (among === null) return null;
  return (
    <InspectorRow row="position.space">
      <ScrubField
        disabled={!mayEdit}
        label={among.axis === "x" ? <MoveHorizontalIcon /> : <MoveVerticalIcon />}
        min={0}
        name="Space between"
        onCommit={(value) => {
          const gap = Number.parseFloat(value);
          if (Number.isFinite(gap)) hands.edit(spacedEdits(among, Math.max(0, gap)));
        }}
        unit="px"
        value={`${String(among.gap)}px`}
      />
    </InspectorRow>
  );
}

export function PositionSection({
  hands,
  corners = true,
  drawnPart = false,
  looseAt = null,
}: {
  readonly hands: InspectorHands;
  /** False for what has no corners of its own to round: a drawn path. */
  readonly corners?: boolean;
  /** A joined shape's parts: placed by their own numbers, never in a layout. */
  readonly drawnPart?: boolean;
  /**
   * A loose thing's page's place: its X and Y; set, it moves by as much within its page, which
   * then goes there with it (`looseFollow`).
   */
  readonly looseAt?: Point | null;
}) {
  const { elements, mayEdit } = hands;
  const free = drawnPart || elements.every(isPlacedFreely);
  const inLayout = elements.some((element) => element.parent !== null);
  const radius = useSides(hands, "corners");
  const place = (axis: "x" | "y") => (
    <NumberProp
      disabled={!free}
      hands={hands}
      label={axis === "x" ? "X" : "Y"}
      name={axis === "x" ? "X" : "Y"}
      property={axis === "x" ? "left" : "top"}
      read={(element) => `${looseAt?.[axis] ?? placeOf(element)[axis]}px`}
      {...(looseAt === null
        ? {}
        : {
            write: (value: string) =>
              styleEdit(elements, {
                [axis === "x" ? "left" : "top"]: `${Number.parseFloat(value) - looseAt[axis]}px`,
              }),
          })}
    />
  );
  const size = (axis: Axis) => (
    <NumberProp
      // A part's size is its own numbers: no hugging or filling a layout.
      after={drawnPart ? undefined : <SizingPress axis={axis} hands={hands} />}
      hands={hands}
      label={axis === "width" ? "W" : "H"}
      min={0}
      name={axis === "width" ? "Width" : "Height"}
      property={axis}
      read={(element) => sizeOf(element, axis)}
      // `auto` lets the thing take the size its content and its layout give it.
      keywords={SIZE_WORDS}
      variables="length"
      write={(value) => sizeEdit(elements, axis, value)}
    />
  );
  return (
    <InspectorSection
      actions={
        drawnPart ? undefined : (
          <TogglePress
            // A loose thing has no layout to go back into: its page is its place.
            disabled={!mayEdit || !inLayout || looseAt !== null}
            icon={<PinIcon />}
            name={free ? "Back into its parent's layout" : "Place it freely"}
            onPressedChange={(pressed) => {
              if (pressed) {
                hands.edit(freePlacementEdits(elements, true));
                return;
              }
              // Back into the layout where they stand, never at its head (1.27): one change.
              void (hands.gapWhereTheyStand?.() ?? Promise.resolve(null)).then((gap) =>
                hands.edit(freePlacementEdits(elements, false, gap)),
              );
            }}
            pressed={free}
          />
        )
      }
      title="Position"
    >
      <InspectorRow acts row="position.align">
        {(["x", "y"] as const).map((axis) => (
          <span className="grid grid-cols-3 justify-items-center" key={axis}>
            {ALIGN_TO.map((to: AlignTo, index) => {
              const edits = alignEdits(elements, axis, to);
              return (
                <IconPress
                  disabled={!mayEdit || edits === null}
                  icon={ALIGN_ICONS[axis][index]}
                  key={to}
                  name={ALIGN_NAMES[axis][index] ?? to}
                  onPress={() => edits !== null && editAll(hands, edits)}
                  reason="Its parent's layout places it along this way"
                />
              );
            })}
          </span>
        ))}
      </InspectorRow>
      <InspectorRow>
        {place("x")}
        {place("y")}
      </InspectorRow>
      {drawnPart ? null : <SpaceBetween hands={hands} />}
      <InspectorRow row="position.size">
        {size("width")}
        {size("height")}
        <TogglePress
          disabled={!mayEdit}
          icon={<Link2Icon />}
          name="Keep width and height together"
          onPressedChange={(pressed) => hands.edit(keepRatioEdits(elements, pressed))}
          pressed={elements.every((element) => keptRatioOf(element) !== null)}
        />
      </InspectorRow>
      <InspectorRow>
        <NumberProp
          hands={hands}
          label={<RotateCwIcon />}
          name="Rotation"
          property="rotate"
          read={(element) => {
            const rotate = element.computed.rotate ?? "none";
            return rotate === "none" ? "0deg" : rotate;
          }}
          rest="0deg"
          unit="deg"
        />
        {corners ? (
          <span className="min-w-0" data-row="corners.radius">
            {radius.all}
          </span>
        ) : (
          // What has no corners keeps the seat, so the angle stands where it does for a box.
          <span />
        )}
      </InspectorRow>
      {corners && radius.each ? <InspectorRow>{radius.four}</InspectorRow> : null}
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
  const padding = useSides(hands, "padding");
  return (
    <InspectorSection title="Layout">
      <InspectorRow row="layout.flow">
        <Choices
          choices={LAYOUTS}
          disabled={!mayEdit}
          name="Layout"
          onChoose={(next) => hands.edit(layoutEdits(elements, next, nodes))}
          value={mode}
        />
      </InspectorRow>
      {laidOut ? (
        // The pad is as tall as the two fields beside it: where the children stand, and how far
        // apart. Under a finger its nine places take the whole width, the two fields a row under it.
        <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 pointer-coarse:grid-cols-1">
          <AlignmentPad hands={hands} mode={mode} />
          <div
            className="flex min-w-0 flex-col gap-1.5 pointer-coarse:grid pointer-coarse:grid-cols-2 pointer-coarse:gap-x-2"
            data-row="layout.gap"
          >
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
              rest="0px"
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
            ) : (
              // Under a finger its target starts clear of the Gap field beside it.
              <span className="flex h-7 items-center pointer-coarse:h-11 pointer-coarse:ps-2.5">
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
          </div>
        </div>
      ) : null}
      {mode !== null ? (
        <InspectorRow above="Padding" end={padding.toggle}>
          {padding.each ? padding.four : padding.pair}
        </InspectorRow>
      ) : null}
      {mode !== null ? (
        // What reaches past the element's edges is cut off there, as a frame clips.
        <SwitchRow
          disabled={!mayEdit}
          name="Clip content"
          on={elements.every((element) =>
            /^(?:hidden|clip)/u.test(element.computed["overflow"] ?? ""),
          )}
          onChange={(on) => hands.edit(styleEdit(elements, { overflow: on ? "hidden" : null }))}
        />
      ) : null}
    </InspectorSection>
  );
}

/** The word a size field takes besides lengths. */
const SIZE_WORDS = ["auto"] as const;
const PAD_ROWS = ["top", "middle", "bottom"] as const;
const PAD_COLUMNS = ["left", "centre", "right"] as const;
const PAD_ENDS = ["items-start", "items-center", "items-end"] as const;
/** The three children the chosen place draws, of unlike lengths so their standing reads. */
const PAD_BARS = [8, 12, 6] as const;

/**
 * The 3 × 3 pad: where the children stand along and across the layout. The chosen place is a
 * small picture of them, three bars standing the way they will; the others are quiet points.
 */
function AlignmentPad({
  hands,
  mode,
}: {
  readonly hands: InspectorHands;
  readonly mode: LayoutMode;
}) {
  const { elements, mayEdit } = hands;
  const looks = use(InspectorLooksOnly);
  const cell = sharedOf(elements, (element) => {
    const at = padOf(element);
    return `${at.x}${at.y}`;
  });
  const between = elements.every(spacesBetween);
  // Children of a row stand side by side: bars of unlike heights; of a column or a grid, one
  // under the other: bars of unlike lengths.
  const across = mode === "row" || mode === "wrap";
  const nameOf = (x: number, y: number) => {
    const row = PAD_ROWS[y]!;
    const column = PAD_COLUMNS[x]!;
    return y === 1 && x === 1
      ? "Centre"
      : y === 1
        ? `Middle ${column}`
        : `${row[0]!.toUpperCase()}${row.slice(1)} ${column === "centre" ? "" : column}`.trim();
  };
  const choose = (x: number, y: number) =>
    hands.edit(padEdit(elements, mode, { x: x as 0 | 1 | 2, y: y as 0 | 1 | 2 }, between));
  if (looks) {
    return (
      <PlainValue>{cell === null ? "Mixed" : nameOf(Number(cell[0]), Number(cell[1]))}</PlainValue>
    );
  }
  return (
    <ToggleGroup
      aria-label="Where the children stand"
      className="grid w-full grid-cols-3"
      disabled={!mayEdit}
      onValueChange={(values: ReadonlyArray<unknown>) => {
        const picked = values[0];
        if (typeof picked === "string") choose(Number(picked[0]), Number(picked[1]));
      }}
      size="pad"
      value={cell === null ? [] : [cell]}
      variant="dense"
    >
      {PAD_ROWS.flatMap((_, y) =>
        PAD_COLUMNS.map((__, x) => {
          const id = `${x}${y}`;
          return (
            <Tooltip key={id}>
              <TooltipTrigger render={<ToggleGroupItem aria-label={nameOf(x, y)} value={id} />}>
                {cell === id ? (
                  <span
                    className={`flex gap-0.5 ${across ? `h-3 ${PAD_ENDS[y]!}` : `w-3 flex-col ${PAD_ENDS[x]!}`}`}
                  >
                    {PAD_BARS.map((length) => (
                      <span
                        className="rounded-full bg-current"
                        key={length}
                        style={across ? { width: 2, height: length } : { height: 2, width: length }}
                      />
                    ))}
                  </span>
                ) : (
                  <span className="size-0.75 rounded-full bg-current opacity-60" />
                )}
              </TooltipTrigger>
              <TooltipPopup>{nameOf(x, y)}</TooltipPopup>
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
    icon: <SquareRoundCornerIcon />,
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
 * Padding, corners or a stroke's width, as the fields a section lays on its grid: `all` one field
 * for every side (Mixed where they differ) with the per-side press at its end, `pair` padding's
 * two (across and up and down), `four` one per side, shown while `each` holds: once the person
 * asks for it or the file has them.
 */
export function useSides(hands: InspectorHands, kind: "padding" | "corners" | "stroke") {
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
  const toggle = (
    <TogglePress
      disabled={!mayEdit || (each && !apart)}
      icon={<ScanIcon />}
      name={words.apart}
      onPressedChange={setApart}
      pressed={each}
    />
  );
  const field = (
    indexes: ReadonlyArray<number>,
    name: string,
    label: ReactNode,
    at: number,
    whole: boolean,
  ) => (
    <NumberProp
      hands={hands}
      key={name}
      label={label}
      min={0}
      name={name}
      property={words.property}
      read={(element) => read(element)[at] ?? "0px"}
      rest="0px"
      {...(whole && kind !== "padding" ? { after: toggle, mixed: each && shape !== "one" } : {})}
      {...(kind === "corners"
        ? {
            keywords: ["full"],
            from: Math.round(
              Math.min(elements[0]?.box.width ?? 0, elements[0]?.box.height ?? 0) / 2,
            ),
          }
        : {})}
      {...(!whole || kind === "stroke" ? {} : { variables: "length" as const })}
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
  return {
    each,
    toggle,
    all: field([0, 1, 2, 3], words.name, words.icon, 0, true),
    pair: [
      field([1, 3], "Horizontal padding", <MoveHorizontalIcon />, 1, true),
      field([0, 2], "Vertical padding", <MoveVerticalIcon />, 0, true),
    ],
    four: words.each.map(([name, label], index) => field([index], name, label, index, false)),
  };
}
