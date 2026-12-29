"use client";

import { DRAG_REGION_CLASS_NAME } from "~/lib/windowControlsOverlay";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva } from "class-variance-authority";
import { ChevronDownIcon } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { cn } from "~/lib/utils";

import { Button } from "./button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "./menu";
import { PLACE_GROUND, PLACE_RAISED } from "./place-switch";
import { ScrollArea } from "./scroll-area";
import { hiddenTabsLabel, stripRooms, tabsAlone, tabsFit, tabsOutOfView } from "./tabStrip.logic";

/** A tab as the overflow menu lists it once the strip's edges cut it off. */
interface TabStripItem {
  readonly id: string;
  readonly label: ReactNode;
  readonly icon?: ReactNode;
}

interface TabStripProps {
  /** Every tab, in strip order, as the overflow menu names it. */
  readonly items: ReadonlyArray<TabStripItem>;
  readonly activeId: string | null;
  /** Opens a tab from the overflow menu. Omit for a strip that scrolls without a menu. */
  readonly onSelect?: (id: string) => void;
  /** At the strip's end, outside what scrolls: however many tabs are open, it stays in reach. */
  readonly action?: ReactNode;
  /** The tabs themselves (`Tab`), one per item, each carrying its item's `tabId`. */
  readonly children: ReactNode;
  /** The strip doubles as the window's drag region (a desktop title bar). */
  readonly dragRegion?: boolean;
}

/** Whether the strip folds the tabs other than the open one to their icons (`tabsCompact`). */
const TabStripCompactContext = createContext(false);

/** Whether the strip shows the open tab alone, every other in its "N more" menu (`tabsAlone`). */
const TabStripOpenOnlyContext = createContext(false);

/** Whether this tab shows only its icon: the strip folds, and it is not the open one. */
const TabFoldedContext = createContext(false);

/** Whether this tab is the open one, which its `TabPress` says to a screen reader. */
const TabActiveContext = createContext(false);

/**
 * Inside a `Tab`: whether it shows only its icon, its name left to a tooltip or a screen reader.
 * A face that draws itself differently when folded reads it; `TabLabel` follows it by itself.
 */
function useTabFolded(): boolean {
  return useContext(TabFoldedContext);
}

/** The open tab, clear of the strip's faded edges. */
function revealTab(list: HTMLElement | null, activeId: string | null) {
  if (activeId === null) return;
  Array.from(list?.querySelectorAll<HTMLElement>("[data-tab-id]") ?? [])
    .find((tab) => tab.dataset.tabId === activeId)
    ?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/**
 * Tabs side by side on the bar's own ground (`PlaceSwitch`), the open one raised: a few that always
 * fit (a page's views beside its title). `TabStrip` is this row with a scroll, for tabs that may
 * outgrow their room.
 */
function TabRow({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("flex w-fit items-center gap-0.75 p-0.75", PLACE_GROUND, className),
    "data-slot": "tab-row",
  };
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

/**
 * A row of tabs that scrolls sideways when there are more than its room holds. Once every name no
 * longer fits, the tabs other than the open one fold to their icons, their names in tooltips.
 * With `onSelect`, remaining hidden tabs are listed in a "N more" menu. The menu and action stand
 * outside the scroll. The open tab stays in view when it changes or the strip's room changes, and
 * its name comes first: once it no longer stands whole beside the others, they all go into the
 * menu, which folds to its chevron, and the open tab takes the room, cut at its end if it must be.
 */
function TabStrip({ items, activeId, onSelect, action, children, dragRegion }: TabStripProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const actionRef = useRef<HTMLSpanElement | null>(null);
  const [hiddenIds, setHiddenIds] = useState<readonly string[]>([]);
  const [compact, setCompact] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  /** The "N more" menu's width with its words, as last measured: the room it needs back. */
  const moreWords = useRef(MORE_WORDS_GUESS);
  /** The open tab's most width while it stands alone, so a cut name is not taken for its whole. */
  const openRoom = useRef(Number.POSITIVE_INFINITY);
  const hasOverflowMenu = onSelect !== undefined;
  const revealActive = useEffectEvent(() => revealTab(viewportRef.current, activeId));
  /** Each tab's width as last measured with its name shown: a folded tab keeps its named width. */
  const namedWidths = useRef(new Map<string, number>());

  useEffect(() => {
    // After the strip's first layout: on mount its viewport has no width to scroll in yet.
    const frame = requestAnimationFrame(() => revealTab(viewportRef.current, activeId));
    return () => cancelAnimationFrame(frame);
  }, [activeId]);

  // The tabs the strip's edges cut off, re-read as it scrolls or resizes; on a resize (a tab
  // opened or closed, the "N more" menu appearing, the panel resized) the open tab is kept in view.
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const rooms = () =>
      stripRooms({
        rem: Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
        viewport: getComputedStyle(viewport),
      });
    /** What the tabs have to stand in beside the strip's action, "N more" not counted. */
    const roomFor = (count: number) => {
      const { stripGap, tabGap } = rooms();
      const root = rootRef.current?.getBoundingClientRect().width ?? 0;
      const action = actionRef.current?.getBoundingClientRect().width;
      return (
        root - (action === undefined ? 0 : action + stripGap) - tabGap * (Math.max(count, 1) + 1)
      );
    };
    /** Decides the fold; whether the tabs drawn now are already folded as it decided. */
    const foldTabs = (): boolean => {
      const tabs = Array.from(viewport.querySelectorAll<HTMLElement>("[data-tab-id]"));
      const drawnFolded = tabs.some((tab) => tab.dataset.tabCompact === "true");
      const drawnAlone = tabs.some((tab) => tab.hidden);
      const { cutLeast, tabMost } = rooms();
      for (const tab of tabs) {
        const width = tab.getBoundingClientRect().width;
        // A folded or hidden tab, or the open one cut to the room, does not show its whole name.
        if (tab.dataset.tabCompact === "true" || width === 0 || width >= openRoom.current - 1) {
          continue;
        }
        // A name cut to share the room (`--tab-cut`) is weighed whole, up to a tab's own limit.
        let rest = 0;
        for (const name of tab.querySelectorAll<HTMLElement>(".truncate"))
          rest += Math.max(0, name.scrollWidth - name.clientWidth);
        namedWidths.current.set(tab.dataset.tabId ?? "", Math.min(width + rest, tabMost));
      }
      const widths = tabs.map((tab) => namedWidths.current.get(tab.dataset.tabId ?? "") ?? 0);
      const fit = tabsFit({
        room: roomFor(tabs.length),
        widths,
        open: tabs.findIndex((tab) => tab.dataset.tabId === activeId),
        least: cutLeast,
      });
      const folds = fit.fold;
      // Set here, not drawn by a render: the tabs take their cut in the same frame they are weighed.
      rootRef.current?.style.setProperty(
        "--tab-cut",
        fit.most === null ? "" : `${String(fit.most)}px`,
      );
      setCompact(folds);
      if (!hasOverflowMenu || activeId === null || tabs.length < 2) {
        openRoom.current = Number.POSITIVE_INFINITY;
        setOpenOnly(false);
        return folds === drawnFolded || tabs.length < 2;
      }
      const more = rootRef.current?.querySelector<HTMLElement>("[data-slot='tab-strip-more']");
      if (more?.dataset.words === "true") moreWords.current = more.getBoundingClientRect().width;
      const { fades, moreFolded, stripGap, tabGap } = rooms();
      const beside = roomFor(1) + tabGap * 2;
      const alone = tabsAlone({
        folds,
        open: namedWidths.current.get(activeId) ?? 0,
        room: beside - moreWords.current - stripGap - tabGap * 2,
        fades,
      });
      openRoom.current = alone
        ? beside - moreFolded - stripGap - tabGap * 2
        : Number.POSITIVE_INFINITY;
      rootRef.current?.style.setProperty(
        "--tab-room",
        alone ? `${String(openRoom.current)}px` : "",
      );
      setOpenOnly(alone);
      return folds === drawnFolded && alone === drawnAlone;
    };
    const measure = () => {
      const tabs = Array.from(viewport.querySelectorAll<HTMLElement>("[data-tab-id]"), (tab) => {
        const box = tab.getBoundingClientRect();
        return { id: tab.dataset.tabId ?? "", left: box.left, right: box.right };
      });
      // "N more" takes room of its own: once every tab would fit without it, it goes.
      const wide = tabs.reduce((sum, tab) => sum + tab.right - tab.left, 0);
      // Alone, the open tab hides every other; it is never listed itself, cut or not.
      const next = tabs.some((tab) => tab.right === tab.left)
        ? tabs.filter((tab) => tab.id !== activeId).map((tab) => tab.id)
        : wide <= roomFor(tabs.length) + 1
          ? []
          : tabsOutOfView(viewport.getBoundingClientRect(), tabs).filter((id) => id !== activeId);
      setHiddenIds((current) =>
        current.length === next.length && current.every((id, index) => id === next[index])
          ? current
          : next,
      );
    };
    const resized = () => {
      // Tabs about to fold or stand alone are measured once drawn so (their resize calls this
      // again): measured as they stood, a strip that fits once folded drew "N more" for a frame.
      if (foldTabs() && hasOverflowMenu) measure();
      revealActive();
    };
    resized();
    const observer = new ResizeObserver(resized);
    observer.observe(viewport);
    if (viewport.firstElementChild) observer.observe(viewport.firstElementChild);
    if (rootRef.current) observer.observe(rootRef.current);
    if (hasOverflowMenu) viewport.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      viewport.removeEventListener("scroll", measure);
    };
  }, [hasOverflowMenu, activeId]);

  const hidden = items.filter((item) => hiddenIds.includes(item.id));
  return (
    <TabStripCompactContext.Provider value={compact}>
      <TabStripOpenOnlyContext value={openOnly}>
        <div className="flex min-w-0 flex-1 items-center gap-1" data-slot="tab-strip" ref={rootRef}>
          <div className={cn("flex min-w-0", PLACE_GROUND)} data-slot="tab-strip-ground">
            <ScrollArea
              className={cn("w-auto min-w-0", dragRegion && DRAG_REGION_CLASS_NAME)}
              data-slot="tab-strip-list"
              hideScrollbars
              radius="none"
              scrollFade
              viewportRef={viewportRef}
            >
              {/* The room around them scrolls with them, so the raised tab's shadow is never cut. */}
              <div className="flex h-full w-max min-w-full items-center gap-0.75 p-0.75">
                {children}
              </div>
            </ScrollArea>
          </div>
          <div
            className={cn(
              "flex flex-auto shrink-0 items-center gap-1",
              dragRegion && DRAG_REGION_CLASS_NAME,
            )}
            data-slot="tab-strip-end"
          >
            {action === undefined || action === null ? null : (
              <span
                className="flex shrink-0 items-center"
                data-slot="tab-strip-action"
                ref={actionRef}
              >
                {action}
              </span>
            )}
            {onSelect !== undefined && hidden.length > 0 ? (
              <Menu>
                <MenuTrigger
                  render={
                    <Button
                      aria-label={hiddenTabsLabel(hidden.length)}
                      data-slot="tab-strip-more"
                      data-words={openOnly ? "false" : "true"}
                      size={openOnly ? "icon-sm" : "sm"}
                      variant="ghost"
                    />
                  }
                >
                  {openOnly ? null : `${hidden.length} more`}
                  <ChevronDownIcon aria-hidden="true" />
                </MenuTrigger>
                <MenuPopup align="end" side="bottom" sideOffset={6}>
                  {hidden.map((item) => (
                    <MenuItem key={item.id} onClick={() => onSelect(item.id)}>
                      {item.icon}
                      {item.label}
                    </MenuItem>
                  ))}
                </MenuPopup>
              </Menu>
            ) : null}
          </div>
        </div>
      </TabStripOpenOnlyContext>
    </TabStripCompactContext.Provider>
  );
}

/** The "N more" menu's width with its words before it is measured: "3 more" and its chevron. */
const MORE_WORDS_GUESS = 80;

const tabVariants = cva(
  "group/tab relative flex shrink-0 cursor-pointer items-center outline-none transition-colors duration-150 ease-out-strong focus-visible:ring-2 focus-visible:ring-ring has-[[data-slot=tab-press]:focus-visible]:ring-2 has-[[data-slot=tab-press]:focus-visible]:ring-ring",
  {
    variants: {
      /**
       * `place`: on the strip's ground, 28 px, and 32 under a finger (the strip clips anything a tab
       * reaches beyond itself, so its own height is its target); `stacked`: one under another in a
       * column.
       */
      stands: {
        place:
          "h-7 max-w-[min(--spacing(52),var(--tab-room,--spacing(52)))] gap-1.5 rounded-mark px-2 text-body font-medium pointer-coarse:h-9 [&_svg:not([class*='size-'])]:size-4",
        stacked:
          "h-6 w-full gap-1 rounded-control px-1.5 text-caption pointer-coarse:h-9 [&_svg:not([class*='size-'])]:size-3",
      },
    },
  },
);

interface TabProps extends useRender.ComponentProps<"div"> {
  /** The item it stands for in its strip's `items`. */
  readonly tabId: string;
  readonly active: boolean;
  /** One under another in a column (the terminal's list): the open one stands on a row's ground. */
  readonly stacked?: boolean;
}

/**
 * The open tab stands raised on its row's ground, as the bar's own place does (`PlaceSwitch`); the
 * others are quiet words that light up under the pointer. `stacked` ones stand in a column, where a
 * row's picked ground says the open one.
 */
function Tab({ className, render, tabId, active, stacked = false, children, ...props }: TabProps) {
  const folded = useContext(TabStripCompactContext) && !active;
  const away = useContext(TabStripOpenOnlyContext) && !active && !stacked;
  const defaultProps = {
    className: cn(
      tabVariants({ stands: stacked ? "stacked" : "place" }),
      // Its press covers the whole tab (`TabPress`); what else it holds (a close) stands above it.
      "[&>:not([data-slot=tab-press])]:relative",
      active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
      // Its icon alone, on a square ground.
      folded && "px-1.5",
      // Beside the open one, at most its even share of a room the names do not all fit (`tabsFit`).
      !active && !stacked && "max-w-[min(--spacing(52),var(--tab-cut,--spacing(52)))]",
      stacked
        ? active
          ? "bg-item-picked"
          : "hover:bg-item-hover"
        : active
          ? PLACE_RAISED
          : "hover:bg-sidebar-foreground/6",
      // Forced colours drop the ground, so the open tab keeps an outline.
      active &&
        "forced-colors:outline-2 forced-colors:-outline-offset-2 forced-colors:outline-solid",
      className,
    ),
    "data-slot": "tab",
    "data-tab-id": tabId,
    // In the "N more" menu while the open tab stands alone.
    hidden: away || undefined,
    "data-active-tab": active ? "true" : "false",
    "data-tab-compact": folded ? "true" : "false",
    children: (
      <TabActiveContext value={active}>
        <TabFoldedContext value={folded}>{children}</TabFoldedContext>
      </TabActiveContext>
    ),
  };
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

/**
 * How many a tab holds, after its name: a plain figure on the name's own line, in the attention ink
 * where they wait on the person. No pill: the name and its figure read as one thing.
 */
function TabCount({
  waiting = false,
  children,
}: {
  readonly waiting?: boolean;
  readonly children: number;
}) {
  return (
    <span
      className={cn(
        "tabular-nums",
        waiting ? "text-status-attention-text" : "text-muted-foreground",
      )}
      data-slot="tab-count"
    >
      {children}
    </span>
  );
}

/** A tab's name beside its icon: while the tab is folded, only a screen reader hears it. */
function TabLabel({ children }: { readonly children: ReactNode }) {
  return <span className={useTabFolded() ? "sr-only" : "truncate"}>{children}</span>;
}

const TAB_PRESS_SLOT = { "data-slot": "tab-press" };

/**
 * A tab's activate target: a bare press inside its `Tab`, which draws the look, stretched over the
 * whole tab so its edge presses too; the Tab's ring shows while it has the keyboard's focus. It is
 * pressed while its tab is the open one.
 */
function TabPress({ className, render, ...props }: useRender.ComponentProps<"button">) {
  const active = useContext(TabActiveContext);
  const defaultProps = {
    "aria-pressed": active,
    className: cn(
      "flex min-w-0 cursor-pointer items-center gap-[inherit] text-start outline-none after:absolute after:inset-0 after:[-webkit-app-region:no-drag]",
      className,
    ),
    type: render ? undefined : ("button" as const),
  };
  return useRender({
    defaultTagName: "button",
    // Its slot holds even as a tooltip's trigger, which brings its own: the tab finds its press by it.
    props: { ...mergeProps<"button">(defaultProps, props), ...TAB_PRESS_SLOT },
    render,
  });
}

export { Tab, TabCount, TabLabel, TabPress, TabRow, TabStrip, useTabFolded };
