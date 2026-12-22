import { expect, it } from "@effect/vitest";
import type { StandUpVerdict } from "@t3tools/contracts";
import { ConversationId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import { verdictHandOver } from "./zeropsSetupSteps.ts";

const main = ConversationId.make("main");
const verdict: StandUpVerdict = { headline: "failed", rows: [] };
const FIRST = "2026-12-22T01:00:00Z";
const LATER = "2026-12-22T02:00:00Z";

// witness: apps/server/src/zerops/zeropsSetupSteps.ts | if (run.end === null || run.reachedAgent !== false) → if (run.end === null)
it.effect(
  "RH-HANDOVER: A setup's failure stands handed over once its turn reached the agent, however that turn ended, and is open again with the reason where the turn never did; the same failure of a later stand-up is open anew; breaks: a turn cut after it started offers the hand-over again and the press does nothing, or an old hand-over hides a new failure",
  () =>
    Effect.gen(function* () {
      type End = { readonly kind: string; readonly reason: string } | null;
      const runs = new Map<string, { readonly end: End; readonly reachedAgent: boolean }>();
      const runOf = ({ wakeId }: { readonly wakeId: string }) =>
        Effect.sync(() => runs.get(wakeId));
      const at = (startedAt: string) => verdictHandOver(runOf, main, startedAt, verdict);
      const ends = (startedAt: string, reachedAgent: boolean, end: End) =>
        Effect.map(at(startedAt), (stands) => {
          if (stands.kind === "open") runs.set(stands.next.wakeId, { end, reachedAgent });
        });

      yield* ends(FIRST, false, { kind: "failed", reason: "no agent is signed in" });
      expect(yield* at(FIRST)).toMatchObject({
        kind: "open",
        words: "The agent's turn ended before it started: no agent is signed in",
      });
      yield* ends(FIRST, true, { kind: "failed", reason: "the agent stopped" });
      expect(yield* at(FIRST)).toEqual({ kind: "went", settled: true });
      expect(yield* at(LATER)).toMatchObject({ kind: "open", words: null });
      yield* ends(LATER, false, null);
      expect(yield* at(LATER)).toEqual({ kind: "went", settled: false });
    }),
);
