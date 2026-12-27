import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { CrewChecks } from "../../CrewChecks.ts";
import { CrewIntegration } from "../../CrewIntegration.ts";
import { CrewWorkspace } from "../../CrewWorkspace.ts";
import { makeRecover } from "./recover.ts";

// witness: apps/server/src/zerops/crew/engine/effects/recover.ts | if (recovered.unread.includes(spec.handle)) continue; → if (false) continue;
it.effect(
  "CE-RECOVERUNREAD: A recovery run again sets up the copies that came back, never one git can't read; breaks: the unread copy's setup fails, and it stands failed after git is repaired",
  () =>
    Effect.gen(function* () {
      const ran: Array<string> = [];
      const recover = yield* makeRecover.pipe(
        Effect.provideService(CrewIntegration, {} as never),
        Effect.provideService(CrewWorkspace, {
          recover: () =>
            Effect.succeed({ _tag: "recovered", readded: [], setups: {}, unread: ["pip"] }),
        } as never),
        Effect.provideService(CrewChecks, {
          run: (input: { readonly lane: { readonly handle: string } }) =>
            Effect.sync(() => {
              ran.push(input.lane.handle);
              return { _tag: "passed" };
            }),
        } as never),
      );
      yield* recover.run({
        conversationId: "crew:main",
        attempt: 2,
        payload: {
          host: "appdev",
          specs: ["pip", "quinn"].map((handle) => ({ handle, setup: "npm ci" })),
          landings: [],
        },
      } as never);
      expect(ran).toEqual(["quinn"]);
    }),
);
