import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { copyHeldOnlyAcquired } from "./copyHeld.ts";

/** The acquire's answer after its lease, and the releases it asked of zcp. */
const run = (
  answer: { readonly _tag: "acquired" } | { readonly _tag: "failed"; readonly detail: string },
  released:
    | { readonly outcome: "released" }
    | { readonly outcome: "failed"; readonly reason: string } = { outcome: "released" },
) =>
  Effect.gen(function* () {
    let releases = 0;
    const result = yield* copyHeldOnlyAcquired(
      Effect.succeed(answer),
      Effect.sync(() => {
        releases += 1;
        return released;
      }),
    );
    return { result, releases };
  });

// witness: apps/server/src/zerops/crew/engine/copyHeld.ts |     const released = yield* release; →     const released = { outcome: "released" as const };
it.effect(
  "CD-COPY-HELD: A pool writer's copy that its checks refuse after zcp leased it has its lease released, and a release zcp fails is said with the refusal; an acquired copy keeps its lease; breaks: a crewmate whose copy reaches a database without a stated stance leaves its pool a copy short at every press",
  () =>
    Effect.gen(function* () {
      const refused = {
        _tag: "failed",
        detail: "bo works on apppool-7, which reaches a database.",
      } as const;
      expect(yield* run(refused)).toEqual({ result: refused, releases: 1 });
      expect(yield* run({ _tag: "acquired" })).toEqual({
        result: { _tag: "acquired" },
        releases: 0,
      });
      expect(yield* run(refused, { outcome: "failed", reason: "zcp did not answer" })).toEqual({
        result: {
          _tag: "failed",
          detail:
            "bo works on apppool-7, which reaches a database. Its copy's lease could not be released (zcp did not answer).",
        },
        releases: 1,
      });
    }),
);
