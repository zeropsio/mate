import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { CrewChecks } from "../../CrewChecks.ts";
import { CrewIntegration } from "../../CrewIntegration.ts";
import { CrewShell } from "../../CrewShell.ts";
import { CrewWorkspace } from "../../CrewWorkspace.ts";
import { makeRecover } from "./recover.ts";

// witness: apps/server/src/zerops/crew/engine/effects/recover.ts | integration.landingEvidence(payload.host, assignment, base); → integration.landingEvidence(payload.host, assignment);
it.effect(
  "CE-RECOVERBASE: A recovery names a landing lost only when neither its base nor your tree holds it; breaks: no copy comes back because your tree stands on another branch",
  () =>
    Effect.gen(function* () {
      const held: Record<string, string> = { aside: "piece", merged: "HEAD" };
      const recover = yield* makeRecover.pipe(
        Effect.provideService(CrewShell, {
          onOneContainer: (_host: string, body: unknown) => body,
        } as never),
        Effect.provideService(CrewIntegration, {
          landingEvidence: (_host: string, assignment: string, base?: string | null) =>
            Effect.succeed(held[assignment] === (base ?? "HEAD") ? "c1" : null),
        } as never),
        Effect.provideService(CrewWorkspace, {
          recover: () => Effect.succeed({ _tag: "recovered", readded: [], setups: {}, unread: [] }),
        } as never),
        Effect.provideService(CrewChecks, {} as never),
      );
      const after = (...assignments: ReadonlyArray<string>) =>
        recover.run({
          conversationId: "crew:main",
          attempt: 1,
          payload: {
            host: "appdev",
            specs: [],
            landings: assignments.map((assignment) => ({ assignment, title: "", base: "piece" })),
          },
        } as never);
      expect(yield* after("aside", "merged")).toMatchObject({
        outcome: { value: { _tag: "recovered" } },
      });
      expect(yield* after("aside", "gone")).toMatchObject({
        outcome: { value: { _tag: "landings-lost", landings: [{ assignment: "gone" }] } },
      });
    }),
);

// witness: apps/server/src/zerops/crew/engine/effects/recover.ts | if (recovered.unread.includes(spec.handle)) continue; → if (false) continue;
it.effect(
  "CE-RECOVERUNREAD: A recovery run again sets up the copies that came back, never one git can't read; breaks: the unread copy's setup fails, and it stands failed after git is repaired",
  () =>
    Effect.gen(function* () {
      const ran: Array<string> = [];
      const recover = yield* makeRecover.pipe(
        Effect.provideService(CrewShell, {
          onOneContainer: (_host: string, body: unknown) => body,
        } as never),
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
