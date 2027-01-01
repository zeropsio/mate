import {
  ProviderInstanceId,
  type ServerProviderUsageLimits,
  type ServerProviderUsageWindow,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import { expect, it } from "@effect/vitest";

import { CrewWorld, OPTIONS, OTHER, home, newTask, reader } from "./testing/crewDecideFixture.ts";
import { movedPlanUsage, planUsageReadings } from "./planUsage.ts";
import { loginHold } from "./state.ts";

const NOW = Date.parse("2026-10-11T08:20:00.000Z");

const window = (
  id: string,
  usedPercent: number,
  resetsAt = "2026-10-11T11:00:00.000Z",
): ServerProviderUsageWindow => ({
  id,
  kind: id === "five_hour" ? "session" : "weekly",
  label: id,
  usedPercent,
  resetsAt,
});

const usage = (
  windows: ReadonlyArray<ServerProviderUsageWindow>,
  unavailable?: ServerProviderUsageLimits["unavailable"],
): ServerProviderUsageLimits => ({
  checkedAt: "2026-10-11T08:19:48.000Z",
  windows,
  ...(unavailable === undefined ? {} : { unavailable }),
});

/** The account's windows as the plan read in the H10 run: Session 23 %, Weekly 39 %. */
const PLAN_23_39 = usage([
  window("five_hour", 23),
  window("seven_day", 39, "2026-10-14T15:00:00.000Z"),
  window("seven_day_fable", 0, "2026-10-14T15:00:00.000Z"),
]);

interface Row {
  readonly name: string;
  /** A reading the crew kept from before, as a restart leaves it. */
  readonly earlier?: number;
  readonly usage: ServerProviderUsageLimits | undefined;
  /** The login holds its crewmates at the stop. */
  readonly held: boolean;
}

const rows: ReadonlyArray<Row> = [
  { name: "the plan at 23 % / 39 %", usage: PLAN_23_39, held: false },
  {
    name: "the plan at 23 % / 39 % after a reading of 100 % kept from before",
    earlier: 100,
    usage: PLAN_23_39,
    held: false,
  },
  { name: "a window at 79 %", usage: usage([window("seven_day", 79)]), held: false },
  {
    name: "a window at 85 % that has since reset",
    usage: usage([window("five_hour", 85, "2026-10-11T08:00:00.000Z"), window("seven_day", 39)]),
    held: false,
  },
  {
    name: "an agent that reports no usage, after a reading of 100 % kept from before",
    earlier: 100,
    usage: undefined,
    held: false,
  },
  {
    name: "an account that can never report usage",
    earlier: 100,
    usage: usage([], { reason: "unsupported" }),
    held: false,
  },
  {
    name: "a window at 80 %",
    usage: usage([window("five_hour", 23), window("seven_day", 80)]),
    held: true,
  },
  { name: "a window at 85 %", usage: usage([window("five_hour", 85)]), held: true },
];

// witness: apps/server/src/zerops/crew/engine/planUsage.ts | window.resetsAt > nowMs) → window.resetsAt < nowMs)
it("CD27: A login holds its crewmates at the run's usage stop only when the fullest window of its plan still open reaches the stop, and the run itself runs on; a window that has reset, a login that reports no usage and a reading kept from before never hold it", () => {
  for (const { name, earlier, usage: limits, held } of rows) {
    const w = new CrewWorld();
    w.apply(home(reader("reviewer")));
    if (earlier !== undefined) {
      w.tell({
        _tag: "Gauge",
        login: "claudeAgent",
        windows: [{ percent: earlier, resetsAt: null }],
      });
    }
    w.tell({
      _tag: "Gauge",
      login: "claudeAgent",
      windows: movedPlanUsage(
        [{ instanceId: ProviderInstanceId.make("claudeAgent"), usageLimits: limits }],
        NOW,
        new Map(),
      )[0]!.windows,
    });
    w.press({ _tag: "start", ...OPTIONS, stopAtUsagePercent: 80 }, OTHER);
    w.quiet();
    newTask(w, "reviewer", "Read it");
    expect([w.state.run?.state, loginHold(w.state, "claudeAgent")?.kind ?? null], name).toEqual(
      held ? ["running", "stop"] : ["running", null],
    );
  }
});

// witness: apps/server/src/zerops/crew/engine/planUsage.ts | const told = new Map<string, ReadonlyArray<UsageWindow>>(); → const told = ((globalThis as any).told ??= new Map<string, ReadonlyArray<UsageWindow>>());
it.effect(
  "CD-TWOCREWS: Two crews on one login both hear the reading that reaches the usage stop, and both hold their crewmates; breaks: the crew that started second spends past the stop its person set",
  () =>
    Effect.gen(function* () {
      const readings = planUsageReadings(
        Effect.succeed([
          {
            instanceId: ProviderInstanceId.make("claudeAgent"),
            usageLimits: usage([window("seven_day", 85, "2999-01-01T00:00:00.000Z")]),
          },
        ]),
        Stream.empty,
      );
      for (const crew of ["first", "second"]) {
        const w = new CrewWorld();
        w.apply(home(reader("reviewer")));
        for (const reading of yield* Stream.runCollect(readings))
          w.tell({ _tag: "Gauge", ...reading });
        w.press({ _tag: "start", ...OPTIONS, stopAtUsagePercent: 80 }, OTHER);
        w.quiet();
        newTask(w, "reviewer", "Read it");
        expect(loginHold(w.state, "claudeAgent")?.kind, crew).toBe("stop");
      }
    }),
);

// witness: apps/server/src/zerops/crew/engine/planUsage.ts | Math.abs(resetsAt - other.resetsAt) < SAME_RENEWAL_MS → resetsAt === other.resetsAt
it("CD-USAGESTILL: A plan's reading is told again only once its figure or its renewal really moves; breaks: an agent whose answers put one renewal a second apart has the crew record a reading with each", () => {
  const told = new Map();
  const readings = (
    [
      [54, "2026-10-14T15:00:03.000Z"],
      [54, "2026-10-14T15:00:04.000Z"],
      [54, "2026-10-14T15:00:03.000Z"],
      [55, "2026-10-14T15:00:04.000Z"],
      [55, "2026-10-14T20:00:04.000Z"],
    ] as const
  ).map(
    ([percent, resetsAt]) =>
      movedPlanUsage(
        [
          {
            instanceId: ProviderInstanceId.make("codex"),
            usageLimits: usage([window("primary", percent, resetsAt)]),
          },
        ],
        NOW,
        told,
      ).length,
  );
  expect(readings).toEqual([1, 0, 0, 1, 1]);
});
