import { agentCard } from "@t3tools/shared/agentCards";
import { expect, it } from "vite-plus/test";

import { scheduleAskRequest, scheduleAskStanding } from "./scheduleAsk.logic";

const fence = (fields: Record<string, unknown>) =>
  JSON.stringify({
    title: "Update the dependencies every night",
    name: "Nightly dependency update",
    brief: "Update the dependencies, run the tests, and open a change when they pass.",
    ...fields,
  });

const requestOf = (fields: Record<string, unknown>) => {
  const ask = agentCard("schedule-ask", fence(fields));
  return ask === null ? null : scheduleAskRequest(ask, "Europe/Prague");
};

// witness: packages/shared/src/agentCards.ts | `${match[1]!.padStart(2, "0")}:${match[2]!}` → `${match[1]!}:${match[2]!}`
it("AK1: A schedule ask proposes the schedule its fence names, its weekday and its clock as HQ counts them and its zone the Mate's or else the person's, and a fence with no brief, a cadence HQ has not, a week with no day or a time off the clock proposes none; breaks: the card offers a schedule HQ refuses, or makes one on another day or at another time than the Mate proposed", () => {
  expect(requestOf({ every: "day", at: "3:00" })).toEqual({
    name: "Nightly dependency update",
    brief: "Update the dependencies, run the tests, and open a change when they pass.",
    rule: { every: "day", at: "03:00", timeZone: "Europe/Prague" },
  });
  expect(
    requestOf({ every: "week", day: "Sunday", at: "18:30", timeZone: "America/New_York" })?.rule,
  ).toEqual({ every: "week", day: 0, at: "18:30", timeZone: "America/New_York" });
  expect(requestOf({ every: "week", day: "monday", at: "09:00" })?.rule.day).toBe(1);
  expect(requestOf({ every: "weekday", at: "07:15" })?.rule).toEqual({
    every: "weekday",
    at: "07:15",
    timeZone: "Europe/Prague",
  });

  expect(requestOf({ every: "day", at: "03:00", brief: " " })).toBeNull();
  expect(requestOf({ every: "month", at: "03:00" })).toBeNull();
  expect(requestOf({ every: "week", at: "03:00" })).toBeNull();
  expect(requestOf({ every: "day", at: "24:00" })).toBeNull();
  expect(requestOf({ every: "day", at: "3pm" })).toBeNull();
  expect(agentCard("schedule-ask", "every night at three")).toBeNull();
});

// witness: apps/web/src/components/ask/scheduleAsk.logic.ts | if (action.acceptedSchedule !== undefined) → if (action.kind === "done")
it("AK-SCHEDULE: A card uses its own answer until the refreshed list says which rule exists.", () => {
  const request = requestOf({ every: "day", at: "08:00" })!;
  const other = { ...request, id: "b", name: "Other", nextAt: null };
  const edited = {
    ...other,
    name: request.name.toUpperCase(),
    brief: "Check updates",
    rule: { ...request.rule, at: "09:00" },
  };
  const known = { state: "known", held: [other], stale: false, checking: false } as const;
  const idle = { kind: "idle" } as const;
  const done = { kind: "done", verb: "schedule-make" } as const;
  const accepted = { ...done, acceptedSchedule: request.rule };
  const stale = { ...known, stale: true };
  const failed = { state: "failed", words: "Read failed" } as const;
  for (const [setting, action, word, made, press] of [
    [{ state: "unread" }, idle, "not-known", null, idle],
    [{ state: "reading" }, idle, "not-known", null, idle],
    [{ state: "withheld" }, idle, "not-known", undefined, idle],
    [stale, idle, "not-known", undefined, idle],
    [failed, idle, "not-known", undefined, idle],
    [known, done, "absent", undefined, idle],
    [stale, accepted, "accepted", { rule: request.rule }, idle],
    [failed, accepted, "accepted", { rule: request.rule }, idle],
    [known, { kind: "working", verb: "schedule-make" }, "working", undefined, { kind: "working" }],
    [
      known,
      { kind: "failed", words: "No" },
      "refused",
      undefined,
      { kind: "refused", words: "No" },
    ],
    [
      known,
      { kind: "unresolved", words: "Lost" },
      "unresolved",
      undefined,
      { kind: "refused", words: "Lost" },
    ],
    [{ ...known, held: [other, edited] }, done, "listed", edited, idle],
  ] as const) {
    const asked = { answered: false, lists: true };
    expect(scheduleAskStanding(request, { setting, action, revealed: null }, asked)).toEqual({
      word,
      made,
      press,
    });
  }
});

// witness: apps/web/src/components/ask/scheduleAsk.logic.ts | return answered ? standing("deleted", "deleted") : standing("absent", undefined); → return standing("absent", undefined);
it("AK-SCHEDULEEND: An answered schedule ask reads as deleted once HQ lists no schedule of its name, and as created to a person HQ lists no schedules to; until HQ answered both, and where it did not list them, nothing is claimed; breaks: a deleted schedule's card asks again as if nobody had answered it, or a standing one reads as deleted", () => {
  const request = requestOf({ every: "day", at: "08:00" })!;
  const held = { ...request, id: "a", nextAt: null };
  const known = { state: "known", stale: false, checking: false } as const;
  const word = (
    setting: Parameters<typeof scheduleAskStanding>[1]["setting"],
    answered: boolean | null,
    lists = true,
  ) =>
    scheduleAskStanding(
      request,
      { setting, action: { kind: "idle" }, revealed: null },
      { answered, lists },
    ).word;
  expect(word({ ...known, held: [held] }, true)).toBe("listed");
  expect(word({ ...known, held: [] }, true)).toBe("deleted");
  expect(word({ ...known, held: [] }, false)).toBe("absent");
  expect(word({ ...known, held: [] }, null)).toBe("not-known");
  expect(word({ ...known, held: [], stale: true }, true)).toBe("not-known");
  expect(word({ state: "reading" }, true)).toBe("not-known");
  expect(word({ state: "withheld" }, true, false)).toBe("created");
  expect(word({ state: "withheld" }, false, false)).toBe("not-known");
});
