import type { CrewMemberKind } from "@t3tools/contracts";
import { projectDesignsIn } from "@t3tools/shared/design/format";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { crewLane } from "./CrewDefinition.ts";
import {
  applyMemoryOp,
  copyOf,
  crewPacketInput,
  makeOver,
  recordLessons,
  type CrewMemoryEntry,
} from "./CrewMemory.ts";
import type { CrewPromptMember } from "./crewPrompt.ts";
import type { CrewThreadMember } from "./crewSeams.ts";
import { CrewShell } from "./CrewShell.ts";
import {
  crewResumeDelta,
  crewStatePacket,
  type PacketInput,
  type PacketTask,
} from "./CrewPacket.ts";

const NOW = "2026-09-27T20:00:00.000Z";
const CTX = { assignment: "a-12", now: NOW, head: "abc123" } as const;

const entry = (
  overrides: Partial<CrewMemoryEntry> & Pick<CrewMemoryEntry, "id">,
): CrewMemoryEntry => ({
  kind: "decision",
  topic: "api",
  text: "Scores are integers.",
  paths: [],
  verifiedAt: null,
  fromAssignment: "a-3",
  updatedAt: "2026-09-20T10:00:00.000Z",
  ...overrides,
});

const task: PacketTask = {
  number: 12,
  title: "Add pagination",
  brief: "Add cursor pagination to /api/items.",
  doneWhen: "`npm test` passes; the list pages by 20.",
  state: "working",
  attempt: 2,
  dispatchCommit: "a1b2c3d",
};
const ground = {
  tip: "e4f5a6b",
  status: [" M src/api/items.ts"],
  diffstat: [" src/api/items.ts | 12 ++++++------"],
  lastCheck: "passed: npm test",
  resets: ["reset to a1b2c3d at dispatch"],
};

const base: PacketInput = {
  seq: 42,
  task,
  ground,
  handoff: "state: cursor type added\nnext step: wire the route",
  index: [
    { id: "d1", kind: "decision", text: "Cursors are opaque base64 strings.", stale: false },
    { id: "f1", kind: "fact", text: "items.ts owns the query.", stale: true },
  ],
  indexSize: 2,
  notes: [],
  notesSize: 0,
  unfiled: [{ id: "u1", text: "The test db resets per file." }],
  unfiledSize: 1,
};

// witness: apps/server/src/zerops/crew/CrewPacket.ts | while (packet.length > CREW_PACKET_MAX && indexShown > 0) → while (packet.length > CREW_PACKET_MAX && indexShown > 1)
it("CM35: A crewmate's state packet stays within 8,000 characters, giving up memory index entries before diffstat lines, and its resume delta within 1,000", () => {
  const bigIndex = Array.from({ length: 200 }, (_, index) => ({
    id: `m${index}`,
    kind: "lesson",
    text: `Lesson number ${index} ${"x".repeat(150)}`,
    stale: false,
  }));
  const bigDiffstat = Array.from(
    { length: 400 },
    (_, index) => ` src/module${index}/file.ts | 3 ++-`,
  );

  const packet = crewStatePacket({
    ...base,
    ground: { ...ground, diffstat: bigDiffstat.slice(0, 5) },
    index: bigIndex,
  });
  expect(packet.length).toBeLessThanOrEqual(8_000);
  expect(packet).toContain(" src/module4/file.ts | 3 ++-");
  expect(packet).toContain(bigIndex[0]!.text);
  expect(packet).not.toContain(bigIndex[199]!.text);

  const trimmed = crewStatePacket({
    ...base,
    ground: { ...ground, diffstat: bigDiffstat },
    handoff: "h".repeat(5_000),
    index: bigIndex,
  });
  expect(trimmed.length).toBeLessThanOrEqual(8_000);
  expect(trimmed).not.toContain(bigIndex[0]!.text);
  expect(trimmed).toContain(" src/module0/file.ts | 3 ++-");
  expect(trimmed).not.toContain(" src/module399/file.ts | 3 ++-");
  const delta = crewResumeDelta({
    seq: 44,
    task,
    ground: {
      ...ground,
      status: Array.from({ length: 200 }, (_, index) => `?? new${index}.ts`),
      diffstat: Array.from({ length: 200 }, (_, index) => ` f${index}.ts | 1 +`),
    },
  });
  expect(delta.length).toBeLessThanOrEqual(1_000);
});

// witness: apps/server/src/zerops/crew/CrewPacket.ts | return `Ground truth unavailable: ${ground.unavailable}`; → return "Ground truth unavailable";
it("CM36: A crewmate's state packet names ground truth it could not read, with the reason, instead of leaving it out", () => {
  const packet = crewStatePacket({ ...base, ground: { unavailable: "ssh timed out after 5 s" } });
  expect(packet).toContain("ssh timed out after 5 s");
});

/** A crewmate of `kind` whose prompt the directory shaped as `shaped`. */
const crewmate = (kind: CrewMemberKind, shaped: CrewPromptMember) => ({
  kind,
  prompt: {
    member: shaped,
    brief: { title: "Snake", text: "Build a snake game.", doneWhen: [] },
    briefVersion: 1,
    job: "The API.",
    jobVersion: 1,
    memory: true,
  },
});

// witness: apps/server/src/zerops/crew/CrewMemory.ts | if (member.kind !== "writer") return { kind: "none" }; → if (member.prompt.member.kind !== "writer") return { kind: "none" };
it("CM61: A writer's packet reads its own copy on its host, and a writer whose copy is not ready yet is told so, never that it has no copy; a reader and the lead have none", () => {
  const lane = crewLane(
    { host: "appdev", mountPath: "/var/www/appdev", remotePath: "/var/www" },
    { crew: "main", handle: "builder" },
  );
  const drawing = projectDesignsIn("/var/www");
  expect([
    copyOf(crewmate("writer", { handle: "builder", kind: "writer", lane, runsApp: true, drawing })),
    copyOf(crewmate("writer", { handle: "builder", kind: "reader" })),
    copyOf(crewmate("reader", { handle: "reviewer", kind: "reader" })),
    copyOf(crewmate("lead", { handle: "lead", kind: "lead" })),
  ]).toEqual([
    { kind: "on", host: "appdev" },
    { kind: "not-ready" },
    { kind: "none" },
    { kind: "none" },
  ]);
});

const note = entry({ id: "m3", kind: "note", topic: "api", text: "The API notes." });
const refused = { change: { kind: "none" }, answer: { isError: true } };

/** Forty decisions of 200 characters, one a minute, the last the newest. */
const forty = Array.from({ length: 40 }, (_, index) =>
  entry({
    id: `m${index + 1}`,
    topic: `t${index + 1}`,
    text: `${index + 1}:`.padEnd(200, "x"),
    updatedAt: `2026-09-20T10:${String(index).padStart(2, "0")}:00.000Z`,
  }),
);

// witness: apps/server/src/zerops/crew/CrewMemory.ts | past === -1 ? newestFirst : → past !== -1 ? newestFirst :
it("CM37: A crewmate's memory takes every entry however many it holds, a list shows the latest changed within 2,500 characters and names the topics of the rest, and a topic reads its entries; breaks: a crewmate told its memory is full writes over what it knew, or never learns of what a list left out", () => {
  const listed = (topic?: string) =>
    applyMemoryOp(forty, { op: "list", ...(topic === undefined ? {} : { topic }) }, CTX).answer
      .text;
  const updated = applyMemoryOp(forty, { op: "update", id: "m1", text: "Newly true." }, CTX);
  if (updated.change.kind !== "put") throw new Error("the update was refused");
  const { entry: first } = updated.change;
  expect([
    applyMemoryOp(forty, { op: "add", kind: "open", topic: "x", text: "Sorted?" }, CTX).change.kind,
    listed().match(/^- m\d+/gm),
    /28 older entries.*: t28, t27, .*t1$/m.test(listed()),
    listed("t1").includes(forty[0]!.text),
    applyMemoryOp([first, ...forty.slice(1)], { op: "list" }, CTX).answer.text.includes(first.text),
  ]).toEqual([
    "put",
    Array.from({ length: 12 }, (_, index) => `- m${40 - index}`),
    true,
    true,
    true,
  ]);
});

// witness: apps/server/src/zerops/crew/CrewMemory.ts | text.length <= TEXT_MAX[kind] → text.length <= TEXT_MAX[kind] + 1
it("CM38: A memory entry past its kind's length is refused and changes nothing, and a topic has one note", () => {
  expect(
    applyMemoryOp([], { op: "add", kind: "lesson", topic: "x", text: "x".repeat(2_001) }, CTX),
  ).toMatchObject(refused);
  expect(
    applyMemoryOp([], { op: "add", kind: "note", topic: "api", text: "x".repeat(4_001) }, CTX),
  ).toMatchObject(refused);
  expect(
    applyMemoryOp([], { op: "add", kind: "handoff", topic: "t", text: "x".repeat(2_001) }, CTX),
  ).toMatchObject(refused);
  expect(
    applyMemoryOp([entry({ id: "m2" })], { op: "update", id: "m2", text: "x".repeat(2_001) }, CTX),
  ).toMatchObject(refused);
  expect(
    applyMemoryOp([note], { op: "add", kind: "note", topic: "api", text: "More." }, CTX),
  ).toMatchObject(refused);
});

// witness: apps/server/src/zerops/crew/CrewMemory.ts | entry: { ...entry, id: current.id }, → entry,
it("CM39: A handoff belongs to the open task: without one it is refused, and a second replaces the first under the same id", () => {
  expect(
    applyMemoryOp([], { op: "add", kind: "handoff", topic: "t", text: "Half done." }, { now: NOW }),
  ).toMatchObject(refused);
  const handoffs = [
    entry({ id: "m5", kind: "handoff", topic: null, text: "Half done.", fromAssignment: "a-12" }),
    entry({ id: "m6", kind: "handoff", topic: null, fromAssignment: "a-9" }),
  ];
  expect(
    applyMemoryOp(
      handoffs,
      { op: "add", kind: "handoff", topic: "t", text: "Routes done; tests next." },
      CTX,
    ),
  ).toMatchObject({
    change: {
      kind: "put",
      entry: {
        id: "m5",
        kind: "handoff",
        text: "Routes done; tests next.",
        fromAssignment: "a-12",
      },
    },
    answer: { isError: false },
  });
});

// witness: apps/server/src/zerops/crew/CrewMemory.ts | verifiedAt: current.kind === "fact" ? (ctx.head ?? null) : current.verifiedAt, → verifiedAt: current.verifiedAt,
it("CM40: A fact keeps its paths and the tree's head it was written at, and an update verifies it again at the current head", () => {
  expect(
    applyMemoryOp(
      [],
      { op: "add", kind: "fact", topic: "db", text: "Scores live in Redis.", paths: ["src/db.ts"] },
      CTX,
    ).change,
  ).toMatchObject({
    kind: "put",
    entry: { kind: "fact", paths: ["src/db.ts"], verifiedAt: "abc123" },
  });
  const oldFact = entry({ id: "m2", kind: "fact", paths: ["src/db.ts"], verifiedAt: "old" });
  expect(
    applyMemoryOp([oldFact], { op: "update", id: "m2", text: "Scores live in Postgres." }, CTX)
      .change,
  ).toMatchObject({
    kind: "put",
    entry: { id: "m2", kind: "fact", paths: ["src/db.ts"], verifiedAt: "abc123" },
  });
});

// witness: apps/server/src/zerops/crew/CrewMemory.ts | id: nextMemoryId([...entries, ...added]), → id: nextMemoryId(entries),
it("CM41: Every lesson of a report is kept as an unfiled entry beside those already waiting, and a list shows the latest of them", () => {
  const unfiled = Array.from({ length: 6 }, (_, index) =>
    entry({ id: `m${index + 1}`, kind: "unfiled", topic: null, text: "w".repeat(300) }),
  );
  const added = recordLessons(
    unfiled,
    ["Vite needs --host.", " ", "x".repeat(250), "y".repeat(2_001)],
    CTX,
  );
  expect(added).toMatchObject([
    { kind: "put", entry: { id: "m7", kind: "unfiled", text: "Vite needs --host." } },
    { kind: "put", entry: { id: "m8", kind: "unfiled", text: "x".repeat(250) } },
    { kind: "put", entry: { id: "m9", kind: "unfiled", text: `${"y".repeat(1_999)}…` } },
  ]);
  expect(
    applyMemoryOp(unfiled, { op: "list" }, CTX).answer.text.match(/^- m\d+|^… \d+ older/gm),
  ).toEqual(["- m6", "- m5", "- m4", "… 3 older"]);
});

// witness: apps/server/src/zerops/crew/CrewMemory.ts | stale: input.stale.has(entry.id), → stale: input.stale.has(entry.text),
it("CM42: A crewmate's packet carries its memory index with its stale marks, the open task's handoff and the unfiled lessons, never its notes", () => {
  const task = {
    number: 12,
    title: "Scores API",
    brief: "Serve /scores.",
    doneWhen: "",
    state: "working",
    attempt: 1,
    dispatchCommit: "d1",
  } as const;
  const ground = { tip: "abc123", status: [], diffstat: [], resets: [] };
  expect(
    crewPacketInput({
      seq: 7,
      task,
      assignment: "a-12",
      ground,
      entries: [
        entry({ id: "m9", kind: "unfiled", topic: null, text: "Newer lesson." }),
        entry({ id: "m1" }),
        entry({ id: "m2", kind: "fact", text: "Scores live in Redis.", paths: ["src/db.ts"] }),
        entry({ id: "m3", kind: "note", topic: "tides", text: "A note's text stays out." }),
        entry({ id: "m4", kind: "handoff", text: "Old task's handoff.", fromAssignment: "a-9" }),
        entry({ id: "m5", kind: "handoff", text: "Routes done.", fromAssignment: "a-12" }),
        entry({ id: "m8", kind: "unfiled", topic: null, text: "Older lesson." }),
      ],
      stale: new Set(["m2"]),
    }),
  ).toEqual({
    seq: 7,
    task,
    ground,
    handoff: "Routes done.",
    index: [
      { id: "m2", kind: "fact", text: "Scores live in Redis.", stale: true },
      { id: "m1", kind: "decision", text: "Scores are integers.", stale: false },
    ],
    indexSize: 2,
    notes: ["tides"],
    notesSize: 1,
    unfiled: [
      { id: "m9", text: "Newer lesson." },
      { id: "m8", text: "Older lesson." },
    ],
    unfiledSize: 2,
  });
});

// witness: apps/server/src/zerops/crew/CrewMemory.ts | entry.kind === "handoff" && assignment !== undefined && entry.fromAssignment === assignment → entry.kind === "handoff"
it("CM-HANDOFFOPEN: A crewmate's list of its memory carries the open piece's handoff and none of earlier pieces; breaks: every list brings dozens of old handoffs in full into the crewmate's context", () => {
  const handoffs = [
    entry({ id: "m5", kind: "handoff", topic: null, text: "Now.", fromAssignment: "a-12" }),
    entry({ id: "m6", kind: "handoff", topic: null, text: "Long done.", fromAssignment: "a-9" }),
  ];
  const listed = (ctx: { readonly assignment?: string; readonly now: string }) =>
    applyMemoryOp(handoffs, { op: "list" }, ctx).answer.text;
  expect([listed(CTX), listed({ now: NOW })]).toEqual([
    "Handoff m5: Now.",
    "Your memory is empty.",
  ]);
});

// witness: apps/server/src/zerops/crew/CrewMemory.ts | notes: latestTopics(notesOf(input.entries), NOTES_SHOWN) → notes: notesOf(input.entries)
it("CM-PACKETNOTES: A crewmate with forty notes starts knowing the topics of the latest, each whole, and how many older there are, and its list is bounded too; breaks: a new conversation never learns that it kept notes, so it asks or works out again what they hold", () => {
  const topicOf = (index: number) => `src/${"deep/".repeat(18)}${index}.ts`;
  const notes = forty.map((note, index) => ({
    ...note,
    kind: "note" as const,
    topic: topicOf(index + 1),
  }));
  const packet = crewStatePacket(
    crewPacketInput({
      seq: 7,
      task: undefined,
      assignment: undefined,
      ground,
      entries: notes,
      stale: new Set(),
    }),
  );
  expect(packet.slice(packet.indexOf("## Notes"))).toBe(
    [
      "## Notes",
      `Read one with crew_memory list and its topic: ${[40, 39, 38, 37].map(topicOf).join(", ")}`,
      "… 36 older: crew_memory list",
    ].join("\n"),
  );
  const { text } = applyMemoryOp(notes, { op: "list" }, CTX).answer;
  const facts = notes.map((note) => ({ ...note, kind: "fact" as const, text: "It is so." }));
  const index = applyMemoryOp(facts, { op: "list" }, CTX).answer.text;
  expect([
    text.length < 2_700,
    text.includes(topicOf(40)),
    / older$/.test(text),
    index.length < 5_600,
  ]).toEqual([true, true, true, true]);
});

// witness: apps/server/src/zerops/crew/CrewMemory.ts | latest(indexOf(entries), INDEX_SHOWN), → indexOf(entries),
it.effect(
  "CM-PACKETLATEST: A crewmate with forty facts starts from the latest changed of them, says how many older there are, and checks only those it shows against the code; breaks: a new conversation knows the oldest things and not the last ones, or its start waits on facts nobody reads",
  () =>
    Effect.gen(function* () {
      const scripts: Array<string> = [];
      const facts = forty.map((fact) => ({
        ...fact,
        kind: "fact" as const,
        paths: ["src/db.ts"],
        verifiedAt: "abc123",
        crew: "main",
        member: "builder",
      }));
      const memory = yield* makeOver({
        entries: () => Effect.succeed(facts),
        write: () => Effect.void,
        seq: () => Effect.succeed(7),
      }).pipe(
        Effect.provideService(CrewShell, {
          run: (_host: string, script: string) => {
            scripts.push(script);
            return Effect.succeed({ code: 0, stdout: "tip\tabc123\nstale\tm40\n", stderr: "" });
          },
        } as unknown as CrewShell["Service"]),
      );
      const lane = crewLane(
        { host: "appdev", mountPath: "/var/www/appdev", remotePath: "/var/www" },
        { crew: "main", handle: "builder" },
      );
      const drawing = projectDesignsIn("/var/www");
      const packet = yield* memory.packet(
        {
          crew: "main",
          handle: "builder",
          ...crewmate("writer", {
            handle: "builder",
            kind: "writer",
            lane,
            runsApp: true,
            drawing,
          }),
        } as unknown as CrewThreadMember,
        undefined,
      );
      const checked = scripts.join("\n");
      expect([
        packet.match(/^- m\d+ \[[^\]]*\]/gm)?.slice(0, 2),
        /29 older entries: crew_memory list/.test(packet),
        checked.includes("m30"),
        checked.includes("m29"),
      ]).toEqual([["- m40 [fact, stale?]", "- m39 [fact]"], true, true, false]);
    }),
);
