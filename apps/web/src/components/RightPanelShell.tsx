import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { useResizableWidth } from "~/hooks/useResizableWidth";
import { cn } from "~/lib/utils";

import { RightPanelResizeHandle } from "./RightPanelResizeHandle";
import { usePanelGlide } from "./rightPanelGlide";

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
export function PreviewPanelShell(props: {
  mode: PreviewPanelMode;
  maximized?: boolean;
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
  children: ReactNode;
}) {
  const isInline = props.mode === "inline";
  const hostRef = useRef<HTMLDivElement | null>(null);
  // Only inline non-maximized mode applies `width`/`maxWidth`; skip the
  // container measurement (and its re-renders) everywhere else.
  const { maxWidth, rowWidth } = useClampedMaxWidth(hostRef, isInline && !props.maximized);
  usePanelGlide(hostRef, isInline && !props.maximized);
  const { width, handlers } = useResizableWidth({
    storageKey: props.widthStorageKey ?? PREVIEW_PANEL_WIDTH_STORAGE_KEY,
    defaultWidth: openingPanelWidth(props.defaultWidth ?? PREVIEW_PANEL_DEFAULT_WIDTH, rowWidth),
    minWidth: PREVIEW_PANEL_MIN_WIDTH,
    maxWidth,
    edge: "left",
  });
  useSidePanelRectangle(isInline && !props.maximized && props.inert !== true ? width : null);

  return (
    <div
      ref={hostRef}
      className={cn(
        "relative flex h-full min-h-0 min-w-0 max-w-full flex-col self-stretch bg-background",
        isInline
          ? props.maximized
            ? "flex-1 border-l border-border"
            : "shrink-0 border-l border-border"
          : "w-full",
      )}
      style={isInline && !props.maximized ? { width: `${width}px` } : undefined}
      data-preview-panel-mode={props.mode}
      inert={props.inert}
      data-preview-panel-maximized={props.maximized ? "true" : "false"}
    >
      {isInline && !props.maximized ? <RightPanelResizeHandle handlers={handlers} /> : null}
      {props.children}
    </div>
  );
}

/**
 * The one rectangle on the right: while the panel stands beside the conversation, a work's or a
 * Draft's sheet opens inside it rather than over the chat (`WORK_SHEET_PLACE`), so nothing beside
 * it ever narrows and no second box stands over the panel. The page's root says the panel's width
 * (`--side-panel-width`, `data-side-panel`) for as long as it stands; closed, maximised or a sheet
 * of its own on a narrow window, the sheets float over the conversation as before.
 */
function useSidePanelRectangle(width: number | null): void {
  useLayoutEffect(() => {
    if (width === null) return;
    const root = document.documentElement;
    root.dataset.sidePanel = "open";
    root.style.setProperty("--side-panel-width", `${String(width)}px`);
    return () => {
      delete root.dataset.sidePanel;
      root.style.removeProperty("--side-panel-width");
    };
  }, [width]);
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
    // The row is the nearest box around the panel: a wrapper drawn as its contents has no width.
    let parent = hostRef.current?.parentElement;
    while (parent && getComputedStyle(parent).display === "contents") parent = parent.parentElement;
    if (!parent) return;
    // Measure before first paint: the persisted width must be clamped
    // against the row on the initial render, not one observer tick later
    // (the panel would flash over-wide on every mount). clientWidth is
    // integral, so sub-pixel resize deltas bail out of re-rendering.
    const row = parent;
    const measure = () => {
      setContainerWidth(row.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => {
      observer.disconnect();
    };
  }, [hostRef, enabled]);
  return { maxWidth: getPreviewPanelMaxWidth(vw, containerWidth), rowWidth: containerWidth };
}
