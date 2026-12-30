import { DRAG_REGION_CLASS_NAME } from "~/lib/windowControlsOverlay";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { PanelLeftCloseIcon, PanelLeftIcon } from "lucide-react";
import * as React from "react";
import { ownsDrag } from "~/lib/fingerOwner";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { Input, type InputProps } from "~/components/ui/input";
import { ScrollArea, ScrollAreaContent } from "~/components/ui/scroll-area";
import {
  Sheet,
  SheetDescription,
  SheetHeader,
  SheetPopup,
  SheetTitle,
} from "~/components/ui/sheet";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useResizeDrag } from "~/hooks/useResizeDrag";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { setLocalStorageItem } from "~/hooks/useLocalStorage";
import { idleAfterFirstScreen } from "~/lib/firstScreen";
import { writeBrowserStorage } from "~/lib/storage";
import { storedValue } from "~/lib/storedState";
import {
  resolveSidebarState,
  type ResponsiveSidebarState,
  SIDEBAR_STATE_STORAGE_KEY,
} from "./sidebarState";
import * as Schema from "effect/Schema";

const SIDEBAR_WIDTH = "16rem";
// An inline style, so plain CSS only: Tailwind's `--spacing()` is not valid
// here and the browser drops the whole declaration. The strip left beside the
// sheet is the scrim a finger taps to close it.
const SIDEBAR_WIDTH_MOBILE = "min(calc(100vw - 3rem), 26rem)";
const SIDEBAR_WIDTH_ICON = "3rem";
const SIDEBAR_RESIZE_DEFAULT_MIN_WIDTH = 16 * 16;
const sidebarOpenPreference = storedValue.browserText(
  SIDEBAR_STATE_STORAGE_KEY,
  Schema.Literals(["true", "false"]),
  "true",
);

type SidebarContextProps = {
  state: ResponsiveSidebarState;
  open: boolean;
  setOpen: (open: boolean) => void;
  openMobile: boolean;
  setOpenMobile: (open: boolean) => void;
  isMobile: boolean;
  toggleSidebar: () => void;
};

type SidebarResizableOptions = {
  maxWidth?: number;
  minWidth?: number;
  onResize?: (width: number) => void;
  shouldAcceptWidth?: (context: {
    currentWidth: number;
    nextWidth: number;
    rail: HTMLButtonElement;
    side: "left" | "right";
    sidebarRoot: HTMLElement;
    wrapper: HTMLElement;
  }) => boolean;
  storageKey?: string;
};

type SidebarResolvedResizableOptions = {
  maxWidth: number;
  minWidth: number;
  onResize?: (width: number) => void;
  shouldAcceptWidth?: (context: {
    currentWidth: number;
    nextWidth: number;
    rail: HTMLButtonElement;
    side: "left" | "right";
    sidebarRoot: HTMLElement;
    wrapper: HTMLElement;
  }) => boolean;
  storageKey: string | null;
};

type SidebarInstanceContextProps = {
  resizable: SidebarResolvedResizableOptions | null;
  side: "left" | "right";
};

const SidebarContext = React.createContext<SidebarContextProps | null>(null);
const SidebarInstanceContext = React.createContext<SidebarInstanceContextProps | null>(null);

function useSidebar() {
  const context = React.use(SidebarContext);
  if (!context) {
    throw new Error("useSidebar must be used within a SidebarProvider.");
  }

  return context;
}

/**
 * The sidebar context if there is one. A surface that renders both inside the
 * app shell and on its own (the Zerops pages) asks this to decide whether the
 * sidebar already carries the brand, instead of throwing where there is none.
 */
function useOptionalSidebar(): SidebarContextProps | null {
  return React.use(SidebarContext);
}

function useSidebarVisibility() {
  const { isMobile, open, openMobile } = useSidebar();
  return isMobile ? openMobile : open;
}

/**
 * Whether the menu was left open, as its toggle stored it (`setOpen`): open where nothing says
 * otherwise. The first frame reads it too (index.html), so a menu left closed comes back as the
 * rail, not open.
 */
export function readSidebarOpen(): boolean {
  return sidebarOpenPreference.read() === "true";
}

function SidebarProvider({
  defaultOpen = true,
  open: openProp,
  onOpenChange: setOpenProp,
  className,
  style,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const isMobile = useIsMobile();
  const [openMobile, setOpenMobile] = React.useState(false);

  // This is the internal state of the sidebar.
  // We use openProp and setOpenProp for control from outside the component.
  const [_open, _setOpen] = React.useState(defaultOpen);
  const open = openProp ?? _open;
  const setOpen = React.useCallback(
    (value: boolean | ((value: boolean) => boolean)) => {
      const openState = typeof value === "function" ? value(open) : value;
      if (setOpenProp) {
        setOpenProp(openState);
      } else {
        _setOpen(openState);
      }

      try {
        writeBrowserStorage(window.localStorage, SIDEBAR_STATE_STORAGE_KEY, String(openState));
      } catch {
        // Storage refused: the menu stays as set until the page goes.
      }
    },
    [setOpenProp, open],
  );

  // Helper to toggle the sidebar.
  const toggleSidebar = React.useCallback(() => {
    return isMobile ? setOpenMobile((open) => !open) : setOpen((open) => !open);
  }, [isMobile, setOpen]);

  const openMenu = React.useCallback(() => setOpenMobile(true), []);
  const swipeOpen = useSwipeOpen(isMobile && !openMobile, openMenu);

  // We add a state so that we can do data-state="expanded" or "collapsed".
  // This makes it easier to style the sidebar with Tailwind classes.
  const state = resolveSidebarState({ isMobile, open, openMobile });

  const contextValue = React.useMemo<SidebarContextProps>(
    () => ({
      isMobile,
      open,
      openMobile,
      setOpen,
      setOpenMobile,
      state,
      toggleSidebar,
    }),
    [state, open, setOpen, isMobile, openMobile, toggleSidebar],
  );

  return (
    <SidebarContext value={contextValue}>
      <div
        // Beside a docked menu the menu and the page step clear of a sideways phone's notch together,
        // the menu's ground filling the strip. Inset layouts opt into bg-sidebar through className.
        className={cn(
          "group/sidebar-wrapper flex min-h-svh w-full md:pl-safe-held md:before:fixed md:before:inset-y-0 md:before:left-0 md:before:w-[env(safe-area-inset-left)] md:before:bg-sidebar md:before:bg-(image:--surface-grain)",
          className,
        )}
        data-sidebar-state={state}
        data-slot="sidebar-wrapper"
        style={
          {
            "--sidebar-width": SIDEBAR_WIDTH,
            "--sidebar-width-icon": SIDEBAR_WIDTH_ICON,
            "--workspace-titlebar-content-left":
              "calc(var(--workspace-controls-left) + var(--workspace-titlebar-control-size) + var(--workspace-titlebar-control-gap))",
            ...style,
          } as React.CSSProperties
        }
        {...swipeOpen}
        {...props}
      >
        {children}
      </div>
    </SidebarContext>
  );
}

/** Back on the sheet's own transition and place. */
function settle(sheet: HTMLElement) {
  sheet.style.transition = "";
  sheet.style.translate = "";
}

/**
 * A phone's sheet follows the finger that pushes it back to its edge, and closes when it is let go
 * past a third of its width or flicked. An up-and-down drag is the list's scroll, never this.
 * The sheet stays drawn while closed, so one pushed out is put back on its own place as it opens.
 */
function useSheetSwipeClose(side: "left" | "right", open: boolean, onClose: () => void) {
  const drag = React.useRef<{
    id: number;
    x: number;
    y: number;
    at: number;
    taken: boolean;
  } | null>(null);
  const pushedOut = React.useRef<HTMLElement | null>(null);
  React.useLayoutEffect(() => {
    const sheet = pushedOut.current;
    if (!open || sheet === null) return;
    pushedOut.current = null;
    settle(sheet);
  }, [open]);
  return React.useMemo(() => {
    const toEdge = side === "left" ? -1 : 1;
    const touchOf = (touches: React.TouchList, id: number) =>
      Array.from(touches).find((touch) => touch.identifier === id);
    const finish = (event: React.TouchEvent<HTMLElement>, cancelled: boolean) => {
      const current = drag.current;
      drag.current = null;
      if (current === null || !current.taken) return;
      const sheet = event.currentTarget;
      const touch = touchOf(event.changedTouches, current.id);
      const pushed = touch === undefined ? 0 : (touch.clientX - current.x) * toEdge;
      const speed = pushed / Math.max(1, event.timeStamp - current.at);
      if (!cancelled && (pushed > sheet.offsetWidth / 3 || (pushed > 24 && speed > 0.5))) {
        // On the sheet's own transition from where the finger left it, out past its edge.
        sheet.style.transition = "";
        sheet.style.translate = `${toEdge * 100}% 0`;
        pushedOut.current = sheet;
        onClose();
        return;
      }
      settle(sheet);
    };
    return {
      onTouchStart: (event: React.TouchEvent<HTMLElement>) => {
        const sheet = event.currentTarget;
        // A second finger ends a push in hand where it began; so does a push whose end never
        // arrived (its row was redrawn under the finger).
        if (drag.current?.taken === true || event.touches.length !== 1) settle(sheet);
        // React hands a portal's touches to the tree that rendered it: a slide inside a row's
        // menu, the waiting list or a popover is theirs, never the sheet's.
        const own = event.target instanceof Node && sheet.contains(event.target);
        const touch = own && event.touches.length === 1 ? event.touches[0] : undefined;
        drag.current =
          touch === undefined
            ? null
            : {
                id: touch.identifier,
                x: touch.clientX,
                y: touch.clientY,
                at: event.timeStamp,
                taken: false,
              };
      },
      onTouchMove: (event: React.TouchEvent<HTMLElement>) => {
        const current = drag.current;
        if (current === null) return;
        const touch = touchOf(event.touches, current.id);
        if (touch === undefined) return;
        const pushed = (touch.clientX - current.x) * toEdge;
        const across = Math.abs(touch.clientY - current.y);
        if (!current.taken) {
          if (across > 10 && across > pushed) {
            drag.current = null;
            return;
          }
          if (pushed < 10 || pushed < across * 1.5) return;
          current.taken = true;
        }
        const sheet = event.currentTarget;
        sheet.style.transition = "none";
        sheet.style.translate = `${toEdge * Math.max(0, pushed)}px 0`;
      },
      onTouchEnd: (event: React.TouchEvent<HTMLElement>) => finish(event, false),
      onTouchCancel: (event: React.TouchEvent<HTMLElement>) => finish(event, true),
    };
  }, [onClose, side]);
}

/** A finger this near the screen's edge is the browser's own way back. */
const EDGE_BACK_PX = 24;
/** A push this far in from the left brings the menu out. */
const SWIPE_OPEN_PX = 48;

/**
 * On a phone a finger pushed right anywhere on the page brings the menu out, as a push left puts it
 * back (`useSheetSwipeClose`). What scrolls or drags sideways under the finger keeps it (`ownsDrag`),
 * and so does a selection being drawn.
 */
function useSwipeOpen(enabled: boolean, onOpen: () => void) {
  const from = React.useRef<{ id: number; x: number; y: number } | null>(null);
  return React.useMemo(() => {
    if (!enabled) return {};
    const drop = () => {
      from.current = null;
    };
    return {
      onTouchStart: (event: React.TouchEvent<HTMLElement>) => {
        drop();
        const [touch] = Array.from(event.touches);
        const { target, currentTarget: page } = event;
        // React hands a portal's touches to the tree that rendered it: a dialog's are its own.
        if (touch === undefined || event.touches.length !== 1) return;
        if (!(target instanceof Element) || !page.contains(target)) return;
        if (touch.clientX < EDGE_BACK_PX || ownsDrag(target, page, "across")) return;
        from.current = { id: touch.identifier, x: touch.clientX, y: touch.clientY };
      },
      onTouchMove: (event: React.TouchEvent<HTMLElement>) => {
        const start = from.current;
        if (start === null) return;
        const touch = Array.from(event.touches).find((each) => each.identifier === start.id);
        if (touch === undefined || event.touches.length !== 1) return drop();
        const pushed = touch.clientX - start.x;
        const across = Math.abs(touch.clientY - start.y);
        // Up and down is the page's scroll, never this.
        if (pushed < -10 || (across > 10 && across > pushed / 2)) return drop();
        if (pushed < SWIPE_OPEN_PX) return;
        drop();
        if (window.getSelection()?.isCollapsed === false) return;
        onOpen();
      },
      onTouchEnd: drop,
      onTouchCancel: drop,
    };
  }, [enabled, onOpen]);
}

/** Whether a phone's sheet is built: after the first screen, or from its first opening on. */
function useSheetBuilt(isMobile: boolean, open: boolean): boolean {
  const [built, setBuilt] = React.useState(false);
  if (open && !built) setBuilt(true);
  React.useEffect(() => {
    if (isMobile) idleAfterFirstScreen(() => React.startTransition(() => setBuilt(true)));
  }, [isMobile]);
  return built || open;
}

function Sidebar({
  side = "left",
  variant = "sidebar",
  collapsible = "offcanvas",
  resizable = false,
  layered = false,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  side?: "left" | "right";
  variant?: "sidebar" | "floating" | "inset";
  collapsible?: "offcanvas" | "icon" | "none";
  resizable?: boolean | SidebarResizableOptions;
  /**
   * Its content paints its own surface and moves itself (`SidebarStage`): the column only holds
   * the page's room, which slides with the menu's own edge.
   */
  layered?: boolean;
}) {
  const { isMobile, state, openMobile, setOpenMobile } = useSidebar();
  const resolvedResizable = React.useMemo<SidebarResolvedResizableOptions | null>(() => {
    if (isMobile || collapsible === "none" || !resizable) {
      return null;
    }

    const options = typeof resizable === "boolean" ? {} : resizable;
    return {
      maxWidth: options.maxWidth ?? Number.POSITIVE_INFINITY,
      minWidth: options.minWidth ?? SIDEBAR_RESIZE_DEFAULT_MIN_WIDTH,
      storageKey: options.storageKey ?? null,
      ...(options.onResize ? { onResize: options.onResize } : {}),
      ...(options.shouldAcceptWidth ? { shouldAcceptWidth: options.shouldAcceptWidth } : {}),
    };
  }, [collapsible, isMobile, resizable]);
  const instanceContextValue = React.useMemo<SidebarInstanceContextProps>(
    () => ({ side, resizable: resolvedResizable }),
    [resolvedResizable, side],
  );
  const closeMobile = React.useCallback(() => setOpenMobile(false), [setOpenMobile]);
  const swipeClose = useSheetSwipeClose(side, openMobile, closeMobile);
  const sheetBuilt = useSheetBuilt(isMobile, openMobile);
  // Opened, the sheet itself takes the keys, never its first press: a swipe is no press, so Base UI
  // would light the Chief's. Tab walks on from the sheet.
  const popup = React.useRef<HTMLDivElement>(null);

  if (collapsible === "none") {
    return (
      <SidebarInstanceContext value={instanceContextValue}>
        <div
          className={cn(
            "flex h-full w-(--sidebar-width) flex-col bg-sidebar surface-grain text-sidebar-foreground",
            className,
          )}
          data-slot="sidebar"
          {...props}
        >
          {children}
        </div>
      </SidebarInstanceContext>
    );
  }

  if (isMobile) {
    return (
      <SidebarInstanceContext value={instanceContextValue}>
        <Sheet onOpenChange={setOpenMobile} open={openMobile}>
          <SheetPopup
            className={cn(
              // Up-and-down pans stay the browser's (the list scrolls); a sideways push is the
              // sheet's own (`useSheetSwipeClose`).
              "w-(--sidebar-width) max-w-none touch-pan-y border-sidebar-border bg-sidebar surface-grain p-0 text-sidebar-foreground",
              className,
            )}
            data-mobile="true"
            data-sidebar="sidebar"
            data-slot="sidebar"
            initialFocus={popup}
            // Drawn while closed, so opening it only shows it, but after the first screen: the whole
            // menu's build would hold that up.
            keepMounted={sheetBuilt}
            ref={popup}
            showCloseButton={false}
            side={side}
            style={
              {
                "--sidebar-width": SIDEBAR_WIDTH_MOBILE,
              } as React.CSSProperties
            }
            {...swipeClose}
          >
            <SheetHeader className="sr-only">
              <SheetTitle>Sidebar</SheetTitle>
              <SheetDescription>Displays the mobile sidebar.</SheetDescription>
            </SheetHeader>
            <div
              className={cn(
                "flex h-full w-full flex-col pb-safe pt-safe",
                side === "left" ? "pl-safe-held" : "pr-safe",
              )}
              {...props}
            >
              {children}
            </div>
          </SheetPopup>
        </Sheet>
      </SidebarInstanceContext>
    );
  }

  return (
    <SidebarInstanceContext value={instanceContextValue}>
      <div
        className="group peer hidden text-sidebar-foreground md:block"
        data-collapsible={state === "collapsed" ? collapsible : ""}
        data-side={side}
        data-slot="sidebar"
        data-state={state}
        data-variant={variant}
      >
        {/* This is what handles the sidebar gap on desktop */}
        <div
          className={cn(
            "relative w-(--sidebar-width) bg-transparent",
            layered
              ? // The page's edge travels with the menu's own (`SidebarStage`).
                "transition-[width] duration-260 ease-out-strong group-data-[state=collapsed]:duration-200 motion-reduce:transition-none"
              : "transition-[width] duration-200 ease-out-strong",
            "group-data-[collapsible=offcanvas]:w-0",
            "group-data-[side=right]:rotate-180",
            variant === "floating" || variant === "inset"
              ? "group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4)))]"
              : "group-data-[collapsible=icon]:w-(--sidebar-width-icon)",
          )}
          data-slot="sidebar-gap"
        />
        <div
          className={cn(
            "fixed inset-y-0 z-10 hidden h-svh w-(--sidebar-width) md:flex",
            !layered && "transition-[left,right,width] duration-200 ease-out-strong",
            side === "left"
              ? "left-[env(safe-area-inset-left)] group-data-[collapsible=offcanvas]:left-[calc(var(--sidebar-width)*-1)]"
              : "right-0 group-data-[collapsible=offcanvas]:right-[calc(var(--sidebar-width)*-1)]",
            // Adjust the padding for floating and inset variants; the plain menu draws its edge
            // line toward the page in its text at 10 % (`sidebar-edge`), as index.html's boot
            // frame does.
            variant === "floating" || variant === "inset"
              ? "p-2 group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4))+2px)]"
              : "border-sidebar-edge group-data-[collapsible=icon]:w-(--sidebar-width-icon) group-data-[side=left]:border-r group-data-[side=right]:border-l",
            className,
          )}
          data-slot="sidebar-container"
          {...props}
        >
          <div
            className={cn(
              "flex h-full w-full flex-col",
              !layered && "bg-sidebar surface-grain pt-safe",
              "group-data-[variant=floating]:rounded-card group-data-[variant=floating]:border group-data-[variant=floating]:border-sidebar-border group-data-[variant=floating]:shadow-sm/5",
            )}
            data-sidebar="sidebar"
            data-slot="sidebar-inner"
          >
            {children}
          </div>
        </div>
      </div>
    </SidebarInstanceContext>
  );
}

function SidebarTrigger({ className, onClick, ...props }: React.ComponentProps<typeof Button>) {
  const { toggleSidebar } = useSidebar();
  const isOpen = useSidebarVisibility();

  return (
    <Button
      className={cn(
        "size-[var(--workspace-titlebar-control-size)]! [-webkit-app-region:no-drag]",
        className,
      )}
      data-sidebar="trigger"
      data-slot="sidebar-trigger"
      aria-pressed={isOpen}
      onClick={(event) => {
        onClick?.(event);
        toggleSidebar();
      }}
      size="icon-md"
      variant="ghost"
      {...props}
    >
      {isOpen ? <PanelLeftCloseIcon /> : <PanelLeftIcon />}
      <span className="sr-only">Toggle Sidebar</span>
    </Button>
  );
}

function clampSidebarWidth(width: number, options: SidebarResolvedResizableOptions): number {
  return Math.max(options.minWidth, Math.min(width, options.maxWidth));
}

/**
 * The grip on the menu's edge, at the pointer's height: a short bar that bends into an arrow the
 * way a press sends the menu, in a stretch of the edge lit around it. Held to drag the width, it is
 * a bar again. Its height is the edge's own `--grip-y`, set as the pointer moves along it.
 */
function EdgeGrip({ points }: { readonly points: "start" | "end" }) {
  const half =
    "absolute left-1/2 h-3.25 w-1 -translate-x-1/2 rounded-full bg-sidebar-foreground motion-safe:transition-[rotate] motion-safe:duration-200 motion-safe:ease-out-strong group-data-dragging/edge:rotate-0!";
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-1/2 opacity-0 transition-opacity duration-150 ease-out-strong [translate:0_var(--grip-y)] group-hover/edge:opacity-100 group-data-dragging/edge:opacity-100 motion-reduce:transition-none"
    >
      <span className="absolute -top-28 left-0 h-56 w-0.5 -translate-x-1/2 bg-linear-to-b from-transparent via-capsule-line to-transparent" />
      <span
        className={cn(
          "absolute -top-3 left-0 h-6 w-0 opacity-70 motion-safe:transition-[translate] motion-safe:duration-200 motion-safe:ease-out-strong group-data-dragging/edge:translate-x-0!",
          points === "start" ? "group-hover/edge:-translate-x-1" : "group-hover/edge:translate-x-1",
        )}
      >
        <span
          className={cn(
            half,
            "top-0 origin-bottom",
            points === "start" ? "group-hover/edge:rotate-28" : "group-hover/edge:-rotate-28",
          )}
        />
        <span
          className={cn(
            half,
            "bottom-0 origin-top",
            points === "start" ? "group-hover/edge:-rotate-28" : "group-hover/edge:rotate-28",
          )}
        />
      </span>
    </span>
  );
}

/**
 * The menu's own edge: a press closes the menu or opens it again, a drag sets its width while it is
 * open. Under the pointer its grip says which way a press goes (`EdgeGrip`).
 */
function SidebarRail({
  className,
  shortcut,
  onClick,
  onPointerCancel,
  onLostPointerCapture,
  onPointerDown,
  onPointerEnter,
  onPointerMove,
  onPointerUp,
  ...props
}: React.ComponentProps<"button"> & {
  /** The key that does the same, for its tooltip. */
  readonly shortcut?: string | undefined;
}) {
  const { open, toggleSidebar } = useSidebar();
  const sidebarInstance = React.use(SidebarInstanceContext);
  const railRef = React.useRef<HTMLButtonElement | null>(null);
  const suppressClickRef = React.useRef(false);
  const resolvedResizable = sidebarInstance?.resizable ?? null;
  const latestResizable = React.useRef(resolvedResizable);
  React.useLayoutEffect(() => {
    latestResizable.current = resolvedResizable;
  }, [resolvedResizable]);
  const canResize = resolvedResizable !== null && open;
  const side = sidebarInstance?.side ?? "left";
  const placeGrip = (event: React.PointerEvent<HTMLButtonElement>) => {
    const edge = event.currentTarget;
    const y = event.clientY - edge.getBoundingClientRect().top;
    edge.style.setProperty("--grip-y", `${String(y)}px`);
  };
  const label = open ? "Close the menu" : "Open the menu";
  const resize = useResizeDrag<HTMLButtonElement>((event) => {
    if (!resolvedResizable || !open) return null;
    const rail = event.currentTarget;
    const wrapper = rail.closest<HTMLElement>("[data-slot='sidebar-wrapper']");
    const sidebarRoot = rail.closest<HTMLElement>("[data-slot='sidebar']");
    const sidebarContainer = sidebarRoot?.querySelector<HTMLElement>(
      "[data-slot='sidebar-container']",
    );
    if (!wrapper || !sidebarRoot || !sidebarContainer) return null;

    let width = clampSidebarWidth(
      sidebarContainer.getBoundingClientRect().width,
      resolvedResizable,
    );
    const transitionTargets = [
      sidebarRoot.querySelector<HTMLElement>("[data-slot='sidebar-gap']"),
      sidebarContainer,
    ].filter((element): element is HTMLElement => element !== null);
    transitionTargets.forEach((element) => {
      element.style.setProperty("transition-duration", "0ms");
    });
    wrapper.style.setProperty("--sidebar-width", `${width}px`);
    const pressed = width;

    return {
      width,
      edge: side === "left" ? "right" : "left",
      resize(value) {
        const options = latestResizable.current;
        if (!options) return width;
        const nextWidth = clampSidebarWidth(value, options);
        const accepted =
          options.shouldAcceptWidth?.({
            currentWidth: width,
            nextWidth,
            rail,
            side,
            sidebarRoot,
            wrapper,
          }) ?? true;
        if (accepted) {
          // Moved: the grip is a bar again, held to drag.
          if (Math.abs(nextWidth - pressed) > 2) rail.dataset["dragging"] = "";
          wrapper.style.setProperty("--sidebar-width", `${nextWidth}px`);
          width = nextWidth;
        }
        return width;
      },
      finish(finalWidth, moved) {
        suppressClickRef.current = moved;
        const options = latestResizable.current;
        if (options?.storageKey) {
          try {
            setLocalStorageItem(options.storageKey, finalWidth, Schema.Finite);
          } catch (error) {
            console.error("Could not persist sidebar width.", error);
          }
        }
        options?.onResize?.(finalWidth);
      },
      cleanup() {
        delete rail.dataset["dragging"];
        transitionTargets.forEach((element) => {
          element.style.removeProperty("transition-duration");
        });
      },
    };
  });

  const handleClick = React.useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(event);
      if (event.defaultPrevented) return;
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        event.preventDefault();
        return;
      }
      toggleSidebar();
    },
    [onClick, toggleSidebar],
  );

  React.useLayoutEffect(() => {
    if (!resolvedResizable?.storageKey || typeof window === "undefined") return;
    const rail = railRef.current;
    if (!rail) return;
    const wrapper = rail.closest<HTMLElement>("[data-slot='sidebar-wrapper']");
    if (!wrapper) return;

    const storedWidth = storedValue(
      resolvedResizable.storageKey,
      Schema.NullOr(Schema.Finite),
      null,
    ).read();
    if (storedWidth === null) return;
    const clampedWidth = clampSidebarWidth(storedWidth, resolvedResizable);
    // Hydrate the CSS variable before the browser paints so a restored sidebar
    // never flashes at the default width first.
    wrapper.style.setProperty("--sidebar-width", `${clampedWidth}px`);
    resolvedResizable.onResize?.(clampedWidth);
  }, [resolvedResizable]);

  return (
    <Tooltip trackCursorAxis="y">
      <TooltipTrigger
        delay={600}
        render={
          <button
            aria-label={label}
            className={cn(
              "group/edge",
              /* disable pointer events only when offcanvas sidebar is collapsed, that's when the rail sits over the native scrollbar on windows and linux. icon mode stays fully clickable. */
              "-translate-x-1/2 group-data-[side=left]:-right-4 absolute inset-y-0 z-20 hidden w-4 transition-all ease-out-strong group-data-[side=right]:left-0 sm:flex [[data-collapsible=offcanvas][data-state=collapsed]_&]:pointer-events-none",
              "in-data-[side=left]:cursor-w-resize in-data-[side=right]:cursor-e-resize",
              "[[data-side=left][data-state=collapsed]_&]:cursor-e-resize [[data-side=right][data-state=collapsed]_&]:cursor-w-resize",
              "group-data-[collapsible=offcanvas]:translate-x-0 hover:group-data-[collapsible=offcanvas]:bg-sidebar group-data-[collapsible=offcanvas]:after:left-full",
              "[[data-side=left][data-collapsible=offcanvas]_&]:-right-2",
              "[[data-side=right][data-collapsible=offcanvas]_&]:-left-2",
              className,
            )}
            data-sidebar="rail"
            data-slot="sidebar-rail"
            onClick={handleClick}
            onLostPointerCapture={(event) => {
              onLostPointerCapture?.(event);
              if (!event.defaultPrevented) resize.onLostPointerCapture(event);
            }}
            onPointerCancel={(event) => {
              onPointerCancel?.(event);
              if (!event.defaultPrevented) resize.onPointerCancel(event);
            }}
            onPointerDown={(event) => {
              onPointerDown?.(event);
              if (!event.defaultPrevented) resize.onPointerDown(event);
            }}
            onPointerEnter={(event) => {
              placeGrip(event);
              onPointerEnter?.(event);
            }}
            onPointerMove={(event) => {
              placeGrip(event);
              onPointerMove?.(event);
              if (!event.defaultPrevented) resize.onPointerMove(event);
            }}
            onPointerUp={(event) => {
              onPointerUp?.(event);
              if (!event.defaultPrevented) resize.onPointerUp(event);
            }}
            ref={railRef}
            tabIndex={-1}
            type="button"
            {...props}
          >
            <EdgeGrip points={open === (side === "left") ? "start" : "end"} />
          </button>
        }
      />
      <TooltipPopup shortcut={shortcut} side="right" sideOffset={8}>
        {canResize ? `${label}, or drag its edge` : label}
      </TooltipPopup>
    </Tooltip>
  );
}

/** A bare search or rename field that sits in a row of sidebar chrome. */
function SidebarInput({ className, ...props }: Omit<InputProps, "unstyled" | "variant">) {
  return (
    <Input
      className={cn(
        "[&_[data-slot=input]]:h-auto [&_[data-slot=input]]:p-0 [&_[data-slot=input]]:font-medium [&_[data-slot=input]]:text-sidebar-foreground [&_[data-slot=input]]:text-body max-sm:[&_[data-slot=input]]:text-typed [&_[data-slot=input]]:leading-normal [&_[data-slot=input]]:placeholder:text-sidebar-muted-foreground",
        className,
      )}
      unstyled
      {...props}
    />
  );
}

function SidebarInset({ className, ...props }: React.ComponentProps<"main">) {
  return (
    <main
      className={cn(
        "relative flex max-h-full min-w-0 w-full flex-1 flex-col bg-background surface-grain",
        "md:peer-data-[variant=inset]:peer-data-[state=collapsed]:ms-2 md:peer-data-[variant=inset]:m-2 md:peer-data-[variant=inset]:ms-0 md:peer-data-[variant=inset]:rounded-card md:peer-data-[variant=inset]:shadow-sm/5",
        className,
      )}
      data-slot="sidebar-inset"
      {...props}
    />
  );
}

/**
 * The menu's head. `bar` is its top bar: one row at the workspace top bar's height with no gutter
 * of its own, so what stands in it lines up with the page header beside it. `dragRegion` lets a
 * desktop window be dragged by it, its presses excepted.
 */
function SidebarHeader({
  className,
  variant = "default",
  dragRegion = false,
  ...props
}: React.ComponentProps<"div"> & {
  variant?: "default" | "bar";
  dragRegion?: boolean;
}) {
  return (
    <div
      className={cn(
        variant === "bar"
          ? // The bar's last pixel is the page header's line beside it.
            "relative flex h-[var(--workspace-topbar-height)] shrink-0 flex-row items-center gap-2 md:pb-px"
          : "flex flex-col gap-2 p-2",
        dragRegion && DRAG_REGION_CLASS_NAME,
        className,
      )}
      data-sidebar="header"
      data-slot="sidebar-header"
      {...props}
    />
  );
}

function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        // Its rows stand on the list's own columns (`SidebarGroup`'s `list`), over the rows that run
        // on under them (`SidebarContent`'s `under`).
        "relative z-1 flex shrink-0 flex-col gap-1 ps-[calc(var(--sidebar-content-inset)+1px)] pe-[var(--sidebar-content-inset)] pb-2",
        className,
      )}
      data-sidebar="footer"
      data-slot="sidebar-footer"
      {...props}
    />
  );
}

/**
 * What of the menu scrolls. `under`: its rows run on under the row over it and the row under it and
 * dissolve there (`--sidebar-list-under-head`, `--sidebar-list-under-foot` in sidebarGeometry.css);
 * those two stand over it (`relative z-1`).
 */
function SidebarContent({
  className,
  under = false,
  ...props
}: React.ComponentProps<"div"> & { under?: boolean }) {
  return (
    <ScrollArea
      hideScrollbars
      scrollFade={under ? "under" : true}
      scrollFadePadding={false}
      // Mate rows provide keyboard access to this scroll region. Keeping
      // Base UI's viewport out of the tab order lets its presentational role
      // flatten in WebKit instead of becoming a VoiceOver interaction group.
      viewportTabIndex={-1}
      className={cn(
        "h-auto min-h-0 flex-1",
        under &&
          "-mt-(--sidebar-list-under-head) -mb-(--sidebar-list-under-foot) *:data-[slot=scroll-area-viewport]:scroll-pt-(--sidebar-list-under-head) *:data-[slot=scroll-area-viewport]:scroll-pb-(--sidebar-list-under-foot)",
      )}
    >
      <ScrollAreaContent
        // Reordered rows must not pull the viewport to their new position.
        className={cn(
          // Stacked groups share one inset.
          "flex w-full min-w-0 flex-col [overflow-anchor:none] group-data-[collapsible=icon]:overflow-hidden [&>[data-sidebar=group]+[data-sidebar=group]]:pt-0",
          under && "pt-(--sidebar-list-under-head) pb-(--sidebar-list-under-foot)",
          className,
        )}
        data-sidebar="content"
        data-slot="sidebar-content"
        {...props}
      />
    </ScrollArea>
  );
}

/**
 * A block of the menu on the menu's inset. `list` is the menu's list under its head: flush under
 * the head, which keeps the room above it; its start a pixel deeper than its end, so its rows stand
 * centred between the menu's two edges once the edge line takes its pixel; close under its last row.
 */
function SidebarGroup({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & { variant?: "default" | "list" }) {
  return (
    <div
      className={cn(
        "relative flex w-full min-w-0 flex-col",
        variant === "list"
          ? "ps-[calc(var(--sidebar-content-inset)+1px)] pe-[var(--sidebar-content-inset)] pt-0 pb-1"
          : "p-[var(--sidebar-content-inset)]",
        className,
      )}
      data-sidebar="group"
      data-slot="sidebar-group"
      {...props}
    />
  );
}

function SidebarMenu({ className, ...props }: React.ComponentProps<"ul">) {
  return (
    <ul
      className={cn("flex w-full min-w-0 flex-col gap-1", className)}
      data-sidebar="menu"
      data-slot="sidebar-menu"
      {...props}
    />
  );
}

function SidebarMenuItem({ className, ...props }: React.ComponentProps<"li">) {
  return (
    <li
      className={cn("group/menu-item relative", className)}
      data-sidebar="menu-item"
      data-slot="sidebar-menu-item"
      {...props}
    />
  );
}

const sidebarMenuButtonVariants = cva(
  "peer/menu-button flex w-full cursor-pointer items-center gap-[var(--sidebar-control-gap)] overflow-hidden text-left outline-hidden ring-ring transition-[width,height,padding] hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 active:bg-sidebar-row-active active:text-sidebar-foreground disabled:pointer-events-none disabled:opacity-64 aria-disabled:pointer-events-none aria-disabled:opacity-64 data-[active=true]:bg-sidebar-row-selected data-[active=true]:font-medium data-[active=true]:text-sidebar-foreground data-[state=open]:hover:bg-sidebar-row-hover data-[state=open]:hover:text-sidebar-foreground group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-[var(--sidebar-content-inset)]! [&>span:last-child]:truncate [&>svg:not([class*='size-'])]:size-4 [&>svg]:shrink-0 [&>svg]:text-[var(--sidebar-icon-color)] hover:[&>svg]:text-sidebar-foreground active:[&>svg]:text-sidebar-foreground data-[active=true]:[&>svg]:text-sidebar-foreground",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        default: "h-8 rounded-control px-[var(--sidebar-row-content-inset)] py-1.5 text-body",
        icon: "size-8 justify-center rounded-control p-0",
        lg: "h-12 rounded-control p-2 text-body group-data-[collapsible=icon]:p-0!",
        sm: "h-7 rounded-control p-2 text-caption",
      },
      variant: {
        default: "font-medium text-sidebar-muted-foreground/80",
        outline: "bg-sidebar-control-surface ring-1 ring-sidebar-border",
      },
    },
  },
);

function SidebarMenuButton({
  isActive = false,
  variant = "default",
  size = "default",
  tooltip,
  className,
  render,
  ...props
}: useRender.ComponentProps<"button"> & {
  isActive?: boolean;
  tooltip?: string | React.ComponentProps<typeof TooltipPopup>;
} & VariantProps<typeof sidebarMenuButtonVariants>) {
  const { isMobile, state } = useSidebar();

  const defaultProps = {
    className: cn(sidebarMenuButtonVariants({ size, variant }), className),
    "data-active": isActive,
    "data-sidebar": "menu-button",
    "data-size": size,
    "data-slot": "sidebar-menu-button",
  };

  const buttonProps = mergeProps<"button">(defaultProps, props);

  const buttonElement = useRender({
    defaultTagName: "button",
    props: buttonProps,
    render,
  });

  if (!tooltip) {
    return buttonElement;
  }

  if (typeof tooltip === "string") {
    tooltip = {
      children: tooltip,
    };
  }

  return (
    <Tooltip>
      <TooltipTrigger render={buttonElement as React.ReactElement<Record<string, unknown>>} />
      <TooltipPopup
        align="center"
        hidden={state !== "collapsed" || isMobile}
        side="right"
        {...tooltip}
      />
    </Tooltip>
  );
}

function SidebarMenuSubButton({
  size = "md",
  isActive = false,
  className,
  render,
  ...props
}: useRender.ComponentProps<"a"> & {
  size?: "sm" | "md";
  isActive?: boolean;
}) {
  const defaultProps = {
    className: cn(
      "-translate-x-px flex h-7 min-w-0 cursor-pointer items-center gap-2 overflow-hidden rounded-control px-2 text-sidebar-foreground outline-hidden ring-ring hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 active:bg-sidebar-row-active active:text-sidebar-foreground disabled:pointer-events-none disabled:opacity-64 aria-disabled:pointer-events-none aria-disabled:opacity-64 [&>span:last-child]:truncate [&>svg:not([class*='size-'])]:size-4 [&>svg]:shrink-0 [&>svg]:text-sidebar-muted-foreground",
      "data-[active=true]:bg-sidebar-row-selected data-[active=true]:text-sidebar-foreground",
      size === "sm" && "text-caption",
      size === "md" && "text-body",
      "group-data-[collapsible=icon]:hidden",
      className,
    ),
    "data-active": isActive,
    "data-sidebar": "menu-sub-button",
    "data-size": size,
    "data-slot": "sidebar-menu-sub-button",
  };

  return useRender({
    defaultTagName: "a",
    props: mergeProps<"a">(defaultProps, props),
    render,
  });
}

export {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarInput,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSubButton,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useOptionalSidebar,
  useSidebar,
};
