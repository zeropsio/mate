"use client";

import { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "lucide-react";
import { useRef } from "react";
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
            "relative flex max-h-full min-h-0 w-full min-w-0 flex-col bg-popover bg-clip-ground text-popover-foreground shadow-lg/5 transition-[opacity,translate] duration-260 ease-in-out-strong will-change-transform before:pointer-events-none before:absolute before:inset-0 before:shadow-edge data-ending-style:opacity-0 data-starting-style:opacity-0 max-sm:before:hidden",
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
              "max-h-[82dvh] rounded-t-sheet border-t-0 bg-card pt-0 pb-5.5 text-card-foreground shadow-popup before:hidden",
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
              className="absolute end-2 top-2"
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

/**
 * A grabbing sheet's bar. Dragged down, the sheet follows the finger and, let go past a quarter of
 * its height (at most `GRAB_CLOSE_PX`) or flicked, slides away closed; short of that it settles
 * back. Pressed, or reached by keyboard, it closes too: it is the sheet's close control. With
 * reduced motion the sheet stays put under the finger and a long enough drag closes it.
 */
function SheetGrab() {
  const drag = useRef<{
    readonly startY: number;
    readonly startAt: number;
    readonly popup: HTMLElement;
    dy: number;
    moved: boolean;
    closes: boolean;
  } | null>(null);
  const place = (popup: HTMLElement, dy: number | null, glide: boolean) => {
    popup.style.transition = glide ? "" : "none";
    popup.style.translate = dy === null ? "" : `0 ${String(dy)}px`;
  };
  const release = (event: React.PointerEvent<HTMLElement>) => {
    const held = drag.current;
    if (held === null) return;
    const ms = Math.max(1, event.timeStamp - held.startAt);
    held.closes =
      held.moved &&
      (held.dy > Math.min(GRAB_CLOSE_PX, held.popup.offsetHeight / 4) ||
        (held.dy > GRAB_SLOP_PX * 4 && held.dy / ms > GRAB_FLICK));
    // Away, closed: from where the finger left it on down; else back where it stood.
    if (!prefersReducedMotion())
      place(held.popup, held.closes ? held.popup.offsetHeight : null, true);
    // A touch that travelled is no click, so the drag presses the bar itself.
    if (held.closes) event.currentTarget.click();
  };
  return (
    <SheetPrimitive.Close
      aria-label="Close"
      className="flex h-5 w-16 flex-none cursor-grab touch-none items-center justify-center self-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
      data-slot="sheet-grab"
      nativeButton={false}
      onClick={(event) => {
        const held = drag.current;
        if (held === null || !held.moved) return;
        // A drag let go short of closing is no press; one past it presses once.
        if (!held.closes) event.preventBaseUIHandler();
        drag.current = null;
      }}
      onPointerCancel={(event) => {
        const held = drag.current;
        drag.current = null;
        if (held !== null && !prefersReducedMotion()) place(held.popup, null, true);
        event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerDown={(event) => {
        const popup = event.currentTarget.closest<HTMLElement>("[data-slot=sheet-popup]");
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
      }}
      onPointerMove={(event) => {
        const held = drag.current;
        if (held === null || held.closes) return;
        held.dy = Math.max(0, event.clientY - held.startY);
        if (held.dy > GRAB_SLOP_PX) held.moved = true;
        if (held.moved && !prefersReducedMotion()) place(held.popup, held.dy, false);
      }}
      onPointerUp={release}
      render={<span />}
    >
      <span aria-hidden="true" className="h-1 w-9 rounded-full bg-foreground/18" />
    </SheetPrimitive.Close>
  );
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
