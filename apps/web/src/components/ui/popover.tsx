"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { createContext, use, useEffect, useRef, type RefObject } from "react";

import { cn } from "~/lib/utils";
import { FOOT_PLACE, FOOT_SCRIM, FOOT_SURFACE, FootBar } from "~/components/ui/sheet";
import { gatedPortal } from "~/components/ui/portal-gate";

const PopoverPortal = gatedPortal(PopoverPrimitive.Portal);

type PopoverActionsRef = RefObject<PopoverPrimitive.Root.Actions | null>;
const PopoverActions = createContext<PopoverActionsRef | null>(null);

function Popover<Payload>(props: PopoverPrimitive.Root.Props<Payload>) {
  const ownRef = useRef<PopoverPrimitive.Root.Actions | null>(null);
  const actionsRef = props.actionsRef ?? ownRef;
  return (
    <PopoverActions value={actionsRef}>
      <PopoverPrimitive.Root {...props} actionsRef={actionsRef} />
    </PopoverActions>
  );
}

/**
 * A press inside a frame (a page a Mate published, an app's preview) is that frame's own: this
 * window hears only that the focus went there. For an open popover it is a press outside it, and
 * closes it as one anywhere else on the page does. Mounted with what the popover holds.
 */
function ClosesOnFramePress() {
  const actionsRef = use(PopoverActions);
  const here = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const closeOutside = () => {
      const focused = document.activeElement;
      const popup = here.current?.closest("[data-slot=popover-popup]");
      // One kept mounted while closed has nothing to close.
      if (!popup?.hasAttribute("data-open") || !(focused instanceof HTMLIFrameElement)) return;
      if (!popup.contains(focused)) actionsRef?.current?.close();
    };
    window.addEventListener("blur", closeOutside);
    return () => window.removeEventListener("blur", closeOutside);
  }, [actionsRef]);
  return <span hidden ref={here} />;
}

/**
 * One popover for several triggers: its root and each trigger name the handle, and the popup stands
 * at the trigger that opened it, which may pass a payload the root reads to place it.
 */
const PopoverCreateHandle = PopoverPrimitive.createHandle;
type PopoverHandle<Payload> = PopoverPrimitive.Handle<Payload>;

function PopoverTrigger({ className, children, ...props }: PopoverPrimitive.Trigger.Props) {
  return (
    <PopoverPrimitive.Trigger className={className} data-slot="popover-trigger" {...props}>
      {children}
    </PopoverPrimitive.Trigger>
  );
}

// Popovers hold prose and forms, so a width is fixed rather than a minimum,
// and every width is capped to the viewport. `rows` is as wide as the longest row of a list of
// names; past 28rem a name breaks to another line. `anchor` is as wide as its trigger, for a
// list that hangs from a row.
const popoverPopupWidthClassName = {
  auto: "",
  sm: "w-64",
  md: "w-80",
  lg: "w-96",
  xl: "w-104",
  rows: "w-max min-w-50 max-w-[min(28rem,calc(100vw-2rem))]",
  anchor: "w-(--anchor-width)",
} as const;

// The inset around the content. "compact" suits dense content (a list, a code excerpt, a
// row of reactions); "none" is for content that draws its own frame edge to edge.
const popoverViewportPaddingClassName = {
  default: "py-4 [--viewport-inline-padding:--spacing(4)]",
  compact: "py-2 [--viewport-inline-padding:--spacing(3)]",
  // Rounded to the popup so edge-to-edge content clips to its corners.
  none: "rounded-[calc(var(--radius-card)-1px)] py-0 [--viewport-inline-padding:0px]",
} as const;

/**
 * `default` is a panel of prose or a short form, set by `width` and `padding`. `tooltip` is one
 * line that answers a press, in a tooltip's look: it fits its words and pads itself, so it takes
 * neither. `over` is what its trigger opens into: it stands over the trigger, 8 px past its corner,
 * draws it again in its own place and grows out of its shape (`overTrigger`); its content is its
 * own frame, so it takes no padding.
 */
type PopoverPopupVariant =
  | {
      variant?: "default";
      width?: keyof typeof popoverPopupWidthClassName;
      padding?: keyof typeof popoverViewportPaddingClassName;
    }
  | { variant: "tooltip"; width?: never; padding?: never }
  | { variant: "over"; width?: never; padding?: never };

/** How a popover as wide as its anchor keeps to the viewport: under that line, or over it. */
const HUNG = { side: "flip", align: "shift", fallbackAxisSide: "none" } as const;

/** How far a popover `over` its trigger stands past the trigger's top and start. */
const OVER_ROOM = 8;

/** Where a popover `over` its trigger stands: its corner 8 px past the trigger's, wherever that is. */
const overTrigger = {
  align: "start",
  alignOffset: -OVER_ROOM,
  collisionAvoidance: { side: "none", align: "none", fallbackAxisSide: "none" },
  side: "bottom",
  sideOffset: ({ anchor }: { readonly anchor: { readonly height: number } }) =>
    -anchor.height - OVER_ROOM,
} as const;

/** Beside its trigger: it comes from there by scale. It leaves as it enters, so a closing popover
 *  stops covering the page and taking clicks. */
const BESIDE_LOOK =
  "popup-surface relative flex origin-(--transform-origin) rounded-card text-popover-foreground outline-none transition-[scale,opacity] before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-card)-1px)] before:shadow-edge data-starting-style:scale-98 data-starting-style:opacity-0 data-ending-style:scale-98 data-ending-style:opacity-0";

/** Over its trigger: a clip that opens from the trigger's own shape to the whole of it, and back.
 *  Its corner runs 8 px outside a 40 px capsule's, on the same centre. */
const OVER_LOOK =
  "relative flex max-w-[calc(100vw-1rem)] rounded-[28px] bg-popover text-popover-foreground outline-none [clip-path:inset(0_round_28px)] after:pointer-events-none after:absolute after:inset-0 after:rounded-[28px] after:ring-1 after:ring-border after:ring-inset motion-safe:transition-[clip-path] motion-safe:duration-260 motion-safe:ease-out-strong [&:is([data-starting-style],[data-ending-style])]:[clip-path:inset(8px_calc(100%-8px-var(--anchor-width))_calc(100%-8px-var(--anchor-height))_8px_round_20px)]";

/**
 * Keeps a popover's place while what it holds changes height. Base UI places it by its height, a
 * frame after that changes, so an eased height shook the edge that stands on the trigger. The box
 * that is placed keeps the tallest it has been; the popup inside rests on the trigger's side of it.
 */
function holdPlace(positioner: HTMLElement | null) {
  if (positioner === null) return;
  let tallest = 0;
  const observer = new ResizeObserver(() => {
    if (positioner.offsetHeight <= tallest) return;
    tallest = positioner.offsetHeight;
    positioner.style.minHeight = `${tallest}px`;
  });
  // Another window, another room: it is placed afresh.
  const placeAfresh = () => {
    tallest = 0;
    positioner.style.minHeight = "";
  };
  observer.observe(positioner);
  window.addEventListener("resize", placeAfresh);
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", placeAfresh);
  };
}

function PopoverPopup({
  children,
  className,
  variant = "default",
  padding = "default",
  width = "auto",
  side = "bottom",
  align = "center",
  sideOffset = 4,
  alignOffset = 0,
  keepMounted = false,
  container,
  anchor,
  collisionAvoidance = width === "anchor" ? HUNG : undefined,
  collisionBoundary,
  collisionPadding,
  steady = false,
  ...props
}: PopoverPrimitive.Popup.Props &
  PopoverPopupVariant & {
    side?: PopoverPrimitive.Positioner.Props["side"];
    align?: PopoverPrimitive.Positioner.Props["align"];
    sideOffset?: PopoverPrimitive.Positioner.Props["sideOffset"];
    alignOffset?: PopoverPrimitive.Positioner.Props["alignOffset"];
    keepMounted?: PopoverPrimitive.Portal.Props["keepMounted"];
    /**
     * Where it is rendered; the document's end by default. A popover that belongs to a surface
     * keeping its own focus order and its own Escape (the picture's stage) renders inside it.
     */
    container?: PopoverPrimitive.Portal.Props["container"];
    /**
     * What it stands beside when not its trigger: an element, or a point as a virtual element
     * (`{ getBoundingClientRect }`) for a popover that follows a mark or a pointer. It is placed,
     * flipped and kept on screen the same way.
     */
    anchor?: PopoverPrimitive.Positioner.Props["anchor"];
    /**
     * How it keeps to the viewport. A popover that must never cover what sits beside its trigger
     * (the menu's doors, over the conversation) flips above or below and never out to the side;
     * so does one as wide as its anchor, which hangs from that line.
     */
    collisionAvoidance?: PopoverPrimitive.Positioner.Props["collisionAvoidance"];
    /** The area it keeps inside, by default whatever clips it: a popover on a stage keeps to the stage. */
    collisionBoundary?: PopoverPrimitive.Positioner.Props["collisionBoundary"];
    collisionPadding?: PopoverPrimitive.Positioner.Props["collisionPadding"];
    /** What it holds changes height while it is open (a menu of steps): the edge on its trigger stays. */
    steady?: boolean;
  }) {
  const tooltip = variant === "tooltip";
  const over = variant === "over";
  // One line stays beside its press, and what a stage holds stays on the stage.
  const foot = variant === "default" && container === undefined;
  // The popup sizes itself in CSS, capped by the room Base UI measures
  // (`--available-height`), from its first painted frame. Base UI's Viewport
  // part is not used: it morphs one popup between several triggers' contents,
  // which no popover here has, and its auto-resize measures the popup with
  // that cap lifted, then pins the popup and its positioner to the uncapped
  // size — a menu taller than the room opened at its full height and snapped
  // to its cap once its entrance ended, and was placed by the uncapped size.
  return (
    <PopoverPortal container={container} keepMounted={keepMounted}>
      {foot ? (
        <PopoverPrimitive.Backdrop className={FOOT_SCRIM} data-slot="popover-backdrop" />
      ) : null}
      <PopoverPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        collisionAvoidance={collisionAvoidance}
        collisionBoundary={collisionBoundary}
        collisionPadding={collisionPadding}
        // A popover whose trigger scrolled out of view hides with it, never floating over the page.
        className={cn(
          "z-[130] max-w-(--available-width) data-anchor-hidden:pointer-events-none data-anchor-hidden:opacity-0",
          // Its shadow follows the shape it grows through, which clips the popup itself.
          over && "drop-shadow-xl",
          steady &&
            "pointer-events-none flex flex-col data-[side=top]:justify-end *:pointer-events-auto",
          foot && FOOT_PLACE,
        )}
        data-slot="popover-positioner"
        ref={steady ? holdPlace : undefined}
        side={side}
        sideOffset={sideOffset}
        {...(over ? overTrigger : {})}
      >
        <PopoverPrimitive.Popup
          className={cn(
            over ? OVER_LOOK : BESIDE_LOOK,
            tooltip &&
              "w-fit text-balance rounded-control text-caption shadow-md/5 before:rounded-[calc(var(--radius-control)-1px)]",
            variant === "default" && "shadow-popup",
            variant === "default" &&
              width !== "auto" && ["max-w-[calc(100vw-2rem)]", popoverPopupWidthClassName[width]],
            foot && FOOT_SURFACE,
            className,
          )}
          data-slot="popover-popup"
          {...props}
        >
          <ClosesOnFramePress />
          {foot ? <FootBar /> : null}
          <div
            className={cn(
              "relative size-full min-h-0 max-h-(--available-height) overflow-clip px-(--viewport-inline-padding) has-data-[slot=calendar]:p-2",
              tooltip
                ? "py-1 [--viewport-inline-padding:--spacing(2)]"
                : popoverViewportPaddingClassName[over ? "none" : padding],
              !tooltip && "overflow-y-auto",
            )}
            data-slot="popover-viewport"
          >
            {children}
          </div>
        </PopoverPrimitive.Popup>
      </PopoverPrimitive.Positioner>
    </PopoverPortal>
  );
}

function PopoverClose({ ...props }: PopoverPrimitive.Close.Props) {
  return <PopoverPrimitive.Close data-slot="popover-close" {...props} />;
}

function PopoverTitle({ className, ...props }: PopoverPrimitive.Title.Props) {
  return (
    <PopoverPrimitive.Title
      className={cn("font-semibold text-body leading-none", className)}
      data-slot="popover-title"
      {...props}
    />
  );
}

export type { PopoverHandle };
export {
  Popover,
  PopoverCreateHandle,
  PopoverTrigger,
  PopoverPopup,
  PopoverPopup as PopoverContent,
  PopoverTitle,
  PopoverClose,
};
