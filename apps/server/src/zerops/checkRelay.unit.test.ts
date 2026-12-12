import { expect, it } from "@effect/vitest";

import { checkOf, checkWakeOf, checkProgressOf } from "./ZeropsCheckRelay.ts";
import { parseZcpStatus, type ZcpCheck, type ZcpStatus } from "./ZeropsZcpStatus.ts";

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
