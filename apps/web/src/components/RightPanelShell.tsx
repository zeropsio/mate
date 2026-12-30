import {
  createContext,
  type ReactNode,
  type RefObject,
  use,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { useResizableWidth } from "~/hooks/useResizableWidth";
import { cn } from "~/lib/utils";
import { useCoversConversation } from "~/zerops/inFront";

import { RightPanelResizeHandle } from "./RightPanelResizeHandle";
import { usePanelGlide, usePanelSpread } from "./rightPanelGlide";

export type PreviewPanelMode = "inline" | "sheet" | "sidebar" | "embedded";

const PREVIEW_PANEL_WIDTH_STORAGE_KEY = "t3code:preview-panel-width";
const PREVIEW_PANEL_MIN_WIDTH = 360;
/**
 * Upper bound as a fraction of the viewport; only binds on wide screens.
 * On narrow windows the container clamp below is what preserves the
 * sibling column's space.
 */
const PREVIEW_PANEL_MAX_WIDTH_FRACTION = 0.7;
const PREVIEW_PANEL_DEFAULT_WIDTH = 540;
/**
 * Width reserved for the sibling column (chat, pull-request list) sharing the
 * panel's flex row. The viewport fraction alone is not enough: the app
 * sidebar sits outside the row, so on narrow windows (any MacBook, even
 * fullscreen) the remaining 30% of the viewport minus the sidebar left the
 * sibling below its usable width and the composer overflowed.
 */
export const SIBLING_COLUMN_MIN_WIDTH = 360;
/**
 * A panel opens no wider than leaves its sibling this much: the conversation the app bar, its
 * cards and the composer are drawn for (at 1280 with the menu open the panel opens at its own
 * minimum). A person may still drag it out to the sibling's minimum.
 */
const SIBLING_COLUMN_OPENING_WIDTH = 485;
/**
 * A wide panel takes the rest of the row beside its sibling, so what is dragged and remembered is
 * the sibling's width: the row growing (the menu closed) gives the panel the room.
 */
const SIBLING_BESIDE_WIDTH_STORAGE_KEY = "t3code:sibling-beside-width";
const SIBLING_BESIDE_DEFAULT_WIDTH = 416;
const PANEL_BESIDE_MIN_WIDTH = 560;
/** The narrowest a design's canvas is drawn beside the conversation. */
const DESIGN_BESIDE_MIN_WIDTH = 480;

/** Whether a design and the conversation each get their minimum side by side in a row this wide. */
const designFitsBeside = (row: number) => row >= SIBLING_COLUMN_MIN_WIDTH + DESIGN_BESIDE_MIN_WIDTH;

/**
 * Whether a design and the conversation each get their minimum side by side in `row`, the room
 * right of the menu. Not, the open design takes the whole row or steps aside for the conversation:
 * the one place this is decided, read again as the window changes. Re-renders only when it flips.
 */
export function useDesignFitsBeside(): {
  readonly fits: boolean;
  /** The row: the conversation's column and the panel. */
  readonly row: (element: HTMLElement | null) => void;
} {
  const [element, row] = useState<HTMLElement | null>(null);
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    if (!element) return;
    const measure = () => setFits(designFitsBeside(element.clientWidth));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return { fits, row };
}

/** The width a panel nobody has resized opens at, in a row of `rowWidth`. */
export function openingPanelWidth(preferred: number, rowWidth: number | undefined): number {
  if (rowWidth === undefined) return preferred;
  return Math.max(
    PREVIEW_PANEL_MIN_WIDTH,
    Math.min(preferred, Math.floor(rowWidth) - SIBLING_COLUMN_OPENING_WIDTH),
  );
}

export function getPreviewPanelMaxWidth(viewportWidth: number, containerWidth?: number): number {
  const fractionCap = Math.floor(viewportWidth * PREVIEW_PANEL_MAX_WIDTH_FRACTION);
  const containerCap =
    containerWidth === undefined ? Infinity : Math.floor(containerWidth) - SIBLING_COLUMN_MIN_WIDTH;
  // Never below the panel's own minimum: when the row cannot fit both
  // columns' minimums the sibling yields, and useResizableWidth's clamp
  // must not see max < min (it would resolve the inversion to min and,
  // via drag-end persistence, overwrite the user's stored width).
  return Math.max(PREVIEW_PANEL_MIN_WIDTH, Math.min(fractionCap, containerCap));
}

/**
 * Shell for the preview panel. In inline mode the panel is user-resizable
 * via a drag handle on the left edge; width persists per browser. In
 * sheet/sidebar modes the parent owns the size.
 */
/** The panel takes the whole row (`aloneWhereNarrow`): what stands beside it is out of sight. */
const PanelAlone = createContext(false);

/** Whether the panel takes the whole row, so nothing beside it is in sight. */
export function usePanelAlone(): boolean {
  return use(PanelAlone);
}

export function PreviewPanelShell(props: {
  mode: PreviewPanelMode;
  maximized?: boolean;
  onRevealConversation?: (() => void) | undefined;
  /** The panel takes the row and its sibling stands at its own width beside it (a design). */
  wide?: boolean;
  /**
   * Overrides the localStorage key used to persist the panel width. Callers
   * embedding this shell for a different surface (e.g. the pull requests
   * page) should pass their own key so resizing one panel doesn't clobber
   * the other's remembered width.
   */
  widthStorageKey?: string;
  /** Overrides the initial width (px) before the user has resized the panel. */
  defaultWidth?: number;
  /** A panel standing in for one on its way: seen in its place, never reached. */
  inert?: boolean;
  /** Stepped aside for its sibling: kept with all it shows, not drawn. */
  aside?: boolean;
  /**
   * A wide panel standing in for one on its way takes the whole row where a design does not fit
   * beside its sibling, as the conversation will draw it (`useDesignFitsBeside`).
   */
  aloneWhereNarrow?: boolean;
  children: ReactNode;
}) {
  const isInline = props.mode === "inline";
  const hostRef = useRef<HTMLDivElement | null>(null);
  // Only inline non-maximized mode applies `width`/`maxWidth`; skip the
  // container measurement (and its re-renders) everywhere else.
  const wide = props.wide === true;
  const sized = isInline && !props.maximized;
  const { maxWidth, rowWidth } = useClampedMaxWidth(hostRef, sized);
  usePanelGlide(hostRef, sized);
  const { width, handlers } = useResizableWidth({
    storageKey: props.widthStorageKey ?? PREVIEW_PANEL_WIDTH_STORAGE_KEY,
    defaultWidth: openingPanelWidth(props.defaultWidth ?? PREVIEW_PANEL_DEFAULT_WIDTH, rowWidth),
    minWidth: PREVIEW_PANEL_MIN_WIDTH,
    maxWidth,
    edge: "left",
  });
  const sibling = useResizableWidth({
    storageKey: SIBLING_BESIDE_WIDTH_STORAGE_KEY,
    defaultWidth: SIBLING_BESIDE_DEFAULT_WIDTH,
    minWidth: SIBLING_COLUMN_MIN_WIDTH,
    maxWidth: Math.max(SIBLING_COLUMN_MIN_WIDTH, (rowWidth ?? Infinity) - PANEL_BESIDE_MIN_WIDTH),
    edge: "right",
  });
  // Measured before the first paint (`useClampedMaxWidth`), so the row is split once.
  const alone =
    wide &&
    props.aloneWhereNarrow === true &&
    rowWidth !== undefined &&
    !designFitsBeside(rowWidth);
  useCoversConversation(
    isInline && !props.aside,
    "inline",
    props.maximized || alone,
    props.onRevealConversation,
  );
  usePanelSpread(
    hostRef,
    isInline && props.maximized === true,
    wide ? sibling.width : (rowWidth ?? width) - width,
  );

  return (
    <div
      ref={hostRef}
      className={cn(
        "relative flex h-full min-h-0 min-w-0 max-w-full flex-col self-stretch bg-background",
        isInline
          ? !sized
            ? "flex-1 border-l border-border"
            : "shrink-0 border-l border-border"
          : "w-full",
        props.aside && "hidden",
      )}
      style={
        sized
          ? { width: alone ? "100%" : wide ? `calc(100% - ${sibling.width}px)` : `${width}px` }
          : undefined
      }
      data-preview-panel-mode={props.mode}
      inert={props.inert}
      data-preview-panel-maximized={props.maximized ? "true" : "false"}
    >
      {sized && !alone ? (
        <RightPanelResizeHandle handlers={wide ? sibling.handlers : handlers} />
      ) : null}
      <PanelAlone value={alone}>{props.children}</PanelAlone>
    </div>
  );
}

/**
 * Track viewport and flex-row widths to derive an upper bound for the panel.
 * Resize-aware so dragging the OS window narrower (or expanding the app
 * sidebar) re-clamps the stored width on the next render (the hook's clamp
 * picks this up automatically). The row is observed rather than the panel
 * itself because the panel competes with its sibling column for row space.
 * Row measurement only runs when `enabled`; modes without a resize handle
 * never apply the resulting width, so they skip the observer entirely.
 */
function useClampedMaxWidth(
  hostRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
): { readonly maxWidth: number; readonly rowWidth: number | undefined } {
  const [vw, setVw] = useState(() => (typeof window === "undefined" ? 1280 : window.innerWidth));
  const [containerWidth, setContainerWidth] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (typeof window === "undefined") return;
    let frame = 0;
    const onResize = () => {
      // Coalesce rapid resize events into one rAF tick.
      if (frame !== 0) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        setVw(window.innerWidth);
      });
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, []);
  useLayoutEffect(() => {
    if (!enabled) return;
    const parent = hostRef.current?.parentElement;
    if (!parent) return;
    // Measure before first paint: the persisted width must be clamped
    // against the row on the initial render, not one observer tick later
    // (the panel would flash over-wide on every mount). clientWidth is
    // integral, so sub-pixel resize deltas bail out of re-rendering.
    const measure = () => {
      setContainerWidth(parent.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(parent);
    return () => {
      observer.disconnect();
    };
  }, [hostRef, enabled]);
  return { maxWidth: getPreviewPanelMaxWidth(vw, containerWidth), rowWidth: containerWidth };
}
