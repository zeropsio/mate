/**
 * A fill edited on the element itself: a linear gradient's line (drag its end to turn it, a stop
 * along it to move the stop), a radial or angular gradient's centre, each point of a mesh, a
 * picture's place. Drawn on the canvas through `OnCanvas`; a drag previews, its release writes.
 */
import type { Box, Point } from "@t3tools/shared/design/model";
import { useRef, type PointerEvent as ReactPointerEvent } from "react";

import { OnCanvas, useElementBox, useScreenPoint } from "../canvas/OnCanvas";
import { worldPoint } from "../canvas/geometry";
import { useDesignSession } from "../designSession";
import type { Fill } from "./fills.logic";

/** A gradient line's length as CSS draws it at `angle` across a box. */
const lineLength = (box: Box, angle: number) => {
  const radians = (angle * Math.PI) / 180;
  return Math.abs(box.width * Math.sin(radians)) + Math.abs(box.height * Math.cos(radians));
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number) => Math.round(value * 10) / 10;

interface Handle {
  readonly key: string;
  /** Where it stands, in the screen's own pixels. */
  readonly at: Point;
  readonly color: string | null;
  readonly label: string;
  /** The fill with this handle dragged to a point of the screen. */
  readonly drag: (to: Point) => Fill;
}

function handlesOf(fill: Fill, box: Box): ReadonlyArray<Handle> {
  const percent = (point: Point): Point => ({
    x: round(clamp(((point.x - box.x) / box.width) * 100, 0, 100)),
    y: round(clamp(((point.y - box.y) / box.height) * 100, 0, 100)),
  });
  const place = (point: Point): Point => ({
    x: box.x + (point.x / 100) * box.width,
    y: box.y + (point.y / 100) * box.height,
  });
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  switch (fill.kind) {
    case "gradient": {
      const { gradient } = fill;
      if (gradient.kind === "linear") {
        const radians = (gradient.angle * Math.PI) / 180;
        // CSS angles run clockwise from the top: 90deg points right, 180deg down.
        const direction = { x: Math.sin(radians), y: -Math.cos(radians) };
        const half = lineLength(box, gradient.angle) / 2;
        const along = (at: number): Point => ({
          x: centre.x + direction.x * half * ((at / 100) * 2 - 1),
          y: centre.y + direction.y * half * ((at / 100) * 2 - 1),
        });
        return [
          {
            key: "end",
            at: along(100),
            color: null,
            label: "Turn the gradient",
            drag: (to) => {
              const angle = (Math.atan2(to.x - centre.x, -(to.y - centre.y)) * 180) / Math.PI;
              return { ...fill, gradient: { ...gradient, angle: round((angle + 360) % 360) } };
            },
          },
          ...gradient.stops.map((stop, index) => ({
            key: `stop-${index}`,
            at: along(stop.at),
            color: stop.color,
            label: `Move stop ${index + 1}`,
            drag: (to: Point) => {
              const offset = (to.x - centre.x) * direction.x + (to.y - centre.y) * direction.y;
              const at = round(clamp(((offset / half + 1) / 2) * 100, 0, 100));
              return {
                ...fill,
                gradient: {
                  ...gradient,
                  stops: gradient.stops.map((each, which) =>
                    which === index ? { ...each, at } : each,
                  ),
                },
              };
            },
          })),
        ];
      }
      return [
        {
          key: "centre",
          at: place(fill.at),
          color: gradient.stops[0]?.color ?? null,
          label: "Move the centre",
          drag: (to) => ({ ...fill, at: percent(to) }),
        },
      ];
    }
    case "mesh":
      return fill.points.map((point, index) => ({
        key: `point-${index}`,
        at: place(point),
        color: point.color,
        label: `Move point ${index + 1}`,
        drag: (to: Point) => ({
          ...fill,
          points: fill.points.map((each, which) =>
            which === index ? { ...each, ...percent(to) } : each,
          ),
        }),
      }));
    case "picture":
      return fill.fit === "stretch"
        ? []
        : [
            {
              key: "place",
              at: place(fill.position),
              color: null,
              label: "Move the picture",
              drag: (to) => ({ ...fill, position: percent(to) }),
            },
          ];
    default:
      return [];
  }
}

export function FillHandles({
  screen,
  node,
  fill,
  onSet,
}: {
  readonly screen: string;
  readonly node: string;
  readonly fill: Fill;
  /** `final` false while a handle is dragged: a preview. */
  readonly onSet: (fill: Fill, final: boolean) => void;
}) {
  const world = useElementBox(screen, node);
  const box = useDesignSession((s) => s.boxes.get(screen)?.[node] ?? null);
  const toScreen = useScreenPoint();
  const dragging = useRef<{ handle: Handle; last: Fill | null } | null>(null);
  if (world === null || box === null) return null;
  const offset = { x: world.x - box.x, y: world.y - box.y };
  const handles = handlesOf(fill, box);
  const onDown = (handle: Handle) => (event: ReactPointerEvent<HTMLElement>) => {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = { handle, last: null };
  };
  const onMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragging.current;
    if (!drag) return;
    const point = toScreen(screen, event);
    if (!point) return;
    drag.last = drag.handle.drag(point);
    onSet(drag.last, false);
  };
  const onUp = () => {
    const drag = dragging.current;
    dragging.current = null;
    if (drag?.last) onSet(drag.last, true);
  };
  return (
    <OnCanvas>
      {handles.map((handle) => (
        <div
          className="pointer-events-auto absolute top-0 left-0 size-3.5 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-full border-2 border-stage-foreground shadow-md ring-1 ring-info active:cursor-grabbing"
          data-canvas-chrome="design"
          key={handle.key}
          onPointerCancel={onUp}
          onPointerDown={onDown(handle)}
          onPointerMove={onMove}
          onPointerUp={onUp}
          style={{
            ...worldPoint(handle.at.x + offset.x, handle.at.y + offset.y),
            background: handle.color ?? "var(--color-info)",
          }}
          aria-label={handle.label}
        />
      ))}
    </OnCanvas>
  );
}
