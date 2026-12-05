import * as Effect from "effect/Effect";

import type { PlatformSignals } from "../../zerops/knowledge/signals.ts";

/** Recheck an open socket on a wake that can have broken it. */
export function listenForWireWake(wakes: PlatformSignals["listen"] | undefined, wake: () => void) {
  if (wakes === undefined) return Effect.void;
  return Effect.acquireRelease(
    Effect.sync(() =>
      wakes((signal) => {
        // A persisted pageshow emits restored even when its visible wake is coalesced.
        if (
          signal.type === "restored" ||
          (signal.type === "wake" &&
            signal.visible &&
            (signal.cause === "sleep" || signal.cause === "resume" || signal.cause === "online"))
        )
          wake();
      }),
    ),
    (unlisten) => Effect.sync(unlisten),
  ).pipe(Effect.asVoid);
}
