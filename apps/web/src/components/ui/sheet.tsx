"use client";

import { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { ownsDrag } from "~/lib/fingerOwner";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { DIALOG_MOBILE_FOOTER_CLASS } from "~/components/ui/dialog-styles";
import { ScrollArea } from "~/components/ui/scroll-area";
import { gatedPortal } from "~/components/ui/portal-gate";
import { ControlledOpenContext, renderRetainedPopup } from "~/components/ui/retainedPopup";

function Sheet<Payload>(props: SheetPrimitive.Root.Props<Payload>) {
  return (
    <ControlledOpenContext value={props.open}>
      <SheetPrimitive.Root {...props} />
    </ControlledOpenContext>
  );
}

const SheetPortal = gatedPortal(SheetPrimitive.Portal);

function SheetTrigger(props: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose(props: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetBackdrop({
  className,
  scrim = false,
  ...props
}: SheetPrimitive.Backdrop.Props & { scrim?: boolean }) {
  return (
    // Drawn even when the sheet opens from inside another popup, where Base UI leaves it out: the
    // command palette's root holds the whole app, so every sheet opens nested. While it closes
    // it takes no press, so the page the phone's menu opens can be pressed at once.
    <SheetPrimitive.Backdrop
      forceRender
      className={cn(
        "fixed inset-0 z-50 transition-all duration-260 ease-in-out-strong data-closed:pointer-events-none data-ending-style:opacity-0 data-starting-style:opacity-0",
        scrim ? "sheet-scrim" : "bg-background/60 backdrop-blur-xs",
        className,
      )}
      data-slot="sheet-backdrop"
      {...props}
    />
  );
}

function SheetViewport({
  className,
  side,
  variant = "default",
  ...props
}: SheetPrimitive.Viewport.Props & {
  side?: "right" | "left" | "top" | "bottom";
  variant?: "default" | "inset" | "page";
}) {
  return (
    <SheetPrimitive.Viewport
      className={cn(
        "fixed inset-0 z-50 grid",
        side === "bottom" && "grid grid-rows-[1fr_auto] pt-12",
        side === "top" && "grid grid-rows-[auto_1fr] pb-12",
        side === "left" && "flex justify-start",
        side === "right" && "flex justify-end",
        variant === "inset" && "sm:p-4",
        className,
      )}
      data-slot="sheet-viewport"
      {...props}
    />
  );
}

function SheetPopup({
  className,
  children,
  showCloseButton = true,
  keepMounted = false,
  side = "right",
  variant = "default",
  grab = false,
  ...props
}: SheetPrimitive.Popup.Props & {
  showCloseButton?: boolean;
  keepMounted?: boolean;
  side?: "right" | "left" | "top" | "bottom";
  /** `page` stands on the page's ground, so the room above its head is the head's own colour. */
  variant?: "default" | "inset" | "page";
  /**
   * A phone's bottom sheet: its top corners rounded, on the card's ground over a dark scrim, and a
   * grab bar over its content that closes it, dragged down or pressed (`SheetGrab`). Only with
   * `side="bottom"`.
   */
  grab?: boolean;
}) {
  const grabs = grab && side === "bottom";
  return (
    <SheetPortal keepMounted={keepMounted}>
      <SheetBackdrop scrim={grabs} />
      <SheetViewport side={side} variant={variant}>
        <SheetPrimitive.Popup
          className={cn(
            // Holding the keys itself, a sheet draws no ring round the whole of it.
            "relative flex max-h-full min-h-0 w-full min-w-0 flex-col bg-popover bg-clip-ground text-popover-foreground shadow-lg/5 outline-none transition-[opacity,translate] duration-260 ease-in-out-strong will-change-transform before:pointer-events-none before:absolute before:inset-0 before:shadow-edge data-ending-style:opacity-0 data-starting-style:opacity-0 max-sm:before:hidden",
            side === "bottom" &&
              "row-start-2 border-t data-ending-style:translate-y-8 data-starting-style:translate-y-8",
            side === "top" &&
              "data-ending-style:-translate-y-8 data-starting-style:-translate-y-8 border-b",
            side === "left" &&
              "data-ending-style:-translate-x-8 data-starting-style:-translate-x-8 w-[calc(100%-(--spacing(12)))] max-w-md border-e",
            side === "right" &&
              "col-start-2 w-[calc(100%-(--spacing(12)))] max-w-md border-s pt-safe data-ending-style:translate-x-8 data-starting-style:translate-x-8",
            variant === "page" && "bg-background",
            variant === "inset" &&
              "before:hidden sm:rounded-sheet sm:border sm:before:rounded-[calc(var(--radius-sheet)-1px)] sm:**:data-[slot=sheet-footer]:rounded-b-[calc(var(--radius-sheet)-1px)]",
            grabs &&
              "mb-(--keyboard-inset,0px) max-h-[calc(var(--app-height)*0.82)] rounded-t-sheet border-t-0 bg-card pt-0 pb-5.5 text-card-foreground shadow-popup inset-shadow-sheet before:hidden",
            className,
          )}
          data-slot="sheet-popup"
          render={keepMounted ? undefined : renderRetainedPopup}
          {...props}
        >
          {grabs ? <SheetGrab /> : null}
          {children}
          {showCloseButton && (
            <SheetPrimitive.Close
              aria-label="Close"
              className={cn(
                "absolute end-2",
                // Below the phone's status bar, whose place takes no press, as `pt-safe` moves the head.
                side === "right" ? "top-[calc(var(--safe-area-top)+--spacing(2))]" : "top-2",
              )}
              render={<Button size="icon-md" variant="ghost" />}
            >
              <XIcon />
            </SheetPrimitive.Close>
          )}
        </SheetPrimitive.Popup>
      </SheetViewport>
    </SheetPortal>
  );
}

/** How far down a grab, let go, closes its sheet: a quarter of the sheet, at most this. */
const GRAB_CLOSE_PX = 120;
/** A flick down this fast (px per ms) closes the sheet however short the drag. */
const GRAB_FLICK = 0.6;
/** Less than this is a press, not a drag. */
const GRAB_SLOP_PX = 4;

/** Where the finger has a sheet, or `null` for the sheet's own place. */
function placeSheet(popup: HTMLElement, dy: number | null, glide: boolean) {
  // Over a popup's own important transition too (`foot-surface`).
  popup.style.setProperty("transition", glide ? "" : "none", "important");
  popup.style.translate = dy === null ? "" : `0 ${String(dy)}px`;
}

/** Let go `dy` down after `ms`, whether the sheet closes: a quarter of its height, or a flick. */
function letGoCloses(popup: HTMLElement, dy: number, ms: number) {
  return (
    dy > Math.min(GRAB_CLOSE_PX, popup.offsetHeight / 4) ||
    (dy > GRAB_SLOP_PX * 4 && dy / Math.max(1, ms) > GRAB_FLICK)
  );
}

/**
 * A finger pulling down anywhere on the sheet, its content at its top, takes the sheet with it as
 * the bar does and closes it by pressing the bar (`grab`). Only while the bar is drawn.
 */
function pullToClose(popup: HTMLElement, grab: HTMLElement): () => void {
  let pull: { x: number; y: number; at: number; dy: number; taken: boolean } | null = null;
  const start = (event: TouchEvent) => {
    if (pull?.taken === true) placeSheet(popup, null, true);
    pull = null;
    const [touch] = event.touches;
    if (touch === undefined || event.touches.length !== 1 || grab.offsetParent === null) return;
    const { target } = event;
    if (!(target instanceof Element) || grab.contains(target)) return;
    if (ownsDrag(target, popup, "down")) return;
    pull = { x: touch.clientX, y: touch.clientY, at: event.timeStamp, dy: 0, taken: false };
  };
  const move = (event: TouchEvent) => {
    const [touch] = event.touches;
    if (pull === null || touch === undefined) return;
    const dy = touch.clientY - pull.y;
    if (!pull.taken) {
      if (dy <= 0 || Math.abs(touch.clientX - pull.x) > dy) {
        pull = null;
        return;
      }
      // Held from the first move on: once the browser starts a scroll it keeps the finger.
      if (event.cancelable) event.preventDefault();
      if (dy < GRAB_SLOP_PX * 2) return;
      pull.taken = true;
    }
    if (event.cancelable) event.preventDefault();
    pull.dy = Math.max(0, dy);
    if (!prefersReducedMotion()) placeSheet(popup, pull.dy, false);
  };
  const end = (event: TouchEvent) => {
    const held = pull;
    pull = null;
    if (held === null || !held.taken) return;
    const closes =
      event.type !== "touchcancel" && letGoCloses(popup, held.dy, event.timeStamp - held.at);
    if (!prefersReducedMotion()) placeSheet(popup, closes ? popup.offsetHeight : null, true);
    if (closes) grab.click();
  };
  popup.addEventListener("touchstart", start, { passive: true });
  popup.addEventListener("touchmove", move, { passive: false });
  popup.addEventListener("touchend", end);
  popup.addEventListener("touchcancel", end);
  return () => {
    popup.removeEventListener("touchstart", start);
    popup.removeEventListener("touchmove", move);
    popup.removeEventListener("touchend", end);
    popup.removeEventListener("touchcancel", end);
  };
}

/**
 * A bottom sheet's bar, its popup's first child. Dragged down, the sheet follows the finger and,
 * let go past a quarter of its height (at most `GRAB_CLOSE_PX`) or flicked, slides away closed;
 * short of that it settles back. So does a pull anywhere on the sheet while its content stands at
 * its top. Pressed, or reached by keyboard, it closes too: it is the sheet's close control. With
 * reduced motion the sheet stays put under the finger and a long enough drag closes it. `onClose`
 * closes a sheet that is no dialog; without it the bar is its dialog's close. `silent` keeps it out
 * of a menu's or a list's own roles, which Escape closes.
 */
export function SheetGrab({
  className,
  onClose,
  silent = false,
}: {
  readonly className?: string | undefined;
  readonly onClose?: ((bar: HTMLElement) => void) | undefined;
  readonly silent?: boolean;
}) {
  const bar = useRef<HTMLSpanElement | null>(null);
  const drag = useRef<{
    readonly startY: number;
    readonly startAt: number;
    readonly popup: HTMLElement;
    dy: number;
    moved: boolean;
    closes: boolean;
  } | null>(null);
  useEffect(() => {
    const grab = bar.current;
    const popup = grab?.parentElement;
    if (grab === null || popup == null) return undefined;
    const letGo = pullToClose(popup, grab);
    // Swiped away, a popup that stays built still stands where the finger sent it: opened again, it
    // comes back to its own place.
    const opened = new MutationObserver(() => {
      if (popup.hasAttribute("data-open")) placeSheet(popup, null, true);
    });
    opened.observe(popup, { attributeFilter: ["data-open"] });
    return () => {
      opened.disconnect();
      letGo();
    };
  }, []);
  /** A drag let go short of closing is no press; one past it presses once. */
  const isPress = () => {
    const held = drag.current;
    if (held === null || !held.moved) return true;
    drag.current = null;
    return held.closes;
  };
  const props = {
    "aria-label": "Close",
    className: cn(
      "flex h-5 w-full flex-none cursor-grab touch-none items-center justify-center rounded-t-sheet outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:cursor-grabbing",
      className,
    ),
    "data-slot": "sheet-grab",
    onPointerCancel: (event: React.PointerEvent<HTMLElement>) => {
      const held = drag.current;
      drag.current = null;
      if (held !== null && !prefersReducedMotion()) placeSheet(held.popup, null, true);
      event.currentTarget.releasePointerCapture(event.pointerId);
    },
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      const popup = event.currentTarget.parentElement;
      if (popup === null || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = {
        startY: event.clientY,
        startAt: event.timeStamp,
        popup,
        dy: 0,
        moved: false,
        closes: false,
      };
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const held = drag.current;
      if (held === null || held.closes) return;
      held.dy = Math.max(0, event.clientY - held.startY);
      if (held.dy > GRAB_SLOP_PX) held.moved = true;
      if (held.moved && !prefersReducedMotion()) placeSheet(held.popup, held.dy, false);
    },
    onPointerUp: (event: React.PointerEvent<HTMLElement>) => {
      const held = drag.current;
      if (held === null) return;
      held.closes = held.moved && letGoCloses(held.popup, held.dy, event.timeStamp - held.startAt);
      // Away, closed: from where the finger left it on down; else back where it stood.
      if (!prefersReducedMotion())
        placeSheet(held.popup, held.closes ? held.popup.offsetHeight : null, true);
      // A touch that travelled is no click, so the drag presses the bar itself.
      if (held.closes) event.currentTarget.click();
    },
  };
  const line = <span aria-hidden="true" className="h-1 w-9 rounded-full bg-foreground/25" />;
  if (onClose !== undefined)
    return (
      <span
        {...props}
        {...(silent
          ? { "aria-hidden": true, "aria-label": undefined }
          : { role: "button", tabIndex: 0 })}
        onClick={(event) => {
          if (isPress()) onClose(event.currentTarget);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          onClose(event.currentTarget);
        }}
        ref={bar}
      >
        {line}
      </span>
    );
  return (
    <SheetPrimitive.Close
      {...props}
      nativeButton={false}
      onClick={(event) => {
        if (!isPress()) event.preventBaseUIHandler();
      }}
      render={<span ref={bar} />}
    >
      {line}
    </SheetPrimitive.Close>
  );
}

/**
 * How a menu, a list of choices and a popover stand on a phone: at the window's foot, full width,
 * over a scrim, under the bar every phone sheet has. `FOOT_PLACE` goes on the positioner,
 * `FOOT_SURFACE` on the popup that moves, `FOOT_SCRIM` on its backdrop; the popup's first child is
 * a `FootBar`. With a mouse or on a wider window none of them does anything.
 */
export const FOOT_PLACE = "foot-place";
export const FOOT_SURFACE = "foot-surface";
export const FOOT_SCRIM = "foot-scrim sheet-scrim z-[130]";

/** Closes the popup it stands in as Escape does: the one way each of them closes, one level at a time. */
export function escapeFrom(inside: HTMLElement) {
  inside.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }));
}

/** The bar over a popup at a phone's foot; `silent` in a menu or a list of choices. */
export function FootBar({ silent = false }: { readonly silent?: boolean }) {
  return <SheetGrab className="foot-bar" onClose={escapeFrom} silent={silent} />;
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 p-6 in-[[data-slot=sheet-popup]:has([data-slot=sheet-panel])]:pb-3 max-sm:pb-4",
        className,
      )}
      data-slot="sheet-header"
      {...props}
    />
  );
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      className={cn("font-semibold text-title leading-none", className)}
      data-slot="sheet-title"
      {...props}
    />
  );
}

function SheetDescription({ className, ...props }: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      className={cn("text-muted-foreground text-body", className)}
      data-slot="sheet-description"
      {...props}
    />
  );
}

/** The sheet's body: it scrolls between the header and the footer, padded as the header is. */
function SheetPanel({
  className,
  scrollFade = true,
  ...props
}: React.ComponentProps<"div"> & { scrollFade?: boolean }) {
  return (
    <ScrollArea scrollFade={scrollFade}>
      <div
        className={cn(
          "space-y-4 p-6 in-[[data-slot=sheet-popup]:has([data-slot=sheet-header])]:pt-1 in-[[data-slot=sheet-popup]:has([data-slot=sheet-footer]:not(.border-t))]:pb-1",
          className,
        )}
        data-slot="sheet-panel"
        {...props}
      />
    </ScrollArea>
  );
}

/** Its actions at the foot: `default` on a muted ground under a rule, `bare` on the sheet's own. */
function SheetFooter({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & {
  variant?: "default" | "bare";
}) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 px-6 sm:flex-row sm:justify-end",
        variant === "default" && "border-t bg-muted/72 py-4",
        variant === "bare" && "py-4",
        DIALOG_MOBILE_FOOTER_CLASS,
        className,
      )}
      data-slot="sheet-footer"
      {...props}
    />
  );
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetPopup,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
  SheetPanel,
};
