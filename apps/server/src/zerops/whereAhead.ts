/**
 * zcp's where read while a person writes, so their message does not wait for it: zcp asks the
 * platform and HQ for it, half a second to two seconds before every turn.
 *
 * One read is kept for the next message of the same leases, {@link WHERE_AHEAD_MS} at most (the
 * text says when it was read), and one message only: a turn moves the work it describes. A read
 * that said nothing is not kept, and a message no read was made for reads its own; one that joins a
 * read under way takes its answer, nothing included, so an outage is waited for once.
 *
 * @module whereAhead
 */
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import type * as Scope from "effect/Scope";

/** The writer's client asks again well within this (`WRITING_ASK_MS`). */
export const WHERE_AHEAD_MS = 30_000;

export const makeWhereAhead = (
  now: (leases: ReadonlyArray<string>) => Effect.Effect<string | null>,
): Effect.Effect<
  {
    /** The read for a message's agent: the one made while it was written, or its own. */
    readonly read: (leases: ReadonlyArray<string>) => Effect.Effect<string | null>;
    /** The next message's read, made now; returns at once. */
    readonly ahead: (leases: ReadonlyArray<string>) => Effect.Effect<void>;
  },
  never,
  Scope.Scope
> =>
  Effect.gen(function* () {
    const scope = yield* Effect.scope;
    let kept: { readonly key: string; readonly at: number; readonly text: string } | null = null;
    let reading: { readonly key: string; readonly fiber: Fiber.Fiber<string | null> } | null = null;
    const keyOf = (leases: ReadonlyArray<string>) => JSON.stringify(leases);

    return {
      ahead: Effect.fnUntraced(function* (leases) {
        const key = keyOf(leases);
        if (reading?.key === key) return;
        const at = yield* Clock.currentTimeMillis;
        const own: { fiber?: Fiber.Fiber<string | null> } = {};
        own.fiber = yield* now(leases).pipe(
          Effect.tap((text) =>
            Effect.sync(() => {
              if (reading === null || reading.fiber !== own.fiber) return;
              reading = null;
              if (text !== null) kept = { key, at, text };
            }),
          ),
          Effect.forkIn(scope),
        );
        reading = { key, fiber: own.fiber };
      }),
      read: Effect.fnUntraced(function* (leases) {
        const key = keyOf(leases);
        const at = yield* Clock.currentTimeMillis;
        const held = kept?.key === key && at - kept.at <= WHERE_AHEAD_MS ? kept.text : null;
        const under = reading?.key === key ? reading.fiber : null;
        kept = null;
        reading = null;
        if (held !== null) return held;
        return yield* under === null ? now(leases) : Fiber.join(under);
      }),
    };
  });
