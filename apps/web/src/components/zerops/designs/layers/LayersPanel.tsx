/**
 * The layers: every screen and, opened, its elements as a tree, drawn only where the list is in
 * view so a long screen costs nothing. It follows the selection both ways, renames an element
 * (its `data-name`), hides it (`hidden`), locks it on the canvas (`data-locked`), finds one by its
 * name and moves one by dragging its row.
 */
import {
  ChevronRightIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  LockOpenIcon,
  SearchIcon,
} from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";

import type { NodeId, ScreenTree } from "@t3tools/shared/design/model";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import { KindMark, layerKindOf, type LayerKind } from "./KindMark";

const ROW = 28;
const INDENT = 12;
const OVERSCAN = 8;

interface LayerRow {
  readonly key: string;
  readonly screen: string;
  /** null: the screen itself. */
  readonly node: NodeId | null;
  readonly depth: number;
  readonly label: string;
  readonly kind: LayerKind;
  readonly open: boolean;
  readonly hasChildren: boolean;
  readonly hidden: boolean;
  readonly locked: boolean;
}

const keyOf = (screen: string, node: NodeId | null) => `${screen}\u0000${node ?? ""}`;

function rowsOf(
  screens: ReadonlyArray<string>,
  trees: ReadonlyMap<string, ScreenTree>,
  open: ReadonlySet<string>,
  find: string,
): LayerRow[] {
  const rows: LayerRow[] = [];
  const needle = find.trim().toLowerCase();
  for (const screen of screens) {
    const tree = trees.get(screen);
    if (!tree) continue;
    const screenOpen = open.has(keyOf(screen, null)) || needle !== "";
    const top = tree.nodes.get(tree.body)?.children ?? [];
    const before = rows.length;
    rows.push({
      key: keyOf(screen, null),
      screen,
      node: null,
      depth: 0,
      label: tree.head.title,
      kind: "screen",
      open: screenOpen,
      hasChildren: top.length > 0,
      hidden: false,
      locked: false,
    });
    if (!screenOpen) continue;
    const visit = (node: NodeId, depth: number) => {
      const found = tree.nodes.get(node);
      if (!found) return;
      const key = keyOf(screen, node);
      const isOpen = open.has(key);
      const matches = needle === "" || found.label.toLowerCase().includes(needle);
      if (matches) {
        rows.push({
          key,
          screen,
          node,
          depth: needle === "" ? depth : 1,
          label: found.label,
          kind: layerKindOf(found),
          open: isOpen,
          hasChildren: found.children.length > 0,
          hidden: found.attributes.has("hidden"),
          locked: found.attributes.has("data-locked"),
        });
      }
      if (isOpen || needle !== "") for (const child of found.children) visit(child, depth + 1);
    };
    for (const node of top) visit(node, 1);
    // Searching, a screen with no match leaves the list.
    if (needle !== "" && rows.length === before + 1) rows.pop();
  }
  return rows;
}

export const LayersPanel = memo(function LayersPanel() {
  const store = useDesignSessionStore();
  const screens = useDesignSession((s) => s.screens);
  const files = useDesignSession((s) => s.files);
  const selection = useDesignSession((s) => s.selection);
  const select = useDesignSession((s) => s.select);
  const setHover = useDesignSession((s) => s.setHover);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [find, setFind] = useState("");
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(600);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ key: string; where: "before" | "after" | "in" } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const findField = useRef<HTMLInputElement>(null);

  const trees = useMemo(() => {
    const map = new Map<string, ScreenTree>();
    for (const screen of screens) {
      const tree = store.getState().tree(screen);
      if (tree) map.set(screen, tree);
    }
    return map;
    // Read again whenever the files change.
  }, [screens, files, store]); // eslint-disable-line react-hooks/exhaustive-deps

  // The selection opens its ancestors, so it is always in the list.
  useEffect(() => {
    if (selection.kind !== "nodes") return;
    const tree = trees.get(selection.screen);
    if (!tree) return;
    const needed: string[] = [keyOf(selection.screen, null)];
    for (const node of selection.nodes) {
      for (
        let at = tree.nodes.get(node)?.parent ?? null;
        at && at !== tree.body;
        at = tree.nodes.get(at)?.parent ?? null
      ) {
        needed.push(keyOf(selection.screen, at));
      }
    }
    setOpen((current) =>
      needed.every((k) => current.has(k)) ? current : new Set([...current, ...needed]),
    );
  }, [selection, trees]);

  const rows = useMemo(() => rowsOf(screens, trees, open, find), [screens, trees, open, find]);

  // ...and scrolls to it when it is out of view.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const key =
      selection.kind === "nodes"
        ? keyOf(selection.screen, selection.nodes[0]!)
        : selection.kind === "screens"
          ? keyOf(selection.screens[0]!, null)
          : null;
    const index = key ? rows.findIndex((row) => row.key === key) : -1;
    if (index === -1) return;
    const top = index * ROW;
    if (top < element.scrollTop || top + ROW > element.scrollTop + element.clientHeight) {
      element.scrollTop = Math.max(0, top - element.clientHeight / 3);
    }
  }, [selection, rows]);

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setHeight(entry?.contentRect.height ?? 600));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // ⌘F opens the layers with the finder focused.
  useEffect(() => {
    findField.current?.focus();
  }, []);

  const isSelected = (row: LayerRow) =>
    row.node === null
      ? selection.kind === "screens" && selection.screens.includes(row.screen)
      : selection.kind === "nodes" &&
        selection.screen === row.screen &&
        selection.nodes.includes(row.node);

  const press = (row: LayerRow, shift: boolean) => {
    if (row.node === null) {
      const already = selection.kind === "screens" ? selection.screens : [];
      select({
        kind: "screens",
        screens: shift ? [...new Set([...already, row.screen])] : [row.screen],
      });
      return;
    }
    const already =
      selection.kind === "nodes" && selection.screen === row.screen ? selection.nodes : [];
    const nodes = shift
      ? already.includes(row.node)
        ? already.filter((n) => n !== row.node)
        : [...already, row.node]
      : [row.node];
    select(nodes.length > 0 ? { kind: "nodes", screen: row.screen, nodes } : { kind: "none" });
  };

  const toggle = (row: LayerRow) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(row.key)) next.delete(row.key);
      else next.add(row.key);
      return next;
    });

  const attribute = (row: LayerRow, name: string, value: string | null) => {
    if (row.node)
      store.getState().edit(row.screen, { kind: "attribute", nodes: [row.node], name, value });
  };

  // ── Dragging a row ───────────────────────────────────────────────────────────────────────
  const dragging = useRef<LayerRow | null>(null);
  const placeOf = (clientY: number) => {
    const element = scroller.current;
    if (!element) return null;
    const y = clientY - element.getBoundingClientRect().top + element.scrollTop;
    const row = rows[Math.floor(y / ROW)];
    if (!row || row.node === null) return null;
    const within = (y % ROW) / ROW;
    const where: "before" | "after" | "in" =
      within < 0.3 ? "before" : within > 0.7 ? "after" : "in";
    return { row, where };
  };
  const finishDrag = () => {
    const moved = dragging.current;
    dragging.current = null;
    const target = drop ? rows.find((row) => row.key === drop.key) : undefined;
    setDrop(null);
    if (!moved?.node || !target?.node || target.screen !== moved.screen || !drop) return;
    const tree = trees.get(moved.screen);
    if (!tree) return;
    if (drop.where === "in") {
      const into = tree.nodes.get(target.node);
      store.getState().edit(moved.screen, {
        kind: "move",
        nodes: [moved.node],
        parent: target.node,
        index: into?.children.length ?? 0,
      });
      return;
    }
    const parent = tree.nodes.get(target.node)?.parent;
    if (!parent) return;
    const index =
      (tree.nodes.get(parent)?.children.indexOf(target.node) ?? 0) +
      (drop.where === "after" ? 1 : 0);
    if (
      !store.getState().edit(moved.screen, { kind: "move", nodes: [moved.node], parent, index })
    ) {
      store.getState().say("That layer cannot go there.");
    }
  };

  const first = Math.max(0, Math.floor(scrollTop / ROW) - OVERSCAN);
  const last = Math.min(rows.length, Math.ceil((scrollTop + height) / ROW) + OVERSCAN);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-rule px-3">
        <SearchIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <Input
          aria-label="Find a layer"
          onChange={(event) => setFind(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setFind("");
              (event.target as HTMLInputElement).blur();
            }
          }}
          placeholder="Find a layer"
          ref={findField}
          size="sm"
          type="search"
          unstyled
          value={find}
        />
      </div>
      <div
        className="relative min-h-0 flex-1 overflow-y-auto"
        onPointerLeave={() => setHover(null)}
        onPointerMove={(event) => {
          if (!dragging.current) return;
          const place = placeOf(event.clientY);
          setDrop(place ? { key: place.row.key, where: place.where } : null);
        }}
        onPointerUp={finishDrag}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        ref={scroller}
        role="tree"
      >
        <div className="relative my-1" style={{ height: rows.length * ROW }}>
          {rows.slice(first, last).map((row, offset) => {
            const index = first + offset;
            const selected = isSelected(row);
            const dropHere = drop?.key === row.key ? drop.where : null;
            return (
              <div
                aria-level={row.depth + 1}
                aria-selected={selected}
                className={`group absolute inset-x-0 flex items-center gap-1 pe-1.5 text-caption ${selected ? "bg-item-picked text-foreground" : "text-foreground hover:bg-item-hover"} ${row.hidden ? "opacity-50" : ""} ${dropHere === "in" ? "ring-1 ring-info ring-inset" : ""}`}
                key={row.key}
                onDoubleClick={() => row.node && mayEdit && setRenaming(row.key)}
                onPointerDown={(event) => {
                  if ((event.target as Element).closest("button,input")) return;
                  press(row, event.shiftKey);
                  if (row.node && mayEdit) dragging.current = row;
                  (
                    event.currentTarget.parentElement?.parentElement as HTMLElement | null
                  )?.setPointerCapture(event.pointerId);
                }}
                onPointerEnter={() => setHover({ screen: row.screen, node: row.node, box: null })}
                role="treeitem"
                style={{
                  top: index * ROW,
                  height: ROW,
                  paddingInlineStart: 6 + row.depth * INDENT,
                }}
              >
                {dropHere === "before" || dropHere === "after" ? (
                  <span
                    className={`pointer-events-none absolute inset-x-2 h-0.5 rounded-full bg-info ${dropHere === "before" ? "top-0" : "bottom-0"}`}
                  />
                ) : null}
                {row.hasChildren ? (
                  <Button
                    aria-label={row.open ? "Close" : "Open"}
                    onClick={() => toggle(row)}
                    size="icon-2xs"
                    variant="ghost-muted"
                  >
                    <ChevronRightIcon aria-hidden className={row.open ? "rotate-90" : ""} />
                  </Button>
                ) : (
                  <span className="size-5 shrink-0" />
                )}
                <KindMark kind={row.kind} />
                {renaming === row.key ? (
                  <Input
                    aria-label="Layer name"
                    autoFocus
                    defaultValue={row.label}
                    onBlur={(event) => {
                      setRenaming(null);
                      const name = event.target.value.trim();
                      if (name !== row.label)
                        attribute(row, "data-name", name === "" ? null : name);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") (event.target as HTMLInputElement).blur();
                      if (event.key === "Escape") setRenaming(null);
                    }}
                    size="sm"
                  />
                ) : (
                  <span
                    className={`min-w-0 flex-1 truncate ps-1 ${row.node === null ? "font-semibold" : ""}`}
                  >
                    {row.label}
                  </span>
                )}
                {row.node && mayEdit ? (
                  <span
                    className={`shrink-0 ${row.hidden || row.locked ? "flex" : "hidden group-hover:flex pointer-coarse:flex"}`}
                  >
                    <Button
                      aria-label={row.locked ? "Unlock" : "Lock"}
                      onClick={() => attribute(row, "data-locked", row.locked ? null : "")}
                      size="icon-2xs"
                      variant="ghost-muted"
                    >
                      {row.locked ? <LockIcon aria-hidden /> : <LockOpenIcon aria-hidden />}
                    </Button>
                    <Button
                      aria-label={row.hidden ? "Show" : "Hide"}
                      onClick={() => attribute(row, "hidden", row.hidden ? null : "")}
                      size="icon-2xs"
                      variant="ghost-muted"
                    >
                      {row.hidden ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
                    </Button>
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});
