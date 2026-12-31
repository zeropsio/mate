"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "~/lib/utils";

/**
 * One card. `flat` is the app's: a hairline and the card ground, no shadow; `inset` is a card
 * inside another (a well set into its surface), set apart by a step of the ink under it instead of
 * a second border — depth shows as tint, on a page, a card and a tray alike (a condition, a fact
 * list, a quoted message); `well` is the larger well a working area stands in, at the card's corner
 * so what it holds keeps its corners parallel to it: the run card's working row and its browser, a
 * crew lead's plan, rows to pick under their cards, a group of conditions; `sheet` is a card that
 * stands alone as its own surface, side by side with its kind (the overview's project cards): the
 * default card at the sheet's radius; `slot` means one thing, "add something here" (`AddCard`'s
 * dashed edge is the same mark): a dashed hairline and no ground of its own. An empty list, a place
 * not live yet or a row that says there is none is a default card whose words say so; `bed` is the well a picture stands in on a `wash` card: the page's own
 * ground showing through, lighter than the wash in a light theme and deeper in a dark one; `wash` is a card that stands out from its siblings by what it is, in a wash
 * of its tone with its hairline in it: the one next step on a surface (the default tone, the
 * primary's: what the person can act on), the Mate's own home (`ok`). A card on the card ground
 * (`default`, `flat`, `flush`, `sheet`) is the ground a corner mark inside it is cut out of
 * (`--mark-ground`).
 * `size` is its padding when its content is not rows that carry their own: `sm` for a card in a
 * list or a conversation, `md` for a card that holds a page's content (16 px over and under it,
 * 20 px at its sides); `rows` is a card of rows
 * that light their own ground, 6 px around them so a lit row's corner sits inside the card's.
 * `pressable` makes the whole card one press. `picked` stands it on the picked ground, the ground its
 * corner marks are cut out of too: the one a side panel shows or a message is aimed at. `tone` is the state of what it holds, worn by its
 * hairline: `ok` running or done, `busy` under way, `attention` waiting on the person, `failed`
 * a thing that broke (a tool call that failed), `mate` Mate's own part of the product in the teal of
 * the menu's capsule (its Chief), no state, `quiet` what runs or is waited for where the person's
 * own step stood, in the same box; a `wash` card wears it as its ground too.
 * `sticky` is a note on a design's canvas, in the `paint` its writer picked: a colour that sorts
 * notes, never a state; its quiet words and placeholders are drawn from its own ink, so they read
 * on the paint as well in the dark as in the light. `float` is a panel standing over a working canvas (a design's inspector, its
 * layers): the popup's ground and lift, the material of the `stage` `Toolbar` beside it, clipped to
 * its corner so what scrolls inside never crosses it.
 */
const cardVariants = cva("", {
  defaultVariants: {
    variant: "default",
    size: "none",
    pressable: false,
    picked: false,
    tone: "default",
    paint: "amber",
  },
  variants: {
    variant: {
      default:
        "relative flex flex-col rounded-card border bg-card [--mark-ground:var(--color-card)] bg-clip-ground text-card-foreground shadow-xs/5 before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-card)-1px)] before:shadow-edge",
      flat: "relative flex flex-col rounded-card border border-[var(--zerops-flat-card-border)] bg-card [--mark-ground:var(--color-card)] text-card-foreground",
      /** A flat card in a list of them, set in a well, that lifts under the pointer: the control
       * radius, as the well's padding takes the rest of its card radius. */
      lifting:
        "relative flex flex-col rounded-control border border-[var(--zerops-flat-card-border)] bg-card [--mark-ground:var(--color-card)] text-card-foreground transition-shadow duration-150 ease-out-strong motion-reduce:transition-none pointer-fine:hover:shadow-md/8",
      /** A full-width illustration in a container. A meter at its top takes the top border's place. */
      flush:
        "relative flex flex-col overflow-hidden border-y border-[var(--zerops-flat-card-border)] bg-card [--mark-ground:var(--color-card)] text-card-foreground has-[>[data-slot=meter]]:border-t-0 @min-[720px]:rounded-sheet @min-[720px]:border-x",
      inset: "relative flex flex-col rounded-control bg-foreground/4 text-card-foreground",
      well: "relative flex flex-col rounded-card bg-foreground/5 text-card-foreground",
      bed: "relative flex flex-col rounded-card bg-background/55 text-card-foreground",
      sheet:
        "relative flex flex-col rounded-sheet border bg-card [--mark-ground:var(--color-card)] bg-clip-ground text-card-foreground shadow-xs/5 before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-sheet)-1px)] before:shadow-edge",
      slot: "relative flex flex-col rounded-card border border-dashed border-border",
      wash: "relative flex flex-col rounded-card border text-card-foreground",
      float:
        "relative flex flex-col overflow-hidden rounded-card border border-border bg-popover [--mark-ground:var(--color-popover)] text-popover-foreground shadow-popup",
      /** A note someone left on a canvas: a wash of the paint its writer picked, never a state. */
      sticky:
        "relative flex flex-col rounded-card border border-[color-mix(in_oklab,var(--sticky-paint)_40%,transparent)] bg-[color-mix(in_oklab,var(--sticky-paint)_22%,var(--color-card))] [--mark-ground:color-mix(in_oklab,var(--sticky-paint)_22%,var(--color-card))] [--contrast-muted-foreground:color-mix(in_oklab,currentColor_74%,transparent)] [--contrast-placeholder:color-mix(in_oklab,currentColor_58%,transparent)] text-card-foreground shadow-xs/5",
    },
    paint: {
      amber: "[--sticky-paint:var(--zerops-mate-tint-amber)]",
      olive: "[--sticky-paint:var(--zerops-mate-tint-olive)]",
      sky: "[--sticky-paint:var(--zerops-mate-tint-sky)]",
      rose: "[--sticky-paint:var(--zerops-mate-tint-rose)]",
      violet: "[--sticky-paint:var(--zerops-mate-tint-violet)]",
      slate: "[--sticky-paint:var(--zerops-mate-tint-slate)]",
    },
    size: {
      none: "",
      sm: "gap-2 px-3.5 py-3",
      md: "gap-3 px-5 py-4",
      rows: "p-1.5",
    },
    tone: {
      default: "",
      ok: "border-status-ok/35",
      busy: "border-status-busy/35",
      attention: "border-status-attention/35",
      failed: "border-status-failed/35",
      mate: "border-capsule-edge",
      quiet: "border-transparent",
    },
    /**
     * A card whose whole body is one press (a launcher's page, a thing it opens): a `<button>`, or
     * a link through `render`. Lit under the pointer, by keyboard focus, and while `data-highlighted`
     * (a list's arrow keys stepping through cards that keep focus on the list): it keeps its own
     * ground and the item's hover step (`--color-item-hover`) lies over it, an inset shade, so a
     * card lights like every pressable item, on a page, a card and a tray alike.
     */
    pressable: {
      true: "cursor-pointer text-start outline-none transition-[background-color,box-shadow] duration-150 ease-out-strong focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background lit:inset-shadow-[0_0_0_100vmax_var(--color-item-hover)] focus-visible:inset-shadow-[0_0_0_100vmax_var(--color-item-hover)]",
      false: "",
    },
    picked: {
      true: "bg-item-picked [--mark-ground:var(--color-item-picked)]",
      false: "",
    },
  },
  compoundVariants: [
    { variant: "wash", tone: "default", className: "border-primary/20 bg-primary/6" },
    { variant: "wash", tone: "ok", className: "border-status-ok/20 bg-status-ok-surface" },
    { variant: "wash", tone: "busy", className: "border-status-busy/20 bg-status-busy-surface" },
    {
      variant: "wash",
      tone: "attention",
      className: "border-status-attention/20 bg-status-attention-surface",
    },
    {
      variant: "wash",
      tone: "failed",
      className: "border-status-failed/20 bg-status-failed-surface",
    },
    { variant: "wash", tone: "mate", className: "border-capsule-edge bg-capsule" },
    { variant: "wash", tone: "quiet", className: "border-transparent bg-foreground/4" },
  ],
});

interface CardProps extends useRender.ComponentProps<"div"> {
  variant?: VariantProps<typeof cardVariants>["variant"];
  size?: VariantProps<typeof cardVariants>["size"];
  pressable?: boolean;
  picked?: boolean;
  tone?: VariantProps<typeof cardVariants>["tone"];
  /** A `sticky` card's colour, the one its writer picked. */
  paint?: CardPaint;
}

/** The colours a `sticky` card comes in. */
export const CARD_PAINTS = ["amber", "olive", "sky", "rose", "violet", "slate"] as const;
export type CardPaint = (typeof CARD_PAINTS)[number];

function Card({
  className,
  render,
  variant,
  size,
  pressable = false,
  picked = false,
  tone,
  paint,
  ...props
}: CardProps) {
  const defaultProps = {
    className: cn(cardVariants({ className, variant, size, pressable, picked, tone, paint })),
    "data-slot": "card",
    ...(pressable && render === undefined ? { type: "button" as const } : {}),
  };

  return useRender({
    defaultTagName: pressable ? "button" : "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardFrame({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn(
      "[--clip-top:-1rem] [--clip-bottom:-1rem] *:data-[slot=card]:first:[--clip-top:1px] *:data-[slot=card]:last:[--clip-bottom:1px] flex flex-col relative rounded-card border bg-card before:bg-muted/72 bg-clip-ground text-card-foreground shadow-xs/5 before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-card)-1px)] before:shadow-edge *:data-[slot=card]:-m-px *:not-last:data-[slot=card]:rounded-b-control *:not-last:data-[slot=card]:before:rounded-b-[calc(var(--radius-control)-1px)] *:not-first:data-[slot=card]:rounded-t-control *:not-first:data-[slot=card]:before:rounded-t-[calc(var(--radius-control)-1px)] *:data-[slot=card]:[clip-path:inset(var(--clip-top)_1px_var(--clip-bottom)_1px_round_calc(var(--radius-card)-1px))] *:data-[slot=card]:shadow-none *:data-[slot=card]:before:hidden *:data-[slot=card]:bg-clip-padding",
      className,
    ),
    "data-slot": "card-frame",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardFrameHeader({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("relative flex flex-col px-6 py-4", className),
    "data-slot": "card-frame-header",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardFrameTitle({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("font-semibold text-body", className),
    "data-slot": "card-frame-title",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardFrameDescription({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("text-muted-foreground text-body", className),
    "data-slot": "card-frame-description",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardFrameFooter({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("px-6 py-4", className),
    "data-slot": "card-frame-footer",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardHeader({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn(
      "grid auto-rows-min grid-rows-[auto_auto] items-start gap-1.5 p-6 in-[[data-slot=card]:has(>[data-slot=card-panel])]:pb-4 has-data-[slot=card-action]:grid-cols-[1fr_auto]",
      className,
    ),
    "data-slot": "card-header",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardTitle({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("font-semibold text-emphasis leading-none", className),
    "data-slot": "card-title",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardDescription({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("text-muted-foreground text-body", className),
    "data-slot": "card-description",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardAction({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn(
      "col-start-2 row-span-2 row-start-1 self-start justify-self-end inline-flex",
      className,
    ),
    "data-slot": "card-action",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardPanel({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn(
      "flex-1 p-6 in-[[data-slot=card]:has(>[data-slot=card-header]:not(.border-b))]:pt-0 in-[[data-slot=card]:has(>[data-slot=card-footer]:not(.border-t))]:pb-0",
      className,
    ),
    "data-slot": "card-panel",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardFooter({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn(
      "flex items-center p-6 in-[[data-slot=card]:has(>[data-slot=card-panel])]:pt-4",
      className,
    ),
    "data-slot": "card-footer",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

export {
  Card,
  CardFrame,
  CardFrameHeader,
  CardFrameTitle,
  CardFrameDescription,
  CardFrameFooter,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
};
