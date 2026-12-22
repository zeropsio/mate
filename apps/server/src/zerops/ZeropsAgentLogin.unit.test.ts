import { expect, it } from "@effect/vitest";
import { ZeropsUserId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { make, type ZeropsAgentLoginOptions } from "./ZeropsAgentLogin.ts";
import { memorySignInStore } from "./zeropsSignIns.ts";

const EVA = ZeropsUserId.make("eva");
const unused = {} as never;

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | (yield* signIns.signedAt)[key] !== kept) return; → true) return;
it.effect(
  "RH-CREDENTIAL-GONE: A login whose credential goes stops being its signer's once the absence stands, still named as theirs last; one whose credential comes back stays theirs",
  () =>
    Effect.gen(function* () {
      const signIns = yield* memorySignInStore();
      yield* signIns.save("claude-code", { by: EVA });
      yield* signIns.save("codex", { by: EVA });
      const held = yield* Queue.unbounded<ReadonlyArray<readonly [string, boolean]>>();
      const options: ZeropsAgentLoginOptions = {
        terminalManager: unused,
        zeropsAgentAuth: unused,
        homes: unused,
        isZeropsEnvironment: true,
        signIns,
        credentialsHeld: Stream.fromQueue(held),
      };
      yield* make(options);

      yield* Queue.offer(held, [
        ["claude-code", true],
        ["codex", true],
      ]);
      yield* Queue.offer(held, [
        ["claude-code", false],
        ["codex", false],
      ]);
      yield* Queue.offer(held, [["codex", true]]);
      yield* TestClock.adjust("11 seconds");

      expect(yield* signIns.load).toEqual({ codex: { by: EVA } });
      expect(yield* signIns.lastSigners).toEqual({ "claude-code": EVA, codex: EVA });
    }).pipe(Effect.scoped),
);
