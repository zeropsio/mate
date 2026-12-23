/**
 * What the canvas draws over its screens, in the stage's own pixels so lines stay one pixel at any
 * zoom: each screen's name and edge, the hovered and selected elements with
 * their handles and size, the insertion line, snapping guides, distances, the marquee and the shape
 * being drawn. It follows the view through three CSS variables the stage sets each frame
 * (`--vx`, `--vy`, `--vz`), so a pan re-renders nothing.
 */
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { Text } from "~/components/ui/text";
import { desktopOf, LINE_GAP, versionSets } from "@t3tools/shared/design/format";
import { countWords } from "@t3tools/shared/listWords";
import { GalleryHorizontalEndIcon, SmartphoneIcon, TabletIcon } from "lucide-react";
import type { Box, NodeId, Point } from "@t3tools/shared/design/model";
import { Dot } from "~/components/ui/dot";

import {
  SCREENS_GLIDE_MS,
  useDesignSession,
  useDesignSessionStore,
  useScreenBox,
  type CanvasGuide,
} from "../designSession";
import { ownVersionName } from "../versions/versions.logic";
import { DrawnLines } from "./DrawnLines";
import { useOverlaySlot } from "./OnCanvas";
import { PressLines } from "./PressLines";
import {
  worldBox,
  worldPoint,
  boxBetween,
  distances,
  pathData,
  RESIZE_HANDLES,
  unionOf,
  type ResizeHandle,
} from "./geometry";

const GLIDE = `transform ${String(SCREENS_GLIDE_MS)}ms ease-out`;

const offset = (box: Box, by: { x: number; y: number }): Box => ({
  ...box,
  x: box.x + by.x,
  y: box.y + by.y,
});

const HANDLE_CURSOR: Readonly<Record<ResizeHandle, string>> = {
  n: "cursor-ns-resize",
  s: "cursor-ns-resize",
  e: "cursor-ew-resize",
  w: "cursor-ew-resize",
  ne: "cursor-nesw-resize",
  sw: "cursor-nesw-resize",
  nw: "cursor-nwse-resize",
  se: "cursor-nwse-resize",
};

const HANDLE_AT: Readonly<Record<ResizeHandle, readonly [number, number]>> = {
  nw: [0, 0],
  n: [0.5, 0],
  ne: [1, 0],
  e: [1, 0.5],
  se: [1, 1],
  s: [0.5, 1],
  sw: [0, 1],
  w: [0, 0.5],
};

/** A screen's name, as it stands over the screen at any zoom (`h-6`). */
const NAME_HEIGHT = 24;

export const CanvasOverlay = memo(function CanvasOverlay() {
  const slot = useOverlaySlot();
  const store = useDesignSessionStore();
  const root = useRef<HTMLDivElement>(null);
  // Below the zoom where the room between two lines of screens no longer holds a name, only the
  // selected and the hovered screens wear theirs: no name ever stands over another screen.
  useEffect(() => {
    const mark = (zoom: number) => {
      const hidden = LINE_GAP * zoom < NAME_HEIGHT + 2;
      if (root.current) root.current.dataset.names = hidden ? "hidden" : "shown";
    };
    mark(store.getState().view.zoom);
    return store.subscribe((state, previous) => {
      if (state.view.zoom !== previous.view.zoom) mark(state.view.zoom);
    });
  }, [store]);
  return (
    <div
      className="group/overlay pointer-events-none absolute inset-0 overflow-hidden contain-strict"
      data-canvas-overlay
      ref={root}
    >
      <ScreenTitles />
      <HoverMark />
      <SelectionMark />
      <PixelGrid />
      <DragMarks />
      <PenMarks />
      <MarkerLine />
      <PressLines />
      {/* Other parts' marks and handles (`OnCanvas`): a gradient's stops, a picture's crop. */}
      <div className="contents" ref={slot} />
    </div>
  );
});

// ── Screen names and hands ─────────────────────────────────────────────────────────────────────

function ScreenTitles() {
  const screens = useDesignSession((s) => s.screens);
  // A screen's versions stand as one set: the screen says how many it has, each version wears the
  // set's sign and its own name alone.
  const sets = useMemo(() => {
    const of = new Map<string, { readonly base: string; readonly versions: number }>();
    for (const set of versionSets(screens)) {
      for (const member of set.members) {
        of.set(member, { base: set.base, versions: set.members.length - 1 });
      }
    }
    return of;
  }, [screens]);
  return (
    <>
      {screens.map((screen) => (
        <ScreenTitle
          key={screen}
          screen={screen}
          versionOf={sets.get(screen)?.base === screen ? null : (sets.get(screen)?.base ?? null)}
          versions={sets.get(screen)?.base === screen ? (sets.get(screen)?.versions ?? 0) : 0}
        />
      ))}
      <LineNames />
    </>
  );
}

/** How many screens a line's name names before it counts the rest. */
const LINE_NAMED = 3;

/**
 * Below the zoom where screens' names hide, each line of screens that starts at the design's left
 * edge is named once, in the free ground left of that edge: its screens' names, the first few
 * and how many more. Lines stand taller than a name at any zoom it shows at, so nothing overlaps.
 */
function LineNames() {
  // Read again only when the screens, their places or their names change: a pan renders nothing.
  const screens = useDesignSession((s) => s.screens);
  const places = useDesignSession((s) => s.places);
  const heights = useDesignSession((s) => s.heights);
  const files = useDesignSession((s) => s.files);
  const nameOf = useDesignSession((s) => s.screenName);
  const lines = useMemo(() => {
    const boxes = screens.flatMap((screen) => {
      const box = places.get(screen);
      return box ? [{ screen, box: { ...box, height: heights.get(screen) ?? box.height } }] : [];
    });
    if (boxes.length === 0) return [];
    const left = Math.min(...boxes.map(({ box }) => box.x));
    const byTop = new Map<number, Array<{ screen: string; x: number }>>();
    for (const { screen, box } of boxes) {
      const top = Math.round(box.y);
      byTop.set(top, [...(byTop.get(top) ?? []), { screen, x: box.x }]);
    }
    return [...byTop]
      .filter(([, members]) => members.some((member) => Math.abs(member.x - left) < 1))
      .map(([top, members]) => {
        const names = members.toSorted((a, b) => a.x - b.x).map(({ screen }) => nameOf(screen));
        const more = names.length - LINE_NAMED;
        return {
          key: `${String(top)}`,
          left,
          top,
          words: `${names.slice(0, LINE_NAMED).join(" · ")}${more > 0 ? ` · ${String(more)} more` : ""}`,
        };
      });
    // The files name the screens.
  }, [screens, places, heights, files, nameOf]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="hidden group-data-[names=hidden]/overlay:contents">
      {lines.map(({ key, left, top, words }) => (
        <div
          className="absolute top-0 left-0 flex w-56 -translate-x-full justify-end pe-3 text-caption font-medium text-muted-foreground"
          key={key}
          style={worldPoint(left, top)}
        >
          <span className="truncate">{words}</span>
        </div>
      ))}
    </div>
  );
}

const ScreenTitle = memo(function ScreenTitle({
  screen,
  versionOf,
  versions,
}: {
  readonly screen: string;
  /** The screen this one is a version of; null for a screen of its own. */
  readonly versionOf: string | null;
  /** How many versions stand beside it. */
  readonly versions: number;
}) {
  const place = useDesignSession((s) => s.places.get(screen));
  // A version is called by what is its own: "Home · Centred story" under Home is Centred story.
  const title = useDesignSession((s) =>
    versionOf === null
      ? s.screenName(screen)
      : ownVersionName(s.screenName(screen), s.screenName(versionOf)),
  );
  const selected = useDesignSession(
    (s) => s.selection.kind === "screens" && s.selection.screens.includes(screen),
  );
  const marked = useDesignSession(
    (s) =>
      s.hover?.screen === screen || (s.selection.kind === "nodes" && s.selection.screen === screen),
  );
  const by = useDesignSession((s) =>
    s.drag?.kind === "screens" && s.drag.screens.includes(screen) ? s.drag.by : null,
  );
  const height = useDesignSession((s) => s.heights.get(screen));
  // A screen's phone or tablet page stands beside it and wears that sign: one name per pair. Its
  // own name shows while it is in hand.
  const pair = useDesignSession((s) =>
    desktopOf(screen, s.files) === null
      ? null
      : /-tablet\.html?$/iu.test(screen)
        ? "tablet"
        : "phone",
  );
  const Sign = pair === "tablet" ? TabletIcon : SmartphoneIcon;
  // A tidy glides the screens; their edge and name go with them.
  const glide = useDesignSession((s) => (s.gliding ? GLIDE : undefined));
  if (!place) return null;
  const at = by ? offset(place, by) : place;
  return (
    <>
      {/* The screen's edge, one stage pixel at any zoom: a pale screen still ends somewhere. */}
      <div
        className="absolute top-0 left-0 ring-1 ring-foreground/10"
        style={{ ...worldBox({ ...at, height: height ?? at.height }), transition: glide }}
      />
      <div
        className={`absolute top-0 left-0 flex h-6 items-end pb-1 ${selected || marked ? "" : "group-data-[names=hidden]/overlay:invisible"}`}
        style={{
          ...worldPoint(at.x, at.y),
          width: `calc(${at.width}px * var(--vz))`,
          translate: "0 -100%",
          transition: glide,
        }}
      >
        {/* A name the canvas's hands read (select, drag): no control of its own. */}
        <span
          className={`group/name pointer-events-auto flex min-w-0 cursor-default items-center gap-1 font-medium text-caption transition-colors duration-150 ${selected ? "text-info" : "text-muted-foreground hover:text-foreground"}`}
          data-screen-title={screen}
        >
          {pair !== null ? (
            <Sign
              aria-label={pair === "tablet" ? "Tablet page" : "Phone page"}
              className="size-3 shrink-0"
            />
          ) : versionOf !== null ? (
            <GalleryHorizontalEndIcon aria-label="A version" className="size-3 shrink-0" />
          ) : null}
          <span
            className={`min-w-0 truncate ${pair === null || selected || marked ? "" : "hidden group-hover/name:inline"}`}
          >
            {title}
          </span>
        </span>
        {versions > 0 ? (
          // It gives way before the name does.
          <Text className="ms-2 min-w-0 shrink-[99]" truncate variant="note">
            {countWords(versions, "version")}
          </Text>
        ) : null}
      </div>
    </>
  );
});

// ── Hover ──────────────────────────────────────────────────────────────────────────────────────

function HoverMark() {
  const hover = useDesignSession((s) => s.hover);
  const place = useScreenBox(hover?.screen ?? null);
  const selectedHere = useDesignSession((s) =>
    s.hover?.node && s.selection.kind === "nodes" && s.selection.screen === s.hover.screen
      ? s.selection.nodes.includes(s.hover.node)
      : false,
  );
  const dragging = useDesignSession((s) => s.drag !== null);
  // As the frame measures it now (a font arriving late, words changing), once it has.
  const measured = useDesignSession((s) =>
    s.hover?.node ? s.boxes.get(s.hover.screen)?.[s.hover.node] : undefined,
  );
  const selectionBox = useSelectionBox();
  const [alt, setAlt] = useState(false);
  useEffect(() => {
    const on = (event: KeyboardEvent) => setAlt(event.altKey);
    window.addEventListener("keydown", on);
    window.addEventListener("keyup", on);
    return () => {
      window.removeEventListener("keydown", on);
      window.removeEventListener("keyup", on);
    };
  }, []);
  if (!hover || !place || dragging || selectedHere) return null;
  const seen = measured ?? hover.box;
  const box = seen ? offset(seen, place) : place;
  return (
    <>
      <div className="absolute top-0 left-0 ring-1 ring-info" style={worldBox(box)} />
      {alt && selectionBox && hover.node ? <Guides guides={distances(selectionBox, box)} /> : null}
    </>
  );
}

// ── Selection ──────────────────────────────────────────────────────────────────────────────────

/** The world boxes of what is selected, as the frames last measured them. */
function useSelectionBoxes(): ReadonlyArray<Box> {
  const selection = useDesignSession((s) => s.selection);
  const place = useScreenBox(selection.kind === "nodes" ? selection.screen : null);
  const boxes = useDesignSession((s) =>
    s.selection.kind === "nodes" ? s.boxes.get(s.selection.screen) : undefined,
  );
  const screens = useDesignSession((s) => s.places);
  const heights = useDesignSession((s) => s.heights);
  if (selection.kind === "nodes") {
    if (!place || !boxes) return [];
    return selection.nodes.flatMap((node: NodeId) => {
      const box = boxes[node];
      return box ? [offset(box, place)] : [];
    });
  }
  if (selection.kind === "screens") {
    return selection.screens.flatMap((screen) => {
      const at = screens.get(screen);
      return at ? [{ ...at, height: heights.get(screen) ?? at.height }] : [];
    });
  }
  return [];
}

function useSelectionBox(): Box | null {
  return unionOf(useSelectionBoxes());
}

function SelectionMark() {
  const boxes = useSelectionBoxes();
  const kind = useDesignSession((s) => s.selection.kind);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const drag = useDesignSession((s) => s.drag);
  const editing = useDesignSession((s) => s.editingText !== null);
  // The outline goes with the screens in hand only when it is theirs: the layers open a gap by
  // moving screens that are not the selected one.
  const dragsSelection = useDesignSession((s) => {
    const moved = s.drag?.kind === "screens" ? s.drag.screens : null;
    return (
      moved !== null &&
      s.selection.kind === "screens" &&
      s.selection.screens.some((screen) => moved.includes(screen))
    );
  });
  const screensBy = drag?.kind === "screens" && dragsSelection ? drag.by : null;
  const union = unionOf(boxes);
  if (!union || editing) return null;
  const shown = screensBy ? offset(union, screensBy) : union;
  if (drag?.kind === "move" || drag?.kind === "resize" || drag?.kind === "pen") {
    return null;
  }
  return (
    <>
      {boxes.length > 1
        ? boxes.map((box, index) => (
            <div
              className="absolute top-0 left-0 ring-1 ring-info/60"
              key={index}
              style={worldBox(screensBy ? offset(box, screensBy) : box)}
            />
          ))
        : null}
      {/* An element wears one pixel and its handles; a screen, which has none, two. */}
      <div
        className={`absolute top-0 left-0 ring-info ${kind === "nodes" ? "ring-1" : "ring-2"}`}
        style={worldBox(shown)}
      />
      {kind === "nodes" && mayEdit ? <Handles box={shown} /> : null}
      {kind === "screens" && boxes.length === 1 && mayEdit && !screensBy ? (
        <HeightHandle box={shown} />
      ) : null}
    </>
  );
}

/**
 * An edge's resize strip lies just outside its edge: what is inside the selection, small as it may
 * be seen, is pressed through to what lies under it (a headline at the edge of its section at 13 %).
 */
const EDGE_OUTSIDE: Readonly<Record<string, string>> = {
  n: "-translate-x-1/2 -translate-y-full",
  s: "-translate-x-1/2",
  w: "-translate-x-full -translate-y-1/2",
  e: "-translate-y-1/2",
};

/**
 * A selected screen's foot pulls its height: a strip just under its bottom edge, its whole width,
 * drawing nothing but the cursor.
 */
function HeightHandle({ box }: { readonly box: Box }) {
  return (
    <div
      className="pointer-events-auto absolute top-0 left-0 h-2 cursor-ns-resize"
      data-screen-height=""
      style={{
        ...worldPoint(box.x, box.y + box.height),
        width: `calc(${box.width}px * var(--vz))`,
      }}
    />
  );
}

/** Below this many pixels on its shorter side, as seen, a selection's corners stand outside it. */
const SMALL_SELECTION = 64;
const CORNER_OUTSIDE: Readonly<Record<string, string>> = {
  nw: "-translate-x-full -translate-y-full",
  ne: "-translate-y-full",
  sw: "-translate-x-full",
  se: "",
};

/**
 * Four corner handles drawn; the edges resize along their whole length and draw nothing, so the
 * selection stays a line and four points.
 */
function Handles({ box }: { readonly box: Box }) {
  // Seen small, the corners stand just outside it too, as the edges do: inside is the element's.
  const small = useDesignSession(
    (s) => Math.min(box.width, box.height) * s.view.zoom < SMALL_SELECTION,
  );
  return (
    <>
      {RESIZE_HANDLES.map((handle) => {
        const [fx, fy] = HANDLE_AT[handle];
        const at = worldPoint(box.x + box.width * fx, box.y + box.height * fy);
        if (handle.length === 2) {
          return (
            <div
              className={`pointer-events-auto absolute top-0 left-0 size-2 ${small ? CORNER_OUTSIDE[handle] : "-translate-x-1/2 -translate-y-1/2"} border border-info bg-stage-foreground shadow-xs ${HANDLE_CURSOR[handle]}`}
              data-handle={handle}
              key={handle}
              style={at}
            />
          );
        }
        const along = handle === "n" || handle === "s";
        return (
          <div
            className={`pointer-events-auto absolute top-0 left-0 ${EDGE_OUTSIDE[handle]} ${HANDLE_CURSOR[handle]}`}
            data-handle={handle}
            key={handle}
            style={{
              ...at,
              // Clear of the corners' own handles.
              width: along ? `max(0px, calc(${box.width}px * var(--vz) - 12px))` : 8,
              height: along ? 8 : `max(0px, calc(${box.height}px * var(--vz) - 12px))`,
            }}
          />
        );
      })}
    </>
  );
}

/** A short line under a box, in the selection's colour. */
function BoxLabel({ box, children }: { readonly box: Box; readonly children: ReactNode }) {
  return (
    <div
      className="absolute top-0 left-0 -translate-x-1/2 pt-2"
      style={worldPoint(box.x + box.width / 2, box.y + box.height)}
    >
      <span className="block rounded-mark bg-info px-1.5 py-px text-2xs font-medium whitespace-nowrap text-stage-foreground tabular-nums">
        {children}
      </span>
    </div>
  );
}

/**
 * A box's size while a hand changes it, beside the pointer: `at` is where the pointer holds the
 * box (the corner or edge in hand, the far corner of what is being drawn), and the figure stands
 * a little right of and under it, as a pointer's own note does, never over the box's edge.
 */
function SizeLabel({ box, at }: { readonly box: Box; readonly at: Point }) {
  return (
    <div className="absolute top-0 left-0" style={worldPoint(at.x, at.y)}>
      <span className="block translate-x-3.5 translate-y-4.5 rounded-mark bg-info px-1.5 py-px text-2xs font-medium whitespace-nowrap text-stage-foreground tabular-nums">
        {Math.round(box.width)} × {Math.round(box.height)}
      </span>
    </div>
  );
}

/** Where a resize handle stands on its box. */
const handlePoint = (box: Box, handle: ResizeHandle): Point => ({
  x: box.x + box.width * HANDLE_AT[handle][0],
  y: box.y + box.height * HANDLE_AT[handle][1],
});

// ── Drags ──────────────────────────────────────────────────────────────────────────────────────

function DragMarks() {
  const drag = useDesignSession((s) => s.drag);
  const place = useScreenBox(
    drag && (drag.kind === "move" || drag.kind === "resize") ? drag.screen : null,
  );
  const boxes = useDesignSession((s) =>
    s.drag && (s.drag.kind === "move" || s.drag.kind === "resize")
      ? s.boxes.get(s.drag.screen)
      : undefined,
  );
  // A drop may land in another screen: its line and outline stand in that screen's place.
  const dropPlace = useScreenBox(
    drag?.kind === "move" && drag.drop
      ? drag.drop.screen
      : drag?.kind === "draw" && drag.gap
        ? drag.gap.screen
        : null,
  );
  if (!drag) return null;
  switch (drag.kind) {
    case "move": {
      if (!place) return null;
      const moved = drag.nodes.flatMap((node) => {
        const box = boxes?.[node];
        return box ? [offset(box, place)] : [];
      });
      return (
        <>
          {moved.map((box, index) => (
            <div
              className="absolute top-0 left-0 ring-1 ring-info"
              key={index}
              style={worldBox(box)}
            />
          ))}
          {drag.drop?.outline && dropPlace ? (
            <div
              className="absolute top-0 left-0 ring-2 ring-info"
              style={worldBox(offset(drag.drop.outline, dropPlace))}
            />
          ) : null}
          {drag.drop?.line && dropPlace ? (
            <div
              className="absolute top-0 left-0 rounded-full bg-info"
              style={worldBox(offset(drag.drop.line, dropPlace))}
            />
          ) : null}
          {drag.drop?.replaces !== undefined && drag.drop.outline && dropPlace ? (
            <BoxLabel box={offset(drag.drop.outline, dropPlace)}>Replace this picture</BoxLabel>
          ) : null}
          <Guides
            guides={drag.guides.map((g) => ({
              ...g,
              from: { x: g.from.x + place.x, y: g.from.y + place.y },
              to: { x: g.to.x + place.x, y: g.to.y + place.y },
            }))}
          />
        </>
      );
    }
    case "resize":
      if (!place) return null;
      return (
        <>
          <div
            className="absolute top-0 left-0 ring-2 ring-info"
            style={worldBox(offset(drag.box, place))}
          />
          <SizeLabel at={handlePoint(offset(drag.box, place), drag.handle)} box={drag.box} />
          <Guides
            guides={drag.guides.map((g) => ({
              ...g,
              from: { x: g.from.x + place.x, y: g.from.y + place.y },
              to: { x: g.to.x + place.x, y: g.to.y + place.y },
            }))}
          />
        </>
      );
    case "marquee":
      return (
        <div
          className="absolute top-0 left-0 border border-info bg-info/8"
          style={worldBox(boxBetween(drag.from, drag.to))}
        />
      );
    case "draw": {
      const box = boxBetween(drag.from, drag.to);
      return (
        <>
          <div
            className={`absolute top-0 left-0 border border-info bg-info/8 ${drag.tool === "ellipse" ? "rounded-full" : ""}`}
            style={worldBox(box)}
          />
          <SizeLabel at={drag.to} box={box} />
          {drag.gap?.outline && dropPlace ? (
            <div
              className="absolute top-0 left-0 ring-2 ring-info"
              style={worldBox(offset(drag.gap.outline, dropPlace))}
            />
          ) : null}
          {drag.gap?.line && dropPlace ? (
            <div
              className="absolute top-0 left-0 rounded-full bg-info"
              style={worldBox(offset(drag.gap.line, dropPlace))}
            />
          ) : null}
        </>
      );
    }
    default:
      return null;
  }
}

function Guides({ guides }: { readonly guides: ReadonlyArray<CanvasGuide> }) {
  return (
    <>
      {guides.map((guide, index) => {
        const vertical = guide.from.x === guide.to.x;
        const box = vertical
          ? {
              x: guide.from.x,
              y: Math.min(guide.from.y, guide.to.y),
              width: 0,
              height: Math.abs(guide.to.y - guide.from.y),
            }
          : {
              x: Math.min(guide.from.x, guide.to.x),
              y: guide.from.y,
              width: Math.abs(guide.to.x - guide.from.x),
              height: 0,
            };
        return (
          <div className="absolute top-0 left-0" key={index} style={worldBox(box)}>
            <div
              className={`absolute bg-annotation ${vertical ? "inset-y-0 left-0 w-px" : "inset-x-0 top-0 h-px"}`}
            />
            {guide.label ? (
              <span
                className={`absolute rounded-mark bg-annotation px-1 text-2xs font-medium text-stage-foreground tabular-nums ${vertical ? "top-1/2 left-1 -translate-y-1/2" : "top-1 left-1/2 -translate-x-1/2"}`}
              >
                {guide.label}
              </span>
            ) : null}
          </div>
        );
      })}
    </>
  );
}

// ── Pixels ─────────────────────────────────────────────────────────────────────────────────────

/** From this zoom on, each pixel's edges show, as in Figma. */
const PIXEL_GRID_ZOOM = 8;

/**
 * The pixel grid when close: a hairline at every whole pixel of the world, following the view
 * through its variables, so a pan or zoom renders nothing.
 */
function PixelGrid() {
  const shown = useDesignSession((s) => s.view.zoom >= PIXEL_GRID_ZOOM);
  if (!shown) return null;
  const line = "color-mix(in oklab, var(--color-foreground) 8%, transparent)";
  return (
    <div
      aria-hidden
      className="absolute inset-0"
      style={{
        backgroundImage: `linear-gradient(to right, ${line} 1px, transparent 1px), linear-gradient(to bottom, ${line} 1px, transparent 1px)`,
        backgroundSize: "calc(var(--vz) * 1px) calc(var(--vz) * 1px)",
        backgroundPosition: "calc(var(--vx) * 1px) calc(var(--vy) * 1px)",
      }}
    />
  );
}

// ── The Marker ─────────────────────────────────────────────────────────────────────────────────

/** The line under the Marker, drawn as its note will show it. */
function MarkerLine() {
  const drag = useDesignSession((s) => (s.drag?.kind === "marker" ? s.drag : null));
  if (drag === null) return null;
  return <DrawnLines at={{ x: 0, y: 0 }} lines={[drag.points.flatMap(({ x, y }) => [x, y])]} />;
}

// ── The pen ────────────────────────────────────────────────────────────────────────────────────

/**
 * A path being drawn or edited: its line in the selection's ink over the screen, each point a
 * square, each handle a dot on its stalk, and the next segment to the pointer while drawing.
 */
function PenMarks() {
  const drag = useDesignSession((s) => (s.drag?.kind === "pen" ? s.drag : null));
  const place = useScreenBox(drag?.screen ?? null);
  if (!drag || !place) return null;
  const tail = drag.points.at(-1);
  const preview =
    drag.hover && tail && !drag.closed && drag.editing === null
      ? [...drag.points, { x: drag.hover.x, y: drag.hover.y, in: null, out: null }]
      : drag.points;
  const d = pathData(preview, drag.closed, { x: 0, y: 0 });
  return (
    <>
      <svg aria-hidden className="absolute inset-0 size-full overflow-visible">
        <g
          style={{
            transform: `translate(calc(var(--vx) * 1px + ${place.x}px * var(--vz)), calc(var(--vy) * 1px + ${place.y}px * var(--vz))) scale(var(--vz))`,
          }}
        >
          <path
            className="fill-none stroke-info"
            d={d}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
          {drag.points.flatMap((point, index) =>
            (["in", "out"] as const).flatMap((part) => {
              const handle = point[part];
              return handle
                ? [
                    <line
                      className="stroke-info/60"
                      key={`${index}-${part}`}
                      strokeWidth={1}
                      vectorEffect="non-scaling-stroke"
                      x1={point.x}
                      x2={handle.x}
                      y1={point.y}
                      y2={handle.y}
                    />,
                  ]
                : [];
            }),
          )}
        </g>
      </svg>
      {drag.points.map((point, index) => (
        <PenPointMark first={index === 0} key={`p${index}`} point={point} place={place} />
      ))}
      {drag.points.flatMap((point, index) =>
        (["in", "out"] as const).flatMap((part) => {
          const handle = point[part];
          return handle
            ? [<PenHandleMark key={`h${index}${part}`} place={place} point={handle} />]
            : [];
        }),
      )}
    </>
  );
}

function PenPointMark({
  point,
  place,
  first,
}: {
  readonly point: Point;
  readonly place: Box;
  readonly first: boolean;
}) {
  return (
    <div
      className={`absolute top-0 left-0 size-2 -translate-x-1/2 -translate-y-1/2 border border-info ${first ? "bg-info" : "bg-background"}`}
      style={worldPoint(place.x + point.x, place.y + point.y)}
    />
  );
}

function PenHandleMark({ point, place }: { readonly point: Point; readonly place: Box }) {
  return (
    <div
      className="absolute top-0 left-0 flex -translate-x-1/2 -translate-y-1/2 text-info"
      style={worldPoint(place.x + point.x, place.y + point.y)}
    >
      <Dot size="sm" tone="current" />
    </div>
  );
}
