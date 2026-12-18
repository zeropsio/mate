/**
 * ZeropsToldToStop — whether this process was told to stop, and why: `null` until it receives
 * `SIGTERM`, then `restart`, or `update` where the release loader's fenced exit asked for the stop
 * (`forUpdate`, its in-place switch to another version, the service never restarted).
 *
 * zcp restarts and stops the Mate's unit by `SIGTERM` (`zcp self restart`, an operator's restart or
 * stop), and the loader's exit ends the process by the same `SIGTERM`, so the sockets the stop
 * closes read this to say the Mate is restarting or updating (`1012` `restart` or `update`) rather
 * than dropping. `SIGINT` (a developer's Ctrl-C) says nothing.
 *
 * The listener is prepended so the flag is set before `NodeRuntime.runMain`'s own `SIGTERM`
 * handler interrupts the program and the finalizers that close the sockets run. It only sets the
 * flag: ending the process stays with `runMain`.
 *
 * @module ZeropsToldToStop
 */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

/** Why the process stops: a restart, or its update in place. */
export type StopCause = "restart" | "update";

export class ZeropsToldToStop extends Context.Service<
  ZeropsToldToStop,
  {
    /** Why the process was told to stop; null before `SIGTERM`. */
    readonly told: Effect.Effect<StopCause | null>;
    /** The coming `SIGTERM` is the release loader's switch: the stop is an update's. */
    readonly forUpdate: Effect.Effect<void>;
  }
>()("t3/zerops/ZeropsToldToStop") {}

export const layer = Layer.effect(
  ZeropsToldToStop,
  Effect.gen(function* () {
    let update = false;
    let told: StopCause | null = null;
    const onSignal = () => {
      told = update ? "update" : "restart";
    };
    yield* Effect.acquireRelease(
      Effect.sync(() => process.prependListener("SIGTERM", onSignal)),
      () => Effect.sync(() => process.off("SIGTERM", onSignal)),
    );
    return ZeropsToldToStop.of({
      told: Effect.sync(() => told),
      forUpdate: Effect.sync(() => {
        update = true;
      }),
    });
  }),
);
