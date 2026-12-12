import { expect, it } from "@effect/vitest";
import { ConversationId } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { MateEngine, WakeRefused, type MateEngineService } from "../engine/MateEngine.ts";
import { inertMateEngine } from "../engine/testing/inertEngine.ts";
import { ProviderRuntimeEventBus } from "../spi/ProviderRuntimeEventBus.ts";
import {
  CHECK_PROCESS_LOOK,
  checkOf,
  checkWakeOf,
  checkProgressOf,
  make,
} from "./ZeropsCheckRelay.ts";
import { ZeropsSetup } from "./ZeropsSetup.ts";
import {
  parseZcpStatus,
  ZeropsZcpStatus,
  type ZcpCheck,
  type ZcpStatus,
} from "./ZeropsZcpStatus.ts";

/** One entry of zcp's `checks`, as zcp-b25's sample writes it. */
const entry = {
  app: "app-1",
  repo: "python-getting-started",
  number: 3,
  head: "aa71f03c0000000000000000000000000000beef",
  process: { pid: 4123, start: "2026-12-12T14:30:01.000Z" },
  callStartedAt: "2026-12-12T14:50:02.123Z",
  startedAt: "2026-12-12T14:50:03.456Z",
  state: "failed",
  since: "2026-12-12T14:55:41.002Z",
  endedAt: "2026-12-12T14:55:41.002Z",
  told: false,
  parts: [
    {
      hostname: "webstage",
      phase: "deploy",
      state: "failed",
      processId: "process-1",
      at: "2026-12-12T14:55:40.100Z",
      reason: "i: line 1: exec: gunicorn: not found",
    },
  ],
  outcome: "Draft #3 changes how its stage builds, and its stage check failed.",
};

const statusOf = (...checks: ReadonlyArray<unknown>): ZcpStatus => {
  const status = parseZcpStatus({ version: 1, checks });
  if (status === undefined) throw new Error("the status file did not read");
  return status;
};

const checkWith = (fields: Record<string, unknown>): ZcpCheck => {
  const [check] = statusOf({ ...entry, ...fields }).checks;
  if (check === undefined) throw new Error("the entry did not read");
  return check;
};

// witness: apps/server/src/zerops/ZeropsZcpStatus.ts | told: typeof told === "boolean" ? told : undefined, → told: told === true,
it("RH-CHECKREAD: zcp's Draft checks are read entry by entry with their parts, an entry without its Draft's head or number is left out, and a missing `told` stays unknown; breaks: an entry from a zcp that writes no `told` reads as not told and wakes the Mate with an outcome its call already returned", () => {
  const status = statusOf(
    entry,
    { ...entry, head: undefined },
    { ...entry, number: "3" },
    {
      ...entry,
      number: 4,
      told: undefined,
    },
  );
  expect(status.checks.map((check) => [check.number, check.told])).toEqual([
    [3, false],
    [4, undefined],
  ]);
  expect(checkProgressOf(checkWith({ state: "running" }))).toEqual({
    check: {
      number: 3,
      head: entry.head,
      state: "running",
      startedAt: entry.startedAt,
      since: entry.since,
      parts: [
        {
          hostname: "webstage",
          phase: "deploy",
          state: "failed",
          at: "2026-12-12T14:55:40.100Z",
          reason: "i: line 1: exec: gunicorn: not found",
        },
      ],
    },
  });
});

// witness: apps/server/src/zerops/ZeropsCheckRelay.ts | if (!(off <= SECTION_SKEW_MS)) continue; → if (!(off <= SECTION_SKEW_MS * 1000)) continue;
it("RH-CHECKCALL: A describe-change call follows the check zcp stamped with its own start, the nearest within seconds of it, and no other Draft's check while its own is not written yet; breaks: a call's card shows another Draft's parts, and the Mate is woken with that Draft's outcome", () => {
  const other = { ...entry, number: 5, callStartedAt: "2026-12-12T14:40:00.000Z" };
  const own = { ...entry, callStartedAt: "2026-12-12T14:50:03.000Z" };
  expect(checkOf(statusOf(other), "2026-12-12T14:50:02.000Z")).toBeUndefined();
  expect(checkOf(statusOf(other, own), "2026-12-12T14:50:02.000Z")?.number).toBe(3);
  expect(checkOf(undefined, "2026-12-12T14:50:02.000Z")).toBeUndefined();
});

// witness: apps/server/src/zerops/ZeropsCheckRelay.ts | if (check.told !== false) return undefined; → if (check.told === true) return undefined;
it("RH-CHECKWAKE: A Draft check wakes its conversation once it ends with an outcome its call did not return, with zcp's own outcome, or with the Mate server's words when its process died or left none, keyed by the Draft's app, number and head; and never while it runs, nor when its call returned the outcome or zcp says nothing of it; breaks: the Mate never learns its Draft's check failed, or is told twice", () => {
  const key = `app-1/3/${entry.head}`;
  const cases: ReadonlyArray<{
    readonly label: string;
    readonly fields: Record<string, unknown>;
    readonly gone: boolean;
    readonly expected: "none" | "outcome" | "own";
  }> = [
    {
      label: "running",
      fields: { state: "running", told: undefined },
      gone: false,
      expected: "none",
    },
    {
      label: "running, process gone",
      fields: { state: "running", told: undefined },
      gone: true,
      expected: "own",
    },
    { label: "failed, not told", fields: {}, gone: false, expected: "outcome" },
    { label: "passed, not told", fields: { state: "passed" }, gone: false, expected: "outcome" },
    {
      label: "passed, told",
      fields: { state: "passed", told: true },
      gone: false,
      expected: "none",
    },
    { label: "failed, told unknown", fields: { told: undefined }, gone: false, expected: "none" },
    {
      label: "unfinished, no outcome",
      fields: { state: "unfinished", outcome: "" },
      gone: false,
      expected: "own",
    },
  ];
  for (const { label, fields, gone, expected } of cases) {
    const owed = checkWakeOf(checkWith(fields), gone);
    if (expected === "none") {
      expect(owed, label).toBeUndefined();
      continue;
    }
    expect(owed?.key, label).toBe(key);
    if (expected === "outcome") expect(owed?.text, label).toBe(entry.outcome);
    else expect(owed?.text, label).toContain("Draft #3");
    if (expected === "own") expect(owed?.text, label).not.toBe(entry.outcome);
  }
});

/** A second passes, a step at a time: a fiber the relay forks runs within it. */
const settle = Effect.gen(function* () {
  for (let step = 0; step < 10; step++) {
    yield* TestClock.adjust("100 millis");
    yield* Effect.yieldNow;
  }
});

/** The relay over fakes: zcp's file holds `entry`, the record holds its call, made before this server. */
const relayOver = (input: {
  readonly check: Record<string, unknown>;
  readonly gone: (look: number) => boolean;
  readonly opening?: Deferred.Deferred<void>;
}) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(Date.parse("2026-12-12T15:30:00.000Z"));
    const wakes: Array<{ readonly key: string; readonly text: string }> = [];
    let looks = 0;
    let opened = false;
    if (input.opening !== undefined)
      yield* Effect.forkScoped(
        Deferred.await(input.opening).pipe(
          Effect.andThen(
            Effect.sync(() => {
              opened = true;
            }),
          ),
        ),
      );
    const conversationId = ConversationId.make("conversation-1");
    const engine: MateEngineService = {
      ...inertMateEngine,
      callsOf: ({ from, to }) =>
        Effect.succeed(
          [Date.parse(entry.callStartedAt) - 40]
            .filter((at) => at >= from && at <= to)
            .map((at) => ({ conversationId, itemId: "item-1", at, providerTurnId: "turn-1" })),
        ),
      runOf: (find) =>
        Effect.succeed(
          "providerTurnId" in find && find.providerTurnId === "turn-1"
            ? ({ principal: { kind: "mate" } } as never)
            : undefined,
        ),
      admitted: input.opening === undefined ? Effect.void : Deferred.await(input.opening),
      // The fence refuses a wake until it opens, as the engine's does.
      wake: (request) =>
        input.opening !== undefined && !opened
          ? Effect.fail(
              new WakeRefused({ message: "Update ready; waiting for your work to finish." }),
            )
          : Effect.sync(() => {
              wakes.push({ key: request.key, text: request.text });
              return { wakeId: "w" as never };
            }),
    };
    const status = statusOf({ ...entry, ...input.check });
    yield* make.pipe(
      Effect.provideService(MateEngine, engine),
      Effect.provideService(ZeropsZcpStatus, {
        named: true,
        current: Effect.succeed(status),
        changes: Effect.succeed({ next: Effect.never }),
      } as never),
      Effect.provideService(ZeropsSetup, {
        processGone: () => Effect.sync(() => input.gone(looks++)),
      } as never),
      Effect.provideService(ProviderRuntimeEventBus, { events: Stream.never } as never),
    );
    return { wakes, looks: () => looks };
  });

// witness: apps/server/src/zerops/ZeropsCheckRelay.ts | yield* call.watching === true → yield* call.watching === "never"
it.effect(
  "RH-CHECKRESTART: A Draft check a restart of the Mate server left behind is taken up at its boot from the record's call, and its conversation is woken once its process is gone, even when zcp never writes the file again; breaks: a check whose zcp died with the agent's CLI (a Mate update mid-check) stays 'running' and its Mate is never told",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const key = `app-1/3/${entry.head}`;
        const dead = yield* relayOver({
          check: { state: "running", told: false },
          gone: () => true,
        });
        yield* settle;
        expect(dead.wakes.map((wake) => wake.key)).toEqual([key]);
        expect(dead.wakes[0]?.text).toContain("Draft #3");
        // Alive at boot, gone a while later with no write: read again on its own, then told once.
        const later = yield* relayOver({
          check: { state: "running", told: false },
          gone: (look) => look >= 2,
        });
        yield* settle;
        expect(later.wakes).toEqual([]);
        for (let second = 0; second < 45; second++) yield* settle;
        expect(later.wakes.map((wake) => wake.key)).toEqual([key]);
        // Its end ends the timer: the process is not looked at again.
        const looked = later.looks();
        for (let second = 0; second < 45; second++) yield* settle;
        expect(later.looks()).toBe(looked);
        // Ended, not told, at a candidate boot whose fence is closed: woken once at its opening.
        const opening = yield* Deferred.make<void>();
        const held = yield* relayOver({ check: {}, gone: () => false, opening });
        for (let second = 0; second < 45; second++) yield* settle;
        expect(held.wakes).toEqual([]);
        yield* Deferred.succeed(opening, undefined);
        yield* settle;
        expect(held.wakes).toEqual([{ key, text: entry.outcome }]);
        // A check whose call returned its outcome is not taken up.
        const told = yield* relayOver({ check: { told: true }, gone: () => true });
        yield* TestClock.adjust(CHECK_PROCESS_LOOK);
        expect(told.wakes).toEqual([]);
      }),
    ),
);
