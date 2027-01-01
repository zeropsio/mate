import type { CrewPulse, CrewTask } from "@t3tools/contracts";
import type { CrewDigest } from "@t3tools/shared/mateLink";
import { expect, it } from "vite-plus/test";

import {
  crewAtWorkLastSaid,
  crewAtWorkNow,
  crewFacesAtWork,
  crewPulsePieces,
  crewRelayedWho,
  digestCrewPulses,
  digestCrewWorks,
  mateCrewPulse,
} from "./crewPulse.ts";
import { crewSnapshotFixture, withCrewWork } from "./testing/fixtures.ts";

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
    ["third", "waits", "The crew is paused"],
    ["side", "waits", "Up next, after main crew"],
    null,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPulse.ts |     const need = needs.find((each) => each.crew === crew); →     const need = needs.find((each) => each.crew === crew && each.kind !== "ready-to-land");
it("CA-FIRSTWAIT: A crew's line says what the crew names first, a finished piece before a stopped one where the Mate's record has it first, and names another crew's crewmate whose conversation asks; breaks: the project's card says a builder needs you while the run's card asks to land what is done", () => {
  const still = pulse("still");
  const old = digest([row("main", still), row("side", still)], {
    crewmates: [mate("builder"), mate("writer")],
    others: [{ handle: "lead", displayName: "Lead", tint: "coral", lead: true }],
    attention: [{ id: "stalled:t2", kind: "stalled", handle: "writer", crew: "main" }],
    readyTasks: [{ id: "t1", owner: "builder", title: "Prices" }],
  });
  const read = {
    ...old,
    waits: [
      {
        id: "ready-to-land:t1",
        crew: "main",
        kind: "ready-to-land",
        handle: "builder",
        since: SINCE,
        task: "t1",
        title: "Prices",
      },
      { id: "stalled:t2", crew: "main", kind: "stalled", handle: "writer", since: SINCE },
      { id: "side/lead", crew: "side", kind: "chat", handle: "lead", since: SINCE },
    ],
  };
  expect(lines(read).map(({ crewId, words }) => [crewId, words])).toEqual([
    ["main", "Builder's piece waits for your review"],
    ["side", "Lead needs you"],
  ]);
  expect(lines(old).map(({ words }) => words)[0]).toBe("Writer needs you");
});

// witness: packages/client-runtime/src/zerops/crew/crewPulse.ts | digestNeeds(digest).find((need) => need.kind === "ready-to-land" && need.id === of)?.crew → crews[0]?.crew
it("CA-WAITCREW: A finished piece waits silently only while its own crew works; breaks: another crew at work silences the notification for a stopped crew", () => {
  const working = row("main", pulse("works"));
  const old = digest([working], {
    readyTasks: [
      { id: "t1", owner: "builder" },
      { id: "side/t1", owner: "writer" },
    ],
  });
  const piece = { kind: "ready-to-land", since: SINCE };
  const read = {
    ...old,
    waits: [
      { ...piece, id: "ready-to-land:t1", crew: "main", handle: "builder", task: "t1" },
      { ...piece, id: "side/ready-to-land:t1", crew: "side", handle: "writer", task: "side/t1" },
    ],
  };
  for (const overview of [old, read]) {
    expect([digestCrewWorks(overview, "t1"), digestCrewWorks(overview, "side/t1")]).toEqual([
      true,
      false,
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/crew/crewPieceTime.ts | return runs && !stands ? { since } : null; → return runs ? { since } : null;
it("CA-HELDCLOCK: A piece whose builder a used-up plan holds counts no time, while one whose crewmate works on that plan does; breaks: a crew that stands at its limit reads as at work for days", () => {
  const fixture = crewSnapshotFixture();
  const base = fixture.board.tasks[0]!;
  const begun = { state: "working" as const, begunAt: "2026-09-27T09:00:00.000Z" };
  const read = crewPulsePieces({
    snapshot: withCrewWork({
      ...fixture,
      run: { ...fixture.run!, state: "running" },
      pulse: pulse("works", { who: ["backend"] }),
      attention: [
        {
          id: "usage-limit:codex",
          kind: "usage-limit",
          handle: "backend",
          taskId: null,
          text: null,
          paths: [],
          host: null,
          at: "2026-09-27T09:00:00.000Z",
          limit: { login: "codex", resetsAt: null, handles: ["backend", "frontend"] },
        },
      ],
      board: {
        tasks: [
          { ...base, ...begun, id: "t1", owner: "backend" },
          { ...base, ...begun, id: "t2", owner: "frontend" },
        ],
      },
    }),
    view: null,
    current: true,
    mateName: "Lark",
  });
  expect(read?.map((piece) => piece.time)).toEqual([{ since: begun.begunAt }, null]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPulse.ts |         time: crewPieceTime(task, busy, { →         time: crewPieceTime(task, crewRunRead(snapshot).phase === "running", {
it("CA-FINISHCLOCK: A piece still under way while its run wraps up counts its time on; breaks: every piece's time vanishes for as long as the push takes", () => {
  const fixture = crewSnapshotFixture();
  const begun = { state: "working" as const, begunAt: "2026-09-27T09:00:00.000Z" };
  const read = crewPulsePieces({
    snapshot: withCrewWork({
      ...fixture,
      run: { ...fixture.run!, state: "finishing" },
      pulse: pulse("works", { who: ["backend"] }),
      attention: [],
      board: { tasks: [{ ...fixture.board.tasks[0]!, ...begun, id: "t1", owner: "backend" }] },
    }),
    view: null,
    current: true,
    mateName: "Mate",
  });
  expect(read?.map((piece) => piece.time)).toEqual([{ since: begun.begunAt }]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPulse.ts | UNDER_WAY.has(stage) || CHECKING.has(stage) → UNDER_WAY.has(stage)
it("CA-CHECKROW: While the crew checks a piece, the builder's row keeps its title without showing a turn or a wait", () => {
  const fixture = crewSnapshotFixture();
  const task = fixture.board.tasks[0]!;
  for (const state of ["merging", "checking"] as const) {
    const read = crewPulsePieces({
      snapshot: withCrewWork({
        ...fixture,
        pulse: pulse("works", { step: "checking" }),
        board: { tasks: [{ ...task, state }] },
        attention: [],
      }),
      view: null,
      current: true,
      mateName: "Host",
    });
    expect(read, state).toMatchObject([
      { handle: task.owner, title: task.title, moves: false, why: null },
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/crew/crewPulse.ts |       const moves = who.has(task.owner); →       const moves = UNDER_WAY.has(crewPieceRead(task).stage);
it("CA-PIECEROWS: The crews card lists a crew's pieces under way, a review among them, each moving only while its crewmate has a turn running, one that does not saying why as its builder's card does, and counts those still to start; built and finished pieces are no rows; breaks: the card says three builders work while one turn runs, or lists done work as under way", () => {
  const fixture = crewSnapshotFixture();
  const base = fixture.board.tasks[0]!;
  const task = (id: string, owner: string, state: CrewTask["state"], fields = {}): CrewTask => ({
    ...base,
    id,
    number: Number(id.slice(1)),
    title: `Piece ${id}: its brief`,
    owner,
    state,
    createdAt: "2026-09-27T09:00:00.000Z",
    ...fields,
  });
  const read = crewPulsePieces({
    snapshot: withCrewWork({
      ...fixture,
      crewmates: fixture.crewmates.map((mate) =>
        mate.handle === "frontend" ? { ...mate, heldForUpdate: true as const } : mate,
      ),
      pulse: pulse("works", { who: ["backend", "lead"] }),
      board: {
        tasks: [
          task("t1", "backend", "working"),
          task("t2", "erik", "rework"),
          task("t3", "erik", "blocked", { waitsFor: "mate" }),
          task("t4", "frontend", "working"),
          task("t5", "lead", "working", { reviews: "t1" }),
          task("t6", "erik", "ready"),
          task("t7", "erik", "landed"),
          task("t8", "erik", "queued"),
          task("t9", "erik", "working", { dependsOn: ["t7", "t4"] }),
          task("t10", "erik", "working", { waitsForWord: true, begunAt: base.createdAt }),
        ],
      },
    }),
    view: null,
    current: true,
    mateName: "Lark",
  });
  const nameOf = (handle: string) =>
    fixture.crewmates.find((mate) => mate.handle === handle)!.displayName;
  expect([
    read?.map(({ taskId, title, moves, why }) => [taskId, title, moves, why]),
    read?.at(-1)?.time,
    crewPulsePieces({ snapshot: fixture, view: null, current: true, mateName: "Lark" }),
  ]).toEqual([
    [
      ["t1", "Piece t1", true, null],
      ["t2", "Piece t2", false, "Waits for its next turn"],
      ["t3", "Piece t3", false, "Waits for Lark"],
      ["t4", "Piece t4", false, "Waits for Lark's update"],
      ["t5", "Review: Piece t1", true, null],
      ["t9", "Piece t9", false, `Waits for ${nameOf("frontend")}`],
      ["t10", "Piece t10", false, `Waits for ${nameOf("lead")}`],
    ],
    null,
    null,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPulse.ts |   if (!current) return relayed == null ? NOBODY : new Set(relayed); →   if (!current && relayed != null) return new Set(relayed);
it("CA-WHOWORKS: Who of a crew works is whoever has a turn running: its pulse's word, else its conversations', and nobody once its frame is not current and HQ says nothing of it; a builder whose own piece's turn was stopped works no more, and its piece says it waits; breaks: a face keeps its ring after the link is lost or the turn was stopped", () => {
  const fixture = crewSnapshotFixture();
  const [first, second] = fixture.crewmates as [
    (typeof fixture.crewmates)[number],
    (typeof fixture.crewmates)[number],
  ];
  const view = (working: string | null) => ({
    crewmates: fixture.crewmates.map((crewmate) => ({
      crewmate,
      working: crewmate.handle === working,
    })),
  });
  const pulsed = { ...fixture, pulse: pulse("works", { who: [first.handle] }) };
  const { pulse: _, ...unpulsed } = fixture;
  const own = withCrewWork({
    ...unpulsed,
    run: null,
    board: {
      tasks: [{ ...fixture.board.tasks[0]!, owner: second.handle, state: "working", direct: true }],
    },
  });
  const who = (read: Parameters<typeof crewAtWorkNow>[0]) => [...crewAtWorkNow(read)];
  const pieces = (working: string | null, current = true) =>
    crewPulsePieces({ snapshot: own, view: view(working), current, mateName: "Lark" })?.map(
      ({ moves, why }) => [moves, why],
    );
  expect([
    who({ snapshot: pulsed, view: view(second.handle), current: true }),
    who({ snapshot: pulsed, view: view(second.handle), current: false }),
    who({ snapshot: own, view: view(second.handle), current: true }),
    who({ snapshot: own, view: view(null), current: true }),
    who({ snapshot: null, view: null, current: true }),
    pieces(second.handle),
    pieces(null),
    pieces(null, false),
  ]).toEqual([
    [first.handle],
    [],
    [second.handle],
    [],
    [],
    [[true, null]],
    [[false, "Waits for its next turn"]],
    [[false, null]],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPulse.ts |     (snapshot.turns === undefined ? null : new Set(snapshot.turns)) ?? →     null ??
it("CA-TURNWORD: Where no pulse stands, who works is whoever its Mate names, and nobody where it names nobody, whatever an older conversation says; an older Mate's crew is read by its conversations; breaks: a face keeps its ring from a conversation whose turn is over", () => {
  const { pulse: _, ...unpulsed } = crewSnapshotFixture();
  const [first, second] = unpulsed.crewmates.map(({ handle }) => handle);
  const view = {
    crewmates: unpulsed.crewmates.map((crewmate) => ({
      crewmate,
      working: crewmate.handle === second,
    })),
  };
  const who = (snapshot: Parameters<typeof crewAtWorkNow>[0]["snapshot"]) => [
    ...crewAtWorkNow({ snapshot, view, current: true }),
  ];
  expect([
    who({ ...unpulsed, turns: [] }),
    who({ ...unpulsed, turns: [first!] }),
    who(unpulsed),
  ]).toEqual([[], [first], [second]]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPulse.ts |   if (!current) return relayed == null ? NOBODY : new Set(relayed); →   if (!current) return NOBODY;
it("CA-WHORELAYED: While a page's own link to a Mate is lost, whoever of its crew HQ says works now works on that page too, its piece moving, whatever the last frame said; a Mate that HQ does not hold live, or a crew with no pulse there, has nobody at work; breaks: the bar draws a working crew at rest for minutes while the menu beside it shows who works", () => {
  const fixture = crewSnapshotFixture();
  const { owner } = fixture.board.tasks[0]!;
  const lost = withCrewWork({
    ...fixture,
    attention: [],
    pulse: pulse("works", { who: ["gone"] }),
    board: { tasks: [{ ...fixture.board.tasks[0]!, state: "working" }] },
  });
  const crew = digest([
    { crew: lost.crewId, name: "Site", pulse: pulse("works", { who: [owner] }) },
  ]);
  const read = (told: Parameters<typeof crewRelayedWho>[0]) => {
    const at = {
      snapshot: lost,
      view: null,
      current: false,
      relayed: crewRelayedWho(told, lost.crewId),
    };
    return [
      [...crewAtWorkNow(at)],
      crewPulsePieces({ ...at, mateName: "Lark" })?.map(({ moves }) => moves),
    ];
  };
  expect([
    read({ crew, current: true }),
    read({ crew, current: false }),
    read({ crew: digest([]), current: true }),
  ]).toEqual([
    [[owner], [true]],
    [[], [false]],
    [[], [false]],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPulse.ts | crewAtWorkNow({ ...read, current: read.current || read.relayed == null }) → crewAtWorkNow({ ...read, current: true })
it("CA-WHOLASTSAID: While a page's own link to a Mate is lost, a builder's piece and its run's card both say who HQ says works, and keep the last frame's word only where HQ has none; breaks: the builder's conversation says it is building the piece minutes after its turn ended, while the crew's card says it waits", () => {
  const fixture = crewSnapshotFixture();
  const { owner } = fixture.board.tasks[0]!;
  const snapshot = { ...fixture, pulse: pulse("works", { who: [owner] }) };
  const who = (current: boolean, relayed: ReadonlyArray<string> | null) => [
    ...crewAtWorkLastSaid({ snapshot, view: null, current, relayed }),
  ];
  expect([who(true, []), who(false, []), who(false, null)]).toEqual([[owner], [], [owner]]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |     ...[...working].filter((handle) => !upNextOnly(placed, handle)), →     ...working,
it("CA-FACESUPNEXT: Every face of a crew rests while its crewmate's turn still ends and its next piece waits its turn, as the run card's does; one at a piece works, though another of its waits; breaks: a reviewer spins in the bar or the Crew tab and rests on the card", () => {
  const fixture = crewSnapshotFixture();
  const { owner } = fixture.board.tasks[0]!;
  const faces = (...states: ReadonlyArray<CrewTask["state"]>) => {
    const tasks = states.map((state, index) => ({
      ...fixture.board.tasks[0]!,
      id: `t${String(index)}`,
      state,
    }));
    const snapshot = withCrewWork({
      ...fixture,
      attention: [],
      pulse: pulse("works", { who: [owner] }),
      board: { tasks },
    });
    return [...crewFacesAtWork({ snapshot, view: null, current: true })];
  };
  expect([faces("queued"), faces("working", "queued"), faces("landed")]).toEqual([
    [],
    [owner],
    [owner],
  ]);
});
