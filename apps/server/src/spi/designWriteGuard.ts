/**
 * Whether an agent's write of a design's page would put away what a person changed since that very
 * agent last read or wrote it: asked by a driver before the write (Claude's PreToolUse), answered by
 * the designs. A service of its own, since the designs read the drivers' events and a driver asks
 * the designs: neither reaches the other. One of the inbound SPI files (`spi.md` §1a): it imports
 * nothing but packages.
 */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import type * as Scope from "effect/Scope";

export interface DesignWriteCheck {
  /** Whether `path` is a design's page or part here: what an agent reads and writes there is kept. */
  readonly holds: (path: string) => boolean;
  /**
   * What the agent is told where writing `after` to `path`, made on `seen`, would put away a
   * person's change since; undefined: it goes through.
   */
  readonly refusal: (
    path: string,
    seen: string,
    after: string,
  ) => Effect.Effect<string | undefined>;
}

export class DesignWriteGuard extends Context.Service<
  DesignWriteGuard,
  {
    /** The designs' check, while they run; undefined: none, every write goes through. */
    readonly check: Effect.Effect<DesignWriteCheck | undefined>;
    /** The designs answer while the scope holds. */
    readonly answer: (check: DesignWriteCheck) => Effect.Effect<void, never, Scope.Scope>;
  }
>()("t3/spi/designWriteGuard") {}

export const layer = Layer.effect(
  DesignWriteGuard,
  Effect.map(Ref.make<DesignWriteCheck | undefined>(undefined), (current) =>
    DesignWriteGuard.of({
      check: Ref.get(current),
      answer: (check) =>
        Effect.asVoid(
          Effect.acquireRelease(Ref.set(current, check), () => Ref.set(current, undefined)),
        ),
    }),
  ),
);
