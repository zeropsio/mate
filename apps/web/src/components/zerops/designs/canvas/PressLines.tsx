/**
 * The prototype's ways over the canvas: for what is selected, a line from each element that leads
 * somewhere to the screen it leads to (dashed for a screen opened over this one, dotted for a
 * press that waits on a condition and for where it goes otherwise, in the ink of what is wrong
 * when its condition names what the design no longer has), a small sign where it leaves for what
 * starts it but a press (the pointer on it, a delay, a key), and on one
 * selected element a handle that pulls a new way out: let go on a screen it leads there, on the
 * ground it leads nowhere (`useCanvasHands`). Lines are drawn in the world, so a pan renders
 * nothing.
 */
import { KeyboardIcon, MousePointer2Icon, TimerIcon } from "lucide-react";
import { useEffect, useState } from "react";

import type { Box, Point } from "@t3tools/shared/design/model";
import { keySign, type PlayStart } from "@t3tools/shared/design/io/starts";

import {
  screenBox,
  useDesignSession,
  useDesignSessionStore,
  useScreenBox,
  type DesignSession,
} from "../designSession";
import { stageOf } from "./canvasFocus";
import { worldBox, worldPoint } from "./geometry";
import { selectedWays, type PressWay } from "./presses";

/** The ways the selection shows, read again only when the selection or the files change. */
function useSelectedWays(): ReadonlyArray<PressWay> {
  const store = useDesignSessionStore();
  const [ways, setWays] = useState<ReadonlyArray<PressWay>>([]);
  useEffect(() => {
    const read = (state: DesignSession) =>
      setWays(selectedWays(state.selection, state.tree, state.screens));
    read(store.getState());
    return store.subscribe((state, previous) => {
      if (
        state.selection !== previous.selection ||
        state.files !== previous.files ||
        state.screens !== previous.screens
      ) {
        read(state);
      }
    });
  }, [store]);
  return ways;
}

interface Line {
  readonly from: Point;
  readonly to: Point;
  /** 1: it leaves rightwards into a screen's left edge; -1: leftwards into its right edge. */
  readonly side: 1 | -1;
}

/**
 * From the element's side that faces the screen to that screen's near edge, level with the element
 * where the screen reaches that high, so screens in a row get straight lines.
 */
const lineTo = (from: Box, target: Box): Line => {
  const side = target.x + target.width / 2 >= from.x + from.width / 2 ? 1 : -1;
  const y = from.y + from.height / 2;
  const inset = Math.min(24, target.height / 2);
  return {
    from: { x: side === 1 ? from.x + from.width : from.x, y },
    to: {
      x: side === 1 ? target.x : target.x + target.width,
      y: Math.min(Math.max(y, target.y + inset), target.y + target.height - inset),
    },
    side,
  };
};

/** A line being pulled: it leaves the element towards the pointer. */
const lineToPoint = (from: Box, to: Point): Line => {
  const side = to.x >= from.x + from.width / 2 ? 1 : -1;
  return {
    from: { x: side === 1 ? from.x + from.width : from.x, y: from.y + from.height / 2 },
    to,
    side,
  };
};

const curveOf = ({ from, to, side }: Line): string => {
  const pull = Math.max(48, Math.abs(to.x - from.x) / 2);
  return `M ${from.x} ${from.y} C ${from.x + side * pull} ${from.y}, ${to.x - side * pull} ${to.y}, ${to.x} ${to.y}`;
};

export function PressLines() {
  const ways = useSelectedWays();
  const boxes = useDesignSession((s) => s.boxes);
  const places = useDesignSession((s) => s.places);
  const heights = useDesignSession((s) => s.heights);
  const pulledPages = useDesignSession((s) => s.pulled);
  const drag = useDesignSession((s) => s.drag);
  const editing = useDesignSession((s) => s.editingText !== null);
  if (editing || (drag !== null && drag.kind !== "link")) return null;
  // Where a page is shown: pulled by another's hand, its lines go with it.
  const screenAt = (screen: string): Box | null => {
    const place = places.get(screen);
    const by = pulledPages.get(screen);
    return place
      ? {
          ...place,
          x: place.x + (by?.x ?? 0),
          y: place.y + (by?.y ?? 0),
          height: heights.get(screen) ?? place.height,
        }
      : null;
  };
  const elementBox = (screen: string, node: string): Box | null => {
    const box = boxes.get(screen)?.[node];
    const place = screenAt(screen);
    return box && place ? { ...box, x: box.x + place.x, y: box.y + place.y } : null;
  };
  const lines = ways.flatMap((way) => {
    if (drag?.kind === "link" && drag.node === way.node && drag.screen === way.screen) return [];
    // A page's own way leaves the page.
    const from = way.page ? screenAt(way.screen) : elementBox(way.screen, way.node);
    const target = screenAt(way.target);
    return from && target
      ? [
          {
            key: `${way.screen}:${way.node}:${way.kind}`,
            line: lineTo(from, target),
            dash: way.when !== "always" ? "1 3" : way.kind === "open" ? "4 3" : undefined,
            gone: way.when === "gone",
            start: way.kind === "otherwise" ? null : way.start,
          },
        ]
      : [];
  });
  const pulledFrom = drag?.kind === "link" ? elementBox(drag.screen, drag.node) : null;
  const pulled =
    drag?.kind === "link" && pulledFrom
      ? (() => {
          const target = drag.over ? screenAt(drag.over) : null;
          return target ? lineTo(pulledFrom, target) : lineToPoint(pulledFrom, drag.to);
        })()
      : null;
  return (
    <>
      {drag?.kind === "link" && drag.over ? <LinkTarget screen={drag.over} /> : null}
      {lines.length > 0 || pulled ? (
        <svg aria-hidden className="absolute inset-0 size-full overflow-visible">
          <g
            style={{
              transform: "translate(calc(var(--vx) * 1px), calc(var(--vy) * 1px)) scale(var(--vz))",
            }}
          >
            {lines.map(({ key, line, dash, gone }) => (
              // Where a screen leads is a quiet fact: the selection's colour stays the selection's.
              <path
                className={
                  gone
                    ? "fill-none stroke-status-failed-text"
                    : "fill-none stroke-muted-foreground/60"
                }
                d={curveOf(line)}
                key={key}
                strokeDasharray={dash}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {pulled ? (
              <path
                className="fill-none stroke-info"
                d={curveOf(pulled)}
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </g>
        </svg>
      ) : null}
      {lines.map(({ key, line }) => (
        <LineEnd key={key} line={line} />
      ))}
      {lines.map(({ key, line, start }) =>
        start === null || start.kind === "press" ? null : (
          <LineStart key={key} line={line} start={start} />
        ),
      )}
      {pulled ? <LineEnd line={pulled} /> : null}
      <LinkHandle />
    </>
  );
}

/** Where a line arrives: an arrowhead pointing into the screen, the same size at any zoom. */
function LineEnd({ line }: { readonly line: Line }) {
  return (
    <svg
      aria-hidden
      className="absolute top-0 left-0 -translate-y-1/2 overflow-visible text-muted-foreground/70"
      height={10}
      style={worldPoint(line.to.x, line.to.y)}
      viewBox="0 0 8 10"
      width={8}
    >
      <path d="M -8 0 L 0 5 L -8 10 Z" fill="currentColor" transform={`scale(${line.side} 1)`} />
    </svg>
  );
}

/**
 * Where a line leaves, for what starts it but a press: the pointer, a timer, a key's sign, on a
 * small ground of the canvas's, the same size at any zoom.
 */
function LineStart({ line, start }: { readonly line: Line; readonly start: PlayStart }) {
  return (
    <span
      aria-hidden
      className={`absolute top-0 left-0 flex h-4 min-w-4 -translate-y-1/2 items-center justify-center rounded-full bg-stage-foreground px-0.5 text-2xs text-muted-foreground leading-none ring-1 ring-muted-foreground/40 [&_svg]:size-2.5 ${line.side === 1 ? "translate-x-1" : "-translate-x-[calc(100%+4px)]"}`}
      style={worldPoint(line.from.x, line.from.y)}
    >
      {start.kind === "hover" ? (
        <MousePointer2Icon />
      ) : start.kind === "delay" ? (
        <TimerIcon />
      ) : start.kind === "key" ? (
        keySign(start.key).length <= 2 ? (
          keySign(start.key)
        ) : (
          <KeyboardIcon />
        )
      ) : null}
    </span>
  );
}

/** The screen a pulled line would lead to, outlined. */
function LinkTarget({ screen }: { readonly screen: string }) {
  const box = useScreenBox(screen);
  return box ? (
    <div className="absolute top-0 left-0 ring-2 ring-info" style={worldBox(box)} />
  ) : null;
}

/** How near the chosen thing the pointer comes for its link knob to show, in the window's pixels. */
const KNOB_NEAR = 24;

/**
 * On one selected element, at its right edge: pulled, it makes the element lead to a screen. It
 * shows while the pointer is on or near the element, never standing on a neighbour's words
 * otherwise (2/18).
 */
function LinkHandle() {
  const store = useDesignSessionStore();
  const selection = useDesignSession((s) => s.selection);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const drag = useDesignSession((s) => s.drag);
  const one = selection.kind === "nodes" && selection.nodes.length === 1 ? selection : null;
  const place = useScreenBox(one?.screen ?? null);
  const box = useDesignSession((s) =>
    one ? (s.boxes.get(one.screen)?.[one.nodes[0]!] ?? null) : null,
  );
  const [near, setNear] = useState(false);
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const state = store.getState();
      const chosen = state.selection;
      const stage = stageOf(store);
      const page = chosen.kind === "nodes" ? screenBox(state, chosen.screen) : null;
      const seen =
        chosen.kind === "nodes" && chosen.nodes.length === 1
          ? state.boxes.get(chosen.screen)?.[chosen.nodes[0]!]
          : undefined;
      if (!stage || !page || !seen) return setNear(false);
      const at = stage.getBoundingClientRect();
      const { view } = state;
      const left = at.left + view.x + (page.x + seen.x) * view.zoom;
      const top = at.top + view.y + (page.y + seen.y) * view.zoom;
      setNear(
        event.clientX >= left - KNOB_NEAR &&
          event.clientX <= left + seen.width * view.zoom + KNOB_NEAR &&
          event.clientY >= top - KNOB_NEAR &&
          event.clientY <= top + seen.height * view.zoom + KNOB_NEAR,
      );
    };
    // A finger shows it by its tap: a touch moves no pointer before it.
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onMove);
    };
  }, [store]);
  if (!one || !place || !box || !mayEdit || (drag !== null && drag.kind !== "link")) return null;
  if (!near && drag?.kind !== "link") return null;
  return (
    <div
      className="pointer-events-auto absolute top-0 left-0 size-3 translate-x-2 -translate-y-1/2 cursor-crosshair rounded-full border-2 border-info bg-stage-foreground shadow-xs"
      data-link-handle
      style={worldPoint(place.x + box.x + box.width, place.y + box.y + box.height / 2)}
    />
  );
}
