/**
 * The parts every inspector section is built of: a section with its title line, a row on the
 * column's one grid of two halves, presses with tooltips, and numbers, choices and colours that
 * may be variables.
 */
import type { DesignToken, NodeId, ScreenEdit, ScreenNode } from "@t3tools/shared/design/model";
import { themedValue } from "@t3tools/shared/design/tokens";
import { DiamondIcon, UnlinkIcon } from "lucide-react";
import {
  Children,
  createContext,
  isValidElement,
  use,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

import { Button } from "~/components/ui/button";

import { ColorPicker, ColorSwatch } from "~/components/ui/color-picker";
import { FieldBar, FieldBarInput, FieldBarPress } from "~/components/ui/field-bar";
import { colorFormatOf, formatColor, parseColor, typedColor } from "~/components/ui/color.logic";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { ScrubField } from "~/components/ui/scrub-field";
import {
  Select,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Switch } from "~/components/ui/switch";
import { Text } from "~/components/ui/text";
import { Toggle } from "~/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger, TooltipWhole } from "~/components/ui/tooltip";

import type { FileChange } from "../designSession";
import { valueChange } from "../system/variables.logic";

import {
  lengthOf,
  sharedOf,
  styleEdit,
  tokenLabel,
  tokensFor,
  variableAmountOf,
  variableAtAmount,
  variableOf,
  type InspectedElement,
  type InspectedProperty,
  type LayoutGap,
} from "./inspector.logic";

/** What every section is handed: the selected elements and the two ways to change them. */
export interface InspectorHands {
  readonly elements: ReadonlyArray<InspectedElement>;
  readonly tokens: ReadonlyArray<DesignToken>;
  readonly usedColors: ReadonlyArray<string>;
  /** The design's themes by name (`dark`); the base one is not listed. */
  readonly themes: ReadonlyArray<string>;
  readonly mayEdit: boolean;
  /**
   * One edit, or several as one change (one undo). `run` names the act it is one of (a key held
   * in a field): edits of one run are one change, another run's never join it.
   */
  readonly edit: (edit: ScreenEdit | ReadonlyArray<ScreenEdit>, run?: string) => void;
  /** Edits of the screen and other files' changes (the theme's) as one change. */
  readonly change: (edits: ReadonlyArray<ScreenEdit>, files: ReadonlyArray<FileChange>) => void;
  readonly preview: (edit: ScreenEdit | null) => void;
  /** How many times the design's files use a variable. */
  readonly usesOf: (variable: string) => number;
  /** The gap of their parent's layout where the elements stand now; null where none can say. */
  readonly gapWhereTheyStand?: () => Promise<LayoutGap | null>;
  /** Where the elements stand in the window; null where they are not in view. */
  readonly seenAt?: () => DOMRect | null;
  /** An element of their screen by its node: what they hold. */
  readonly nodeOf?: (node: NodeId) => ScreenNode | undefined;
}

/**
 * The inspector is read by one who may only look: every value stands as plain text a person can
 * read and copy, never as a field that cannot be typed in, and what only acts (a press, a seat's
 * pin, a section's add) is not there.
 */
export const InspectorLooksOnly = createContext(false);
/**
 * Whether the properties stand in the sheet at a phone's foot: a thumb's first drag there reaches
 * a text's type (`inspectorSections`), which the card at the right shows under its place.
 */
export const InspectorInSheet = createContext(false);
/**
 * What the chosen thing is drawn in, one value per axis (`chosenAround`): every list of variables
 * beside it draws them so (`themedValue`). Nothing chosen: the base.
 */
export const InspectorDrawnIn = createContext<Readonly<Record<string, string | null>>>({});

/** The design's colour variables as a picker lists them, each drawn as the chosen thing is. */
export const variableSwatches = (
  tokens: ReadonlyArray<DesignToken>,
  drawnIn: Readonly<Record<string, string | null>>,
) => ({
  label: "Variables",
  colors: tokens
    .filter((token) => token.kind === "color")
    .map((token) => ({
      value: `var(${token.name})`,
      drawn: themedValue(token, drawnIn),
      name: tokenLabel(token.name),
    })),
});

/** A value as one who only looks reads it: its sign or letter, then the value itself. */
export function PlainValue({
  label,
  children,
}: {
  readonly label?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <span className="flex h-7 min-w-0 flex-1 items-center gap-1.5 [&_svg]:size-3.5 [&_svg]:shrink-0">
      {label === undefined || label === null ? null : <Text variant="remark">{label}</Text>}
      <span className="min-w-0 truncate text-line text-foreground select-text">{children}</span>
    </span>
  );
}

export function InspectorSection({
  title,
  actions,
  children,
  holds,
}: {
  readonly title: string;
  /** Presses at the head's end: add, remove, a mode. */
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
  /** Whether it holds anything to read, where its children alone do not say (a popover's anchor). */
  readonly holds?: boolean;
}) {
  const looks = use(InspectorLooksOnly);
  // A section that holds nothing yet (no fill, no stroke) is its title line alone, in quiet ink:
  // the seat of its add. One who only looks has nothing to read there, and no such line.
  const empty = holds === undefined ? Children.toArray(children).length === 0 : !holds;
  if (looks && empty) return null;
  return (
    <section
      aria-label={title}
      // One hairline inside the margins parts two groups; neighbours that hold nothing close up
      // into one short list with none between them.
      className={`relative flex flex-col px-3 not-first:before:absolute not-first:before:inset-x-3 not-first:before:top-0 not-first:before:border-rule not-first:before:border-t ${
        empty ? "py-1 [[data-empty]+&]:-mt-2 [[data-empty]+&]:before:hidden" : "pt-2 pb-3.5"
      }`}
      data-empty={empty ? "" : undefined}
    >
      <header className="flex h-7 items-center justify-between gap-2 pointer-coarse:h-11">
        <h3
          className={`truncate text-caption ${empty ? "font-medium text-muted-foreground" : "font-semibold text-foreground"}`}
        >
          {title}
        </h3>
        {actions === undefined || looks ? null : (
          // A press's sign ends on the line every field ends on.
          <span className="-me-1.25 flex shrink-0 items-center gap-0.5 pointer-coarse:gap-5">
            {actions}
          </span>
        )}
      </header>
      {empty ? children : <div className="flex flex-col gap-1.5">{children}</div>}
    </section>
  );
}

/**
 * A row on the column's one grid of two halves. Its controls stand across it: one is the whole
 * width, two are the halves, four are quarters. `label` is a word before a field, in the first
 * half, for what has no sign anybody knows (a component's own choice); `above` a word over the
 * row (Padding), with the row's own press at that line's end. A row's last control that is an
 * `IconPress`, a `TogglePress` or an icon's `Menu` is such a press: without a word above, it
 * takes a seat at the row's end and the fields give way, in that row alone.
 */
export function InspectorRow({
  label,
  above,
  children,
  end,
  row,
  acts = false,
  apart = false,
}: {
  readonly label?: string;
  readonly above?: string;
  /** Its id, where a key or ⌘P finds it (`focusProperty`). */
  readonly row?: string;
  readonly children: ReactNode;
  readonly end?: ReactNode;
  /** Its controls only act on the selection (align it, tidy it): one who only looks has no such row. */
  readonly acts?: boolean;
  /** Under a finger each control takes a row of its own: two groups of four are too narrow halved. */
  readonly apart?: boolean;
}) {
  const looks = use(InspectorLooksOnly);
  const items = Children.toArray(children);
  const last = items.at(-1);
  // A press alone in its row stays where its controls start; beside others it is the row's own.
  const seated =
    end === undefined &&
    items.length > 1 &&
    isValidElement(last) &&
    (last.type === IconPress || last.type === TogglePress || last.type === Menu);
  const controls = seated ? items.slice(0, -1) : items;
  const press = looks ? null : seated ? last : (end ?? null);
  if (looks && acts) return null;
  const fields = `repeat(${String(Math.max(controls.length, 1))}, minmax(0, 1fr))`;
  return (
    <div className="flex flex-col has-[>[data-controls]:empty]:hidden" data-row={row}>
      {above === undefined ? null : (
        <div
          className={`flex h-5.5 items-center justify-between gap-2 ${press === null ? "" : "pointer-coarse:h-11"}`}
        >
          <Text truncate variant="meta">
            {above}
          </Text>
          {press === null ? null : <span className="-me-1.25 flex shrink-0">{press}</span>}
        </div>
      )}
      {label === undefined ? (
        <div
          className={`grid min-h-7 items-center gap-x-2 pointer-coarse:min-h-11 ${apart ? "pointer-coarse:grid-cols-1! pointer-coarse:gap-y-1.5" : ""}`}
          data-controls
          style={{
            gridTemplateColumns: above === undefined && press !== null ? `${fields} auto` : fields,
          }}
        >
          {controls}
          {above === undefined && press !== null ? (
            <span className="-me-1.25 flex">{press}</span>
          ) : null}
        </div>
      ) : (
        <div className="grid min-h-7 grid-cols-2 items-center gap-x-2 pointer-coarse:min-h-11">
          <TooltipWhole render={<Text truncate variant="meta" />} whole={label}>
            {label}
          </TooltipWhole>
          <div className="flex min-w-0 items-center gap-1" data-controls>
            {controls}
            {above === undefined && press !== null ? (
              <span className="-me-1.25 flex shrink-0">{press}</span>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

/** A choice of yes or no that no sign says: its words, and a switch at the line's end. */
export function SwitchRow({
  name,
  on,
  onChange,
  disabled = false,
  row,
}: {
  readonly name: string;
  readonly on: boolean;
  readonly onChange: (on: boolean) => void;
  readonly disabled?: boolean;
  readonly row?: string;
}) {
  // One who only looks reads its words and its answer, where the switch would stand.
  if (use(InspectorLooksOnly)) {
    return (
      <span className="flex h-7 items-center justify-between gap-2 text-caption text-foreground">
        {name}
        <Text variant="remark">{on ? "On" : "Off"}</Text>
      </span>
    );
  }
  return (
    <label
      className="flex h-7 cursor-pointer items-center justify-between gap-2 text-caption text-foreground pointer-coarse:h-11"
      data-row={row}
    >
      {name}
      <Switch checked={on} disabled={disabled} onCheckedChange={onChange} />
    </label>
  );
}

/** An icon press with its name in a tooltip. */
export function IconPress({
  name,
  icon,
  onPress,
  disabled = false,
  reason,
}: {
  readonly name: string;
  readonly icon: ReactNode;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  /** Why it cannot go now, said in its tooltip in place of its name. */
  readonly reason?: string;
}) {
  if (use(InspectorLooksOnly)) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-disabled={disabled || undefined}
            aria-label={name}
            onClick={disabled ? undefined : onPress}
            size="icon-xs"
            variant="ghost"
          />
        }
      >
        {icon}
      </TooltipTrigger>
      <TooltipPopup>{disabled && reason !== undefined ? reason : name}</TooltipPopup>
    </Tooltip>
  );
}

/** A press that stays on or off: a mode of the section (per side, absolute, visible). */
export function TogglePress({
  name,
  icon,
  pressed,
  onPressedChange,
  disabled = false,
}: {
  readonly name: string;
  readonly icon: ReactNode;
  readonly pressed: boolean;
  readonly onPressedChange: (pressed: boolean) => void;
  readonly disabled?: boolean;
}) {
  // One who only looks reads what is on, by its name; what is off is not said, and a row that
  // then says nothing is not there (`InspectorRow`).
  if (use(InspectorLooksOnly)) return pressed ? <PlainValue label={icon}>{name}</PlainValue> : null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Toggle
            aria-label={name}
            disabled={disabled}
            onPressedChange={onPressedChange}
            pressed={pressed}
            size="xs"
            variant="ghost"
          />
        }
      >
        {icon}
      </TooltipTrigger>
      <TooltipPopup>{name}</TooltipPopup>
    </Tooltip>
  );
}

/** One of a few choices on the segmented track, each an icon with its name in a tooltip, or words. */
export function Choices<Value extends string>({
  name,
  value,
  choices,
  onChoose,
  disabled = false,
}: {
  readonly name: string;
  /** null: the selected elements differ; no segment stands chosen. */
  readonly value: Value | null;
  readonly choices: ReadonlyArray<{
    readonly value: Value;
    readonly label: string;
    readonly icon?: ReactNode;
  }>;
  readonly onChoose: (value: Value) => void;
  readonly disabled?: boolean;
}) {
  if (use(InspectorLooksOnly)) {
    const chosen = choices.find((choice) => choice.value === value);
    return <PlainValue label={chosen?.icon}>{chosen?.label ?? "Mixed"}</PlainValue>;
  }
  return (
    <ToggleGroup
      aria-label={name}
      className="w-full"
      disabled={disabled}
      variant="dense"
      onValueChange={(values: ReadonlyArray<unknown>) => {
        const picked = choices.find((choice) => choice.value === values[0]);
        if (picked !== undefined) onChoose(picked.value);
      }}
      value={value === null ? [] : [value]}
    >
      {choices.map((choice) =>
        choice.icon === undefined ? (
          <ToggleGroupItem className="flex-1" key={choice.value} value={choice.value}>
            {choice.label}
          </ToggleGroupItem>
        ) : (
          <Tooltip key={choice.value}>
            <TooltipTrigger
              render={
                <ToggleGroupItem
                  aria-label={choice.label}
                  className="flex-1"
                  value={choice.value}
                />
              }
            >
              {choice.icon}
            </TooltipTrigger>
            <TooltipPopup>{choice.label}</TooltipPopup>
          </Tooltip>
        ),
      )}
    </ToggleGroup>
  );
}

/** A choice among several on the flat ground: a font, a weight, a blend. */
export function ChoiceSelect<Value extends string>({
  name,
  value,
  choices,
  onChoose,
  disabled = false,
  sign,
  word,
  rest,
  bare = false,
}: {
  readonly name: string;
  readonly value: Value | null;
  /** A choice with a `group` stands under its group's name; the ones without lead, unnamed. */
  readonly choices: ReadonlyArray<{
    readonly value: Value;
    readonly label: string;
    readonly group?: string;
  }>;
  readonly onChoose: (value: Value) => void;
  readonly disabled?: boolean;
  /** A sign anybody knows, inside the field before the choice, its name in a tooltip. */
  readonly sign?: ReactNode;
  /** A word inside the field before the choice, in quiet ink, where no sign is known (Theme). */
  readonly word?: string;
  /** The choice it rests at (Normal, Nothing): it reads in quiet ink, any other in full ink. */
  readonly rest?: Value;
  /** It stands inside a `FieldBar` (an export's scale and format): no ground of its own. */
  readonly bare?: boolean;
}) {
  if (use(InspectorLooksOnly)) {
    const plain = (
      <PlainValue label={sign ?? word}>
        {value === null
          ? "Mixed"
          : (choices.find((choice) => choice.value === value)?.label ?? value)}
      </PlainValue>
    );
    // In a bar the plain value stands where the field's own would: inside its inner space.
    return bare ? <span className="flex min-w-0 flex-1 ps-2">{plain}</span> : plain;
  }
  return (
    <Select
      disabled={disabled}
      onValueChange={(next: unknown) => {
        const picked = choices.find((choice) => choice.value === next);
        if (picked !== undefined) onChoose(picked.value);
      }}
      value={value}
    >
      <SelectTrigger aria-label={name} size="field" variant={bare ? "bare" : "flat"}>
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          {sign === undefined ? null : (
            <Tooltip>
              <TooltipTrigger
                render={
                  <span className="-ms-0.5 flex shrink-0 text-muted-foreground [&_svg]:size-3.5" />
                }
              >
                {sign}
              </TooltipTrigger>
              <TooltipPopup>{name}</TooltipPopup>
            </Tooltip>
          )}
          {word === undefined ? null : (
            <span className="shrink-0 text-muted-foreground">{word}</span>
          )}
          <span
            className={`min-w-0 flex-1 truncate ${rest !== undefined && value === rest ? "text-muted-foreground" : ""}`}
          >
            <SelectValue placeholder="Mixed">
              {(picked: unknown) =>
                picked === null
                  ? "Mixed"
                  : (choices.find((choice) => choice.value === picked)?.label ?? String(picked))
              }
            </SelectValue>
          </span>
        </span>
      </SelectTrigger>
      <SelectPopup>
        {groupsOf(choices).map(({ group, items }) => {
          const rows = items.map((choice) => (
            <SelectItem key={choice.value} value={choice.value}>
              {choice.label}
            </SelectItem>
          ));
          return group === undefined ? (
            rows
          ) : (
            <SelectGroup key={group}>
              <SelectGroupLabel>{group}</SelectGroupLabel>
              {rows}
            </SelectGroup>
          );
        })}
      </SelectPopup>
    </Select>
  );
}

/** Choices in runs of one group each, in the order given. */
function groupsOf<Choice extends { readonly group?: string }>(
  choices: ReadonlyArray<Choice>,
): ReadonlyArray<{ readonly group: string | undefined; readonly items: ReadonlyArray<Choice> }> {
  const runs: Array<{ group: string | undefined; items: Choice[] }> = [];
  for (const choice of choices) {
    const last = runs.at(-1);
    if (last !== undefined && last.group === choice.group) last.items.push(choice);
    else runs.push({ group: choice.group, items: [choice] });
  }
  return runs;
}

/** The design's variables a value can take, in a menu at its field's end. */
export function VariableMenu({
  tokens,
  onPick,
  trigger,
}: {
  readonly tokens: ReadonlyArray<DesignToken>;
  readonly onPick: (token: DesignToken) => void;
  readonly trigger: ReactNode;
}) {
  const drawnIn = use(InspectorDrawnIn);
  return (
    <Menu>
      {trigger}
      <MenuPopup align="end">
        {tokens.map((token) => (
          <MenuItem key={token.name} onClick={() => onPick(token)}>
            {/* A colour is told by its colour first, as Variables shows it. */}
            {token.kind === "color" ? <ColorSwatch value={themedValue(token, drawnIn)} /> : null}
            <span className="min-w-0 flex-1 truncate">{tokenLabel(token.name)}</span>
            <Text variant="meta">{themedValue(token, drawnIn)}</Text>
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

const variableTrigger = (
  <Tooltip>
    <TooltipTrigger
      render={
        <MenuTrigger
          render={<Button aria-label="Use a variable" size="icon-2xs" variant="ghost-muted" />}
        />
      }
    >
      <DiamondIcon />
    </TooltipTrigger>
    <TooltipPopup>Use a variable</TooltipPopup>
  </Tooltip>
);

/**
 * The design's own variable the selection's value is set to. Tailwind's scale (`text-base`,
 * `rounded-2xl`, `text-gray-500`) is variables too, but not the design's: those values stand as
 * the number or the colour they draw.
 */
const ownVariableOf = (hands: InspectorHands, property: InspectedProperty): string | null => {
  const variable = sharedOf(hands.elements, (element) => variableOf(element, property));
  return variable !== null && hands.tokens.some((token) => token.name === variable)
    ? variable
    : null;
};

/**
 * A value set to a variable, as one field: the variable's mark in the seat of the value's own
 * sign, so its name has the field's whole room, then the name (a press to pick another), and at
 * the field's end, under the pointer or in hand, the press that lets it go.
 */
function VariableValue({
  name,
  tokens,
  swatch,
  disabled,
  onPick,
  onDetach,
  bare = false,
}: {
  readonly name: string;
  readonly tokens: ReadonlyArray<DesignToken>;
  readonly swatch?: string;
  readonly disabled: boolean;
  readonly onPick: (token: DesignToken) => void;
  readonly onDetach: () => void;
  /** Inside another field's bar (a colour's): no ground of its own. */
  readonly bare?: boolean;
}) {
  if (use(InspectorLooksOnly)) {
    return (
      <PlainValue
        label={
          swatch === undefined ? (
            <DiamondIcon aria-hidden className="text-info" />
          ) : (
            <ColorSwatch value={swatch} />
          )
        }
      >
        {tokenLabel(name)}
      </PlainValue>
    );
  }
  return (
    <FieldBar bare={bare} className="group/variable">
      <VariableMenu
        onPick={onPick}
        tokens={tokens}
        trigger={
          <TooltipWhole
            render={<MenuTrigger disabled={disabled} render={<FieldBarPress flush />} />}
            whole={tokenLabel(name)}
          >
            {/* The press parts its mark and its name by 6 px; the seat's own half is taken back. */}
            <span className={`flex shrink-0 justify-center text-info ${bare ? "" : "-me-1.5 w-6"}`}>
              <DiamondIcon aria-hidden className="size-3" />
            </span>
            <span className="truncate">{tokenLabel(name)}</span>
          </TooltipWhole>
        }
      />
      <span className="hidden shrink-0 group-focus-within/variable:flex group-hover/variable:flex pointer-coarse:mx-2.5 pointer-coarse:flex">
        <IconPress
          disabled={disabled}
          icon={<UnlinkIcon />}
          name="Detach the variable"
          onPress={onDetach}
        />
      </span>
    </FieldBar>
  );
}

/** A length as it is read: pixels as the bare number, degrees with their sign, a keyword as it is. */
const plainLength = (value: string | null, unit: string): string => {
  if (value === null) return "Mixed";
  if (!value.endsWith(unit)) return value;
  const number = value.slice(0, value.length - unit.length);
  return unit === "px" ? number : unit === "deg" ? `${number}°` : `${number}${unit}`;
};

export interface NumberPropProps {
  readonly hands: InspectorHands;
  /** The property it reads, and writes unless `write` says otherwise. */
  readonly property: InspectedProperty;
  readonly name: string;
  readonly label: ReactNode;
  readonly unit?: string;
  readonly keywords?: ReadonlyArray<string>;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  /** Where an arrow or a scrub starts from a keyword or Mixed; the measured value by default. */
  readonly from?: number;
  /** Variables of this kind may be picked; none: only numbers. */
  readonly variables?: DesignToken["kind"];
  readonly disabled?: boolean;
  /** What the field shows; the property's length by default. */
  readonly read?: (element: InspectedElement) => string;
  /** The edit a value makes; the property set to it by default. */
  readonly write?: (value: string) => ScreenEdit;
  /** What letting go of its variable writes; its first measure by default. */
  readonly detach?: () => ScreenEdit;
  /** The value it rests at (`0deg`, `100%`): shown in quiet ink, so what is set stands out. */
  readonly rest?: string;
  /** What always stands at the field's end: how a size is kept. */
  readonly after?: ReactNode;
  /** The one selected thing itself holds several values here (its corners differ): it says Mixed. */
  readonly mixed?: boolean;
}

/** The room between a popover opened beside the panel and the panel, and a margin past it. */
const BESIDE_ROOM = 12 + 12;

/** Where a popover of the panel opens: its own props for `PopoverPopup`. */
type BesidePlace = Pick<
  Parameters<typeof PopoverPopup>[0],
  "anchor" | "align" | "side" | "sideOffset" | "collisionAvoidance"
>;

const BESIDE: BesidePlace = { align: "end", side: "left", sideOffset: 12 };

/**
 * Where a popover of the panel `width` wide opens so that it never lies on the thing it changes
 * (1.13, 2/20): beside the panel, as a design tool's; where that would cover the chosen things,
 * over the panel under its row when it fits there, else beside the things themselves, on their
 * left. `seat` is what opens it, in the panel; `opened` is called as it opens: it reads where the
 * chosen things stand then.
 */
export function useClearOfChosen(
  hands: InspectorHands,
  width: number,
  seat: RefObject<Element | null>,
) {
  const [place, setPlace] = useState<BesidePlace>(BESIDE);
  const opened = () => {
    const panel = seat.current?.closest('[aria-label="Properties"]') ?? null;
    const seen = hands.seenAt?.() ?? null;
    const box = panel?.getBoundingClientRect();
    if (!panel || !seen || !box) return setPlace(BESIDE);
    const covered = seen.right > box.left - width - BESIDE_ROOM && seen.left < box.left;
    if (!covered) return setPlace(BESIDE);
    // Its own padding may stand over the panel's margin.
    if (width <= box.width + BESIDE_ROOM) {
      return setPlace({
        // Under its row, across the panel: the thing stays in sight.
        anchor: {
          getBoundingClientRect: () => {
            const now = panel.getBoundingClientRect();
            const row = seat.current?.getBoundingClientRect();
            return new DOMRect(now.left, row?.bottom ?? now.top, now.width, 0);
          },
        },
        align: "center",
        side: "bottom",
        sideOffset: 8,
        // Pushed up over the row where below has no room; never back out beside.
        collisionAvoidance: { side: "shift", align: "shift", fallbackAxisSide: "none" },
      });
    }
    return setPlace({
      anchor: { getBoundingClientRect: () => seen },
      align: "center",
      side: "left",
      sideOffset: 12,
      collisionAvoidance: { side: "none", align: "shift", fallbackAxisSide: "none" },
    });
  };
  return { opened, place };
}

/** The presses of every number field, counted: each names its run (`InspectorHands.edit`). */
let fieldRuns = 0;

/** A number of the selection, Mixed where it differs, scrubbed with a preview, or a variable. */
export function NumberProp({
  hands,
  property,
  name,
  label,
  unit = "px",
  keywords,
  min,
  max,
  step,
  from: start,
  variables,
  disabled = false,
  read,
  write,
  detach,
  rest,
  after,
  mixed = false,
}: NumberPropProps) {
  const { elements } = hands;
  const looks = use(InspectorLooksOnly);
  // A value set is a change of its own, but a held arrow's values are one: each press is a run.
  const run = useRef(0);
  const set = write ?? ((value: string) => styleEdit(elements, { [property]: value }));
  const tokens = variables === undefined ? [] : tokensFor(hands.tokens, variables, property);
  const variable = ownVariableOf(hands, property);
  const held = disabled || !hands.mayEdit;
  const pick = (token: DesignToken) => hands.edit(set(`var(${token.name})`));
  if (variable !== null) {
    return (
      <VariableValue
        disabled={held}
        name={variable}
        onDetach={() => {
          if (detach !== undefined) return hands.edit(detach());
          const measured = elements[0]?.computed[property];
          if (measured !== undefined) hands.edit(set(measured));
        }}
        onPick={pick}
        tokens={tokens}
      />
    );
  }
  const from = start ?? Number.parseFloat(elements[0]?.computed[property] ?? "");
  const shown = mixed
    ? null
    : sharedOf(elements, read ?? ((element) => lengthOf(element, property)));
  if (looks) {
    return (
      <PlainValue label={label}>
        {plainLength(shown, unit)}
        {after}
      </PlainValue>
    );
  }
  return (
    <ScrubField
      disabled={held}
      end={
        tokens.length === 0 || held ? null : (
          <VariableMenu onPick={pick} tokens={tokens} trigger={variableTrigger} />
        )
      }
      after={after}
      label={label}
      name={name}
      onCommit={(value, held) => {
        if (!held) run.current = ++fieldRuns;
        hands.edit(set(value), `field:${String(run.current)}`);
      }}
      onPreview={(value) => hands.preview(value === null ? null : set(value))}
      quiet={rest !== undefined && shown === rest}
      unit={unit}
      value={shown}
      {...(keywords === undefined ? {} : { keywords })}
      {...(min === undefined ? {} : { min })}
      {...(max === undefined ? {} : { max })}
      {...(step === undefined ? {} : { step })}
      {...(Number.isFinite(from) ? { from } : {})}
    />
  );
}

/**
 * A colour of the selection, as one bar across the row: its swatch opens the picker, then its
 * six characters, and its opacity at the bar's end. A variable shows by name. Several selected
 * with different colours say Mixed. `end` is the bar's own press (a stroke's per side).
 */
export function ColorProp({
  hands,
  property,
  name,
  write,
  end,
}: {
  readonly hands: InspectorHands;
  readonly property: InspectedProperty;
  readonly name: string;
  readonly write?: (value: string) => ScreenEdit;
  readonly end?: ReactNode;
}) {
  const { elements } = hands;
  const set = write ?? ((value: string) => styleEdit(elements, { [property]: value }));
  // A drawing that says no fill of its own paints with its shapes' colours, which the page does
  // not report as one: Mixed, never the black every SVG starts from.
  const unsaid =
    property === "fill" &&
    elements.some(
      (element) =>
        element.node.tag === "svg" &&
        element.declared.fill === undefined &&
        !element.node.attributes.has("fill"),
    );
  const value = unsaid ? null : sharedOf(elements, (element) => element.computed[property] ?? "");
  const variable = ownVariableOf(hands, property);
  const colorTokens = hands.tokens.filter((token) => token.kind === "color");
  const held = !hands.mayEdit;
  const looks = use(InspectorLooksOnly);
  const [open, setOpen] = useState(false);
  // In a phone's sheet the picker takes the sheet's place, so what it colours stays in sight
  // above it; in the card it stands beside the card.
  const inSheet = use(InspectorInSheet);
  const seat = useRef<HTMLSpanElement>(null);
  const [sheet, setSheet] = useState<Element | null>(null);
  const clear = useClearOfChosen(hands, 240 + 2 * 12, seat);
  // The variable it followed when the picker opened: changed off it, the colour may go to
  // every use of that variable instead of this one alone.
  const [followed, setFollowed] = useState<string | null>(null);
  const shared =
    open && followed !== null && variable === null && hands.usesOf(followed) > 1 ? followed : null;
  const parsed = value === null ? null : parseColor(value);
  const drawnIn = use(InspectorDrawnIn);
  const swatches = [
    variableSwatches(colorTokens, drawnIn),
    { label: "In this design", colors: hands.usedColors.map((used) => ({ value: used })) },
  ];
  const followedToken = colorTokens.find((token) => token.name === variable);
  const picker = (
    // Under a finger the 24 px swatch keeps a target of its own beside the bar's other presses.
    <span className="flex shrink-0 pointer-coarse:mx-2.5" ref={seat}>
      <Popover
        onOpenChange={(next) => {
          if (next && inSheet) setSheet(seat.current?.closest("[role=region]") ?? null);
          if (next && !inSheet) clear.opened();
          setOpen(next);
          if (next) setFollowed(variable);
          if (!next) hands.preview(null);
        }}
        open={open}
      >
        <PopoverTrigger
          disabled={held}
          render={<Button aria-label={`${name}, pick a colour`} size="icon-xs" variant="ghost" />}
        >
          <ColorSwatch value={value ?? "transparent"} />
        </PopoverTrigger>
        <PopoverPopup
          {...(inSheet && sheet !== null
            ? {
                // From the sheet's top edge down, scrolled inside what the phone leaves of it.
                anchor: {
                  getBoundingClientRect: () => {
                    const box = sheet.getBoundingClientRect();
                    return new DOMRect(box.left, box.top, box.width, 0);
                  },
                },
                align: "center",
                side: "bottom",
                sideOffset: 0,
                collisionAvoidance: { side: "none", align: "shift", fallbackAxisSide: "none" },
                // Clear of the phone's home bar, as the sheet's own foot is.
                collisionPadding: {
                  bottom: 8 + (Number.parseFloat(getComputedStyle(sheet).scrollPaddingBottom) || 0),
                },
              }
            : clear.place)}
        >
          <ColorPicker
            onValueChange={(next) => hands.preview(set(next))}
            onValueBack={() => hands.preview(null)}
            onValueCommit={(next) => {
              hands.edit(set(next));
              hands.preview(null);
            }}
            swatches={swatches}
            // As it is drawn, in the theme it is shown in: a variable's base value would make the
            // first nudge in dark jump to a colour near its light one.
            value={value ?? (followedToken && themedValue(followedToken, drawnIn)) ?? "#000000"}
          />
          {shared === null || parsed === null ? null : (
            // This one alone took the new colour: the others that share it are a press away.
            <div className="mt-3 grid">
              <Button
                onClick={() => {
                  hands.change(
                    [set(`var(${shared})`)],
                    [valueChange(shared, null, formatColor(parsed, "hex"))],
                  );
                  setOpen(false);
                }}
                size="xs"
                variant="secondary"
              >
                {`Change ${tokenLabel(shared)} everywhere`}
              </Button>
            </div>
          )}
        </PopoverPopup>
      </Popover>
    </span>
  );
  if (looks) {
    // The colour as it is written down: its variable's name, or its six characters and how much
    // of it shows through.
    if (variable !== null) {
      const amount = sharedOf(elements, (element) => String(variableAmountOf(element, property)));
      return (
        <PlainValue label={<ColorSwatch value={value ?? "transparent"} />}>
          {tokenLabel(variable)}
          {amount === null || amount === "100" ? "" : ` · ${amount}%`}
        </PlainValue>
      );
    }
    return (
      <PlainValue label={<ColorSwatch value={value ?? "transparent"} />}>
        {parsed === null
          ? "Mixed"
          : `${formatColor({ ...parsed, a: 1 }, "hex")
              .slice(1)
              .toUpperCase()}${parsed.a < 1 ? ` · ${String(Math.round(parsed.a * 100))}%` : ""}`}
      </PlainValue>
    );
  }
  if (variable !== null) {
    // The variable at an amount stays the variable (ink 70 %): light and dark each follow it.
    const amount = sharedOf(elements, (element) => String(variableAmountOf(element, property)));
    return (
      <FieldBar>
        {picker}
        <VariableValue
          bare
          disabled={held}
          name={variable}
          onDetach={() => {
            if (value !== null) hands.edit(set(value));
          }}
          onPick={(token) => hands.edit(set(variableAtAmount(token.name, Number(amount ?? "100"))))}
          tokens={colorTokens}
        />
        <span className="w-11 shrink-0">
          <ScrubField
            bare
            disabled={held}
            label={null}
            max={100}
            min={0}
            name={`${name} opacity`}
            onCommit={(percent) => {
              const next = Number.parseFloat(percent);
              if (Number.isFinite(next)) hands.edit(set(variableAtAmount(variable, next)));
            }}
            quiet={amount === "100"}
            unit="%"
            value={amount === null ? null : `${amount}%`}
          />
        </span>
        {end}
      </FieldBar>
    );
  }
  return (
    <FieldBar>
      {picker}
      {/* A colour always shows its six characters; its opacity gives way first. */}
      <ColorText
        disabled={held}
        key={value ?? ""}
        name={name}
        onCommit={(next) => hands.edit(set(next))}
        value={value}
      />
      {/* A colour that is several has no one opacity: the bar says Mixed once, where the colour stands. */}
      <span className={parsed === null ? "hidden" : "w-11 shrink-0"}>
        <ScrubField
          bare
          disabled={held || parsed === null}
          label={null}
          max={100}
          min={0}
          name={`${name} opacity`}
          onCommit={(percent) => {
            if (parsed === null || value === null) return;
            const alpha = Number.parseFloat(percent) / 100;
            // A hex, as every colour the person writes: the page computes most as `oklch(…)`.
            hands.edit(set(formatColor({ ...parsed, a: alpha }, "hex")));
          }}
          quiet={parsed !== null && parsed.a === 1}
          unit="%"
          value={parsed === null ? null : `${Math.round(parsed.a * 100)}%`}
        />
      </span>
      {end === undefined ? <span className="w-0.5 shrink-0" /> : end}
    </FieldBar>
  );
}

/** A colour typed as hex; Enter or leaving sets it, Escape puts it back. */
function ColorText({
  value,
  name,
  disabled,
  onCommit,
}: {
  readonly value: string | null;
  readonly name: string;
  readonly disabled: boolean;
  readonly onCommit: (value: string) => void;
}) {
  const parsed = value === null ? null : parseColor(value);
  const shown =
    parsed === null
      ? ""
      : formatColor({ ...parsed, a: 1 }, "hex")
          .slice(1)
          .toUpperCase();
  const [draft, setDraft] = useState<string | null>(null);
  // What was typed could not be read as a colour: it stands, ringed, until it is put right.
  const [refused, setRefused] = useState(false);
  // Escape leaves without the typed value: the blur that follows sets nothing.
  const dropped = useRef(false);
  /** Sets what was typed; what cannot be read stays. */
  const commit = () => {
    if (dropped.current) {
      dropped.current = false;
      setDraft(null);
      setRefused(false);
      return;
    }
    if (draft === null) return;
    const typed = typedColor(draft);
    const next = parseColor(typed);
    if (next === null) {
      setRefused(true);
      return;
    }
    setDraft(null);
    setRefused(false);
    // Written as typed: a hex stays a hex whatever the page computed the old one as.
    onCommit(formatColor({ ...next, a: parsed?.a ?? next.a }, colorFormatOf(typed)));
  };
  return (
    <FieldBarInput
      aria-invalid={refused || undefined}
      aria-label={name}
      className="min-w-16"
      disabled={disabled}
      font="mono"
      onBlur={commit}
      onChange={(event) => {
        setDraft(event.target.value);
        setRefused(false);
      }}
      // One press chooses the whole value, to be typed over.
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={(event) => {
        // Enter sets it and leaves, Escape puts it back and leaves: the keys go back to the canvas.
        // What cannot be read stays chosen, to be typed over.
        if (event.key === "Enter") {
          if (draft !== null && parseColor(typedColor(draft)) === null) {
            setRefused(true);
            event.currentTarget.select();
          } else event.currentTarget.blur();
        }
        if (event.key === "Escape") {
          event.stopPropagation();
          dropped.current = true;
          event.currentTarget.blur();
        }
      }}
      // Several colours, or one the page cannot say as one (a drawing's own shapes): Mixed.
      placeholder={parsed === null ? "Mixed" : undefined}
      value={draft ?? shown}
    />
  );
}
