import type { CrewPulse } from "@t3tools/contracts";
import type { CrewDigest } from "@t3tools/shared/mateLink";
import { expect, it } from "vite-plus/test";

import { digestCrewPulses, mateCrewPulse } from "./crewPulse.ts";

const SINCE = "2026-12-21T20:00:00.000Z";

const pulse = (kind: CrewPulse["kind"], fields: Partial<CrewPulse> = {}): CrewPulse => ({
  kind,
  since: SINCE,
  who: [],
  ...fields,
});

const mate = (handle: string, lead = false) => ({
  handle,
  displayName: handle[0]!.toUpperCase() + handle.slice(1),
  tint: "violet",
  lead,
  threadId: null,
  threadKind: null,
  loginKey: null,
});

type Row = NonNullable<CrewDigest["crews"]>[number];

const digest = (crews: ReadonlyArray<Row>, fields: Partial<CrewDigest> = {}): CrewDigest => ({
  crewmates: [mate("ines", true), mate("theo"), mate("juno"), mate("pax")],
  others: [{ handle: "bo", displayName: "Bo", tint: "coral", lead: true }],
  attention: [],
  readyTasks: [],
  personLands: false,
  crews: [...crews],
  ...fields,
});

const row = (crew: string, of: CrewPulse, done = 0): Row => ({
  crew,
  name: `${crew} crew`,
  pulse: of,
  progress: { done, total: 9 },
});

const lines = (read: CrewDigest, owner: string | null = null) =>
  digestCrewPulses({ digest: read, mateName: "Lark", owner });

// witness: packages/client-runtime/src/zerops/crew/crewPulse.ts |       : working.length > 0 →       : working.length > 9
it("CA-LINEFACES: A crew's line draws who has a turn running now, three at most with the rest counted, and its lead at rest while nobody works; breaks: a crew at work shows the faces of who sits first and nobody can tell who works", () => {
  const facesOf = (of: CrewPulse) => {
    const [line] = lines(digest([row("main", of)]));
    return [line?.faces.map(({ key, state }) => `${key} ${state}`), line?.more, line?.words];
  };
  expect([
    facesOf(pulse("works", { who: ["theo"] })),
    facesOf(pulse("works", { who: ["ines", "theo", "juno", "pax"] })),
    facesOf(pulse("waits", { on: "update" })),
  ]).toEqual([
    [["theo working"], 0, "Theo is working"],
    [["ines working", "theo working", "juno working"], 1, "4 working"],
    [["ines idle"], 0, "Waits for Lark's update"],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPulse.ts | const FIRST: Readonly<Record<CrewPulseState, number>> = { asks: 0, works: 1, still: 2, waits: 3 }; → const FIRST: Readonly<Record<CrewPulseState, number>> = { asks: 1, works: 0, still: 2, waits: 3 };
it("CA-ONELINE: A Mate with several crews has one line: the crew that needs its reader, else the one at work, else one that stands, and one up next only alone; breaks: the crew that asks is hidden behind the one at work, or the one at work behind the one waiting its turn", () => {
  const working = row("main", pulse("works", { who: ["theo"] }));
  const next = row("side", pulse("waits", { on: "crew", behind: "main crew" }));
  const paused = row("third", pulse("waits", { on: "paused" }));
  const asking = { attention: [{ id: "side/q", kind: "question", handle: "bo", crew: "side" }] };
  const first = (read: CrewDigest, owner: string | null = null) => {
    const line = mateCrewPulse(lines(read, owner));
    return [line?.crewId, line?.state, line?.words];
  };
  expect([
    first(digest([next, working])),
    first(digest([working, next], asking)),
    first(digest([working, next], asking), "Dana"),
    first(digest([next, paused])),
    first(digest([next])),
    mateCrewPulse(lines(digest([]))),
  ]).toEqual([
    ["main", "works", "Theo is working"],
    ["side", "asks", "Bo asks you something"],
    ["main", "works", "Theo is working"],
    ["third", "waits", "Paused"],
    ["side", "waits", "Up next, after main crew"],
    null,
  ]);
});
