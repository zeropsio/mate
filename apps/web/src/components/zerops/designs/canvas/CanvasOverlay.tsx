/**
 * What the canvas draws over its screens, in the stage's own pixels so lines stay one pixel at any
 * zoom: each screen's name and edge, the hovered and selected elements with
 * their handles and size, the insertion line, snapping guides, distances, the marquee and the shape
 * being drawn. It follows the view through three CSS variables the stage sets each frame
 * (`--vx`, `--vy`, `--vz`), so a pan re-renders nothing.
 */
import { looseThingOf } from "@t3tools/shared/design/loose";
import { memo, use, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";

import { Input } from "~/components/ui/input";
import { Text } from "~/components/ui/text";
import {
  desktopOf,
  deviceOfPage,
  LINE_GAP,
  ownVersionName,
  THEME_FILE,
  versionSets,
} from "@t3tools/shared/design/format";
import { sessionPages } from "../sessionPages";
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
  type DesignSession,
  heldPageBox,
} from "../designSession";
import type { SeenBox } from "../frame/protocol";
import { HandedFrames } from "../frame/ScreenFrame";
import { drawScreen } from "../io/exportFrame";
import { usePageStands } from "../stage/stageStands";
import { renameLayer } from "../layers/layersState";
import { DrawnLines } from "./DrawnLines";
import { useOverlaySlot } from "./OnCanvas";
import { PressLines } from "./PressLines";
import { spaceAmong } from "./spaceAmong";
import {
  worldBox,
  worldPoint,
  boxBetween,
  distances,
  gapsBetween,
  BOX_CORNERS,
  cornerHandleAt,
  CORNERS_SHOWN_FROM,
  pathData,
  RESIZE_HANDLES,
  roundable,
  showsCorners,
  unionOf,
  type Corner,
  type ResizeHandle,
} from "./geometry";

const GLIDE = `transform ${String(SCREENS_GLIDE_MS)}ms ease-out`;

const offset = <B extends Box>(box: B, by: { x: number; y: number }): B => ({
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

/** A screen's name line with the air under it: the least room between two lines of screens it needs. */
const NAME_LINE = 20;

export const CanvasOverlay = memo(function CanvasOverlay() {
  const slot = useOverlaySlot();
  const store = useDesignSessionStore();
  const root = useRef<HTMLDivElement>(null);
  // Every screen wears its own name over it, cut to its width, down to the zoom where the room
  // between two lines of screens no longer holds the name's line. Below that there are no names:
  // the screen under the pointer and the one in hand wear theirs, and no name ever stands over
  // another screen.
  useEffect(() => {
    const mark = (zoom: number) => {
      const hidden = LINE_GAP * zoom < NAME_LINE;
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
      <AlsoChosen />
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

/**
 * Whether a screen's name stands in the DOM: it is in view (its name's line too), and names are
 * readable at this zoom or this screen is in hand. A design of a thousand pages keeps only the
 * names it shows. A thing lying loose is named by no line over it, as only frames are in Figma:
 * the thing itself is what is pressed.
 */
function titleStands(state: DesignSession, screen: string): boolean {
  const place = state.places.get(screen);
  if (!place) return false;
  const tree = state.tree(screen);
  if (tree && looseThingOf(tree, state.files.get(THEME_FILE)?.text ?? null) !== null) return false;
  // Its name being typed stands, wherever the view goes, until it is done.
  if (state.naming === screen) return true;
  const { view, viewport } = state;
  const marked =
    state.hover?.screen === screen ||
    (state.selection.kind === "nodes" && state.selection.screen === screen) ||
    (state.selection.kind === "screens" && state.selection.screens.includes(screen)) ||
    (state.drag?.kind === "screens" && state.drag.screens.includes(screen)) ||
    state.pulled.has(screen);
  if (!marked && LINE_GAP * view.zoom < NAME_LINE) return false;
  const { x, y } = heldPageBox(state, screen, place);
  const left = view.x + x * view.zoom;
  const top = view.y + y * view.zoom - NAME_LINE;
  const height = (state.heights.get(screen) ?? place.height) * view.zoom + NAME_LINE;
  return (
    left < viewport.width &&
    left + place.width * view.zoom > 0 &&
    top < viewport.height &&
    top + height > 0
  );
}

function ScreenTitles() {
  const screens = useDesignSession(
    useShallow((s) => s.screens.filter((screen) => titleStands(s, screen))),
  );
  const all = useDesignSession((s) => s.screens);
  // A screen's versions stand as one set: the screen says how many it has, each version wears the
  // set's sign and its own name alone.
  const sets = useMemo(() => {
    const of = new Map<string, { readonly base: string; readonly versions: number }>();
    for (const set of versionSets(all)) {
      for (const member of set.members) {
        of.set(member, { base: set.base, versions: set.members.length - 1 });
      }
    }
    return of;
  }, [all]);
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
    </>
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
  const visitor = use(HandedFrames) !== null;
  const place = useDesignSession((s) => s.places.get(screen));
  // A version is called by what is its own: "Home · Centred story" under Home is Centred story.
  // A phone or tablet page by its pair's name: its sign says the rest.
  const title = useDesignSession((s) => {
    const desktop = desktopOf(screen, sessionPages(s));
    return desktop !== null
      ? s.screenName(desktop)
      : versionOf === null
        ? s.screenName(screen)
        : ownVersionName(s.screenName(screen), s.screenName(versionOf));
  });
  const selected = useDesignSession(
    (s) => s.selection.kind === "screens" && s.selection.screens.includes(screen),
  );
  const marked = useDesignSession(
    (s) =>
      s.hover?.screen === screen || (s.selection.kind === "nodes" && s.selection.screen === screen),
  );
  const held = useDesignSession(
    useShallow((s) => {
      const box = s.places.get(screen);
      return box && heldPageBox(s, screen, box);
    }),
  );
  // A screen's phone or tablet page wears that sign before its pair's name, cut to its width, so
  // far out it still says which page it is and never stands over the next page's name.
  const pair = useDesignSession((s) => {
    const device = deviceOfPage(screen, sessionPages(s));
    return device === "desktop" ? null : device;
  });
  const Sign = pair === "tablet" ? TabletIcon : SmartphoneIcon;
  // A tidy glides the screens; their edge and name go with them.
  const glide = useDesignSession((s) => (s.gliding ? GLIDE : undefined));
  const naming = useDesignSession((s) => s.naming === screen && s.mayEdit && !visitor);
  if (!place || !held) return null;
  const at = held;
  const nameLook = `flex min-w-0 items-center gap-1 font-medium text-caption transition-colors duration-150 ${selected ? "text-info" : "text-muted-foreground hover:text-foreground"}`;
  return (
    <>
      <div
        className={`@container absolute top-0 left-0 flex h-6 items-end pb-1 ${selected || marked ? "" : "group-data-[names=hidden]/overlay:invisible"}`}
        style={{
          ...worldPoint(at.x, at.y),
          width: `calc(${at.width}px * var(--vz))`,
          translate: "0 -100%",
          transition: glide,
        }}
      >
        {naming ? (
          <NameTyped look={nameLook} screen={screen} />
        ) : (
          /* A name the canvas's hands read (select, drag): no control of its own. */
          <span
            className={`group/name pointer-events-auto cursor-default ${nameLook}`}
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
              // A screen too narrow for more than a letter of its name wears none.
              className="min-w-0 truncate @max-[2.5rem]:hidden"
            >
              {title}
            </span>
          </span>
        )}
        {versions > 0 && !visitor ? (
          // It gives way before the name does; a visitor sees pages, not how many were tried.
          <Text className="ms-2 min-w-0 shrink-[99]" truncate variant="note">
            {countWords(versions, "version")}
          </Text>
        ) : null}
      </div>
    </>
  );
});

/**
 * A page's name typed where it stands: the field is the name's own line (its type, its colour),
 * as wide as its words; Enter or a press elsewhere keeps it, Escape leaves it as it was. Written
 * as the list writes a name (`renameLayer`); the keys go back to the canvas.
 */
function NameTyped({ screen, look }: { readonly screen: string; readonly look: string }) {
  const store = useDesignSessionStore();
  const written = useDesignSession((s) => s.tree(screen)?.head.title ?? "");
  const done = (field: HTMLInputElement, name: string | null) => {
    const state = store.getState();
    if (state.naming !== screen) return;
    state.setNaming(null);
    renameLayer(store, { screen, node: null, written }, name);
    field.closest<HTMLElement>('[role="application"]')?.focus({ preventScroll: true });
  };
  return (
    // Its own press, never the canvas's (a press there moves the caret): a part of the chrome.
    // The field's hairline stands outside its words: they stay where the name's stood.
    <span className={`pointer-events-auto -mx-0.5 ${look}`} data-canvas-chrome>
      <Input
        aria-label="Page name"
        autoFocus
        data-name-typed
        defaultValue={written}
        onBlur={(event) => done(event.currentTarget, event.currentTarget.value)}
        onFocus={(event) => event.currentTarget.select()}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") done(event.currentTarget, null);
        }}
        size="inline"
      />
    </span>
  );
}

// ── Hover ──────────────────────────────────────────────────────────────────────────────────────

/**
 * How tall the hovered thing's name stands, with its gap: nearer than this to the page's top edge it
 * would reach the page's own name.
 */
const CHIP_PX = 20;

function HoverMark() {
  // A visitor of a design handed on looks at pages: no outline, no layer's name under the pointer.
  const visitor = use(HandedFrames) !== null;
  const hover = useDesignSession((s) => s.hover);
  const place = useScreenBox(hover?.screen ?? null);
  // Nothing lies on a page before the page stands (the stage's word): no outline over its ground.
  const store = useDesignSessionStore();
  const stands = usePageStands(store, hover?.screen ?? null);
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
  // What a press would take, by the name the layers give it: said at the outline before the press.
  const named = useDesignSession((s) =>
    s.hover?.node ? (s.tree(s.hover.screen)?.nodes.get(s.hover.node)?.label ?? null) : null,
  );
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
  if (visitor || !hover || !place || dragging || selectedHere || (hover.node && !stands))
    return null;
  const seen: SeenBox | null = measured ?? hover.box;
  const box = seen ? offset(seen, place) : place;
  return (
    <>
      <TurnedSpace box={box}>
        {(own) => <div className="absolute top-0 left-0 ring-1 ring-info" style={worldBox(own)} />}
      </TurnedSpace>
      {named === null ? null : (
        // Over the thing; where that is the page's own name (a thing at the page's top, or any thing
        // of a page shown small), just inside it, so the two names never lie on each other.
        <div
          className="absolute top-0 left-0"
          style={{
            ...worldPoint(box.x, box.y),
            translate: `0 clamp(-100% - 2px, (${String(CHIP_PX)}px - ${String(box.y - place.y)}px * var(--vz)) * 1000, 0px)`,
          }}
        >
          <span className="block max-w-48 truncate rounded-mark bg-info px-1.5 py-px text-2xs font-medium text-stage-foreground">
            {named}
          </span>
        </div>
      )}
      {alt && selectionBox && hover.node ? <Guides guides={distances(selectionBox, box)} /> : null}
    </>
  );
}

// ── Selection ──────────────────────────────────────────────────────────────────────────────────

/**
 * What stands inside, drawn in a turned thing's own pixels: its own box turned round its middle,
 * as the page draws it. The view's offset stands at that middle, so `worldBox` and `worldPoint`
 * of the own box (`at`, round 0/0) place marks on its turned sides.
 */
function TurnedSpace({
  box,
  children,
}: {
  readonly box: SeenBox;
  readonly children: (own: Box) => ReactNode;
}) {
  if (!box.turned) return <>{children(box)}</>;
  const { angle, width, height } = box.turned;
  return (
    <div
      className="absolute top-0 left-0"
      style={worldPoint(box.x + box.width / 2, box.y + box.height / 2)}
    >
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{ rotate: `${String(angle)}deg`, ["--vx" as string]: "0", ["--vy" as string]: "0" }}
      >
        {children({ x: -width / 2, y: -height / 2, width, height })}
      </div>
    </div>
  );
}

/** The world boxes of what is selected, as the frames last measured them. */
function useSelectionBoxes(): ReadonlyArray<SeenBox> {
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
  // The outline goes with the screens in hand only when it is theirs (a loose thing's own page
  // included): the layers open a gap by moving screens that are not the selected one.
  const dragsSelection = useDesignSession((s) => {
    const moved = s.drag?.kind === "screens" ? s.drag.screens : null;
    return (
      moved !== null &&
      ((s.selection.kind === "screens" &&
        s.selection.screens.some((screen) => moved.includes(screen))) ||
        (s.selection.kind === "nodes" && moved.includes(s.selection.screen)))
    );
  });
  const screensBy = drag?.kind === "screens" && dragsSelection ? drag.by : null;
  const union: SeenBox | null = boxes.length === 1 ? boxes[0]! : unionOf(boxes);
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
      {/* An element wears one pixel and its handles; a screen, which has none, two. A turned
          element's frame and handles turn with it, on its own sides. */}
      <TurnedSpace box={shown}>
        {(own) => (
          <>
            <div
              className={`absolute top-0 left-0 ring-info ${kind === "nodes" ? "ring-1" : "ring-2"}`}
              style={worldBox(own)}
            />
            {kind === "nodes" && mayEdit ? <Handles box={own} /> : null}
            {kind === "nodes" && mayEdit && boxes.length === 1 ? <RoundAndTurn box={own} /> : null}
          </>
        )}
      </TurnedSpace>
      {kind === "nodes" && mayEdit && boxes.length === 1 && drag === null ? <GapHandles /> : null}
      {kind === "nodes" && mayEdit && boxes.length > 1 && drag === null ? <SpaceHandles /> : null}
      {drag?.kind === "gap" ? <GapLabel at={drag.at} value={drag.value} /> : null}
      {drag?.kind === "corner" ? (
        <PullLabel
          at={drag.at}
          text={
            drag.radius.kind === "token"
              ? drag.radius.name.slice("--radius-".length)
              : drag.radius.kind === "full"
                ? "Full"
                : String(drag.radius.px)
          }
        />
      ) : null}
      {drag?.kind === "turn" ? <PullLabel at={drag.at} text={`${String(drag.angle)}°`} /> : null}
      {kind === "screens" && boxes.length === 1 && mayEdit && !screensBy ? (
        <HeightHandle box={shown} />
      ) : null}
    </>
  );
}

/** What is chosen with the selection on other pages: framed as chosen, without handles. */
function AlsoChosen() {
  const also = useDesignSession((s) =>
    s.selection.kind === "nodes" ? s.selection.also : undefined,
  );
  const boxes = useDesignSession((s) => s.boxes);
  const places = useDesignSession((s) => s.places);
  const pulled = useDesignSession((s) => s.pulled);
  const dragging = useDesignSession((s) => s.drag !== null);
  if (!also || dragging) return null;
  return (
    <>
      {also.flatMap((page) => {
        const stands = places.get(page.screen);
        const by = pulled.get(page.screen);
        const place = stands && by ? { ...stands, x: stands.x + by.x, y: stands.y + by.y } : stands;
        const drawn = boxes.get(page.screen);
        if (!place || !drawn) return [];
        return page.nodes.flatMap((node) => {
          const box = drawn[node];
          return box ? (
            <div
              className="absolute top-0 left-0 ring-1 ring-info"
              key={`${page.screen}\u0000${node}`}
              style={worldBox(offset(box, place))}
            />
          ) : (
            []
          );
        });
      })}
    </>
  );
}

/**
 * An edge's resize strip lies on its line, half in and half out, where a hand aims. Seen small,
 * it lies just outside: what is inside the selection is pressed through to what lies under it (a
 * headline at the edge of its section at 13 %).
 */
const EDGE_OUTSIDE: Readonly<Record<string, string>> = {
  n: "-translate-x-1/2 -translate-y-full",
  s: "-translate-x-1/2",
  w: "-translate-x-full -translate-y-1/2",
  e: "-translate-y-1/2",
};
const EDGE_ON_LINE = "-translate-x-1/2 -translate-y-1/2";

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

/**
 * Below this many pixels on its shorter side, as seen, a selection's corners stand outside it; from
 * it on, its corners' own handles show inside (`showsCorners`): one threshold, so the two never
 * stand within a finger of each other.
 */
const SMALL_SELECTION = CORNERS_SHOWN_FROM;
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
  // Seen small, the corners and the edges stand just outside it: inside is the element's.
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
            className={`pointer-events-auto absolute top-0 left-0 ${small ? EDGE_OUTSIDE[handle] : EDGE_ON_LINE} ${HANDLE_CURSOR[handle]}`}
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

/** A corner's radius or a turn while a hand pulls it, beside the pointer, as a gap's value is. */
function PullLabel({ at, text }: { readonly at: Point; readonly text: string }) {
  return (
    <div className="absolute top-0 left-0" style={worldPoint(at.x, at.y)}>
      <span className="block translate-x-3.5 translate-y-4.5 rounded-mark bg-info px-1.5 py-px text-2xs font-medium whitespace-nowrap text-stage-foreground tabular-nums">
        {text}
      </span>
    </div>
  );
}

/** The turning pointer: two arrows round a point, as drawing tools show it. */
const TURN_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 0 1 14-5.3"/><path d="M18 3v4h-4"/><path d="M20 12a8 8 0 0 1-14 5.3"/><path d="M6 21v-4h4"/></svg>',
)}") 12 12, alias`;
/** How far outside a corner its turning zone stands, and how large it is, on screen. */
const TURN_ZONE = 16;
/** How near its corner a corner's handle stands at the least, on screen. */
const CORNER_INSET = 12;

/**
 * One selected element's corners' handles, inside each corner where rounding it shows and it is
 * large enough on screen, and its turning zones just outside each corner; in its own (turned)
 * space, so they turn with it.
 */
function RoundAndTurn({ box }: { readonly box: Box }) {
  const store = useDesignSessionStore();
  const zoom = useDesignSession((s) => s.view.zoom);
  const screen = useDesignSession((s) =>
    s.selection.kind === "nodes" && s.selection.nodes.length === 1 ? s.selection.screen : null,
  );
  const node = useDesignSession((s) =>
    s.selection.kind === "nodes" && s.selection.nodes.length === 1 ? s.selection.nodes[0]! : null,
  );
  const drag = useDesignSession((s) => s.drag);
  const text = useDesignSession((s) => (screen === null ? null : s.files.get(screen)?.text));
  // Whether it rounds, and each corner's radius as it stands: read again as its page changes.
  const [look, setLook] = useState<{
    readonly of: string;
    readonly rounds: boolean;
    readonly radii: Readonly<Record<Corner, number>>;
  } | null>(null);
  const key = screen === null || node === null ? null : `${screen}\u0000${node}`;
  useEffect(() => {
    if (screen === null || node === null || key === null || !text) return;
    const state = store.getState();
    const tag = state.tree(screen)?.nodes.get(node)?.tag ?? "";
    const port = state.frame(screen);
    if (!port) return;
    let live = true;
    void port.looks([node]).then(([own]) => {
      if (!live || !own) return;
      const px = (property: string) => Number.parseFloat(own.style[property] ?? "0") || 0;
      setLook({
        of: key,
        rounds: roundable(tag, own.style),
        radii: {
          nw: px("border-top-left-radius"),
          ne: px("border-top-right-radius"),
          se: px("border-bottom-right-radius"),
          sw: px("border-bottom-left-radius"),
        },
      });
    });
    return () => {
      live = false;
    };
  }, [store, screen, node, key, text]);
  if (drag !== null && drag.kind !== "corner" && drag.kind !== "turn") return null;
  const zone = TURN_ZONE / zoom;
  const gap = 4 / zoom;
  const out: Readonly<Record<Corner, readonly [number, number]>> = {
    nw: [-1, -1],
    ne: [1, -1],
    se: [1, 1],
    sw: [-1, 1],
  };
  const corners =
    look !== null && look.of === key && look.rounds && showsCorners(box, zoom) ? look : null;
  return (
    <>
      {BOX_CORNERS.map((corner) => {
        const x = corner.includes("w") ? box.x : box.x + box.width;
        const y = corner.includes("n") ? box.y : box.y + box.height;
        const [ox, oy] = out[corner];
        return (
          <div
            className="pointer-events-auto absolute top-0 left-0"
            data-turn={corner}
            key={`turn-${corner}`}
            style={{
              // Clear of the corner's resize handle, half of which stands outside the corner.
              ...worldPoint(
                x + ox * gap + (ox < 0 ? -zone : 0),
                y + oy * gap + (oy < 0 ? -zone : 0),
              ),
              width: TURN_ZONE,
              height: TURN_ZONE,
              cursor: TURN_CURSOR,
            }}
          />
        );
      })}
      {corners === null
        ? null
        : BOX_CORNERS.map((corner) => {
            const pulled =
              drag?.kind === "corner" && (drag.alone ? drag.corner === corner : true)
                ? drag.radius.px
                : corners.radii[corner];
            const at = cornerHandleAt(box, corner, pulled, CORNER_INSET / zoom);
            return (
              <div
                className="pointer-events-auto absolute top-0 left-0 flex -translate-x-1/2 -translate-y-1/2 cursor-default p-1"
                data-corner={corner}
                key={`corner-${corner}`}
                style={worldPoint(at.x, at.y)}
              >
                <Dot hollow tone="info" />
              </div>
            );
          })}
    </>
  );
}

/** A gap's value while a hand pulls it, beside the pointer, as a size is. */
function GapLabel({ at, value }: { readonly at: Point; readonly value: number }) {
  return (
    <div className="absolute top-0 left-0" style={worldPoint(at.x, at.y)}>
      <span className="block translate-x-3.5 translate-y-4.5 rounded-mark bg-info px-1.5 py-px text-2xs font-medium whitespace-nowrap text-stage-foreground tabular-nums">
        {value}
      </span>
    </div>
  );
}

/** A computed gap in pixels; `normal` is none. */
const gapPixels = (value: string | undefined) => {
  const parsed = Number.parseFloat(value ?? "");
  return Number.isFinite(parsed) ? Math.round(parsed) : 0;
};

/**
 * The gaps between the children of the one selected row, column or grid, each pulled to set the
 * layout's gap, as in Figma (1.41): a strip over the gap, seen at least 8 px across, its line in
 * the middle and its room tinted while the pointer is over it. What stands free takes no gap.
 */
function GapHandles() {
  const store = useDesignSessionStore();
  const one = (s: DesignSession) =>
    s.selection.kind === "nodes" && s.selection.nodes.length === 1 ? s.selection : null;
  const screen = useDesignSession((s) => one(s)?.screen ?? null);
  const node = useDesignSession((s) => one(s)?.nodes[0] ?? null);
  const place = useScreenBox(screen);
  // Measured again whenever the screen's file changes or the element's box does.
  const text = useDesignSession((s) => (screen === null ? null : s.files.get(screen)?.text));
  const measured = useDesignSession((s) =>
    screen === null || node === null ? null : s.boxes.get(screen)?.[node],
  );
  const [gaps, setGaps] = useState<{
    readonly of: string;
    readonly spans: ReadonlyArray<{
      readonly axis: "x" | "y";
      readonly box: Box;
      readonly property: string;
      readonly start: number;
    }>;
  } | null>(null);
  const key = screen === null || node === null ? null : `${screen}\u0000${node}`;
  useEffect(() => {
    // Not drawn yet, or its file gone: nothing to measure.
    if (screen === null || node === null || key === null || !measured || !text) return;
    const state = store.getState();
    const children = state.tree(screen)?.nodes.get(node)?.children ?? [];
    const port = state.frame(screen);
    if (!port || children.length < 2) return;
    let live = true;
    void port.looks([node, ...children]).then((looks) => {
      if (!live) return;
      const own = looks.find((look) => look.node === node);
      const display = own?.style.display ?? "";
      const flex = /flex/u.test(display);
      const grid = /grid/u.test(display);
      if (!own || (!flex && !grid)) {
        setGaps({ of: key, spans: [] });
        return;
      }
      const row = !(own.style["flex-direction"] ?? "").startsWith("column");
      const wraps = flex && (own.style["flex-wrap"] ?? "nowrap") !== "nowrap";
      const both = grid || wraps;
      const laid = looks.filter(
        (look) =>
          look.node !== node &&
          !/^(?:absolute|fixed)$/u.test(look.position) &&
          look.box.width > 0 &&
          look.box.height > 0,
      );
      const spans = gapsBetween(
        laid.map((look) => look.box),
        { x: both || row, y: both || !row },
      ).map((span) => ({
        ...span,
        property: both ? (span.axis === "x" ? "column-gap" : "row-gap") : "gap",
        start: gapPixels(own.style[span.axis === "x" ? "column-gap" : "row-gap"]),
      }));
      setGaps({ of: key, spans });
    });
    return () => {
      live = false;
    };
  }, [key, measured, node, screen, store, text]);
  if (!place || gaps === null || gaps.of !== key) return null;
  return <GapSpans place={place} spans={gaps.spans} />;
}

interface GapSpan {
  readonly axis: "x" | "y";
  readonly box: Box;
  /** What a pull writes: a layout's gap property, or `space` between several placed freely. */
  readonly property: string;
  readonly start: number;
}

/** The gaps a hand may pull, each a thin line on hover across its room. */
function GapSpans({
  place,
  spans,
}: {
  readonly place: Point;
  readonly spans: ReadonlyArray<GapSpan>;
}) {
  return (
    <>
      {spans.map(({ axis, box, property, start }) => (
        <div
          className={`group pointer-events-auto absolute top-0 left-0 grid -translate-x-1/2 -translate-y-1/2 place-items-center hover:bg-info/15 ${axis === "x" ? "cursor-ew-resize" : "cursor-ns-resize"}`}
          data-gap={axis}
          data-gap-property={property}
          data-gap-start={start}
          key={`${axis} ${String(box.x)} ${String(box.y)}`}
          style={{
            ...worldPoint(place.x + box.x + box.width / 2, place.y + box.y + box.height / 2),
            width:
              axis === "x"
                ? `max(8px, calc(${box.width}px * var(--vz)))`
                : `calc(${box.width}px * var(--vz))`,
            height:
              axis === "y"
                ? `max(8px, calc(${box.height}px * var(--vz)))`
                : `calc(${box.height}px * var(--vz))`,
          }}
        >
          <span
            className={`rounded-full bg-info opacity-0 group-hover:opacity-100 ${axis === "x" ? "h-4 w-0.5" : "h-0.5 w-4"}`}
          />
        </div>
      ))}
    </>
  );
}

/**
 * Several things placed freely side by side in one parent: the room between each two is pulled
 * as a row's gap is, and spaces them all evenly (`spaceAmong`, 1.17).
 */
function SpaceHandles() {
  const store = useDesignSessionStore();
  const screen = useDesignSession((s) =>
    s.selection.kind === "nodes" ? s.selection.screen : null,
  );
  const nodes = useDesignSession(
    useShallow((s) => (s.selection.kind === "nodes" ? s.selection.nodes : [])),
  );
  const place = useScreenBox(screen);
  const text = useDesignSession((s) => (screen === null ? null : s.files.get(screen)?.text));
  const boxes = useDesignSession(
    useShallow((s) => (screen === null ? [] : nodes.map((node) => s.boxes.get(screen)?.[node]))),
  );
  const key = screen === null ? null : `${screen}\u0000${nodes.join()}`;
  const [spans, setSpans] = useState<{
    readonly of: string;
    readonly spans: ReadonlyArray<GapSpan>;
  } | null>(null);
  useEffect(() => {
    if (screen === null || key === null || !text || boxes.some((box) => box === undefined)) return;
    let live = true;
    void spaceAmong(store.getState(), screen, nodes).then((among) => {
      if (!live) return;
      const spans =
        among === null
          ? []
          : among.items.slice(1).map((item, at) => {
              const before = among.items[at]!.box;
              const box = item.box;
              const across = among.axis === "x" ? "y" : "x";
              const size = among.axis === "x" ? "width" : "height";
              const side = among.axis === "x" ? "height" : "width";
              const end = before[among.axis] + before[size];
              const from = Math.max(before[across], box[across]);
              const to = Math.min(before[across] + before[side], box[across] + box[side]);
              const length = Math.max(0, box[among.axis] - end);
              return {
                axis: among.axis,
                property: "space",
                start: among.gap,
                box:
                  among.axis === "x"
                    ? { x: end, y: Math.min(from, to), width: length, height: Math.abs(to - from) }
                    : { x: Math.min(from, to), y: end, width: Math.abs(to - from), height: length },
              };
            });
      setSpans({ of: key, spans });
    });
    return () => {
      live = false;
    };
  }, [boxes, key, nodes, screen, store, text]);
  if (!place || spans === null || spans.of !== key) return null;
  return <GapSpans place={place} spans={spans.spans} />;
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

/**
 * What a hand drags, drawn over the canvas while any of it is outside its own page, whose frame
 * cuts it off there: it stays seen all the way, over the gap and over the page it goes to. The
 * picture is the element as an export draws it, made once as the drag begins.
 */
function DragGhost(props: {
  screen: string;
  nodes: ReadonlyArray<NodeId>;
  /** Where it stands now, in the world. */
  box: Box | null;
  /** Its own page, in the world. */
  page: Box;
}) {
  const store = useDesignSessionStore();
  const key = `${props.screen}\u0000${props.nodes.join(" ")}`;
  const [drawn, setDrawn] = useState<{ key: string; url: string } | null>(null);
  useEffect(() => {
    let live = true;
    const [screen = "", nodes = ""] = key.split("\u0000");
    void drawScreen(store.getState(), screen, nodes.split(" "))
      .then((picture) => {
        if (live)
          setDrawn({
            key,
            url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(picture.svg)}`,
          });
      })
      // No picture: the outline alone travels, as it did before.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [key, store]);
  const { box, page } = props;
  if (drawn?.key !== key || box === null) return null;
  const inside =
    box.x >= page.x &&
    box.y >= page.y &&
    box.x + box.width <= page.x + page.width &&
    box.y + box.height <= page.y + page.height;
  if (inside) return null;
  // Over its own page the page draws it (in front of all of it): the picture only past its edges,
  // so it is never drawn twice where the two would stand a picture apart (the view taken along).
  const pct = (part: number, whole: number) => `${String((part / whole) * 100)}%`;
  const left = pct(Math.max(0, page.x - box.x), box.width);
  const top = pct(Math.max(0, page.y - box.y), box.height);
  const right = pct(Math.min(box.width, page.x + page.width - box.x), box.width);
  const bottom = pct(Math.min(box.height, page.y + page.height - box.y), box.height);
  const overPage =
    box.x < page.x + page.width &&
    box.x + box.width > page.x &&
    box.y < page.y + page.height &&
    box.y + box.height > page.y;
  return (
    <img
      alt=""
      className="pointer-events-none absolute top-0 left-0 max-w-none opacity-85"
      src={drawn.url}
      style={{
        ...worldBox(box),
        ...(overPage
          ? {
              clipPath: `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${left} ${top}, ${right} ${top}, ${right} ${bottom}, ${left} ${bottom}, ${left} ${top})`,
            }
          : {}),
      }}
    />
  );
}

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
  const dropPlace = useScreenBox(drag?.kind === "move" && drag.drop ? drag.drop.screen : null);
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
          <DragGhost screen={drag.screen} nodes={drag.nodes} box={unionOf(moved)} page={place} />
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
    case "resize": {
      if (!place) return null;
      // A turned thing's outline is its own box, turned, as the page draws it now.
      const turned = drag.nodes.length === 1 ? boxes?.[drag.nodes[0]!] : undefined;
      if (turned?.turned) {
        const seen = offset(turned, place);
        return (
          <>
            <TurnedSpace box={seen}>
              {(own) => (
                <div className="absolute top-0 left-0 ring-2 ring-info" style={worldBox(own)} />
              )}
            </TurnedSpace>
            <SizeLabel at={handlePoint(seen, drag.handle)} box={drag.box} />
          </>
        );
      }
      // A side pulled sets the width only: the height is the words' as they break anew, so the
      // outline stands as high as the element measures at every step.
      const measured =
        drag.handle === "e" || drag.handle === "w"
          ? unionOf(drag.nodes.flatMap((node) => (boxes?.[node] ? [boxes[node]] : [])))
          : null;
      const box = measured ? { ...drag.box, y: measured.y, height: measured.height } : drag.box;
      return (
        <>
          <div
            className="absolute top-0 left-0 ring-2 ring-info"
            style={worldBox(offset(box, place))}
          />
          <SizeLabel at={handlePoint(offset(box, place), drag.handle)} box={box} />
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
          {drag.joins ? (
            <>
              <div
                className="absolute top-0 left-0 ring-2 ring-info"
                style={worldBox(drag.joins.outline)}
              />
              <div
                className="absolute top-0 left-0 rounded-full bg-info"
                style={worldBox(drag.joins.line)}
              />
            </>
          ) : null}
          <SizeLabel at={drag.to} box={box} />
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
