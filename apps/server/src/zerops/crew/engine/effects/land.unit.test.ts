import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { CrewIntegration } from "../../CrewIntegration.ts";
import { CrewStore } from "../../CrewStore.ts";
import { CrewWorkspace } from "../../CrewWorkspace.ts";
import { makeLand } from "./land.ts";

// witness: apps/server/src/zerops/crew/engine/effects/land.ts | outcome._tag === "already-landed" → false
it.effect(
  "CE-LANDEDBEFORE: A landing whose look before it failed, and which then finds its task landed, moves the copy to that landing; breaks: the crewmate's next task starts from a copy the crew no longer knows",
  () =>
    Effect.gen(function* () {
      const moved: Array<unknown> = [];
      const land = yield* makeLand.pipe(
        Effect.provideService(CrewIntegration, {
          landingEvidence: () => Effect.fail({ message: "git could not read the branch" }),
          land: () => Effect.succeed({ _tag: "already-landed", commit: "c1" }),
          dropLandingAnchor: () => Effect.void,
        } as never),
        Effect.provideService(CrewStore, {
          requireLane: () => Effect.succeed({ host: "appdev", lastLanding: null }),
        } as never),
        Effect.provideService(CrewWorkspace, {
          adopt: (_key: unknown, input: unknown) => Effect.sync(() => void moved.push(input)),
        } as never),
      );
      const row = {
        effectId: "e1",
        conversationId: "crew:main",
        attempt: 2,
        payload: { handle: "ada", assignment: "t1", title: "Ada's piece", base: "piece" },
      } as never;
      expect((yield* land.adopt(row))._tag).toBe("None");
      expect(moved).toEqual([]);
      expect(yield* land.run(row)).toMatchObject({
        outcome: { kind: "ok", value: { _tag: "already-landed", commit: "c1" } },
      });
      expect(moved).toEqual([{ operation: "e1", landed: "c1" }]);
    }),
);
