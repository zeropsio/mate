/**
 * What the canvas draws over its screens, in the stage's own pixels so lines stay one pixel at any
 * zoom: each screen's name and the hands working on it, the hovered and selected elements with
 * their handles and size, the insertion line, snapping guides, distances, the marquee and the shape
 * being drawn. It follows the view through three CSS variables the stage sets each frame
 * (`--vx`, `--vy`, `--vz`), so a pan re-renders nothing.
 */
import type { CSSProperties } from "react";
import { memo, useEffect, useState } from "react";

import type { Box, NodeId } from "@t3tools/shared/design/model";
import { readMateFace } from "@t3tools/shared/mateFaces";

import { Button } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { MateFace } from "~/components/zerops/primitives/MateFace";

import { useDesignSession, useScreenBox, type CanvasGuide } from "../designSession";
import { boxBetween, distances, RESIZE_HANDLES, unionOf, type ResizeHandle } from "./geometry";

/** A world box placed and sized on the stage through the view's variables. */
export const worldBox = (box: Box): CSSProperties => ({
  transform: `translate(calc(var(--vx) * 1px + ${box.x}px * var(--vz)), calc(var(--vy) * 1px + ${box.y}px * var(--vz)))`,
  width: `calc(${box.width}px * var(--vz))`,
  height: `calc(${box.height}px * var(--vz))`,
});

/** A world point on the stage, for marks that keep their own size. */
const worldPoint = (x: number, y: number): CSSProperties => ({
  transform: `translate(calc(var(--vx) * 1px + ${x}px * var(--vz)), calc(var(--vy) * 1px + ${y}px * var(--vz)))`,
});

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

export const CanvasOverlay = memo(function CanvasOverlay() {
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden contain-strict"
      data-canvas-overlay
    >
      <ScreenTitles />
      <HoverMark />
      <SelectionMark />
      <DragMarks />
    </div>
  );
});

// ── Screen names and hands ─────────────────────────────────────────────────────────────────────

function ScreenTitles() {
  const screens = useDesignSession((s) => s.screens);
  return (
    <>
      {screens.map((screen) => (
        <ScreenTitle key={screen} screen={screen} />
      ))}
    </>
  );
}

const ScreenTitle = memo(function ScreenTitle({ screen }: { readonly screen: string }) {
  const place = useDesignSession((s) => s.places.get(screen));
  const title = useDesignSession((s) => s.tree(screen)?.head.title ?? screen);
  const selected = useDesignSession(
    (s) => s.selection.kind === "screens" && s.selection.screens.includes(screen),
  );
  const by = useDesignSession((s) =>
    s.drag?.kind === "screens" && s.drag.screens.includes(screen) ? s.drag.by : null,
  );
  const hands = useDesignSession((s) => s.hands);
  const following = useDesignSession((s) => s.following);
  const follow = useDesignSession((s) => s.follow);
  if (!place) return null;
  const at = by ? offset(place, by) : place;
  const here = hands.filter((hand) => hand.screen === screen);
  return (
    <div
      className="absolute top-0 left-0 flex h-6 items-end justify-between gap-2 pb-1"
      style={{
        ...worldPoint(at.x, at.y),
        width: `calc(${at.width}px * var(--vz))`,
        translate: "0 -100%",
      }}
    >
      {/* A name the canvas's hands read (select, drag): no control of its own. */}
      <span
        className={`pointer-events-auto min-w-0 cursor-default truncate text-caption ${selected ? "text-info" : "text-muted-foreground hover:text-foreground"}`}
        data-screen-title={screen}
      >
        {title}
      </span>
      {here.length > 0 ? (
        <span className="pointer-events-auto flex shrink-0 items-center gap-1" data-canvas-chrome>
          {here.map((hand) => {
            const face = readMateFace(hand.face);
            return (
              <Tooltip key={hand.id}>
                <TooltipTrigger
                  render={
                    <Button
                      aria-pressed={following === hand.id}
                      data-pressed={following === hand.id || undefined}
                      onClick={() => follow(following === hand.id ? null : hand.id)}
                      size="xs"
                      variant="ghost"
                    />
                  }
                >
                  <MateFace
                    size={16}
                    state="working"
                    tint={face?.tint ?? "sky"}
                    shape={face?.shape}
                  />
                  {hand.name}
                </TooltipTrigger>
                <TooltipPopup>
                  {following === hand.id ? `Stop following ${hand.name}` : `Follow ${hand.name}`}
                </TooltipPopup>
              </Tooltip>
            );
          })}
        </span>
      ) : null}
    </div>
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
  const box = hover.box ? offset(hover.box, place) : place;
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
  const screensBy = drag?.kind === "screens" ? drag.by : null;
  const union = unionOf(boxes);
  if (!union || editing) return null;
  const shown = screensBy ? offset(union, screensBy) : union;
  if (drag?.kind === "move" || drag?.kind === "resize") {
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
      <div className="absolute top-0 left-0 ring-2 ring-info" style={worldBox(shown)} />
      {kind === "nodes" && mayEdit ? <Handles box={shown} /> : null}
      <SizeLabel box={shown} />
    </>
  );
}

function Handles({ box }: { readonly box: Box }) {
  return (
    <>
      {RESIZE_HANDLES.map((handle) => {
        const [fx, fy] = HANDLE_AT[handle];
        return (
          <div
            className={`pointer-events-auto absolute top-0 left-0 size-2 -translate-x-1/2 -translate-y-1/2 border border-info bg-background ${HANDLE_CURSOR[handle]}`}
            data-handle={handle}
            key={handle}
            style={worldPoint(box.x + box.width * fx, box.y + box.height * fy)}
          />
        );
      })}
    </>
  );
}

function SizeLabel({ box }: { readonly box: Box }) {
  return (
    <div
      className="absolute top-0 left-0 -translate-x-1/2 pt-1.5"
      style={worldPoint(box.x + box.width / 2, box.y + box.height)}
    >
      <span className="block rounded-mark bg-info px-1.5 py-px text-2xs font-medium whitespace-nowrap text-stage-foreground tabular-nums">
        {Math.round(box.width)} × {Math.round(box.height)}
      </span>
    </div>
  );
}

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
          <SizeLabel box={offset(drag.box, place)} />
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
          <SizeLabel box={box} />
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
