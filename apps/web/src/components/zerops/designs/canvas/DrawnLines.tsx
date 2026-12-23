/**
 * The Marker's lines over the canvas, from the world's point they stand at: as wide at every zoom,
 * a white rim under the ink so they read on any screen (a design's screens keep their own colours in
 * either theme of the app), and never in a press's way.
 */
import type { Point } from "@t3tools/shared/design/model";

import { linePath } from "./markerLines";

export function DrawnLines({
  at,
  lines,
}: {
  readonly at: Point;
  readonly lines: ReadonlyArray<ReadonlyArray<number>>;
}) {
  const path = lines.map(linePath).join(" ");
  return (
    <svg
      aria-hidden
      className="absolute top-0 left-0 size-px overflow-visible fill-none"
      data-drawn-lines={lines.length}
      style={{
        // Its layer hands presses to its children; these take none.
        pointerEvents: "none",
        translate: `calc(var(--vx) * 1px + ${String(at.x)}px * var(--vz)) calc(var(--vy) * 1px + ${String(at.y)}px * var(--vz))`,
      }}
    >
      <g strokeLinecap="round" strokeLinejoin="round" style={{ transform: "scale(var(--vz))" }}>
        <path
          className="stroke-annotation-rim"
          d={path}
          strokeWidth={5.5}
          vectorEffect="non-scaling-stroke"
        />
        <path
          className="stroke-annotation"
          d={path}
          strokeWidth={3}
          vectorEffect="non-scaling-stroke"
        />
      </g>
    </svg>
  );
}
