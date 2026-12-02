import { expect, it } from "vite-plus/test";

import {
  CREW_BOARD_TASK_UNREAD,
  CREW_BUILDS_ON_MAIN,
} from "@t3tools/client-runtime/zerops/crew/phrases";

import { crewRunStanding, crewWhereLine } from "./crew/CrewHead.logic";

const MINUTE = 60_000;
const READ_AT = Date.parse("2026-11-27T10:00:00Z");

// witness: apps/web/src/components/zerops/crew/CrewHead.logic.ts | const working = input.workingCount > 0 || run.countingFrom != null; → const working = atWork(input);
it("MN124: A running crew is at work only while a crewmate's turn runs, its clock running on from when its Mate read it; with no turn running, a task left midway included, it waits on the person when something does, its clock standing; breaks: the Crew tab says the crew works on its own while it waits on the person and its clock stands still", () => {
  const run = { elapsedMs: 12 * MINUTE, countingFrom: "2026-11-27T10:00:00.000Z" };
  const standing = { ...run, countingFrom: null };
  const later = READ_AT + 5 * MINUTE;
  expect([
    crewRunStanding(run, {
      workingCount: 1,
      tasks: [{ state: "working" }],
      waitsOnYou: true,
      nowMs: later,
    }),
    crewRunStanding(standing, {
      workingCount: 0,
      tasks: [{ state: "working" }],
      waitsOnYou: true,
      nowMs: later,
    }),
    crewRunStanding(standing, {
      workingCount: 0,
      tasks: [{ state: "checking" }],
      waitsOnYou: false,
      nowMs: later,
    }),
  ]).toEqual([
    { at: "working", elapsedMs: 17 * MINUTE },
    { at: "waiting-on-you", elapsedMs: 12 * MINUTE },
    { at: "between", elapsedMs: 12 * MINUTE },
  ]);
});

// witness: apps/web/src/components/zerops/crew/CrewHead.logic.ts | words: draft?.words ?? CREW_BUILDS_ON_MAIN, → words: CREW_BUILDS_ON_MAIN,
it("MN352: The Crew tab's head always says where the crew builds — the Draft its run works in, or where the next run would build as the crew card says it, else on main — and, while its run is for a Board task, that task by its title, or as its Board task while the Board is unread; breaks: the head names main while the run works in a Draft, or drops the task the run is for", () => {
  const inDraft = { words: "Builds in Draft · Seasons", closed: false };
  const closed = { words: "That Draft is no longer open", closed: true };
  expect([
    crewWhereLine(null, null),
    crewWhereLine(inDraft, null),
    crewWhereLine(null, { title: "Fix the sign-in redirect" }),
    crewWhereLine(closed, { title: null }),
  ]).toEqual([
    { words: CREW_BUILDS_ON_MAIN, task: null },
    { words: inDraft.words, task: null },
    { words: CREW_BUILDS_ON_MAIN, task: "“Fix the sign-in redirect”" },
    { words: closed.words, task: CREW_BOARD_TASK_UNREAD },
  ]);
});
