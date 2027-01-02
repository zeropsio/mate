"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { ChevronLeftIcon, ChevronRightIcon, XIcon } from "lucide-react";
import * as React from "react";

import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import {
  DIALOG_BACKDROP_CLASS,
  DIALOG_BACKDROP_MEDIA_CLASS,
  DIALOG_BACKDROP_PLAIN_CLASS,
  DIALOG_CLOSE_CLASS,
  DIALOG_MOBILE_FOOTER_CLASS,
  DIALOG_MOBILE_SHEET_CLASS,
  DIALOG_POPUP_CLASS,
  DIALOG_VIEWPORT_CLASS,
} from "~/components/ui/dialog-styles";
import { ScrollArea } from "~/components/ui/scroll-area";
import { gatedPortal } from "~/components/ui/portal-gate";
import { useEasedHeight } from "~/components/ui/useEasedHeight";
import { useHeldHeight } from "~/components/ui/useHeldHeight";
import { ControlledOpenContext, renderRetainedPopup } from "~/components/ui/retainedPopup";

type DialogProps = Omit<DialogPrimitive.Root.Props, "open" | "onOpenChange"> &
  (
    | { open: boolean; onOpenChange: NonNullable<DialogPrimitive.Root.Props["onOpenChange"]> }
    | { open?: never; onOpenChange?: DialogPrimitive.Root.Props["onOpenChange"] }
  );

/** What had focus as a controlled dialog opened: its close gives focus back there. */
const DialogOpenerContext = React.createContext<HTMLElement | null>(null);

function focusedElement(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const active = document.activeElement;
  return active instanceof HTMLElement && active !== document.body ? menuOpener(active) : null;
}

/**
 * A menu item unmounts as its menu closes, so a dialog it opened gives focus back to the control
 * that opened the menu: the element whose `aria-controls` names the open menu's popup, followed
 * out of a submenu to the menu it sits in.
 */
function menuOpener(element: HTMLElement): HTMLElement {
  let opener = element;
  let menu = opener.closest("[role='menu']");
  while (menu !== null) {
    const trigger = menuTrigger(menu);
    if (trigger === null || menu.contains(trigger)) return opener;
    opener = trigger;
    menu = opener.closest("[role='menu']");
  }
  return opener;
}

/** The control whose `aria-controls` names the menu's popup or a wrapper of it. */
function menuTrigger(menu: Element): HTMLElement | null {
  for (let node: Element | null = menu; node !== null; node = node.parentElement) {
    if (node.id === "") continue;
    const trigger = document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(node.id)}"]`);
    if (trigger !== null) return trigger;
  }
  return null;
}

/** A controlled dialog must give dismissal back to the owner of its open state. */
function Dialog(props: DialogProps) {
  const open = props.open === true;
  const [wasOpen, setWasOpen] = React.useState(open);
  // Read while the open renders: Base UI notes what has focus only once the popup is mounted, by
  // when a field the dialog focuses has taken it, and a controlled dialog has no trigger to fall
  // back on, so its close would give focus to that field as it goes.
  const [opener, setOpener] = React.useState(() => (open ? focusedElement() : null));
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpener(focusedElement());
  }
  return (
    <ControlledOpenContext value={props.open}>
      <DialogOpenerContext value={opener}>
        <DialogPrimitive.Root {...props} />
      </DialogOpenerContext>
    </ControlledOpenContext>
  );
}

/**
 * The popup's `finalFocus`: the opener, unless focus already left the popup for another place,
 * which keeps it. Without an opener (a dialog with its own trigger) Base UI's own choice stands.
 * `ref` goes on the popup, passing the node on to `forward`.
 */
function useOpenerFinalFocus(forward?: (node: HTMLDivElement | null) => void | (() => void)) {
  const opener = React.use(DialogOpenerContext);
  const popup = React.useRef<HTMLDivElement | null>(null);
  const ref = React.useCallback(
    (node: HTMLDivElement) => {
      popup.current = node;
      const cleanup = forward?.(node);
      return () => {
        popup.current = null;
        if (cleanup) cleanup();
        else forward?.(null);
      };
    },
    [forward],
  );
  const finalFocus = (): HTMLElement | false | null => {
    const active = popup.current?.ownerDocument.activeElement ?? null;
    if (active !== null && active !== active.ownerDocument.body && !popup.current?.contains(active))
      return false;
    return opener?.isConnected && !popup.current?.contains(opener) ? opener : null;
  };
  return { ref, finalFocus };
}

const DialogPortal = gatedPortal(DialogPrimitive.Portal);

function DialogTrigger(props: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogClose(props: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

const DIALOG_BACKDROP_TINT_CLASS = {
  blur: DIALOG_BACKDROP_CLASS,
  plain: DIALOG_BACKDROP_PLAIN_CLASS,
  media: DIALOG_BACKDROP_MEDIA_CLASS,
} as const;

function DialogBackdrop({
  className,
  tint = "blur",
  ...props
}: DialogPrimitive.Backdrop.Props & {
  /** `plain` is the tint without the blur; `media` dims the page to near black. */
  tint?: keyof typeof DIALOG_BACKDROP_TINT_CLASS;
}) {
  return (
    // Drawn even when the dialog opens from inside another popup, where Base UI leaves it out.
    <DialogPrimitive.Backdrop
      forceRender
      className={cn(DIALOG_BACKDROP_TINT_CLASS[tint], className)}
      data-slot="dialog-backdrop"
      {...props}
    />
  );
}

function DialogViewport({ className, ...props }: DialogPrimitive.Viewport.Props) {
  return (
    <DialogPrimitive.Viewport
      className={cn(DIALOG_VIEWPORT_CLASS, className)}
      data-slot="dialog-viewport"
      {...props}
    />
  );
}

/**
 * `default` heads a dialog with a 20 px title; `sm` is a narrow form's: a 15 px title on its close
 * press's 32 px line, the header 16 px from its top and bottom and 24 px from its start, the close
 * press 24 px from the end round a 20 px icon.
 */
type DialogSize = "default" | "sm";

const DialogSizeContext = React.createContext<DialogSize>("default");

function DialogPopup({
  className,
  children,
  size = "default",
  showCloseButton = true,
  bottomStickOnMobile = true,
  keepMounted = false,
  backdrop = "blur",
  placement = "top",
  act,
  ...props
}: DialogPrimitive.Popup.Props & {
  size?: DialogSize;
  showCloseButton?: boolean;
  bottomStickOnMobile?: boolean;
  keepMounted?: boolean;
  /** `plain` tints the app behind without blurring it, for a dialog that follows work in the background. */
  backdrop?: "blur" | "plain";
  /**
   * `top` stands it a little under the window's top, holding its tallest height; `center` in the
   * window's middle with even margins, for a form sized to what it asks: it follows its content,
   * so it stays centred as it grows or shrinks; `window` fills the window but a margin, for a
   * document shown as large as it goes.
   */
  placement?: "top" | "center" | "window";
  /**
   * What it holds now, by name, where it stays open from one act to the next (a question, its run,
   * its end): the window's height eases to each act's, its foot riding on its edge.
   */
  act?: string | undefined;
}) {
  const held = useHeldHeight(props.ref, placement === "top" && act === undefined);
  const { ref: opened, finalFocus } = useOpenerFinalFocus(held);
  const ref = useEasedHeight(opened, act);
  const fills = placement === "window";
  return (
    <DialogPortal keepMounted={keepMounted}>
      <DialogBackdrop tint={backdrop} />
      <DialogViewport
        className={cn(
          placement === "center" && "grid-rows-[minmax(0,1fr)_auto_minmax(0,1fr)] p-6",
          fills && "grid-rows-[minmax(0,1fr)]",
          bottomStickOnMobile && "max-sm:grid-rows-[1fr_auto] max-sm:p-0 max-sm:pt-12",
        )}
      >
        <DialogPrimitive.Popup
          className={cn(
            DIALOG_POPUP_CLASS,
            "text-popover-foreground",
            fills ? "row-start-1 size-full" : "row-start-2 max-h-full max-w-lg",
            bottomStickOnMobile && DIALOG_MOBILE_SHEET_CLASS,
            className,
          )}
          data-slot="dialog-popup"
          finalFocus={finalFocus}
          render={renderRetainedPopup}
          {...props}
          ref={ref}
        >
          <DialogSizeContext value={size}>{children}</DialogSizeContext>
          {showCloseButton && (
            <DialogPrimitive.Close
              aria-label="Close"
              className={size === "sm" ? "absolute end-6 top-4" : DIALOG_CLOSE_CLASS}
              render={<Button size="icon-md" variant="ghost" />}
            >
              <XIcon className={size === "sm" ? "size-5" : undefined} />
            </DialogPrimitive.Close>
          )}
        </DialogPrimitive.Popup>
      </DialogViewport>
    </DialogPortal>
  );
}

/**
 * A picture or a video as large as the window lets it be: no card around it, the page dimmed to
 * near black behind it, the whole window its own. Esc closes it, as the media's own controls do.
 */
function DialogMediaPopup({ children, ...props }: DialogPrimitive.Popup.Props) {
  const { ref, finalFocus } = useOpenerFinalFocus();
  return (
    <DialogPortal>
      <DialogBackdrop tint="media" />
      <DialogPrimitive.Viewport className="fixed inset-0 z-50" data-slot="dialog-viewport">
        <DialogPrimitive.Popup
          // Modal, and said so: the composer behind takes letters typed outside any field unless
          // a modal dialog is open (`typeToFocus`).
          aria-modal="true"
          className="size-full outline-none transition-opacity duration-260 ease-in-out-strong data-ending-style:opacity-0 data-starting-style:opacity-0 [-webkit-app-region:no-drag]"
          data-slot="dialog-popup"
          finalFocus={finalFocus}
          ref={ref}
          {...props}
        >
          {children}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Viewport>
    </DialogPortal>
  );
}

/**
 * The media dialog's close: a round-cornered press on the dark stage, in the window's top end
 * corner, 16 px in. A picture as tall as a phone, or zoomed in, reaches under it: it stands over
 * that picture as a step does, on the same disc of the stage's dark. It stands below a phone's
 * status bar, where iOS takes every press.
 */
function DialogMediaClose({ label = "Close" }: { readonly label?: string }) {
  return (
    <DialogPrimitive.Close
      aria-label={label}
      data-slot="dialog-media-close"
      render={
        <Button
          className="fixed end-4 top-[calc(var(--safe-area-top)+--spacing(4))] z-20 size-10 bg-stage/66"
          size="icon-md"
          variant="scrim"
        />
      }
    >
      <XIcon aria-hidden="true" className="size-5" />
    </DialogPrimitive.Close>
  );
}

/**
 * A step through the media dialog's pictures: on the stage at the window's start or end edge,
 * 16 px in and halfway down, clear of the picture where the window leaves room for it. Where it
 * does not (a phone, the picture nearly the window's width) it stands over the picture's edge,
 * never under it, on a disc of the stage's own dark so its light arrow reads over a light
 * picture too. Its owner moves the picture; the arrow keys should do the same.
 */
function DialogMediaStep({
  side,
  label,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "className" | "children" | "size" | "variant"> & {
  readonly side: "before" | "after";
  readonly label: string;
}) {
  const Icon = side === "before" ? ChevronLeftIcon : ChevronRightIcon;
  return (
    <Button
      aria-label={label}
      className={cn(
        "fixed top-1/2 z-20 size-10 -translate-y-1/2 bg-stage/66",
        side === "before" ? "start-4" : "end-4",
      )}
      data-side={side}
      data-slot="dialog-media-step"
      size="icon-md"
      variant="scrim"
      {...props}
    >
      <Icon aria-hidden="true" className="size-5" />
    </Button>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  const size = React.use(DialogSizeContext);
  return (
    <div
      className={cn(
        "flex flex-col gap-2",
        size === "sm"
          ? "py-4 ps-6 pe-16"
          : "p-6 in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pb-3 max-sm:pb-4",
        className,
      )}
      data-slot="dialog-header"
      {...props}
    />
  );
}

function DialogFooter({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & {
  variant?: "default" | "bare";
}) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 px-6 sm:flex-row sm:justify-end sm:rounded-b-[calc(var(--radius-sheet)-1px)]",
        variant === "default" && "border-t bg-muted/72 py-4",
        variant === "bare" && "py-4",
        DIALOG_MOBILE_FOOTER_CLASS,
        className,
      )}
      data-slot="dialog-footer"
      {...props}
    />
  );
}

/**
 * A dialog's title, at its size's step. `lead` sets a small dialog's title a step larger (18 px), for
 * a dialog that leads with one large picture under it (the New Mate dialog's face).
 */
function DialogTitle({
  className,
  lead = false,
  ...props
}: DialogPrimitive.Title.Props & { readonly lead?: boolean }) {
  const size = React.use(DialogSizeContext);
  return (
    <DialogPrimitive.Title
      className={cn(
        // It takes focus only as a dialog opens, to be read first: no press, so no ring.
        "wrap-anywhere outline-none",
        size === "sm"
          ? cn(
              "font-medium",
              // One line is 32 px either way; a longer one breaks into even lines of 24.
              lead ? "py-1 text-balance text-lead leading-6" : "text-emphasis leading-8",
            )
          : "font-semibold text-title leading-none",
        className,
      )}
      data-slot="dialog-title"
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      className={cn("text-muted-foreground text-body", className)}
      data-slot="dialog-description"
      {...props}
    />
  );
}

function DialogPanel({
  className,
  scrollFade = true,
  ...props
}: React.ComponentProps<"div"> & { scrollFade?: boolean }) {
  return (
    <ScrollArea scrollFade={scrollFade}>
      <div
        className={cn(
          "space-y-4 p-6 in-[[data-slot=dialog-popup]:has([data-slot=dialog-header])]:pt-1 in-[[data-slot=dialog-popup]:has([data-slot=dialog-footer]:not(.border-t))]:pb-1",
          className,
        )}
        data-slot="dialog-panel"
        {...props}
      />
    </ScrollArea>
  );
}

export {
  Dialog,
  DialogTrigger,
  DialogClose,
  DialogPopup,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  DialogPanel,
  DialogMediaPopup,
  DialogMediaClose,
  DialogMediaStep,
};
