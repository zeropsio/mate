/**
 * The release loader's wake as the Mate server starts it: the same unit zcp's `wakeLoader` starts
 * (`sudo systemctl start --no-block mate-loader-wake.service`), so the loader runs now and asks HQ
 * rather than at its timer, which stays the floor. HQ's `release` frame starts it, and so does HQ's
 * welcome when the loader's last ask went unanswered (ZeropsHqLink).
 *
 * @module update/LoaderWake
 */
import * as Effect from "effect/Effect";

import type * as ProcessRunner from "../processRunner.ts";

/** The loader's wake unit (mate-loader `units.Wake`). */
export const LOADER_WAKE_UNIT = "mate-loader-wake.service";

/** The command the wake runs: zcp's `loader.Wake`, word for word. */
export const LOADER_WAKE_COMMAND = {
  command: "sudo",
  args: ["systemctl", "start", "--no-block", LOADER_WAKE_UNIT],
} as const;

/**
 * Starts the loader's wake once; a Mate without the loader (no such unit) or a failed start is
 * logged and changes nothing: the loader's timer still runs.
 */
export const makeLoaderWake = (
  runner: ProcessRunner.ProcessRunner["Service"],
): Effect.Effect<void> =>
  runner.run({ ...LOADER_WAKE_COMMAND, timeout: "30 seconds", maxOutputBytes: 4096 }).pipe(
    Effect.flatMap((out) =>
      out.code === 0
        ? Effect.logInfo("mate loader: woken to ask HQ")
        : Effect.logWarning("mate loader: the wake did not start", {
            code: out.code,
            stderr: out.stderr.trim(),
          }),
    ),
    Effect.catch((error) =>
      Effect.logWarning("mate loader: the wake did not start", { error: String(error) }),
    ),
  );
