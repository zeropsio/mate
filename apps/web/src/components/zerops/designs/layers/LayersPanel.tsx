/**
 * The layers: every screen as a small picture and, opened, its elements as the page reads
 * (`naming.ts`, `outline.ts`), drawn only where the list is in view. It follows the canvas both
 * ways (what is under the pointer, what is selected, what a Mate writes), and is a tool of its
 * own: rows are found, filtered, renamed, hidden, locked, and moved by dragging, the canvas
 * showing where they would land.
 */
import { CopyPlusIcon, ListFilterIcon, SearchIcon } from "lucide-react";
import { memo, use, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useStore } from "zustand";

import { useMediaQuery } from "~/hooks/useMediaQuery";

import type { DesignPart, NodeId, ScreenTree } from "@t3tools/shared/design/model";
import { THEME_FILE, designFileKind, versionSets } from "@t3tools/shared/design/format";
import { partFileOf, partNameOf, readPart } from "@t3tools/shared/design/parts";
import { readMateFace } from "@t3tools/shared/mateFaces";

import { Button } from "~/components/ui/button";
import { FieldBar } from "~/components/ui/field-bar";
import { EmptyState } from "~/components/ui/empty";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { Input } from "~/components/ui/input";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { prefersReducedMotion } from "~/lib/reducedMotion";

import { goOut, layersKeyOf } from "../canvas/canvasActs";
import { withAlso } from "../canvas/geometry";
import { focusCanvas } from "../canvas/canvasFocus";
import { MENU_HOLD_MS } from "../canvas/useCanvasHands";
import { RoomPeopleContext } from "../people/RoomMarks";
import type { RoomPerson } from "~/zerops/designs/designRoom";
import {
  screenBox,
  toggledAcrossPages,
  useDesignSession,
  useDesignSessionStore,
} from "../designSession";
import { instanceChanges } from "../system/instance.logic";
import { INDENT } from "./drop";
import { KindMark } from "./KindMark";
import { CHEVRON, ElementRow, ROW_START, ScreenRow, type RowActs } from "./LayerRows";
import { layersOf, NAMED_BY_COMPONENT, type LayersStore } from "./layersState";
import {
  filtering,
  insideUse,
  listScreens,
  KIND_GROUP_WORDS,
  KIND_GROUPS,
  keysAbove,
  keysInside,
  ELEMENT_ROW,
  ELEMENT_ROW_FINGER,
  outlineRows,
  rowAt,
  rowFor,
  rowKey,
  type LayerRow,
  writtenIn,
} from "./outline";
import { useLayerDrag } from "./useLayerDrag";
import { wordsShown } from "./wordsShown";

/** Rows drawn beyond the view on each side, in pixels. */
const OVERSCAN = 280;
/**
 * The list draws its rows again only when it has scrolled this far: a scroll event that leaves
 * the window of rows as it is renders nothing.
 */
const WINDOW_STEP = 140;
/** A finger that moved less than this between landing and lifting pressed; more, it scrolled. */
const FINGER_SLOP = 10;
/** How long a finger rests on a row before it carries that row, as a list on a phone does. */
const ROW_HOLD_MS = 400;
/** How long new and gone rows take to settle, and the most of them that do. */
const SETTLES_MS = 260;
const MOST_MOVING = 24;
const NO_CHANGE = { arrived: new Set<string>(), gone: [] } as const;
/** How long a hand's write glows on its row. */
const GLOW_MS = 2200;

export const LayersPanel = memo(function LayersPanel() {
  const session = useDesignSessionStore();
  const layers = layersOf(session);
  // A search is the moment's: Layers opened again shows every row, what is picked among them.
  useEffect(() => layers.getState().clearFilter(), [layers]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FindRow layers={layers} />
      <LayerList layers={layers} />
    </div>
  );
});

// ── Find and filter ────────────────────────────────────────────────────────────────────────────

function FindRow({ layers }: { readonly layers: LayersStore }) {
  const filter = useStore(layers, (s) => s.filter);
  const everything = useStore(layers, (s) => s.everything);
  const keysTo = useStore(layers, (s) => s.keysTo);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (keysTo !== "find" || !field.current) return;
    field.current.focus({ preventScroll: true });
    field.current.select();
    layers.getState().giveKeys(null);
  }, [keysTo, layers]);
  const narrowed = filter.kinds.size > 0 || filter.onlySelected || everything;
  return (
    <FieldBar className="mx-3 mt-1.5 mb-2 w-auto shrink-0" holds="find">
      <SearchIcon aria-hidden className="size-3.5 shrink-0 text-icon-muted" />
      <Input
        aria-label="Find a layer"
        className="min-w-0 flex-1"
        onChange={(event) => layers.getState().setFind(event.target.value)}
        onKeyDown={(event) => {
          // The column's own key closes it from here too; every other key is typed.
          if (event.altKey && event.code === "Digit1") {
            forwardKey(event);
            return;
          }
          event.stopPropagation();
          if (event.key !== "Escape" && event.key !== "Enter" && event.key !== "ArrowDown") return;
          event.preventDefault();
          if (event.key === "Escape") layers.getState().setFind("");
          // The list takes the keys: Enter goes to the first layer or page found, ↓ on from the
          // selected one.
          const tree = event.currentTarget
            .closest("[data-layers]")
            ?.querySelector<HTMLElement>("[role=tree]");
          tree?.focus({ preventScroll: true });
          if (event.key !== "Escape") {
            tree?.dispatchEvent(
              new KeyboardEvent("keydown", {
                key: event.key === "Enter" ? "Home" : "ArrowDown",
                bubbles: true,
              }),
            );
          }
        }}
        placeholder="Find a layer"
        ref={field}
        size="field"
        type="search"
        unstyled
        value={filter.find}
      />
      <Menu>
        <MenuTrigger
          render={
            <Button
              aria-label="Filter the layers"
              data-pressed={narrowed || undefined}
              size="icon-xs"
              variant="ghost"
            />
          }
        >
          <ListFilterIcon aria-hidden />
        </MenuTrigger>
        <MenuPopup align="end" side="bottom">
          <MenuGroup>
            <MenuGroupLabel>Show only</MenuGroupLabel>
            {KIND_GROUPS.map((kind) => (
              <MenuCheckboxItem
                checked={filter.kinds.has(kind)}
                closeOnClick={false}
                key={kind}
                onCheckedChange={() => layers.getState().toggleKind(kind)}
              >
                {KIND_GROUP_WORDS[kind]}
              </MenuCheckboxItem>
            ))}
            <MenuCheckboxItem
              checked={filter.onlySelected}
              closeOnClick={false}
              onCheckedChange={(checked) => layers.getState().setOnlySelected(checked)}
            >
              What is selected
            </MenuCheckboxItem>
          </MenuGroup>
          <MenuSeparator />
          <MenuCheckboxItem
            checked={everything}
            closeOnClick={false}
            onCheckedChange={(checked) => layers.getState().setEverything(checked)}
          >
            Everything in the file
          </MenuCheckboxItem>
          {narrowed ? (
            <>
              <MenuSeparator />
              <MenuItem
                onClick={() => {
                  layers.getState().clearFilter();
                  layers.getState().setEverything(false);
                }}
              >
                Show all layers
              </MenuItem>
            </>
          ) : null}
        </MenuPopup>
      </Menu>
    </FieldBar>
  );
}

// ── The list ───────────────────────────────────────────────────────────────────────────────────

/** The component a use on a screen draws, as its file reads; null for anything else. */
const partTreeOf = (
  session: { readonly tree: (file: string) => ScreenTree | null },
  screen: string,
  instance: NodeId,
): ScreenTree | null => {
  const name = partNameOf(session.tree(screen)?.nodes.get(instance)?.tag ?? "");
  return name === null ? null : session.tree(partFileOf(name));
};

function LayerList({ layers }: { readonly layers: LayersStore }) {
  const session = useDesignSessionStore();
  const screens = useDesignSession((s) => s.screens);
  const files = useDesignSession((s) => s.files);
  const selection = useDesignSession((s) => s.selection);
  const hover = useDesignSession((s) => s.hover);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const open = useStore(layers, (s) => s.open);
  const filter = useStore(layers, (s) => s.filter);
  const everything = useStore(layers, (s) => s.everything);
  const renaming = useStore(layers, (s) => s.renaming);
  const glow = useStore(layers, (s) => s.glow);
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(600);
  // ⌥1: the list has the keys as soon as it stands, opened by the key or open already.
  const keysTo = useStore(layers, (s) => s.keysTo);
  useEffect(() => {
    if (keysTo !== "list" || !scroller.current) return;
    scroller.current.focus({ preventScroll: true });
    layers.getState().giveKeys(null);
  }, [keysTo, layers]);

  const places = useDesignSession((s) => s.places);
  // A text that follows a variable is named by the words it shows: they change with the theme.
  const themeShown = useDesignSession(
    (s) => `${s.screenTheme ?? ""} ${JSON.stringify(s.screenAxes)}`,
  );
  const read = useDesignSession((s) => s.sourceState !== "reading");
  const listed = useMemo(
    () => listScreens(screens, places, versionSets(screens)),
    [screens, places],
  );
  // What each screen is called among the others: the session's one answer, as everywhere.
  const names = useMemo(
    () => new Map(screens.map((file) => [file, session.getState().screenName(file)])),
    [screens, files, session], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const selected = useMemo(
    () =>
      selection.kind === "nodes"
        ? { screen: selection.screen, nodes: new Set<NodeId>(selection.nodes) }
        : null,
    [selection],
  );
  // Under a finger a row is a whole target tall: the list places and windows its rows by that.
  const finger = useMediaQuery("(pointer: coarse)");
  const rows = useMemo(
    () =>
      outlineRows({
        screens: listed,
        tree: session.getState().tree,
        names,
        shown: (node) => wordsShown(session.getState(), node),
        identity: layers.getState().identity,
        open,
        everything,
        selected,
        filter,
        inside: (screen, instance) => partTreeOf(session.getState(), screen, instance),
        elementRow: finger ? ELEMENT_ROW_FINGER : ELEMENT_ROW,
      }),
    // The identities are asked for as the rows are built: again whenever the files change.
    [listed, names, files, open, everything, selected, filter, layers, session, themeShown, finger], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const index = useMemo(() => new Map(rows.map((row, at) => [row.key, at])), [rows]);
  const total = rows.length === 0 ? 0 : rows.at(-1)!.top + rows.at(-1)!.height;
  const flat = filtering(filter);

  /** The row to bring into sight once the list holds it. */
  const revealed = useRef<string | null>(null);
  const [revealing, setRevealing] = useState(0);

  // The screen the view is on stands open when the list first shows: one page is read at a time.
  useEffect(() => {
    const state = session.getState();
    const open = [...layers.getState().open].find((key) => key.endsWith("\u0000"));
    const chosen =
      state.selection.kind === "nodes"
        ? state.selection.screen
        : state.selection.kind === "screens"
          ? state.selection.screens[0]
          : open === undefined
            ? nearestScreen(state)
            : open.slice(0, -1);
    if (chosen === undefined) return;
    if (open === undefined) layers.getState().openOnly(chosen);
    // Shown again, the list stands where the person is: at what is selected, else at the open screen.
    if (state.selection.kind !== "nodes") revealed.current = rowKey(chosen, null);
    setRevealing((count) => count + 1);
  }, [layers, session]);

  // What is selected is in the list: its screen opens (the others close), and all that holds it.
  useEffect(() => {
    if (selection.kind !== "nodes") {
      if (selection.kind === "screens" && selection.screens[0] !== undefined) {
        revealed.current = rowKey(selection.screens[0], null);
      }
      return;
    }
    const identity = layers.getState().identity(selection.screen);
    if (identity === null) return;
    const listing = { everything, kept: new Set(selection.nodes) };
    const keys = selection.nodes.flatMap((node) =>
      keysAbove(
        identity,
        selection.screen,
        node,
        listing,
        partTreeOf(session.getState(), selection.screen, node.split("/")[0] ?? node),
      ),
    );
    if (!layers.getState().open.has(rowKey(selection.screen, null))) {
      layers.getState().openOnly(selection.screen);
    }
    layers.getState().setOpen(keys, true);
    revealed.current = layers.getState().keyOf(selection.screen, selection.nodes[0] ?? null);
  }, [selection, everything, layers]);

  // ...and comes into sight calmly, only when it is out of it: a third of the way down.
  useEffect(() => {
    const element = scroller.current;
    const key = revealed.current;
    const at = key === null ? undefined : index.get(key);
    if (!element || at === undefined) return;
    revealed.current = null;
    const row = rows[at]!;
    const pinned = pinnedHeight(rows, at);
    if (
      row.top >= element.scrollTop + pinned &&
      row.top + row.height <= element.scrollTop + element.clientHeight
    ) {
      return;
    }
    element.scrollTo({
      top: Math.max(0, row.top - element.clientHeight / 3),
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, [index, rows, revealing]);

  // What is found is read from its first hit (2.23): a new find starts the list at its top.
  useLayoutEffect(() => {
    if (flat) scroller.current?.scrollTo({ top: 0 });
  }, [flat, filter]);

  // A found layer that was selected stays in sight when the list is whole again.
  const wasFlat = useRef(flat);
  useEffect(() => {
    if (wasFlat.current && !flat) {
      const state = session.getState().selection;
      if (state.kind === "nodes" && state.nodes[0] !== undefined) {
        const identity = layers.getState().identity(state.screen);
        if (identity) {
          layers
            .getState()
            .setOpen(
              keysAbove(
                identity,
                state.screen,
                state.nodes[0],
                { everything, kept: new Set(state.nodes) },
                partTreeOf(session.getState(), state.screen, state.nodes[0].split("/")[0] ?? ""),
              ),
              true,
            );
        }
        revealed.current = layers.getState().keyOf(state.screen, state.nodes[0]);
        setRevealing((count) => count + 1);
      }
    }
    wasFlat.current = flat;
  }, [flat, everything, layers, session]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setHeight(entry?.contentRect.height ?? 600));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useWriteGlow(layers);

  // A write brings rows and takes rows: the new ones fade in, the gone ones fade where they stood.
  const stood = useRef<{ readonly files: typeof files; readonly rows: ReadonlyArray<LayerRow> }>({
    files,
    rows,
  });
  const [changed, setChanged] = useState<{
    readonly arrived: ReadonlySet<string>;
    readonly gone: ReadonlyArray<LayerRow>;
  }>(NO_CHANGE);
  const settling = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const before = stood.current;
    stood.current = { files, rows };
    if (before.files === files || flat) return;
    const were = new Set(before.rows.map((row) => row.key));
    const are = new Set(rows.map((row) => row.key));
    const arrived = rows.filter((row) => !were.has(row.key) && row.node !== null);
    const gone = before.rows.filter((row) => !are.has(row.key) && row.node !== null);
    // A screen read anew (a version kept, a file swapped) is no arrival: only a few rows move.
    if (arrived.length + gone.length === 0 || arrived.length + gone.length > MOST_MOVING) return;
    setChanged({ arrived: new Set(arrived.map((row) => row.key)), gone });
    if (settling.current) clearTimeout(settling.current);
    settling.current = setTimeout(() => setChanged(NO_CHANGE), SETTLES_MS);
  }, [files, rows, flat]);
  useEffect(
    () => () => {
      if (settling.current) clearTimeout(settling.current);
    },
    [],
  );

  const selectedKeys = useMemo(() => {
    const keys = new Set<string>();
    if (selection.kind === "screens") {
      for (const screen of selection.screens) keys.add(rowKey(screen, null));
    } else if (selection.kind === "nodes") {
      for (const node of selection.nodes) keys.add(layers.getState().keyOf(selection.screen, node));
      for (const page of selection.also ?? [])
        for (const node of page.nodes) keys.add(layers.getState().keyOf(page.screen, node));
    }
    return keys;
    // Keys are of the files as they stand.
  }, [selection, files, layers]); // eslint-disable-line react-hooks/exhaustive-deps

  /** The row that stands for an element now: its own, or the closed one that holds it. */
  const standsFor = (screen: string, node: NodeId | null) =>
    rowFor(index, layers.getState().identity(screen), screen, node);
  const litKey = hover === null ? null : standsFor(hover.screen, hover.node);
  const glowing = useMemo(() => {
    const at = new Map<string, string>();
    for (const [key, tint] of glow) {
      const screen = key.slice(0, key.indexOf("\u0000"));
      const identity = layers.getState().identity(screen);
      const node = identity?.nodeOf.get(Number(key.slice(screen.length + 1))) ?? null;
      const shown = rowFor(index, identity, screen, node);
      if (shown !== null) at.set(shown, tint);
    }
    return at;
  }, [glow, index, layers]);

  // What the others here hold, by the row that stands for it: their face stands there.
  const people = use(RoomPeopleContext);
  const heldKeys = useMemo(() => {
    const held = new Map<string, RoomPerson>();
    for (const person of people) {
      const sel = person.here.sel;
      if (!sel) continue;
      const identity = layers.getState().identity(sel.s);
      for (const node of sel.n) {
        const shown = rowFor(index, identity, sel.s, node);
        if (shown !== null) held.set(shown, person);
      }
    }
    return held;
  }, [index, layers, people]);

  // ── Presses ────────────────────────────────────────────────────────────────────────────────
  const anchor = useRef<string | null>(null);
  const select = (row: LayerRow, keys: { readonly shift: boolean; readonly meta: boolean }) => {
    const state = session.getState();
    const now = state.selection;
    if (row.node === null) {
      const already = now.kind === "screens" ? now.screens : [];
      const from = keys.shift && anchor.current !== null ? index.get(anchor.current) : undefined;
      const to = index.get(row.key);
      const picked =
        from !== undefined && to !== undefined
          ? // A range: every screen between the two.
            rows
              .slice(Math.min(from, to), Math.max(from, to) + 1)
              .flatMap((each) => (each.node === null ? [each.screen] : []))
          : keys.meta
            ? already.includes(row.screen)
              ? already.filter((screen) => screen !== row.screen)
              : [...already, row.screen]
            : [row.screen];
      state.select(picked.length > 0 ? { kind: "screens", screens: picked } : { kind: "none" });
      state.seeChosen();
      // A pick made in the list leaves the list in use where one card stands, under a finger too
      // (a tap on a row gives it no focus to say where the pick came from).
      state.setCardFront("left");
      if (!keys.shift) anchor.current = row.key;
      return;
    }
    // ⇧ or ⌘ on another page's layer chooses it with what is chosen there (a range stays on one page).
    if ((keys.shift || keys.meta) && now.kind === "nodes" && now.screen !== row.screen) {
      state.select(toggledAcrossPages(now, row.screen, row.node));
      state.setCardFront("left");
      return;
    }
    const already = now.kind === "nodes" && now.screen === row.screen ? now.nodes : [];
    let nodes: ReadonlyArray<NodeId> = [row.node];
    const from = keys.shift && anchor.current !== null ? index.get(anchor.current) : undefined;
    const to = index.get(row.key);
    if (from !== undefined && to !== undefined) {
      // A range: every element row between the two, in this screen, as deep as its ends stand:
      // what an unfolded row holds between them is no part of it (c1 new 3).
      const depth = Math.min(rows[from]!.depth, rows[to]!.depth);
      nodes = rows
        .slice(Math.min(from, to), Math.max(from, to) + 1)
        .flatMap((each) =>
          each.screen === row.screen && each.node !== null && each.depth <= depth
            ? [each.node]
            : [],
        );
    } else if (keys.meta) {
      nodes = already.includes(row.node)
        ? already.filter((node) => node !== row.node)
        : withAlso(state.tree(row.screen)!, already, row.node);
    }
    if (!keys.shift) anchor.current = row.key;
    // What is chosen on other pages stays chosen while ⇧ or ⌘ adds here.
    const also = (keys.shift || keys.meta) && now.kind === "nodes" ? now.also : undefined;
    state.select(
      nodes.length > 0
        ? { kind: "nodes", screen: row.screen, nodes, ...(also ? { also } : {}) }
        : { kind: "none" },
    );
    state.seeChosen();
    state.setCardFront("left");
  };

  const acts: RowActs = useMemo(
    () => ({
      toggle: (row, all, also = false) => {
        const state = layers.getState();
        const identity = state.identity(row.screen);
        // A screen opens alone, the others closing: one page is read at a time, unless asked.
        const alone = row.node === null && !row.open && !also;
        if (alone) state.openOnly(row.screen);
        if (all && identity !== null) {
          const inside = keysInside(identity, row.screen, row.node, {
            everything: state.everything,
            kept: new Set(),
          });
          state.setOpen(inside, !row.open);
        } else if (!alone) state.setOpen([row.key], !row.open);
      },
      rename: (row, name, next) => {
        const state = layers.getState();
        const trimmed = name?.trim() ?? null;
        if (trimmed !== null && trimmed !== row.written) {
          if (row.node === null) {
            if (trimmed !== "")
              session.getState().edit(row.screen, { kind: "head", title: trimmed });
          } else {
            session.getState().edit(row.screen, {
              kind: "attribute",
              nodes: [row.node],
              name: "data-name",
              value: trimmed === "" ? null : trimmed,
            });
          }
        }
        const back = state.renameBack;
        state.setRenaming(
          next ? (nextRowKey(scroller.current, row.key) ?? null) : null,
          next ? back : null,
        );
        // Done: the keys go back where the name was asked for (⌘R on the canvas), else to the list.
        if (!next) (back?.isConnected ? back : scroller.current)?.focus({ preventScroll: true });
      },
      setAttribute: (row, name, on) => {
        if (row.node === null) return;
        session.getState().edit(row.screen, {
          kind: "attribute",
          nodes: [row.node],
          name,
          value: on ? "" : null,
        });
      },
    }),
    [layers, session],
  );

  const drag = useLayerDrag({ layers, rows, scroller, everything });
  // The ghost of what is in hand stands in the layers' float, over the canvas too.
  const [float, setFloat] = useState<Element | null>(null);
  useEffect(() => setFloat(scroller.current?.closest("[data-layers]") ?? null), []);

  // Which instances differ from their component: asked for the rows in view, once per text.
  const changedOf = useMemo(() => {
    // Read when the first instance is asked about: a list with none in view reads no component.
    let parts: Map<string, DesignPart> | null = null;
    const partOf = (file: string) => {
      if (parts === null) {
        parts = new Map();
        for (const each of files.values()) {
          if (designFileKind(each.file) === "part") {
            parts.set(each.file, readPart(each.file, each.text));
          }
        }
      }
      return parts.get(file);
    };
    const theme = files.get(THEME_FILE)?.text ?? null;
    const known = new Map<string, boolean>();
    return (row: LayerRow): boolean => {
      if (row.kind !== "component" || row.node === null) return false;
      let changed = known.get(row.key);
      if (changed === undefined) {
        const node = layers.getState().identity(row.screen)?.tree.nodes.get(row.node);
        const name = node === undefined ? null : partNameOf(node.tag);
        const part = name === null ? undefined : partOf(partFileOf(name));
        changed =
          node !== undefined &&
          part !== undefined &&
          instanceChanges(node, part, theme).some((change) => change.kind === "look");
        known.set(row.key, changed);
      }
      return changed;
    };
  }, [files, layers]);

  const rowOf = (target: EventTarget | null): LayerRow | null => {
    const key = (target as Element | null)?.closest?.("[data-row]")?.getAttribute("data-row");
    const at = key === null || key === undefined ? undefined : index.get(key);
    return at === undefined ? null : rows[at]!;
  };

  /** A plain press on one of several selected rows waits for the release: a drag takes them all. */
  const held = useRef<LayerRow | null>(null);
  // The row a finger landed on, until it lifts or the list scrolls under it; held still long
  // enough (`ROW_HOLD_MS`) it carries the row, and the list no longer scrolls under it.
  const fingerOn = useRef<{
    row: LayerRow;
    x: number;
    y: number;
    timer: ReturnType<typeof setTimeout>;
    /** Held still on longer, the row's menu opens (`MENU_HOLD_MS`), as on the canvas. */
    menu: ReturnType<typeof setTimeout>;
    carries: boolean;
  } | null>(null);
  const letFingerGo = () => {
    const finger = fingerOn.current;
    if (finger) {
      clearTimeout(finger.timer);
      clearTimeout(finger.menu);
    }
    fingerOn.current = null;
    return finger;
  };
  /** The menu a held finger opened itself: the system's own sign after it is the same menu. */
  const menuHeld = useRef(false);
  const openMenu = (row: LayerRow, list: HTMLElement, x: number, y: number) => {
    const stage = list.closest<HTMLElement>("[role=application]");
    if (!stage) return;
    if (!selectedKeys.has(row.key)) select(row, { shift: false, meta: false });
    const rect = stage.getBoundingClientRect();
    session.getState().setMenu({ kind: "context", at: { x: x - rect.left, y: y - rect.top } });
  };
  // While a finger carries a row the list stands still: a move it makes is the row's, never a
  // scroll. Only a listener that is not passive can say so.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const still = (event: TouchEvent) => {
      if (fingerOn.current?.carries && event.cancelable) event.preventDefault();
    };
    // The lift of a finger whose hold opened the menu brings no press of the mouse's after it,
    // which would close that menu at once.
    const lifted = (event: TouchEvent) => {
      if (menuHeld.current && event.cancelable) event.preventDefault();
    };
    element.addEventListener("touchmove", still, { passive: false });
    element.addEventListener("touchend", lifted, { passive: false });
    return () => {
      element.removeEventListener("touchmove", still);
      element.removeEventListener("touchend", lifted);
    };
  }, []);

  // ── Keys ───────────────────────────────────────────────────────────────────────────────────
  const moveTo = (to: number, shift: boolean, step = 1) => {
    let at = Math.max(0, Math.min(rows.length - 1, to));
    // Among what was found the keys go from layer to layer, past the screens that only hold
    // them; a screen found by its own name is one of what was found.
    const passed = (each: LayerRow | undefined) =>
      flat && each !== undefined && each.node === null && each.found !== true;
    while (passed(rows[at]) && rows[at + step] !== undefined) at += step;
    const row = rows[at];
    if (!row || passed(row)) return;
    select(row, { shift, meta: false });
    revealed.current = row.key;
  };
  const cursor = () => {
    const key =
      selection.kind === "nodes"
        ? layers.getState().keyOf(selection.screen, selection.nodes.at(-1) ?? null)
        : selection.kind === "screens" && selection.screens[0] !== undefined
          ? rowKey(selection.screens.at(-1)!, null)
          : null;
    const at = key === null ? undefined : index.get(key);
    if (at !== undefined) lastAt.current = at;
    return at;
  };
  /** Where the keys last stood: they go on from there when what was selected is gone (deleted). */
  const lastAt = useRef<number | null>(null);
  const onKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const meta = event.metaKey || event.ctrlKey;
    const at = cursor();
    const row = at === undefined ? undefined : rows[at];
    const handled = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    // The list's own keys are one table, which the shortcuts sheet shows (`LAYERS_KEYS`).
    const does = layersKeyOf(event);
    if (does === "down" || does === "up") {
      handled();
      const step = does === "down" ? 1 : -1;
      // With nothing selected the keys start at the first layer found, or at the list's end.
      const first = flat ? rows.findIndex((each) => each.node !== null || each.found === true) : 0;
      const start =
        lastAt.current === null || flat ? null : Math.min(lastAt.current, rows.length - 1);
      moveTo(
        at !== undefined ? at + step : (start ?? (step > 0 ? first : rows.length - 1)),
        event.shiftKey,
        step,
      );
      return;
    }
    // Home and End: the first and the last row (while finding: the first and last found).
    if (!meta && (event.key === "Home" || event.key === "End")) {
      handled();
      if (event.key === "Home") moveTo(0, event.shiftKey);
      else moveTo(rows.length - 1, event.shiftKey, -1);
      return;
    }
    if (row && at !== undefined && (does === "open" || does === "open-all")) {
      handled();
      if (row.hasChildren && !row.open) acts.toggle(row, does === "open-all");
      else if (row.hasChildren) moveTo(at + 1, false);
      return;
    }
    if (row && at !== undefined && (does === "close" || does === "close-all")) {
      handled();
      if (row.hasChildren && row.open) acts.toggle(row, does === "close-all");
      else {
        const above = rows.findLastIndex((each, i) => i < at && each.depth < row.depth);
        if (above >= 0) moveTo(above, false);
      }
      return;
    }
    if (does === "to-canvas") {
      // The row stays selected and the canvas has the keys: arrows move it, ↵ goes into it.
      handled();
      focusCanvas(session);
      return;
    }
    if (!meta && event.key === "Enter" && event.shiftKey) {
      handled();
      goOut(session);
      return;
    }
    if (row && does === "menu") {
      handled();
      const stage = event.currentTarget.closest<HTMLElement>("[role=application]");
      const drawn = event.currentTarget.querySelector(`[data-row="${CSS.escape(row.key)}"]`);
      if (!stage || !drawn) return;
      const at = drawn.getBoundingClientRect();
      const rect = stage.getBoundingClientRect();
      session.getState().setMenu({
        kind: "context",
        at: { x: at.left - rect.left + 40, y: at.bottom - rect.top },
      });
      return;
    }
    if (event.key === "Escape" && flat) {
      handled();
      layers.getState().clearFilter();
      return;
    }
    // Every other key is the canvas's own (its tools, undo, delete, hide, lock, rename, ⌘P);
    // Escape, its own done, leads out of the list to the canvas.
    forwardKey(event);
    if (event.key === "Escape") focusCanvas(session);
  };

  // ── Drawing ────────────────────────────────────────────────────────────────────────────────
  const from = Math.max(0, rowAt(rows, scrollTop - OVERSCAN));
  const to = Math.min(rows.length, rowAt(rows, scrollTop + WINDOW_STEP + height + OVERSCAN) + 1);
  const sections = useMemo(() => openSections(rows), [rows]);
  const shared = (row: LayerRow) => ({
    acts,
    arriving: changed.arrived.has(row.key),
    changed: changedOf(row),
    dragged: drag.dragged?.has(row.key) ?? false,
    glow: glowing.get(row.key) ?? null,
    heldBy: heldKeys.get(row.key) ?? null,
    lit: litKey === row.key && drag.drop === null,
    mayEdit,
    renaming: renaming === row.key,
    row,
    selected: selectedKeys.has(row.key),
    taking: drag.drop?.into === row.key,
  });

  return (
    <div
      aria-label="Layers"
      aria-multiselectable
      className="group/tree relative min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none data-[none-chosen]:focus-visible:inset-ring-2 data-[none-chosen]:focus-visible:inset-ring-ring/50"
      data-none-chosen={selectedKeys.size === 0 ? "" : undefined}
      onContextMenu={(event) => {
        // A held finger's menu: the row it rested on is not carried.
        if (letFingerGo()?.carries) drag.cancel();
        const row = rowOf(event.target);
        if (!row) return;
        event.preventDefault();
        if (menuHeld.current) {
          menuHeld.current = false;
          return;
        }
        openMenu(row, event.currentTarget, event.clientX, event.clientY);
      }}
      onDoubleClick={(event) => {
        const row = rowOf(event.target);
        if (!row || (event.target as Element).closest("button,input")) return;
        if ((event.target as Element).closest("[data-row-name]")) {
          if (!mayEdit) return;
          if (insideUse(row.node)) session.getState().say(NAMED_BY_COMPONENT);
          else layers.getState().setRenaming(row.key, null);
          return;
        }
        // Its mark or its picture: the canvas goes to it.
        const state = session.getState();
        const box = row.node === null ? screenBox(state, row.screen) : null;
        if (box) state.fit([box]);
        else state.fitSelection();
      }}
      onKeyDown={onKey}
      onKeyUp={forwardKey}
      onPointerDown={(event) => {
        menuHeld.current = false;
        if (event.button !== 0 || (event.target as Element).closest("button,input")) return;
        const row = rowOf(event.target);
        if (!row) return;
        event.currentTarget.focus({ preventScroll: true });
        // A finger that lands may be about to scroll the list: it takes the row where it lifts
        // without having moved; held still a moment, it carries the row as a drag does.
        if (event.pointerType === "touch") {
          letFingerGo();
          const press = event;
          const list = event.currentTarget;
          const finger = {
            row,
            x: event.clientX,
            y: event.clientY,
            carries: false,
            timer: setTimeout(() => {
              if (fingerOn.current !== finger || !mayEdit || flat) return;
              finger.carries = true;
              if (!selectedKeys.has(row.key)) select(row, { shift: false, meta: false });
              drag.begin(press, row);
            }, ROW_HOLD_MS),
            // A phone that sends no menu sign for a hold (an iPhone) gets the menu all the same.
            menu: setTimeout(() => {
              if (fingerOn.current !== finger) return;
              if (letFingerGo()?.carries) drag.cancel();
              menuHeld.current = true;
              openMenu(row, list, finger.x, finger.y);
            }, MENU_HOLD_MS),
          };
          fingerOn.current = finger;
          return;
        }
        const keys = { shift: event.shiftKey, meta: event.metaKey || event.ctrlKey };
        const several = selectedKeys.size > 1 && selectedKeys.has(row.key);
        if (several && !keys.shift && !keys.meta) held.current = row;
        else select(row, keys);
        if (mayEdit && !flat) drag.begin(event, row);
      }}
      onPointerLeave={() => session.getState().setHover(null)}
      onPointerCancel={() => {
        if (letFingerGo()?.carries) drag.cancel();
      }}
      onPointerMove={(event) => {
        if (event.pointerType === "touch") {
          const finger = fingerOn.current;
          const moved =
            finger !== null &&
            Math.hypot(event.clientX - finger.x, event.clientY - finger.y) >= FINGER_SLOP;
          // A finger that moved carries its row or scrolls the list: no menu of a hold.
          if (finger && moved) clearTimeout(finger.menu);
          if (finger?.carries) drag.move(event);
          // Moved before the hold was long enough: the finger scrolls the list.
          else if (finger && moved) clearTimeout(finger.timer);
          return;
        }
        if (drag.move(event)) return;
        const row = rowOf(event.target);
        const now = session.getState().hover;
        if (!row) {
          if (now !== null) session.getState().setHover(null);
        } else if (now?.screen !== row.screen || now.node !== row.node) {
          session.getState().setHover({ screen: row.screen, node: row.node, box: null });
        }
      }}
      onPointerUp={(event) => {
        const finger = letFingerGo();
        if (finger?.carries) {
          drag.end(event);
          return;
        }
        if (finger) {
          const moved = Math.hypot(event.clientX - finger.x, event.clientY - finger.y);
          if (moved < FINGER_SLOP) select(finger.row, { shift: false, meta: false });
          return;
        }
        const dragged = drag.end(event);
        const row = held.current;
        held.current = null;
        if (!dragged && row) select(row, { shift: false, meta: false });
      }}
      onScroll={(event) =>
        setScrollTop(Math.floor(event.currentTarget.scrollTop / WINDOW_STEP) * WINDOW_STEP)
      }
      ref={scroller}
      role="tree"
      tabIndex={0}
    >
      {/* A design still read, or whose pages are not placed yet (a reload), lists nothing: it is
          no empty one. */}
      {rows.length === 0 && (flat || (screens.length === 0 && read)) ? (
        <div className="p-3">
          {flat ? (
            <EmptyState
              action={
                <Button
                  onClick={() => layers.getState().clearFilter()}
                  size="xs"
                  variant="secondary"
                >
                  Show all layers
                </Button>
              }
              size="list"
              title="Nothing found"
            >
              No layer of this design matches.
            </EmptyState>
          ) : (
            <EmptyState size="list" title="No pages yet">
              A screen shows here once it is drawn.
            </EmptyState>
          )}
        </div>
      ) : null}
      {drag.inHand !== null && float !== null
        ? createPortal(
            <div
              aria-hidden
              className="group/ghost pointer-events-none absolute top-0 left-0 z-30 max-w-56"
              ref={drag.ghost}
            >
              <Toolbar aria-label="In hand" size="stage">
                <span className="flex min-w-0 items-center gap-1.5 px-1.5">
                  <KindMark drawn={drag.inHand.row.drawn} kind={drag.inHand.row.kind} />
                  <span className="min-w-0 truncate text-caption">{drag.inHand.row.label}</span>
                  {drag.inHand.count > 1 ? (
                    <Text variant="meta">+{drag.inHand.count - 1}</Text>
                  ) : null}
                  <CopyPlusIcon
                    aria-hidden
                    className="hidden size-3.5 shrink-0 text-info group-data-copy/ghost:block"
                  />
                </span>
              </Toolbar>
            </div>,
            float,
          )
        : null}
      <div className="relative" style={{ height: rows.length === 0 ? 0 : total + 8 }}>
        {rows.slice(from, to).map((row) =>
          row.node !== null ? (
            <ElementRow key={row.key} {...shared(row)} />
          ) : row.open ? null : (
            <div className="absolute inset-x-0" key={row.key} style={{ top: row.top }}>
              <ScreenRow {...shared(row)} pinned={false} />
            </div>
          ),
        )}
        {sections
          .filter(
            (section) =>
              section.top < scrollTop + WINDOW_STEP + height + OVERSCAN &&
              section.top + section.height > scrollTop - OVERSCAN,
          )
          .map((section) => (
            // An open screen's row stays in sight while its elements scroll under it.
            <div
              className="pointer-events-none absolute inset-x-0"
              key={section.row.key}
              style={{ top: section.top, height: section.height }}
            >
              <div className="pointer-events-auto sticky top-0 z-10">
                <ScreenRow {...shared(section.row)} pinned />
              </div>
            </div>
          ))}
        {changed.gone.map((row) => (
          <div
            aria-hidden
            className="pointer-events-none animate-arrival-fade-out motion-reduce:hidden"
            key={`gone ${row.key}`}
          >
            <ElementRow
              {...shared(row)}
              arriving={false}
              lit={false}
              renaming={false}
              selected={false}
            />
          </div>
        ))}
        {drag.screenDrop ? (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-2 z-20 h-0.5 -translate-y-px bg-info"
            style={{ top: drag.screenDrop.top }}
          />
        ) : null}
        {drag.drop?.line ? (
          <span
            aria-hidden
            className="pointer-events-none absolute right-2 z-20 h-0.5 -translate-y-px bg-info before:absolute before:top-1/2 before:-left-1.5 before:size-1.5 before:-translate-y-1/2 before:rounded-full before:border before:border-info before:bg-popover"
            style={{
              top: drag.drop.line.top,
              left: ROW_START + drag.drop.line.depth * INDENT + CHEVRON + 6,
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

// ── Helpers ────────────────────────────────────────────────────────────────────────────────────

/** Each open screen's stretch of the list: its own row and everything under it. */
function openSections(rows: ReadonlyArray<LayerRow>) {
  const sections: Array<{ row: LayerRow; top: number; height: number }> = [];
  for (let at = 0; at < rows.length; at += 1) {
    const row = rows[at]!;
    if (row.node !== null || !row.open) continue;
    let end = at + 1;
    while (end < rows.length && rows[end]!.node !== null) end += 1;
    const last = rows[end - 1]!;
    sections.push({ row, top: row.top, height: last.top + last.height - row.top });
  }
  return sections;
}

/** How much of the list's top an element's pinned screen row covers. */
function pinnedHeight(rows: ReadonlyArray<LayerRow>, at: number): number {
  if (rows[at]!.node === null) return 0;
  const own = rows.findLast((row, index) => index < at && row.node === null);
  return own?.height ?? 0;
}

/** The screen nearest the middle of the view: the one a person is on. */
function nearestScreen(state: ReturnType<ReturnType<typeof useDesignSessionStore>["getState"]>) {
  const { view, viewport } = state;
  const middle = {
    x: (viewport.width / 2 - view.x) / view.zoom,
    y: (viewport.height / 2 - view.y) / view.zoom,
  };
  let best: string | undefined;
  let nearest = Infinity;
  for (const screen of state.screens) {
    const box = screenBox(state, screen);
    if (!box) continue;
    const dx = Math.max(box.x - middle.x, 0, middle.x - (box.x + box.width));
    const dy = Math.max(box.y - middle.y, 0, middle.y - (box.y + box.height));
    const distance = Math.hypot(dx, dy);
    if (distance < nearest) {
      nearest = distance;
      best = screen;
    }
  }
  return best;
}

/** The row drawn after another, for Tab while renaming. */
function nextRowKey(scroller: HTMLElement | null, key: string): string | undefined {
  const all = [...(scroller?.querySelectorAll<HTMLElement>("[data-row]") ?? [])]
    .toSorted((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
    .map((element) => element.dataset.row);
  return all[all.indexOf(key) + 1];
}

/**
 * A key the list does not use goes to the canvas it belongs to, which has the one table of keys:
 * the stage acts on it as if it had the keyboard itself.
 */
function forwardKey(event: React.KeyboardEvent<HTMLElement>) {
  const stage = event.currentTarget.closest<HTMLElement>("[role=application]");
  if (!stage || event.target !== event.currentTarget) return;
  event.stopPropagation();
  const copy = new KeyboardEvent(event.type, {
    key: event.key,
    code: event.code,
    metaKey: event.metaKey,
    ctrlKey: event.ctrlKey,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    repeat: event.repeat,
    bubbles: true,
    cancelable: true,
  });
  stage.dispatchEvent(copy);
  if (copy.defaultPrevented) event.preventDefault();
}

/** What a hand writes glows on its row for a moment, in the hand's tint. */
function useWriteGlow(layers: LayersStore) {
  const session = useDesignSessionStore();
  useEffect(() => {
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const stop = session.subscribe((state, before) => {
      if (state.files === before.files) return;
      for (const [screen, file] of state.files) {
        const was = before.files.get(screen)?.text ?? null;
        if (file.text === was) continue;
        // Whoever the session says wrote it; the person's own edit glows for nobody.
        const writer = state.writerOf(screen);
        const hand = writer === null ? undefined : state.hands.find((each) => each.id === writer);
        if (hand === undefined || state.ownTexts.get(screen) === file.text) continue;
        const tree = state.tree(screen);
        const node = tree === null ? null : writtenIn(was, file.text, tree);
        if (node === null) continue;
        const key = layers.getState().keyOf(screen, node);
        layers.getState().setGlow(key, readMateFace(hand.face)?.tint ?? "sky");
        clearTimeout(timers.get(key));
        timers.set(
          key,
          setTimeout(() => {
            timers.delete(key);
            layers.getState().setGlow(key, null);
          }, GLOW_MS),
        );
      }
    });
    return () => {
      stop();
      for (const [key, timer] of timers) {
        clearTimeout(timer);
        layers.getState().setGlow(key, null);
      }
    };
  }, [layers, session]);
}
