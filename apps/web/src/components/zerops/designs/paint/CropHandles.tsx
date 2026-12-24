/**
 * A picture cropped in place, on the canvas: the whole picture's frame around its box, dragged to
 * move the picture inside the box, its corners to draw it larger or smaller. A drag previews; its
 * release writes.
 */
import { useRef, type PointerEvent as ReactPointerEvent } from "react";

import { OnCanvas, useElementBox, useScreenPoint } from "../canvas/OnCanvas";
import { worldBox, worldPoint } from "../canvas/geometry";
import { useDesignSession } from "../designSession";
import { cropExtent, cropMovedTo, cropSizedTo, type Crop } from "./crop.logic";

const CORNERS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
] as const;

export function CropHandles({
  screen,
  node,
  crop,
  size,
  onSet,
}: {
  readonly screen: string;
  readonly node: string;
  readonly crop: Crop;
  /** The picture's box as laid out, before the crop's scale. */
  readonly size: { readonly width: number; readonly height: number };
  readonly onSet: (crop: Crop, final: boolean) => void;
}) {
  const world = useElementBox(screen, node);
  const measured = useDesignSession((s) => s.boxes.get(screen)?.[node] ?? null);
  const toScreen = useScreenPoint();
  const dragging = useRef<{
    kind: "move" | readonly [number, number];
    from: { x: number; y: number };
    start: Crop;
    last: Crop | null;
    box: { x: number; y: number; width: number; height: number };
  } | null>(null);
  if (world === null || measured === null) return null;
  // A cropped picture is measured at its scaled extent: its laid-out box stands that far inside.
  const applied = cropExtent(crop, size);
  const laidOut = dragging.current?.box ?? {
    x: measured.x - applied.x,
    y: measured.y - applied.y,
    width: size.width,
    height: size.height,
  };
  const box = laidOut;
  const shown = dragging.current?.last ?? crop;
  const extent = cropExtent(shown, box);
  const begin =
    (kind: "move" | readonly [number, number]) => (event: ReactPointerEvent<HTMLElement>) => {
      event.stopPropagation();
      const point = toScreen(screen, event);
      if (!point) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      dragging.current = { kind, from: point, start: crop, last: null, box: laidOut };
    };
  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragging.current;
    const point = drag ? toScreen(screen, event) : null;
    if (!drag || !point) return;
    const box = drag.box;
    const start = cropExtent(drag.start, box);
    const dx = point.x - drag.from.x;
    const dy = point.y - drag.from.y;
    if (drag.kind === "move") {
      drag.last = cropMovedTo(drag.start, box, start.x + dx, start.y + dy);
    } else {
      // A corner moves the picture's far side; growing to the left or up moves its top left too.
      const [cx, cy] = drag.kind;
      const growth = Math.max(
        cx === 1 ? dx : -dx,
        (cy === 1 ? dy : -dy) * (box.width / box.height),
      );
      const sized = cropSizedTo(drag.start, box, start.width + growth);
      const after = cropExtent(sized, box);
      drag.last = cropMovedTo(
        sized,
        box,
        cx === 1 ? start.x : start.x + start.width - after.width,
        cy === 1 ? start.y : start.y + start.height - after.height,
      );
    }
    onSet(drag.last, false);
  };
  const end = () => {
    const drag = dragging.current;
    dragging.current = null;
    if (drag?.last) onSet(drag.last, true);
  };
  const offset = { x: world.x - measured.x, y: world.y - measured.y };
  const frame = {
    x: box.x + offset.x + extent.x,
    y: box.y + offset.y + extent.y,
    width: extent.width,
    height: extent.height,
  };
  return (
    <OnCanvas>
      <div
        aria-label="Move the picture inside its box"
        className="pointer-events-auto absolute top-0 left-0 cursor-move touch-none outline-2 outline-info outline-dashed"
        data-canvas-chrome="design"
        onPointerCancel={end}
        onPointerDown={begin("move")}
        onPointerMove={move}
        onPointerUp={end}
        style={worldBox(frame)}
      />
      {CORNERS.map(([cx, cy]) => (
        <div
          aria-label="Draw the picture larger or smaller"
          className="pointer-events-auto absolute top-0 left-0 size-3 -translate-x-1/2 -translate-y-1/2 touch-none border-2 border-stage-foreground bg-info shadow-md"
          data-canvas-chrome="design"
          key={`${cx}${cy}`}
          onPointerCancel={end}
          onPointerDown={begin([cx, cy])}
          onPointerMove={move}
          onPointerUp={end}
          style={{
            ...worldPoint(frame.x + frame.width * cx, frame.y + frame.height * cy),
            cursor: cx === cy ? "nwse-resize" : "nesw-resize",
          }}
        />
      ))}
    </OnCanvas>
  );
}
