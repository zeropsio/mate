import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { ComponentProps } from "react";

import { StopGlyph } from "~/components/ui/stops";
import { cn } from "~/lib/utils";

import { MateFace } from "../primitives";

/** Who works at a stop: a Mate, by its face, or nobody with one (a crew, a check, a merge, a release). */
export type StopWorker =
  | { readonly tint: MateTintId; readonly shape?: MateShapeId | undefined }
  | "faceless";

/**
 * A work's stop with who is at it: the Mate itself in its turning ring while it works there, else the
 * stop's own mark (`StopGlyph`), its ring turning while something else moves it. Every one of them
 * takes the same room, so nothing beside it moves as work starts and ends.
 */
export function StopAtWork({
  worker,
  size = "sm",
  ...stop
}: Omit<ComponentProps<typeof StopGlyph>, "size" | "turns"> & {
  /** `sm` on a card, `md` on a sheet's path. */
  readonly size?: "sm" | "md";
  /** Absent while nobody works there. */
  readonly worker?: StopWorker | undefined;
}) {
  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center",
        size === "md" ? "size-5" : "size-4",
      )}
    >
      {worker === undefined || worker === "faceless" ? (
        <StopGlyph size={size} turns={worker === "faceless"} {...stop} />
      ) : (
        <span aria-label={stop.label} className="flex" data-slot="stop-worker" role="img">
          <MateFace
            ring
            shape={worker.shape}
            size={size === "md" ? 20 : 16}
            state="working"
            tint={worker.tint}
          />
        </span>
      )}
    </span>
  );
}
