import { expect, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as TestClock from "effect/testing/TestClock";

import { liveZerops } from "../__fixtures__/account.ts";
import { accountOf } from "../__fixtures__/operations.ts";
import type { OperationIntent, OperationReceipt } from "../model.ts";
import { operationProgressOf } from "../projections/operation.ts";
import { readsOfState } from "../store.ts";
import { makeOperations, type OperationExecutor, type SubmissionFault } from "./coordinator.ts";
import type { RegisteredOperationKind } from "./kind.ts";

const kinds: ReadonlyArray<RegisteredOperationKind> = [
  { kind: "press", executor: "hq", replayByRequestId: true, reflected: () => false },
  { kind: "press-once", executor: "hq", reflected: () => false },
];
const receipt = (requestId: string): OperationReceipt => ({
  requestId,
  operationId: "op-1",
  executor: "hq",
  affected: [],
  handles: ["op-1"],
  acceptance: { kind: "accepted" },
  outcome: { kind: "pending" },
});
const LOST: SubmissionFault = { outcome: "uncertain-acceptance", message: "No answer." };
const AWAY: SubmissionFault = { outcome: "transient", message: "The connection failed." };
const REFUSED: SubmissionFault = {
  outcome: "definitive-refusal",
  message: "The release moved on.",
};

/** A press the owner answers with `answers` in turn (`null`: taken), then the last one for ever. */
function press(kind: string, answers: ReadonlyArray<SubmissionFault | null>) {
  const store = accountOf(liveZerops({ running: [] }));
  const sent: string[] = [];
  const executor: OperationExecutor = {
    submit: (id) =>
      Effect.suspend((): ReturnType<OperationExecutor["submit"]> => {
        sent.push(id);
        const answer = answers[Math.min(sent.length, answers.length) - 1] ?? null;
        return answer === null ? Effect.succeed(receipt(id)) : Effect.fail(answer);
      }),
  };
  const operations = makeOperations({
    store,
    kinds,
    executors: { hq: executor },
    makeId: () => "r1",
  });
  return {
    sent,
    submit: operations.submit({ kind } as unknown as OperationIntent),
    retry: operations.retry("r1"),
    progress: () => operationProgressOf(kinds).derive(readsOfState(store.state()), "r1"),
  };
}

// witness: packages/client-runtime/src/data/operations/coordinator.ts | ? sendAgain(requestId, intent) → ? reconcile(requestId, intent, resend, false)
it.effect(
  "OP-RESEND: A press whose answer was lost leaves again by itself under its own id, over an owner out of reach, and ends as the owner answers it; breaks: a phone going from Wi-Fi to mobile data at Release leaves the person with a check Mate could make",
  () =>
    Effect.gen(function* () {
      const taken = press("press", [LOST, AWAY, null]);
      const pressed = yield* Effect.forkChild(taken.submit);
      yield* TestClock.adjust(1_000);
      expect(taken.sent).toEqual(["r1", "r1"]);
      expect(taken.progress()).toEqual({ stage: "uncertain", next: "asking-owner" });
      yield* TestClock.adjust(3_000);
      yield* Fiber.join(pressed);
      expect(taken.sent).toEqual(["r1", "r1", "r1"]);
      expect(taken.progress()).toMatchObject({ stage: "accepted", operationId: "op-1" });

      const refused = press("press", [LOST, REFUSED]);
      const asked = yield* Effect.forkChild(refused.submit);
      yield* TestClock.adjust(1_000);
      yield* Fiber.join(asked);
      expect(refused.progress()).toMatchObject({
        stage: "refused",
        reason: "The release moved on.",
      });
    }),
);

const HELD: SubmissionFault = {
  outcome: "definitive-refusal",
  message: "HQ is not answering.",
  writeNotSent: true,
};

// witness: packages/client-runtime/src/data/operations/coordinator.ts | "writeNotSent" in fault && fault.writeNotSent === true; → false;
it.effect(
  "OP-RESEND-HELD: A lost press stays unconfirmed while a send again is held back before it leaves, and ends as the owner answers it; breaks: a roll back HQ made is said as one that did not happen, and the next press makes a second",
  () =>
    Effect.gen(function* () {
      const taken = press("press", [LOST, HELD, null]);
      const pressed = yield* Effect.forkChild(taken.submit);
      yield* TestClock.adjust(60_000);
      yield* Fiber.join(pressed);
      expect(taken.sent).toEqual(["r1", "r1", "r1"]);
      expect(taken.progress()).toMatchObject({ stage: "accepted", operationId: "op-1" });

      const away = press("press", [LOST, HELD]);
      const asked = yield* Effect.forkChild(away.submit);
      yield* TestClock.adjust(60_000);
      yield* Fiber.join(asked);
      expect(away.progress()).toEqual({ stage: "uncertain", next: "ask-owner-again" });
      yield* away.retry;
      expect(away.progress()).toEqual({ stage: "uncertain", next: "ask-owner-again" });

      // Held at the first send, nothing left: the press says so.
      const held = press("press", [HELD]);
      yield* held.submit;
      expect(held.progress()).toMatchObject({ stage: "refused", notSent: true });
    }),
);

// witness: packages/client-runtime/src/data/operations/coordinator.ts | return press || replays(kindOf(intent), intent) → return press || kindOf(intent).kind !== ""
it.effect(
  "OP-RESEND-ENDS: With no answer in a minute the press is the person's again, never said as not taken, and an owner that would do it twice is never sent it again; breaks: the slider turns for ever, or one press makes two of what it asked",
  () =>
    Effect.gen(function* () {
      const away = press("press", [LOST, AWAY]);
      const pressed = yield* Effect.forkChild(away.submit);
      yield* TestClock.adjust(60_000);
      yield* Fiber.join(pressed);
      expect(away.sent).toHaveLength(5);
      expect(away.progress()).toEqual({ stage: "uncertain", next: "ask-owner-again" });

      const once = press("press-once", [LOST, null]);
      yield* Effect.forkChild(once.submit);
      yield* TestClock.adjust(60_000);
      expect(once.sent).toEqual(["r1"]);
      expect(once.progress()).toEqual({ stage: "uncertain", next: "ask-owner-again" });
    }),
);

// witness: packages/client-runtime/src/data/operations/coordinator.ts | if ((yield* Clock.currentTimeMillis) - lostAt > RESEND_WITHIN_MS) break; → if (false) break;
it.effect(
  "OP-RESEND-SLEPT: A press whose wait outlasted the minute, on a laptop that slept, is not sent again and is the person's; breaks: a release pressed in the evening leaves again in the morning when the lid opens",
  () =>
    Effect.gen(function* () {
      const real = yield* Clock.Clock;
      let now = 0;
      const slept: Clock.Clock = {
        ...real,
        currentTimeMillisUnsafe: () => now,
        currentTimeMillis: Effect.sync(() => now),
        sleep: () =>
          Effect.sync(() => {
            now += 8 * 3_600_000;
          }),
      };
      const taken = press("press", [LOST, null]);
      yield* taken.submit.pipe(Effect.provideService(Clock.Clock, slept));
      expect(taken.sent).toEqual(["r1"]);
      expect(taken.progress()).toEqual({ stage: "uncertain", next: "ask-owner-again" });
    }),
);
