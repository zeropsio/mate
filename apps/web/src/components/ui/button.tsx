"use client";

import { Button as BaseButton } from "@base-ui/react/button";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

import { usePressWait } from "~/lib/pressWait";
import { cn } from "~/lib/utils";

import { SpinnerOver } from "./spinner";

/**
 * The one action. `primary` is the single next step on a surface (blue acts), `secondary` sits
 * beside it, `soft` beside a louder one, `ghost` is a quiet tool, `destructive` only deletes, stops or acts on Production,
 * `link` reads as a word, `sidebar` is a ghost on the menu's own ground, `send` the composer's
 * message-action ink, `scrim` a ghost on a picture's dark stage, `warning` a count that opens what
 * waits, `news` the app's own news on the menu, `run` what a press started, in its seat, `track` a lone press on a segmented choice's ground,
 * `bare` a press whose content is its look.
 * Sizes: `md` by default, `sm` in dense rows, `xs` for a row's verb within its line (a change's
 * Review, everywhere it stands; 24 px), `2xs` a count on a tile's corner, `lg` only for a page's one hero
 * action, `seat` for a press whose words change in place; under a finger each is a step taller by itself.
 * `icon-sm` and `icon-md` are the square forms of `sm` and `md`, `icon-xs` a 24 px one in
 * a card's head. `aria-disabled` draws it held as `disabled` does, yet it still takes the press,
 * so a press that cannot go now can say why. A button is a rectangle on the control radius;
 * a label is a Badge pill, so an action never reads as a tag.
 */
const controlVariants = cva(
  "[--control-icon-color:currentColor] relative inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-control border font-medium outline-none transition-[background-color,border-color,color,box-shadow] duration-150 ease-out-strong pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 aria-disabled:cursor-not-allowed aria-disabled:opacity-64 [&_svg:not([class*='text-'])]:text-[var(--control-icon-color)] [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    defaultVariants: {
      shape: "rectangle",
      size: "md",
      variant: "primary",
    },
    variants: {
      /**
       * Presses are rectangles. `round` is for the two presses drawn round: a round icon press
       * (the composer's send and stop, the Board's close) and a pill press (a quiet choice under a
       * name, like Shuffle; the app bar's own, beside its place switch).
       */
      shape: {
        rectangle: "",
        round: "rounded-full",
        /** A split press whose second half comes and goes; where both always stand, a `Group`. */
        "joined-start": "rounded-e-none shadow-none!",
        "joined-end": "rounded-s-none border-s-background/25! shadow-none!",
      },
      size: {
        /** A count on a tile's corner (the rail's Waiting count): 20 px, the Badge pill's height. */
        "2xs":
          "h-5 min-w-5 gap-1 px-[calc(--spacing(1.5)-1px)] py-0 text-2xs [&_svg:not([class*='size-'])]:size-3",
        xs: "h-fit min-h-7 gap-1 px-[calc(--spacing(2)-1px)] py-0 text-line sm:min-h-6 pointer-coarse:min-h-8 pointer-coarse:text-body phone:text-line [&_svg:not([class*='size-'])]:size-3",
        sm: "h-fit min-h-7 gap-1.5 px-[calc(--spacing(2.5)-1px)] py-[calc(--spacing(1)-1px)] text-body pointer-coarse:min-h-9 pointer-coarse:px-3.5 phone:text-line [&_svg:not([class*='size-'])]:size-3.5",
        md: "h-fit min-h-8 gap-1.5 px-[calc(--spacing(3)-1px)] py-[calc(--spacing(1)-1px)] text-body pointer-coarse:min-h-11 pointer-coarse:px-4 pointer-coarse:text-prose",
        /**
         * A press that keeps one seat while what it says changes (the change card's): `md` with its
         * words nearer its edges, so a clock fits beside them, and what runs along its foot is cut at
         * its corners. Held, its words say what happens: they keep their ink.
         */
        seat: "h-fit min-h-8 gap-2 overflow-hidden px-[calc(--spacing(2.5)-1px)] py-[calc(--spacing(1)-1px)] text-body duration-200 disabled:opacity-100 pointer-coarse:min-h-11 pointer-coarse:px-3 pointer-coarse:text-prose",
        /** A page's own press in its bar (Settings' Find, Invite): `sm`, and under a finger the bar's 40 px. */
        "bar-sm":
          "h-fit min-h-7 gap-1.5 px-[calc(--spacing(2.5)-1px)] py-[calc(--spacing(1)-1px)] text-body pointer-coarse:min-h-10 pointer-coarse:px-3 [&_svg:not([class*='size-'])]:size-3.5 pointer-coarse:[&_svg:not([class*='size-'])]:size-5",
        /** The app bar's presses, 36 px; under a finger 40, as is all that stands in a bar. */
        bar: "h-9 gap-1.5 px-[calc(--spacing(3.5)-1px)] text-body pointer-coarse:h-10 pointer-coarse:text-prose pointer-coarse:[&_svg:not([class*='size-'])]:size-5",
        lg: "h-fit min-h-10 gap-2 px-[calc(--spacing(4)-1px)] py-[calc(--spacing(1)-1px)] text-body pointer-coarse:min-h-12 pointer-coarse:text-prose",
        /** A glyph press in dense chrome (a tab's close, a table's toggle); a coarse pointer still gets 44 px. */
        "icon-2xs": "size-5 [&_svg:not([class*='size-'])]:size-3",
        "icon-xs":
          "size-6 pointer-coarse:size-8 [&_svg:not([class*='size-'])]:size-3.5 pointer-coarse:[&_svg:not([class*='size-'])]:size-4",
        "icon-sm":
          "size-7 pointer-coarse:size-9 [&_svg:not([class*='size-'])]:size-3.5 pointer-coarse:[&_svg:not([class*='size-'])]:size-4.5",
        "icon-md":
          "size-8 pointer-coarse:size-11 pointer-coarse:[&_svg:not([class*='size-'])]:size-5",
        /** `icon-md` in the menu's bar, its key beside the glyph where it has one; under a finger the bar's 40 px. */
        "icon-md-key":
          "h-8 min-w-8 gap-1 px-[calc(--spacing(1.5)-1px)] pointer-coarse:h-10 pointer-coarse:min-w-10",
      },
      variant: {
        /** Black on a light page, white on a dark one: the page's own ink. */
        primary:
          "border-foreground bg-foreground text-background shadow-xs/24 not-disabled:not-aria-disabled:inset-shadow-[0_1px_--theme(--color-white/16%)] [:active,[data-pressed]]:inset-shadow-[0_1px_--theme(--color-black/8%)] [:disabled,[aria-disabled=true],:active,[data-pressed]]:shadow-none [&:where(:not([aria-disabled=true])):is(:hover,[data-pressed])]:bg-foreground/85 disabled:border-transparent disabled:bg-foreground/9 disabled:text-muted-foreground disabled:opacity-100 aria-disabled:border-transparent aria-disabled:bg-foreground/9 aria-disabled:text-muted-foreground aria-disabled:opacity-100",
        /**
         * `secondary` that turns to `primary` under the pointer: the page's ink as its ground. For
         * the one small press an empty state offers (the empty Backlog's Add task), where the turn
         * says it is the one way on, and a Backlog task's Assign, which starts its work.
         */
        inverting:
          "[--control-icon-color:currentColor] border-input bg-popover text-foreground shadow-xs/5 transition-colors [:disabled,[aria-disabled=true],:active,[data-pressed]]:shadow-none [&:where(:not(:disabled,[aria-disabled=true])):is(:hover,[data-pressed])]:border-foreground [&:where(:not(:disabled,[aria-disabled=true])):is(:hover,[data-pressed])]:bg-foreground [&:where(:not(:disabled,[aria-disabled=true])):is(:hover,[data-pressed])]:text-background [:is(:disabled,[aria-disabled=true])]:bg-muted [:is(:disabled,[aria-disabled=true])]:text-muted-foreground",
        /**
         * `secondary` that turns green under the pointer: the status ok surface, ink and edge. For a
         * row's press that moves work on to a good end (a Draft's Accept and Merge).
         */
        affirming:
          "[--control-icon-color:currentColor] border-input bg-popover text-foreground shadow-xs/5 [:disabled,[aria-disabled=true],:active,[data-pressed]]:shadow-none [&:where(:not(:disabled,[aria-disabled=true])):is(:hover,[data-pressed])]:border-status-ok/50 [&:where(:not(:disabled,[aria-disabled=true])):is(:hover,[data-pressed])]:bg-status-ok-surface [&:where(:not(:disabled,[aria-disabled=true])):is(:hover,[data-pressed])]:text-status-ok-text [:is(:disabled,[aria-disabled=true])]:bg-muted [:is(:disabled,[aria-disabled=true])]:text-muted-foreground",
        /**
         * A press on a ground of its own: under the pointer it keeps that ground and the item's
         * hover step (`--color-item-hover`) lies over it, an inset shade, so it lights like every
         * pressable item and never swaps its ground for another. A toggle that is on
         * (`aria-pressed`) is outlined in the ink, as a filter's pill is.
         */
        secondary:
          "[--control-icon-color:var(--contrast-muted-foreground)] border-input bg-popover text-foreground shadow-xs/5 [:disabled,[aria-disabled=true],:active,[data-pressed]]:shadow-none [:is(:disabled,[aria-disabled=true])]:bg-muted [:is(:disabled,[aria-disabled=true])]:text-muted-foreground [&:where(:not(:disabled,[aria-disabled=true])):is(:hover,[data-pressed])]:inset-shadow-[0_0_0_100vmax_var(--color-item-hover)] aria-pressed:border-foreground",
        /**
         * `secondary` standing back: a hairline and no ground or lift of its own, for a press beside
         * lit ones that matters less (a part a change brings along unchanged); under the pointer it
         * lights on the item's hover ground.
         */
        outline:
          "[--control-icon-color:var(--contrast-muted-foreground)] border-foreground/12 bg-transparent text-foreground [&:where(:not(:disabled,[aria-disabled=true])):is(:hover,[data-pressed])]:bg-item-hover",
        /**
         * `outline` with no edge at all, on a step of the ink: the second press beside a primary one,
         * which it never competes with.
         */
        soft: "[--control-icon-color:currentColor] border-transparent bg-foreground/6 font-normal text-foreground/85 disabled:text-foreground/45 [&:where(:not(:disabled,[aria-disabled=true])):is(:hover,[data-pressed])]:bg-foreground/10",
        /**
         * A quiet tool: under the pointer it lights on the item's hover ground (`bg-item-hover`), a
         * step of the ink over whatever it stands on, so it shows alike on a page, a card, a well
         * and a menu; as a menu's trigger it keeps that ground while its popup is open.
         */
        ghost:
          "[--control-icon-color:var(--contrast-muted-foreground)] border-transparent text-foreground [:hover,[data-pressed],[data-popup-open]]:bg-item-hover",
        /** A ghost in the secondary ink, the foreground's on hover: a quiet way back or aside under a primary press. */
        "ghost-muted":
          "[--control-icon-color:currentColor] border-transparent text-muted-foreground [:hover,[data-pressed],[data-popup-open]]:bg-item-hover [:hover,[data-pressed],[data-popup-open]]:text-foreground",
        /** `ghost-muted` at the body's weight: an aside among a row's figures (a step's What changed). */
        "ghost-aside":
          "[--control-icon-color:currentColor] border-transparent font-normal text-muted-foreground [:hover,[data-pressed],[data-popup-open]]:bg-item-hover [:hover,[data-pressed],[data-popup-open]]:text-foreground",
        destructive:
          "border-destructive bg-destructive text-primary-foreground shadow-xs shadow-destructive/24 not-disabled:inset-shadow-[0_1px_--theme(--color-white/16%)] [:active,[data-pressed]]:inset-shadow-[0_1px_--theme(--color-black/8%)] [:disabled,:active,[data-pressed]]:shadow-none [:hover,[data-pressed]]:bg-destructive/90",
        link: "border-transparent text-primary underline-offset-4 [:hover,[data-pressed]]:underline",
        /**
         * A ghost on the menu: under the pointer or while its popup is open, a step of the menu's ink
         * over whatever it stands on, so a row's verb still shows on the row's own hover ground.
         * A press for the page on view (`aria-current="page"`) stands on the menu's selected ground.
         */
        sidebar:
          "[--control-icon-color:currentColor] border-transparent text-muted-foreground aria-[current=page]:bg-sidebar-row-selected aria-[current=page]:text-sidebar-foreground [&:where(:not(:disabled,[aria-disabled=true])):is(:hover,[data-pressed],[data-popup-open])]:bg-sidebar-foreground/12 [&:where(:not(:disabled,[aria-disabled=true])):is(:hover,[data-pressed],[data-popup-open])]:text-sidebar-foreground",
        /**
         * A lone press beside a segmented choice (`ToggleGroup`), on the ground of its track, its ink
         * a segment's; with `icon-sm` as tall as the track. Under the pointer or while its popup is
         * open it lights like a segment.
         */
        track:
          "[--control-icon-color:currentColor] border-transparent bg-input/40 text-muted-foreground [:hover,[data-pressed],[data-popup-open]]:bg-input/80 [:hover,[data-pressed],[data-popup-open]]:text-foreground",
        /** A quiet press that deletes: the red word alone, beside the quiet presses it ends. */
        "destructive-ghost":
          "[--control-icon-color:currentColor] border-transparent text-destructive-foreground [:hover,[data-pressed]]:bg-destructive/8",
        /**
         * The composer's message-action ink: its send (`shape="round"`) and its Answer, Refine and
         * Implement pills. Blue only while it can be pressed: held, it is the toolbar's grey.
         */
        send: "border-message-action bg-message-action text-message-action-foreground shadow-xs shadow-message-action/24 transition-[scale,background-color,border-color,color,box-shadow] not-disabled:inset-shadow-[0_1px_--theme(--color-white/16%)] [:active,[data-pressed]]:inset-shadow-[0_1px_--theme(--color-black/8%)] [:disabled,:active,[data-pressed]]:shadow-none [:hover,[data-pressed],[data-popup-open]]:bg-message-action-hover [:hover,[data-pressed],[data-popup-open]]:border-message-action-hover disabled:border-transparent disabled:bg-foreground/9 disabled:text-muted-foreground disabled:opacity-100",
        /**
         * Adobe Express's own way in (its partner brand guide): a navy pill holding the full-colour
         * Adobe Express logo and an action "with Adobe Express"; on a dark page, its white alternate.
         */
        "adobe-express":
          "rounded-full border-adobe-express bg-adobe-express text-adobe-express-foreground shadow-xs/24 [:disabled,:active,[data-pressed]]:shadow-none [:hover,[data-pressed]]:bg-adobe-express/88",
        /** A ghost in light ink on a picture's always-dark stage (a viewer's Close and arrows). */
        scrim:
          "[--control-icon-color:currentColor] border-transparent text-stage-foreground [:hover,[data-pressed]]:bg-stage-foreground/10",
        /**
         * A count that opens what it counts, in the warning tone (what waits on the person): the
         * Badge's warning pill as a press, its figures tabular. With `shape="round"`.
         */
        warning:
          "border-transparent bg-status-attention/10 font-medium text-status-attention-text tabular-nums [:hover,[data-pressed],[data-popup-open]]:bg-status-attention/20",
        /** The app's own news on the menu (a new version of it), in its capsule's teal. With `shape="round"`. */
        news: "[--control-icon-color:currentColor] border-transparent bg-capsule font-medium text-sidebar-foreground [:hover,[data-pressed]]:bg-capsule-hover",
        /**
         * What a press started, in its own seat (`seat`): the press's box still, never empty, on a
         * faint ground with no edge and no shade, its words plain at its start, so it reads as what happens
         * now and not as a press to press. One that opens what runs says so by its sign, which
         * darkens with the ground under the pointer.
         */
        run: "[--control-icon-color:currentColor] border-transparent bg-foreground/4 font-normal text-foreground phone:px-2 [&:where(:not(:disabled)):is(:hover,[data-pressed])_[data-run-sign]]:text-foreground [&:where(:not(:disabled)):is(:hover,[data-pressed])]:bg-foreground/6",
        /** Drawn by `bareButtonClassName` instead: none of the control's look applies. */
        bare: "",
      },
    },
    compoundVariants: [
      {
        variant: ["secondary", "outline", "sidebar"],
        // A disabled tooltip trigger keeps its hover target and shares the disabled button's ink.
        class: "disabled:opacity-48 aria-disabled:opacity-48",
      },
      // As tall as the toggle whose ground it wears, under a finger too.
      { variant: "track", size: "icon-sm", class: "pointer-coarse:size-10" },
    ],
  },
);

type ButtonVariant = NonNullable<VariantProps<typeof controlVariants>["variant"]>;
type ButtonSize = NonNullable<VariantProps<typeof controlVariants>["size"]>;
type ButtonShape = NonNullable<VariantProps<typeof controlVariants>["shape"]>;

/**
 * `bare`: a press around a picture, a tile or a card body that draws its own look — no ground,
 * border, padding or type of its own, nor any size; the picture's corner (round with
 * `shape="round"`, for a face) and the focus ring's ink and weight (an outline, so it never covers
 * the picture's own edge). Unpositioned, so a holder's stretched press (a face card's body) still
 * reaches the holder's edge. Its content draws its disabled look.
 */
const bareButtonClassName =
  "cursor-pointer rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default";

function buttonVariants({
  variant,
  className,
  ...props
}: VariantProps<typeof controlVariants> & { readonly className?: string | undefined }): string {
  return variant === "bare"
    ? cn(bareButtonClassName, props.shape === "round" && "rounded-full", className)
    : controlVariants({ className, variant, ...props });
}

interface ButtonProps extends useRender.ComponentProps<"button"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  shape?: ButtonShape;
}

/** What a press waits for, as a screen reader hears it. */
const PRESS_WAITS_FOR = "Sending";

/**
 * A press whose command waits (`usePressWait`): its words' room kept, the spinner over them, and no
 * second press. One its caller already holds says its own words.
 */
function waitingPress(
  { disabled, children }: Pick<React.ComponentProps<"button">, "disabled" | "children">,
  waits: boolean,
): Pick<React.ComponentProps<"button">, "disabled" | "children" | "aria-busy"> {
  return !waits || disabled === true
    ? {}
    : {
        "aria-busy": true,
        disabled: true,
        children: <SpinnerOver waitsFor={PRESS_WAITS_FOR}>{children}</SpinnerOver>,
      };
}

function Button({ className, variant, size, shape, render, ...props }: ButtonProps) {
  const typeValue: React.ButtonHTMLAttributes<HTMLButtonElement>["type"] = render
    ? undefined
    : "button";
  const { onPress, waits } = usePressWait(props.onClick);

  const defaultProps = {
    className: cn(buttonVariants({ className, shape, size, variant })),
    "data-slot": "button",
    type: typeValue,
  };

  return useRender({
    defaultTagName: "button",
    // A bare press is its picture, which draws its own wait.
    props: mergeProps<"button">(defaultProps, {
      ...props,
      ...waitingPress(props, waits && variant !== "bare"),
      ...(onPress === undefined ? {} : { onClick: onPress }),
    }),
    render,
  });
}

// buttonVariants is exported for other components/ui modules only; app code
// renders a Button (with `render` for other elements) instead.
export { Button, buttonVariants, type ButtonShape, type ButtonSize, type ButtonVariant };

const inlineButtonVariants = cva(
  "tap-room inline-flex shrink-0 cursor-pointer items-center gap-0.5 whitespace-nowrap font-medium underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-64 [&_svg:not([class*='size-'])]:size-[1em] [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    defaultVariants: { tone: "default" },
    variants: {
      tone: {
        /** An action word in a line of text: blue acts. */
        default: "text-primary",
        muted: "text-muted-foreground hover:text-foreground",
        /** A name that opens what it names (a file, a release, a run): the text's own ink. */
        plain: "text-foreground",
        /** A heading that opens what it heads: the heading's weight, whole on as many lines as it takes. */
        heading: "shrink whitespace-normal text-start font-semibold text-foreground",
        /**
         * A change's token in a line of text (`ChangeTokenView`): its mark and title on a quiet
         * ground that marks it as one name. It is inline text, like inline code: its words sit on
         * the sentence's baseline, its ground fits inside the line's height, and a long title wraps
         * like the words around it, each piece keeping its ground and its ends. Its glyph is the
         * words' size, centred on their capitals.
         */
        token:
          "inline rounded-mark bg-foreground/6 px-1 whitespace-normal text-foreground box-decoration-clone hover:bg-foreground/10 hover:no-underline [&_svg]:inline [&_svg]:size-[1em] [&_svg]:align-[-0.14em]",
        destructive: "text-destructive/80 hover:text-destructive",
        /** An action word under a picture on the dark stage, dark in both appearances. */
        stage: "text-stage-foreground",
        /** Opens a menu from inside a sentence; the dotted underline marks it as a choice. */
        picker:
          "gap-1.5 text-foreground underline decoration-foreground/30 decoration-dotted decoration-from-font underline-offset-4 hover:decoration-foreground hover:decoration-solid data-popup-open:decoration-foreground data-popup-open:decoration-solid",
      },
    },
  },
);

/**
 * A word that acts inside a sentence: it keeps the size of the text around it, is blue, and
 * underlines on hover. A press that stands on its own is a Button.
 * An icon in it (the arrow that says a link leaves, a file's glyph before its path) is the size of
 * the words, 12 px in a caption and 14 px in body text: it names no size of its own.
 */
export function InlineButton({
  className,
  tone,
  render,
  ...props
}: useRender.ComponentProps<"button"> & VariantProps<typeof inlineButtonVariants>) {
  const element = render ?? (tone === "token" ? wrappingPress : undefined);
  const { onPress, waits } = usePressWait(props.onClick);
  const defaultProps = {
    className: cn(inlineButtonVariants({ tone }), className),
    "data-slot": "inline-button",
    type: element ? undefined : ("button" as const),
  };
  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(defaultProps, {
      ...props,
      ...waitingPress(props, waits),
      ...(onPress === undefined ? {} : { onClick: onPress }),
    }),
    render: element,
  });
}

/** A token wraps with its sentence; a `<button>` is always one unbreakable box, so it is a span that presses like one. */
const wrappingPress = <BaseButton nativeButton={false} render={<span />} />;
