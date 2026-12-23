/**
 * The rows every inspector section is built of: a section with its head, a row with its label in
 * the one label column, presses with tooltips, and numbers and colours that may be variables.
 */
import type { DesignToken, ScreenEdit } from "@t3tools/shared/design/model";
import { DiamondIcon, UnlinkIcon } from "lucide-react";
import {
  Children,
  createContext,
  isValidElement,
  use,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { Button } from "~/components/ui/button";

import { barRowOf, type BarRow } from "./bar.logic";
import { ColorPicker, ColorSwatch } from "~/components/ui/color-picker";
import { colorFormatOf, formatColor, parseColor, typedColor } from "~/components/ui/color.logic";
import { Input } from "~/components/ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { ScrubField } from "~/components/ui/scrub-field";
import {
  Select,
  SelectButton,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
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
  variableOf,
  type InspectedElement,
  type InspectedProperty,
} from "./inspector.logic";

/** What every section is handed: the selected elements and the two ways to change them. */
export interface InspectorHands {
  readonly elements: ReadonlyArray<InspectedElement>;
  readonly tokens: ReadonlyArray<DesignToken>;
  readonly usedColors: ReadonlyArray<string>;
  /** The design's themes by name (`dark`); the base one is not listed. */
  readonly themes: ReadonlyArray<string>;
  readonly mayEdit: boolean;
  /** One edit, or several as one change (one undo). */
  readonly edit: (edit: ScreenEdit | ReadonlyArray<ScreenEdit>) => void;
  /** Edits of the screen and other files' changes (the theme's) as one change. */
  readonly change: (edits: ReadonlyArray<ScreenEdit>, files: ReadonlyArray<FileChange>) => void;
  readonly preview: (edit: ScreenEdit | null) => void;
  /** How many times the design's files use a variable. */
  readonly usesOf: (variable: string) => number;
}

/**
 * The rows that stand on the selection's bar, while the inspector is drawn as that bar: a section
 * then gives only its rows the bar names, side by side, and nothing else of itself. Null in the
 * column.
 */
export const InspectorBarRows = createContext<ReadonlyArray<BarRow> | null>(null);
/** Whether the inspector a host hands in is drawn as the selection's bar, not as the column. */
export const InspectorOnBar = createContext(false);

/**
 * The inspector is read by one who may only look: every value stands as plain text a person can
 * read and copy, never as a field that cannot be typed in, and what only acts (a press, a seat's
 * pin, a section's add) is not there.
 */
export const InspectorLooksOnly = createContext(false);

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
}: {
  readonly title: string;
  /** Presses at the head's end: add, remove, a mode. */
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
}) {
  const bar = use(InspectorBarRows);
  const looks = use(InspectorLooksOnly);
  if (bar !== null) {
    // Only its rows the bar names: what else a section holds (a hint, a list, a press) is the
    // column's.
    return <span className="contents *:not-data-bar-row:hidden">{children}</span>;
  }
  // A section that holds nothing yet (no fill, no stroke) is its title row alone: the seat of its
  // add. One who only looks has nothing to read there, and no such row.
  const empty = Children.toArray(children).length === 0;
  if (looks && empty) return null;
  return (
    <section
      aria-label={title}
      className={`flex flex-col gap-1.5 ps-3 pe-2.5 ${empty ? "py-1.5" : "pt-2.5 pb-3.5"}`}
    >
      <header className="flex h-7 items-center justify-between gap-2">
        <h3 className="font-semibold text-foreground text-line">{title}</h3>
        {actions === undefined || looks ? null : (
          <span className="flex items-center gap-0.5">{actions}</span>
        )}
      </header>
      {children}
    </section>
  );
}

/**
 * A row: its label in the one label column, its controls in the rest, and one seat at its end for
 * a row's own press (a pin, a detach, per side, remove). The seat stands in every row, taken or
 * not, so the fields of every row end on one line. A row's last control that is an `IconPress`, a
 * `TogglePress` or an icon's `Menu` (a fill's ···) takes the seat by itself; `end` names another.
 */
export function InspectorRow({
  label,
  children,
  end,
  bar: barId,
  acts = false,
}: {
  readonly label: string;
  /**
   * Its id: in the bar's table (`bar.logic.ts`) where it also stands on the selection's bar, and
   * how a key or ⌘P finds it (`focusProperty`).
   */
  readonly bar?: string;
  readonly children: ReactNode;
  readonly end?: ReactNode;
  /** Its controls only act on the selection (align it, tidy it): one who only looks has no such row. */
  readonly acts?: boolean;
}) {
  const bar = use(InspectorBarRows);
  const looks = use(InspectorLooksOnly);
  const items = Children.toArray(children);
  const last = items.at(-1);
  const onBar = bar === null ? undefined : barRowOf(bar, barId);
  if (bar !== null && onBar === undefined) return null;
  // A press alone in its row stays where its controls start (Clip); beside others it takes the seat.
  const seated =
    end === undefined &&
    items.length > 1 &&
    isValidElement(last) &&
    (last.type === IconPress || last.type === TogglePress || last.type === Menu);
  const controls = seated ? items.slice(0, -1) : items;
  if (looks && acts) return null;
  if (onBar !== undefined) {
    return (
      // On the bar a row is its controls alone, in the room the table gives it; its end press
      // (a detach, a pin) is the column's.
      <span
        aria-label={label}
        className="flex shrink-0 items-center gap-1.5"
        data-bar-row
        data-row={barId}
        role="group"
        style={{ width: onBar.width }}
      >
        {controls}
      </span>
    );
  }
  return (
    <div
      className="grid min-h-7 grid-cols-[3.5rem_minmax(0,1fr)_1.5rem] items-center gap-x-1.5 has-[>[data-controls]:empty]:hidden"
      data-row={barId}
    >
      <Text className="pe-0.5" truncate variant="meta">
        {label}
      </Text>
      <div className="flex min-w-0 items-center gap-1.5" data-controls>
        {controls}
      </div>
      {/* The seat is a press's: one who only looks keeps the room, so values end on one line. */}
      <span className="flex size-6 items-center justify-center">
        {looks ? null : seated ? last : end}
      </span>
    </div>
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
}: {
  readonly name: string;
  readonly value: Value | null;
  readonly choices: ReadonlyArray<{ readonly value: Value; readonly label: string }>;
  readonly onChoose: (value: Value) => void;
  readonly disabled?: boolean;
}) {
  if (use(InspectorLooksOnly)) {
    return (
      <PlainValue>
        {value === null
          ? "Mixed"
          : (choices.find((choice) => choice.value === value)?.label ?? value)}
      </PlainValue>
    );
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
      <SelectTrigger aria-label={name} size="field" variant="flat">
        <SelectValue placeholder="Mixed">
          {(picked: unknown) =>
            picked === null
              ? "Mixed"
              : (choices.find((choice) => choice.value === picked)?.label ?? String(picked))
          }
        </SelectValue>
      </SelectTrigger>
      <SelectPopup>
        {choices.map((choice) => (
          <SelectItem key={choice.value} value={choice.value}>
            {choice.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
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
  return (
    <Menu>
      {trigger}
      <MenuPopup align="end">
        {tokens.map((token) => (
          <MenuItem key={token.name} onClick={() => onPick(token)}>
            <span className="min-w-0 flex-1 truncate">{tokenLabel(token.name)}</span>
            <Text variant="meta">{token.value}</Text>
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

/** A value set to a variable: its name, a press to pick another, and one to detach it. */
function VariableValue({
  name,
  tokens,
  swatch,
  disabled,
  onPick,
  onDetach,
}: {
  readonly name: string;
  readonly tokens: ReadonlyArray<DesignToken>;
  readonly swatch?: string;
  readonly disabled: boolean;
  readonly onPick: (token: DesignToken) => void;
  readonly onDetach: () => void;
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
    <span className="flex w-full min-w-0 items-center gap-0.5">
      <VariableMenu
        onPick={onPick}
        tokens={tokens}
        trigger={
          <TooltipWhole
            render={
              <MenuTrigger
                disabled={disabled}
                render={<SelectButton icon={null} size="field" variant="flat" />}
              />
            }
            whole={tokenLabel(name)}
          >
            {swatch === undefined ? (
              <DiamondIcon aria-hidden className="size-3 shrink-0 text-info" />
            ) : (
              <ColorSwatch value={swatch} />
            )}
            <span className="truncate">{tokenLabel(name)}</span>
          </TooltipWhole>
        }
      />
      <IconPress
        disabled={disabled}
        icon={<UnlinkIcon />}
        name="Detach the variable"
        onPress={onDetach}
      />
    </span>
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
}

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
}: NumberPropProps) {
  const { elements } = hands;
  const looks = use(InspectorLooksOnly);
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
  const shown = sharedOf(elements, read ?? ((element) => lengthOf(element, property)));
  if (looks) return <PlainValue label={label}>{plainLength(shown, unit)}</PlainValue>;
  return (
    <ScrubField
      disabled={held}
      end={
        tokens.length === 0 || held ? null : (
          <VariableMenu onPick={pick} tokens={tokens} trigger={variableTrigger} />
        )
      }
      label={label}
      name={name}
      onCommit={(value) => hands.edit(set(value))}
      onPreview={(value) => hands.preview(value === null ? null : set(value))}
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
 * A colour of the selection: its swatch opens the picker, then its hex and its opacity. A
 * variable shows by name. Several selected with different colours say Mixed.
 */
export function ColorProp({
  hands,
  property,
  name,
  write,
}: {
  readonly hands: InspectorHands;
  readonly property: InspectedProperty;
  readonly name: string;
  readonly write?: (value: string) => ScreenEdit;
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
  const onBar = use(InspectorBarRows) !== null;
  const [open, setOpen] = useState(false);
  // The variable it followed when the picker opened: changed off it, the colour may go to
  // every use of that variable instead of this one alone.
  const [followed, setFollowed] = useState<string | null>(null);
  const shared =
    open && followed !== null && variable === null && hands.usesOf(followed) > 1 ? followed : null;
  const parsed = value === null ? null : parseColor(value);
  const swatches = [
    {
      label: "Variables",
      colors: colorTokens.map((token) => ({
        value: `var(${token.name})`,
        drawn: token.value,
        name: tokenLabel(token.name),
      })),
    },
    { label: "In this design", colors: hands.usedColors.map((used) => ({ value: used })) },
  ];
  const picker = (
    <Popover
      onOpenChange={(next) => {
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
      {/* Beside the column; from the bar it rises over its own swatch, off the bar's controls. */}
      <PopoverPopup align={onBar ? "center" : "end"} side={onBar ? "top" : "left"} sideOffset={12}>
        <ColorPicker
          onValueChange={(next) => hands.preview(set(next))}
          onValueCommit={(next) => {
            hands.edit(set(next));
            hands.preview(null);
          }}
          swatches={swatches}
          value={
            variable === null
              ? (value ?? "#000000")
              : (colorTokens.find((token) => token.name === variable)?.value ?? value ?? "#000000")
          }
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
  );
  if (looks) {
    // The colour as it is written down: its variable's name, or its six characters and how much
    // of it shows through.
    if (variable !== null) {
      return (
        <PlainValue label={<ColorSwatch value={value ?? "transparent"} />}>
          {tokenLabel(variable)}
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
    return (
      <span className="flex w-full min-w-0 items-center gap-0.5">
        {picker}
        <VariableValue
          disabled={held}
          name={variable}
          onDetach={() => {
            if (value !== null) hands.edit(set(value));
          }}
          onPick={(token) => hands.edit(set(`var(${token.name})`))}
          tokens={colorTokens}
        />
      </span>
    );
  }
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1">
      {picker}
      {/* A colour always shows its six characters; its opacity gives way first. */}
      <span className="flex min-w-16 flex-1">
        <ColorText
          disabled={held}
          key={value ?? ""}
          name={name}
          onCommit={(next) => hands.edit(set(next))}
          value={value}
        />
      </span>
      <span className="w-12 shrink-0">
        <ScrubField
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
          unit="%"
          value={parsed === null ? null : `${Math.round(parsed.a * 100)}%`}
        />
      </span>
    </span>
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
  // Escape leaves without the typed value: the blur that follows sets nothing.
  const dropped = useRef(false);
  const commit = () => {
    if (dropped.current) {
      dropped.current = false;
      setDraft(null);
      return;
    }
    if (draft === null) return;
    setDraft(null);
    const typed = typedColor(draft);
    const next = parseColor(typed);
    if (next === null) return;
    // Written as typed: a hex stays a hex whatever the page computed the old one as.
    onCommit(formatColor({ ...next, a: parsed?.a ?? next.a }, colorFormatOf(typed)));
  };
  return (
    <Input
      aria-label={name}
      disabled={disabled}
      font="mono"
      onBlur={commit}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        // Enter sets it and leaves, Escape puts it back and leaves: the keys go back to the canvas.
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          event.stopPropagation();
          dropped.current = true;
          event.currentTarget.blur();
        }
      }}
      placeholder={value === null ? "Mixed" : undefined}
      size="field"
      spellCheck={false}
      value={draft ?? shown}
    />
  );
}
