"use client";

import { DRAG_REGION_CLASS_NAME } from "~/lib/windowControlsOverlay";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { ChevronDownIcon } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import { cn } from "~/lib/utils";

import { Button } from "./button";
import { Dot } from "./dot";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "./menu";
import { ScrollArea } from "./scroll-area";
import { hiddenTabsLabel, tabsCompact, tabsOutOfView } from "./tabStrip.logic";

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
 * A row of tabs that scrolls sideways when there are more than its room holds. Once every name no
 * longer fits, the tabs other than the open one fold to their icons, their names in tooltips.
 * With `onSelect`, remaining hidden tabs are listed in a "N more" menu. The menu and action stand
 * outside the scroll. The open tab stays in view when it changes or the strip's room changes.
 */
function TabStrip({ items, activeId, onSelect, action, children, dragRegion }: TabStripProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const actionRef = useRef<HTMLSpanElement | null>(null);
  const [hiddenIds, setHiddenIds] = useState<readonly string[]>([]);
  const [compact, setCompact] = useState(false);
  const hasOverflowMenu = onSelect !== undefined;
  const revealActive = useEffectEvent(() => revealTab(listRef.current, activeId));
  /** Each tab's width as last measured with its name shown: a folded tab keeps its named width. */
  const namedWidths = useRef(new Map<string, number>());

  useEffect(() => {
    // After the strip's first layout: on mount its viewport has no width to scroll in yet.
    const frame = requestAnimationFrame(() => revealTab(listRef.current, activeId));
    return () => cancelAnimationFrame(frame);
  }, [activeId]);

  // The tabs the strip's edges cut off, re-read as it scrolls or resizes; on a resize (a tab
  // opened or closed, the "N more" menu appearing, the panel resized) the open tab is kept in view.
  useEffect(() => {
    const viewport = listRef.current?.querySelector<HTMLElement>(
      "[data-slot='scroll-area-viewport']",
    );
    if (!viewport) return;
    const foldTabs = () => {
      const tabs = Array.from(viewport.querySelectorAll<HTMLElement>("[data-tab-id]"));
      for (const tab of tabs) {
        if (tab.dataset.tabCompact !== "true") {
          namedWidths.current.set(tab.dataset.tabId ?? "", tab.getBoundingClientRect().width);
        }
      }
      const root = rootRef.current?.getBoundingClientRect().width ?? 0;
      const actionWidth = actionRef.current?.getBoundingClientRect().width ?? 0;
      const room = root - (actionRef.current === null ? 0 : actionWidth + TAB_STRIP_GAP);
      const widths = tabs.map((tab) => namedWidths.current.get(tab.dataset.tabId ?? "") ?? 0);
      setCompact(tabsCompact({ room, widths }));
    };
    const measure = () => {
      const next = tabsOutOfView(
        viewport.getBoundingClientRect(),
        Array.from(viewport.querySelectorAll<HTMLElement>("[data-tab-id]"), (tab) => {
          const box = tab.getBoundingClientRect();
          return { id: tab.dataset.tabId ?? "", left: box.left, right: box.right };
        }),
      );
      setHiddenIds((current) =>
        current.length === next.length && current.every((id, index) => id === next[index])
          ? current
          : next,
      );
    };
    const resized = () => {
      foldTabs();
      if (hasOverflowMenu) measure();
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
      <div className="flex min-w-0 flex-1 items-center gap-1" data-slot="tab-strip" ref={rootRef}>
        <ScrollArea
          className={cn("w-auto min-w-0", dragRegion && DRAG_REGION_CLASS_NAME)}
          data-slot="tab-strip-list"
          hideScrollbars
          radius="none"
          ref={listRef}
          scrollFade
        >
          <div className="flex h-full w-max min-w-full items-center gap-1">{children}</div>
        </ScrollArea>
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
                    size="sm"
                    variant="ghost"
                  />
                }
              >
                {`${hidden.length} more`}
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
    </TabStripCompactContext.Provider>
  );
}

/** The room between the strip's tabs and its action (`gap-1`). */
const TAB_STRIP_GAP = 4;

const tabVariants = cva(
  "group/tab flex shrink-0 cursor-pointer items-center gap-1 rounded-control text-caption outline-none focus-visible:ring-2 focus-visible:ring-ring has-[[data-slot=tab-press]:focus-visible]:ring-2 has-[[data-slot=tab-press]:focus-visible]:ring-ring",
  {
    defaultVariants: { size: "sm" },
    variants: {
      /**
       * `sm`: a panel's strip of pages, 24 px, and 32 under a finger (the strip clips anything a
       * tab reaches beyond itself, so its own height is its target); `md`: a page's own views, 28 px.
       */
      size: {
        sm: "h-6 max-w-36 px-1.5 pointer-coarse:h-8",
        md: "h-7 px-2.5 text-body",
      },
      underlined: {
        true: "relative after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-(--tab-underline)",
      },
    },
  },
);

interface TabProps
  extends useRender.ComponentProps<"div">, Omit<VariantProps<typeof tabVariants>, "underlined"> {
  /** The item it stands for in its strip's `items`. */
  readonly tabId: string;
  readonly active: boolean;
  /** A theme color for the selected tab's underline treatment. */
  readonly underline?: CSSProperties["color"];
  /**
   * Something inside needs a person: a dot of its tone after the tab's face, named for a screen
   * reader. A tab folded to its icon keeps it.
   */
  readonly mark?: { readonly tone: "danger" | "warning"; readonly label: string } | undefined;
}

/**
 * The picked ground (`bg-item-picked`) changes with the open view. Other tabs are quiet and light
 * up (`bg-item-hover`) under the pointer. A page's own views (`size="md"`) are tabs too: a switch
 * between what one page shows (open changes or all of them, a filter) is a strip of `Tab`s.
 * `underline` gives the active tab a colored rule on the bar's ground.
 */
function Tab({
  className,
  render,
  tabId,
  active,
  size,
  underline,
  mark,
  style,
  children,
  ...props
}: TabProps) {
  const folded = useContext(TabStripCompactContext) && !active;
  const defaultProps = {
    className: cn(
      tabVariants({ size, underlined: active && underline !== undefined }),
      active
        ? underline === undefined
          ? "bg-item-picked text-foreground"
          : "font-medium text-foreground"
        : "text-muted-foreground hover:bg-item-hover hover:text-foreground",
      // Forced colours drop the picked ground and the underline, so the open tab keeps an outline.
      active &&
        "forced-colors:outline-2 forced-colors:-outline-offset-2 forced-colors:outline-solid",
      className,
    ),
    "data-slot": "tab",
    "data-tab-id": tabId,
    "data-active-tab": active ? "true" : "false",
    "data-tab-compact": folded ? "true" : "false",
    style:
      underline === undefined
        ? style
        : ({ ...style, "--tab-underline": underline } as CSSProperties),
    children: (
      <TabActiveContext value={active}>
        <TabFoldedContext value={folded}>
          {children}
          {mark === undefined ? null : (
            <Dot aria-label={mark.label} role="img" size="sm" tone={mark.tone} />
          )}
        </TabFoldedContext>
      </TabActiveContext>
    ),
  };
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

/** A tab's name beside its icon: while the tab is folded, only a screen reader hears it. */
function TabLabel({ children }: { readonly children: ReactNode }) {
  return <span className={useTabFolded() ? "sr-only" : "truncate"}>{children}</span>;
}

/**
 * A tab's activate target: a bare press inside its `Tab`, which draws the look; the Tab's ring
 * shows while it has the keyboard's focus. It is pressed while its tab is the open one.
 */
function TabPress({ className, render, ...props }: useRender.ComponentProps<"button">) {
  const active = useContext(TabActiveContext);
  const defaultProps = {
    "aria-pressed": active,
    className: cn(
      "flex min-w-0 cursor-pointer items-center gap-1 text-start outline-none",
      className,
    ),
    "data-slot": "tab-press",
    type: render ? undefined : ("button" as const),
  };
  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(defaultProps, props),
    render,
  });
}

export { Tab, TabLabel, TabPress, TabStrip, useTabFolded };
