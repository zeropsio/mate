import { agentCard } from "@t3tools/shared/agentCards";
import { expect, it } from "vite-plus/test";

import { scheduleFormRequest } from "../settings/taskSourcesSettings.logic";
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
  return ask === null ? null : scheduleAskRequest(ask, "Europe/Prague", "p", "t");
};

// witness: packages/shared/src/agentCards.ts | `${match[1]!.padStart(2, "0")}:${match[2]!}` → `${match[1]!}:${match[2]!}`
it("AK1: A schedule ask proposes the schedule its fence names, its weekday and its clock as HQ counts them and its zone the Mate's or else the person's, and a fence with no brief, a cadence HQ has not, a week with no day or a time off the clock proposes none; breaks: the card offers a schedule HQ refuses, or makes one on another day or at another time than the Mate proposed", () => {
  expect(requestOf({ every: "day", at: "3:00" })).toMatchObject({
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

const ask = agentCard("schedule-ask", fence({ every: "day", at: "08:00" }))!;
const card = `schedule:p:t:${ask.key}`;
const request = requestOf({ every: "day", at: "08:00" })!;
const other = { ...request, id: "b", card: "schedule:p:t:other", nextAt: null };
const edited = { ...other, id: "a", card, name: "Updates", rule: { ...request.rule, at: "09:00" } };
const known = {
  state: "known",
  held: [{ ...other, name: "Other" }],
  stale: false,
  checking: false,
  sequence: 2,
} as const;
const idle = { kind: "idle" } as const;
const approved = { answered: true, lists: true, after: 1 };

// witness: apps/web/src/components/settings/taskSourcesSettings.logic.ts | initial?.card ?? null → null
it("AK-CARDEDIT: An edited schedule keeps the original card key while manual setup answers no card.", () => {
  expect(request.card).toBe(card);
  const fields = { name: edited.name, brief: "A new brief", rule: edited.rule };
  expect(scheduleFormRequest(fields, request)).toEqual({ ...fields, card });
  expect(scheduleFormRequest(fields)).toEqual({ ...fields, card: null });
  expect(scheduleFormRequest(fields, scheduleFormRequest(request)).card).toBeNull();
});

// witness: apps/web/src/components/ask/scheduleAsk.logic.ts | action.kind === "working" && action.verb === "schedule-make" → action.kind === "working" && action.verb === "schedule-delete"
it("AK-SCHEDULE: A card shows its own press until HQ answers, without guessing which rule it made.", () => {
  const done = { kind: "done", verb: "schedule-make" } as const;
  const failed = { state: "failed", words: "Read failed" } as const;
  for (const [setting, action, word, made, press] of [
    [{ state: "unread" }, idle, "not-known", null, idle],
    [{ state: "reading" }, idle, "not-known", null, idle],
    [{ state: "withheld" }, idle, "not-known", undefined, idle],
    [{ ...known, stale: true }, idle, "not-known", undefined, idle],
    [failed, idle, "not-known", undefined, idle],
    [known, done, "created", "created", idle],
    [failed, done, "created", "created", idle],
    [known, { kind: "working", verb: "schedule-make" }, "working", undefined, { kind: "working" }],
    [
      known,
      { kind: "failed", verb: "schedule-make", words: "No" },
      "refused",
      undefined,
      { kind: "refused", words: "No" },
    ],
    [
      known,
      { kind: "unresolved", verb: "schedule-make", words: "Lost" },
      "unresolved",
      undefined,
      { kind: "refused", words: "Lost" },
    ],
  ] as const) {
    expect(
      scheduleAskStanding(
        request,
        { setting, action, revealed: null },
        { ...approved, answered: false },
      ),
    ).toEqual({ word, made, press });
  }
});

// witness: apps/web/src/components/ask/scheduleAsk.logic.ts | schedule.card === request.card → schedule.name === request.name
it("AK-SCHEDULEEND: Only the schedule bound to this card supplies its edited rule, even after a lost answer.", () => {
  for (const action of [
    idle,
    { kind: "failed", verb: "schedule-make", words: "Decided" },
    { kind: "unresolved", verb: "schedule-make", words: "Lost" },
  ] as const) {
    const setting = { ...known, held: [other, edited] };
    expect(
      scheduleAskStanding(request, { setting, action, revealed: null }, approved).made,
    ).toEqual(edited);
  }
  expect(
    scheduleAskStanding(
      request,
      { setting: { ...known, held: [other] }, action: idle, revealed: null },
      { ...approved, answered: false },
    ).word,
  ).toBe("absent");
});

// witness: apps/web/src/components/ask/scheduleAsk.logic.ts | setting.sequence > after → setting.sequence >= after
// witness: apps/web/src/components/ask/scheduleAsk.logic.ts | schedule.card != null || nameKey(schedule.name) !== nameKey(request.name) → schedule.card != null
it("AK-CARDREMOVED: Only a complete list started after approval proves deletion, and only an unbound schedule of the card's name leaves it uncertain.", () => {
  const word = (setting: Parameters<typeof scheduleAskStanding>[1]["setting"], lists = true) =>
    scheduleAskStanding(request, { setting, action: idle, revealed: null }, { ...approved, lists })
      .word;
  const empty = { ...known, held: [] };
  expect(word({ ...empty, sequence: 1 })).toBe("created");
  expect(word(empty)).toBe("deleted");
  expect(word(known)).toBe("deleted");
  expect(
    word({ ...known, held: [{ ...other, name: ` ${request.name.toUpperCase()}`, card: null }] }),
  ).toBe("created");
  expect(word({ ...known, held: [{ ...other, name: "By hand", card: null }] })).toBe("deleted");
  expect(word({ ...empty, stale: true })).toBe("created");
  expect(word({ ...empty, checking: true })).toBe("deleted");
  expect(word({ ...empty, unread: 1 })).toBe("created");
  expect(word({ state: "failed", words: "Lost" })).toBe("created");
  expect(word({ state: "withheld" }, false)).toBe("created");
});
