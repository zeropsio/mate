"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { ArrowUpRightIcon } from "lucide-react";
import type { ComponentProps, ReactElement, ReactNode } from "react";

import { cn } from "~/lib/utils";

/**
 * One row for every list: a leading mark (a Mate's face, a person, an icon), its title with the
 * badges after it, meta and a control on one line, with a muted line or a reading below it. The
 * title holds its room: badges give way first, a whole badge at a time, and the title truncates
 * only once none is left. Meta is one line and never wraps.
 *
 * Sizes follow what the row leads with:
 * - `xs` — a tree's or a dense list's row: no mark or a 16 px one, caption words, 24 px tall;
 * - `sm` — a setting, an address: no mark or a 20 px one, 14 px words;
 * - `touch` — a phone sheet's menu row: `sm`'s mark and words, 52 px tall with its line;
 * - `md` — a person, a service: a 32 px mark, 12 px from its words; with a line under its title
 *   the two stand 2 px apart and the mark is centred on them, however many lines follow, as is a
 *   control that stays beside them, in a row at least 56 px tall;
 * - `lg` — the menu's Mates and projects: a 36 px face, 15 px names and 14 px lines;
 * - `lg-line` — a one-line row among them: their 36 px column and 15 px names, one line tall;
 * - `bar` — the run card's line: the card's 20 px mark column as its lead (kept with no lead),
 *   32 px tall, its title in the body's own ink and its meta (a time, a count) and control on the
 *   card's right text edge. Its ground reaches 6 px past the text edges, above and below a line
 *   under its title too, so its list stands `-mx-1.5`, as the card's head's press does.
 *
 * With `columns` the row is a list's line of cells instead (`RowColumns`).
 */
const rowVariants = cva("group/row relative flex min-w-0 gap-3 text-left outline-none", {
  defaultVariants: { size: "md", pressable: false, picked: false },
  variants: {
    size: {
      xs: "min-h-6 gap-2 rounded-control px-1.5 py-0.5",
      sm: "min-h-11 rounded-control px-3 py-2.5",
      touch: "min-h-11 rounded-control px-3 py-2",
      md: "min-h-12 rounded-card px-2.5 py-2 [--row-line-height:--spacing(5)] [--row-line-gap:--spacing(0.5)]",
      lg: "min-h-15.75 rounded-card px-2.5 py-2.75 [--row-head-height:--spacing(5.5)] [--row-line-height:--spacing(5.5)]",
      "lg-line":
        "min-h-12 rounded-card px-2.5 py-1.5 [--row-head-height:--spacing(5.5)] [--row-line-height:--spacing(5.5)]",
      bar: "min-h-8 pointer-coarse:min-h-11 w-full gap-2 rounded-control px-1.5",
    },
    /**
     * The whole row opens or picks something: `true` lights its own ground (`bg-item-hover`) under
     * the pointer and while `data-highlighted` (a list's arrow keys stepping through rows that keep
     * focus on the list, a search field's results); `band` leaves that to its list, whose one band
     * slides to the row lit (the menu); `over` is a press reaching over the whole of what it stands
     * in, which draws the ground and the keyboard's ring and lays its other controls on top (`z-2`).
     */
    pressable: {
      true: "w-full cursor-pointer select-none transition-colors duration-150 ease-out-strong not-aria-disabled:lit:bg-item-hover focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-default motion-reduce:transition-none",
      band: "w-full cursor-pointer select-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-default",
      over: "static w-full select-none [&:is(a,button)]:cursor-pointer [&:is(a,button)]:after:absolute [&:is(a,button)]:after:inset-0 [&:is(a,button)]:after:z-1",
      false: "",
    },
    /**
     * The one picked among its list, the one it shows (the tab open, the take on stage, the
     * conversation in view): it stands on `bg-item-picked`, and stays on it under the pointer. A
     * choice of a value says so with its own mark instead (`RadioRow`, a check box).
     */
    picked: {
      true: "bg-item-picked",
      false: "",
    },
  },
  compoundVariants: [
    {
      pressable: true,
      picked: true,
      className: "not-aria-disabled:lit:bg-item-picked",
    },
    // On the run card's tray the line's keyboard ring stays inside the card.
    { size: "bar", pressable: true, className: "focus-visible:ring-inset" },
  ],
});

type RowSize = NonNullable<VariantProps<typeof rowVariants>["size"]>;

/**
 * The lead's room, and the size it gives an icon that says what the row is: 14 px in an `xs` row,
 * 16 px in every other, in the muted ink unless the icon names an ink that means something (the
 * primary ink of an add). An icon in a lead names no size of its own.
 */
const LEAD_CLASS: Record<RowSize, string> = {
  xs: "size-4 [&>svg:not([class*='size-'])]:size-3.5",
  sm: "size-5 [&>svg:not([class*='size-'])]:size-4",
  touch: "size-5 [&>svg:not([class*='size-'])]:size-4",
  md: "size-8 [&>svg:not([class*='size-'])]:size-4",
  lg: "size-9 [&>svg:not([class*='size-'])]:size-4",
  "lg-line": "size-9 [&>svg:not([class*='size-'])]:size-4",
  bar: "size-5 [&>svg:not([class*='size-'])]:size-4",
};

const HEAD_CLASS: Record<RowSize, string> = {
  xs: "text-caption leading-5",
  sm: "text-body leading-5",
  touch: "text-body leading-5",
  md: "text-body leading-5",
  lg: "text-prose leading-5.25",
  "lg-line": "text-prose leading-5.25",
  bar: "text-body leading-5",
};

/** A row's title and the line under it, as a height: what a held line keeps, what a mark centres on. */
const TWO_LINES_MIN =
  "min-h-[calc(var(--row-head-height)+var(--row-line-height)+var(--row-line-gap))]";
const TWO_LINES_TALL =
  "h-[calc(var(--row-head-height)+var(--row-line-height)+var(--row-line-gap))]";

/** The badges' line height plus the 6 px room above it (`pt-1.5`) a corner mark hangs into. */
const BADGES_CLASS: Record<RowSize, string> = {
  xs: "h-6.5",
  sm: "h-6.5",
  touch: "h-6.5",
  md: "h-6.5",
  lg: "h-7",
  "lg-line": "h-7",
  bar: "h-6.5",
};

const LINE_CLASS: Record<RowSize, string> = {
  xs: "text-caption",
  sm: "text-caption",
  touch: "text-caption",
  md: "text-line",
  lg: "text-body phone:text-line",
  "lg-line": "text-body phone:text-line",
  bar: "text-caption",
};

interface RowLayoutProps
  extends
    Omit<useRender.ComponentProps<"div">, "title" | "children" | "render">,
    VariantProps<typeof rowVariants> {
  readonly columns?: false;
  /** A Mate's face, a person, an icon: what the row is, at the size the row's `size` holds. */
  readonly lead?: ReactNode;
  /** The lead is a picture, not a mark: a 52 × 32 slot (a desktop's shape), its picture centred. */
  readonly thumbnail?: boolean;
  readonly title: ReactNode;
  /** The title's weight while something on the row is unseen. */
  readonly strong?: boolean;
  /** Marks after the title that give way before it does, a whole one at a time. */
  readonly badges?: ReactNode;
  /** At the title's end: a time, a count, a state's word or a group of faces. */
  readonly meta?: ReactNode;
  /** One muted line under the title; truncated unless `lineWraps`. */
  readonly line?: ReactNode;
  /** Let the line reach beneath an end slot that stays beside the title, on a row without a lead. */
  readonly lineUnderControl?: boolean;
  /**
   * In a three-column parent grid (lead, line, controls), the title spans the last two
   * columns and the line shares its space with sibling controls outside the row button.
   */
  readonly lineInSubgrid?: boolean;
  /** A setting's description: its whole sentence, wrapped. */
  readonly lineWraps?: boolean;
  /**
   * A title a person reads whole (a Draft's, a Preview's): it wraps onto further lines instead of
   * being cut, on a phone above all; badges and meta keep the first line.
   */
  readonly titleWraps?: boolean;
  /** A chart or meters below the title, in place of the muted line when present. */
  readonly reading?: ReactNode;
  /** Hold the two-line height when the line is absent, with the title vertically centred. */
  readonly holdLine?: boolean;
}

interface RowControlProps extends RowLayoutProps, Pick<useRender.ComponentProps<"div">, "render"> {
  readonly externalHref?: undefined;
  /**
   * What a press of the whole row does, beside a control of its own: the row's title is a real
   * press (Tab reaches it, Enter and Space press it) that reaches over the whole row, and the
   * control stands above it, so a press of the control, or of a menu it opens, never presses the
   * row too. A row whose whole is a press without a control renders as one instead (`render`).
   */
  readonly onPress?: () => void;
  /** What a screen reader hears of that press beyond the title: the one shown now, its key. */
  readonly pressProps?: Pick<ComponentProps<"button">, "aria-current" | "aria-keyshortcuts">;
  /** A control on the title's line: a switch, a verb or a menu. */
  readonly control?: ReactNode;
  /**
   * A setting's row on a phone: its control stands on the title's line, and a field (a select,
   * an input, a slider, a choice of three or more) takes the row's width under the words, every
   * select one height.
   */
  readonly fieldUnder?: boolean;
  /**
   * A short control (a switch or a two-way choice) stays on the title's line however narrow the
   * row: the words truncate first.
   */
  readonly controlStays?: boolean;
}

interface RowExternalProps extends RowLayoutProps {
  /** The whole row opens this address in a new tab, with an arrow in the end slot. */
  readonly externalHref: string;
  readonly onPress?: never;
  readonly pressProps?: never;
  readonly render?: never;
  readonly control?: never;
  readonly fieldUnder?: never;
  readonly controlStays?: never;
}

type RowSlotsProps = RowControlProps | RowExternalProps;

function RowSlots({
  columns: _slots,
  className,
  render,
  size = "md",
  pressable,
  picked,
  lead,
  thumbnail = false,
  title,
  strong = false,
  badges,
  meta,
  line,
  lineUnderControl = false,
  lineInSubgrid = false,
  lineWraps = false,
  titleWraps = false,
  reading,
  holdLine = false,
  externalHref,
  control,
  fieldUnder = false,
  controlStays = false,
  onPress,
  pressProps,
  ...props
}: RowSlotsProps) {
  const hasReading = reading !== undefined && reading !== null && reading !== false;
  const hasDetail = hasReading || (line !== undefined && line !== null && line !== false);
  const rowSize = size ?? "md";
  const external = externalHref !== undefined;
  const hasEnd = external || (control !== undefined && control !== null && control !== false);
  const endWraps = hasEnd && !external && !controlStays;
  // Readings can be block content. Text-only rows can also stand in a button.
  const Body = hasReading ? "div" : "span";
  // A bar keeps its lead column with nothing in it, so its words stand in the card's grid.
  const hasLead = (lead !== undefined && lead !== null) || rowSize === "bar";
  const lineExtends = lineUnderControl && hasEnd && !endWraps && !hasLead;
  // A 32 px mark is centred on the title and the line under it: its slot is as tall as the two.
  const leadOnTwoLines = hasLead && hasDetail && rowSize === "md";
  const rowTitle = (
    <span
      className={cn(
        "block min-w-0 max-w-full flex-none text-foreground",
        titleWraps ? "[overflow-wrap:anywhere]" : "truncate",
        // A bar's title is a line of words in their own inks and weights.
        strong ? "font-semibold" : rowSize === "bar" ? "" : "font-medium",
      )}
      data-slot="row-title"
    >
      {title}
    </span>
  );
  const defaultProps = {
    className: cn(
      "[--row-head-height:--spacing(5)] [--row-line-height:--spacing(4)] [--row-line-gap:0px]",
      rowVariants({ size: rowSize, pressable: external ? true : pressable, picked }),
      // Its press's keyboard ring is the row's.
      onPress !== undefined &&
        pressable !== "over" &&
        "has-[[data-slot=row-press]:focus-visible]:ring-2 has-[[data-slot=row-press]:focus-visible]:ring-ring",
      // The mark stands on the title's line however many lines follow (an `md` row's on its two
      // lines: `leadOnTwoLines`); a one-line row centres it.
      hasDetail || (rowSize === "lg" && !holdLine) ? "items-start" : "items-center",
      // A bar with a line under its title: its ground reaches as far above and below the words as
      // it does past their sides.
      rowSize === "bar" && hasDetail && "py-1.5",
      // A control that leaves the words less than 12rem goes under them, at the row's end.
      endWraps && "flex-wrap",
      lineExtends && "@container",
      lineInSubgrid && "col-span-full col-start-1 row-start-1 grid grid-cols-subgrid gap-0",
      className,
    ),
    "data-slot": "row",
    children: (
      <>
        {hasLead ? (
          <span
            className={cn(
              "relative flex shrink-0 items-center justify-center [&>svg:not([class*='text-'])]:text-muted-foreground",
              thumbnail ? "h-8 w-13" : LEAD_CLASS[rowSize],
              leadOnTwoLines && TWO_LINES_TALL,
            )}
            data-slot="row-lead"
          >
            {lead}
          </span>
        ) : null}
        <Body
          className={cn(
            "flex min-w-0 flex-1 flex-col gap-y-(--row-line-gap)",
            endWraps && "basis-48",
            holdLine && TWO_LINES_MIN,
            holdLine && !hasDetail && "justify-center",
            lineInSubgrid && "col-span-2 grid grid-cols-subgrid",
          )}
          data-slot="row-body"
        >
          <span
            className={cn(
              "flex min-w-0 gap-2",
              titleWraps ? "items-start" : "items-center",
              rowSize === "bar" || titleWraps
                ? "min-h-(--row-head-height)"
                : "h-(--row-head-height)",
              HEAD_CLASS[rowSize],
              lineInSubgrid && "col-span-2",
            )}
          >
            <span
              className={cn(
                "flex min-w-0 flex-1 gap-1.5",
                titleWraps ? "items-start" : "items-center",
              )}
              data-slot="row-heading"
            >
              {onPress === undefined ? (
                rowTitle
              ) : (
                <button
                  className="flex min-w-0 max-w-full flex-none cursor-pointer text-start outline-none after:absolute after:inset-0 after:z-1 after:rounded-[inherit]"
                  data-slot="row-press"
                  onClick={onPress}
                  type="button"
                  {...pressProps}
                >
                  {rowTitle}
                </button>
              )}
              {badges === undefined || badges === null ? null : (
                <span
                  className={cn(
                    // One line tall: a badge that does not fit wraps under it, out of sight, whole.
                    // The empty first item keeps even the first badge from holding the line alone.
                    // The clip stands 6 px above the line, room the line takes back in margin, so a
                    // badge's corner dot (8 px out by 4, with its 2 px cut) shows whole; the room
                    // takes no pointer from the row above a dense row.
                    "pointer-events-none -mt-1.5 flex min-w-0 flex-auto flex-wrap content-start items-center gap-1.5 overflow-hidden pt-1.5 *:pointer-events-auto *:shrink-0 before:block before:h-full before:w-0 before:-me-1.5",
                    BADGES_CLASS[rowSize],
                  )}
                  data-slot="row-badges"
                >
                  {badges}
                </span>
              )}
            </span>
            {meta === undefined || meta === null ? null : (
              <span
                className={cn(
                  "flex shrink-0 items-center whitespace-nowrap text-muted-foreground tabular-nums",
                  // On the first line of a title that takes several.
                  titleWraps && "min-h-(--row-head-height)",
                  rowSize === "bar" ? "text-body" : "text-caption",
                )}
                data-slot="row-meta"
              >
                {meta}
              </span>
            )}
          </span>
          {hasReading ? (
            <div className="min-w-0" data-slot="row-reading">
              {reading}
            </div>
          ) : hasDetail ? (
            <span
              className={cn(
                "min-w-0 text-muted-foreground leading-(--row-line-height)",
                LINE_CLASS[rowSize],
                lineWraps ? "max-w-xl" : "truncate",
                lineExtends && "w-[100cqi]",
              )}
              data-slot="row-line"
            >
              {line}
            </span>
          ) : null}
        </Body>
        {hasEnd ? (
          <span
            className={cn(
              // Above the row's own press, which reaches over the whole row.
              "relative z-2 ms-auto flex shrink-0 items-center gap-2",
              // Keep the control's natural height for wrapping. Its centre sits on the title
              // line while there's room beside the words; beside an `md` row's two lines, where
              // it stays, on their middle, as the row's mark is.
              // A setting's stays on that middle too, except on a phone, where it may stand under.
              !hasDetail
                ? "self-center"
                : rowSize === "md" && endWraps && fieldUnder
                  ? "self-start translate-y-[calc((var(--row-head-height)-100%)/2)] sm:translate-y-[calc((var(--row-head-height)+var(--row-line-height)+var(--row-line-gap)-100%)/2)]"
                  : rowSize === "md" && !endWraps
                    ? "self-start translate-y-[calc((var(--row-head-height)+var(--row-line-height)+var(--row-line-gap)-100%)/2)]"
                    : "self-start translate-y-[calc((var(--row-head-height)-100%)/2)]",
              fieldUnder &&
                "max-sm:self-start max-sm:has-[[data-slot=select-trigger],[data-slot=input-control],[data-slot=number-field],input[type=range]]:basis-full max-sm:has-[[data-slot=select-trigger],[data-slot=input-control],[data-slot=number-field],input[type=range]]:translate-y-0 max-sm:**:data-[slot=select-trigger]:min-h-9 pointer-coarse:max-sm:**:data-[slot=select-trigger]:min-h-11",
              // A choice of three or more is a field too: it takes the row's width.
              fieldUnder &&
                "max-sm:has-[[data-slot=toggle-group]>:nth-child(3)]:min-w-0 max-sm:has-[[data-slot=toggle-group]>:nth-child(3)]:basis-full max-sm:has-[[data-slot=toggle-group]>:nth-child(3)]:translate-y-0",
            )}
            data-slot="row-control"
          >
            {external ? (
              <>
                <ArrowUpRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
                <span className="sr-only">(opens in a new tab)</span>
              </>
            ) : (
              control
            )}
          </span>
        ) : null}
      </>
    ),
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render: external ? <a href={externalHref} rel="noopener noreferrer" target="_blank" /> : render,
  });
}

/**
 * A list's line of cells (`Row columns`): the row spans its list's grid and its cells stand in the
 * list's columns (`subgrid`), so the facts of every row run down the list in columns, each as wide
 * as the widest. The list places the cells and sets the row's room (`--row-pad-y`, `--row-pad-x`).
 */
const rowColumnsVariants = cva(
  "group/row col-span-full grid grid-cols-subgrid items-start text-left outline-none",
  {
    defaultVariants: { pressable: false, picked: false, ground: "none" },
    variants: {
      /** As a slotted row's: `true` lights its own ground (`bg-item-hover`); `band` leaves that to its list. */
      pressable: {
        true: "cursor-pointer transition-colors duration-150 ease-out-strong lit:bg-item-hover focus-visible:bg-item-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none",
        band: "cursor-pointer focus-visible:ring-2 focus-visible:ring-ring",
        false: "",
      },
      /**
       * As a slotted row's: the one its list shows now (the task open in its panel) stands on
       * `bg-item-picked`, and stays on it under the pointer and the keyboard's cursor.
       */
      picked: {
        true: "bg-item-picked",
        false: "",
      },
      /**
       * `menu`: a Mate row's grounds outside the menu's list — its own ground at rest, a row's hover
       * under the pointer and the lit ground while open (`aria-current="page"`) or pressed; the
       * organization's own Mate at the list's top. Its ground is `--row-ground`, for a mark ringed
       * in it.
       */
      /**
       * `failed`: a place that does not answer, on the failure surface, with the block that mends it
       * under it (the project's places, a Production that is down).
       */
      ground: {
        none: "rounded-control px-(--row-pad-x) py-(--row-pad-y)",
        failed: "rounded-control bg-status-failed-surface px-(--row-pad-x) py-(--row-pad-y)",
        menu: "relative isolate rounded-card transition-colors duration-150 ease-out-strong [--row-ground:var(--sidebar)] [:hover,[aria-current=page],[data-pressed]]:bg-(--row-ground) hover:[--row-ground:var(--sidebar-row-hover)] aria-[current=page]:[--row-ground:var(--sidebar-row-active)] data-pressed:[--row-ground:var(--sidebar-row-active)] motion-reduce:transition-none",
      },
    },
    compoundVariants: [
      {
        pressable: true,
        picked: true,
        className: "lit:bg-item-picked focus-visible:bg-item-picked",
      },
    ],
  },
);

interface RowColumnsProps
  extends Omit<useRender.ComponentProps<"div">, "title">, VariantProps<typeof rowColumnsVariants> {
  readonly columns: true;
  /** The row's cells, each placed in its list's columns by the list. */
  readonly children: ReactNode;
  /** A page outside the app the whole row opens in a new tab; the row is pressable. */
  readonly externalHref?: string | undefined;
}

function RowColumns({
  columns: _columns,
  className,
  render,
  externalHref,
  pressable,
  picked,
  ground,
  ...props
}: RowColumnsProps) {
  const external = externalHref !== undefined;
  const defaultProps = {
    className: cn(
      rowColumnsVariants({ pressable: external ? true : pressable, picked, ground }),
      className,
    ),
    "data-slot": "row",
  };
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render: external ? <a href={externalHref} rel="noopener noreferrer" target="_blank" /> : render,
  });
}

// The form that takes a render is last so ComponentProps<typeof Row> can be spread into it.
function Row(props: RowColumnsProps): ReactElement;
function Row(props: RowExternalProps): ReactElement;
function Row(props: RowControlProps): ReactElement;
function Row(props: RowSlotsProps | RowColumnsProps): ReactElement {
  return props.columns === true ? <RowColumns {...props} /> : <RowSlots {...props} />;
}

export { Row };
