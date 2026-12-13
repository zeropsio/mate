/**
 * The release loader's watchdog feeder (design section 21, C3d): the shim's `mate-loader wdfeed`
 * reads a pipe on fd 5 and sends systemd `WATCHDOG=1` per byte. This server writes `.` once a
 * second from its event loop, so a stalled loop is a watchdog kill; during a snapshot or a migration
 * it writes `E` instead, so a long migration extends the start rather than ending it. Once both
 * migrations ran and the socket accepts it writes one `R`: the slot unit is `Type=notify` and
 * gate-exec answers it with READY=1 (revision 7, C3).
 *
 * @module update/LoaderWatchdog
 */
// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";

import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";

import {
  isWatchdogExtending,
  type LoaderReadiness,
  loaderReadiness,
  onWatchdogExtend,
} from "./UpdateCandidate.ts";

export const WATCHDOG_EVERY = Duration.seconds(1);

/** The byte one beat writes. */
export const watchdogByte = (): "E" | "." => (isWatchdogExtending() ? "E" : ".");

/** Writes one byte to the feeder's pipe; false once the pipe is gone. */
export type WatchdogWrite = (byte: string) => boolean;

/** The pipe on `fd`, written without blocking; a closed pipe ends the feeding. */
export const pipeWrite =
  (fd: number): WatchdogWrite =>
  (byte) => {
    try {
      NodeFS.writeSync(fd, byte);
      return true;
    } catch {
      return false;
    }
  };

/**
 * Feeds the watchdog until the pipe is gone: a beat a second, and an `E` at once whenever long
 * work begins. Runs forever; fork it for the process's life.
 */
export const feedLoaderWatchdog = (
  write: WatchdogWrite,
  readiness: LoaderReadiness = loaderReadiness,
) =>
  Effect.gen(function* () {
    let open = true;
    onWatchdogExtend(() => {
      if (open) open = write("E");
    });
    readiness.on(() => {
      if (open) open = write("R");
    });
    while (open) {
      open = write(watchdogByte());
      if (open) yield* Effect.sleep(WATCHDOG_EVERY);
    }
    yield* Effect.logWarning("mate loader: the watchdog pipe closed; feeding stopped");
  });
