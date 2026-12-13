/**
 * A crewmate's face as a crew's cards draw it, its corner its state only: a ring a step out from
 * the face while it works (still: the face's own eyes move), red where it broke. One that asks the
 * reader something says so on its face alone: the amber mark is the reader's, on their own seat.
 */
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";

import { MateDot } from "../MateDot";
import { MateFace } from "../primitives";

export function CrewFace({
  tint,
  shape,
  corner,
  size = 20,
}: {
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
  /** `working` the ring · `asks` its face asking · `failed` the red dot · `null` at rest. */
  readonly corner: "working" | "asks" | "failed" | null;
  readonly size?: 16 | 20;
}) {
  return (
    <span className="relative flex shrink-0">
      <MateFace
        shape={shape}
        size={size}
        state={corner === "working" ? "working" : corner === null ? "idle" : "needs"}
        tint={tint}
      />
      {corner === "working" ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1 rounded-full border-2 border-status-busy border-e-status-busy/20 border-b-status-busy/20"
        />
      ) : corner !== "failed" ? null : (
        <MateDot ground="row" place="corner" tone="failed" />
      )}
    </span>
  );
}
