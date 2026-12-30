import { ThreadId, type Crewmate } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewLineUp } from "./crewLineUp.ts";
import { crewmatesOnlyHere } from "./crews.ts";

import {
  crewCardKind,
  crewTabLine,
  crewCardSeats,
  crewHeldAfter,
  crewCopies,
  crewLeftPieces,
  crewPlannedPieces,
  crewRemovable,
  crewmateNeed,
  type CrewTabLineInput,
} from "./crewTabLine.ts";
import { CREWMATE_WORDS, crewPlannedWords } from "./phrases.ts";
import { crewSnapshotFixture } from "./testing/fixtures.ts";

const claudeLogin = { id: "claudeAgent", label: "Claude Code", agent: "claude-code" } as const;

const lead = { kind: "lead" as const };
const reviewer = { kind: "reader" as const };
const builder = { kind: "writer" as const };

const shown = (fields: Partial<CrewTabLineInput>) =>
  crewTabLine({
    mode: "shown",
    seats: [lead, builder],
    atWork: false,
    copies: { kind: "stand" },
    crewId: "guestbook",
    needs: [],
    crewmates: [],
    ...fields,
  });

/** A builder's copy in `state`, by handle, as the crew's snapshot carries it. */
const copy = (handle: string, state: NonNullable<Crewmate["lane"]>["state"] | null) => ({
  handle,
  displayName: handle === "pax" ? "Pax" : handle,
  kind: "writer" as const,
  lane:
    state === null
      ? null
      : {
          branch: `crew/main-${handle}`,
          ahead: 0,
          insertions: 0,
          deletions: 0,
          dirty: false,
          check: null,
          state,
          detail: null,
        },
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts |     const needed: ReadonlyArray<CrewMissingSeat> = ["lead", "writer"]; →     const needed: ReadonlyArray<CrewMissingSeat> = ["writer"];
it("CA61: A new crew offers Create crew, off while nobody leads or nobody builds and naming each seat still empty, live once both sit; breaks: a crew with a builder and no lead is created, and its first task can never be planned", () => {
  const create = (seats: CrewTabLineInput["seats"]) =>
    crewTabLine({
      mode: "new",
      seats,
      atWork: false,
      copies: { kind: "stand" },
      crewId: "crew2",
      needs: [],
      crewmates: [],
    });
  expect([
    create([]),
    create([builder, reviewer]),
    create([lead, reviewer]),
    create([lead, builder]),
  ]).toEqual([
    { kind: "create", missing: ["lead", "writer"], placesUnread: false },
    { kind: "create", missing: ["lead"], placesUnread: false },
    { kind: "create", missing: ["writer"], placesUnread: false },
    { kind: "create", missing: [], placesUnread: false },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts |       placesUnread: card.placesUnread === true, →       placesUnread: false,
it("CA-PLACESUNREAD: A new crew's Create crew holds where it stands while the project's dev pools are unread, and takes once they are read; breaks: a builder with no place is put on the Mate's only dev service, the pool it would work in not read yet", () => {
  const create = (placesUnread: boolean) =>
    crewTabLine({
      mode: "new",
      seats: [lead, builder],
      atWork: false,
      copies: { kind: "stand" },
      crewId: "crew2",
      needs: [],
      crewmates: [],
      placesUnread,
    });
  expect([create(true), create(false)]).toEqual([
    { kind: "create", missing: [], placesUnread: true },
    { kind: "create", missing: [], placesUnread: false },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts |     return { kind: "setup-failed", handle: card.copies.handle, said: card.copies.said, need }; →     return { kind: "setup", need };
it("CA62: A standing crew's line is its task while it works, its task up next while that waits, Ask to fix it beside the words naming the first builder whose copy failed or is gone, Setting up while a copy is still made, and otherwise Give it a task, off while nobody leads; breaks: a failed set-up spins as Setting up forever, a crew at work is offered another task, or a leaderless crew is offered a task it cannot plan", () => {
  expect([
    shown({ atWork: true, upNext: "Write the README" }),
    shown({ upNext: "Write the README" }),
    shown({
      copies: crewCopies([copy("theo", "ready"), copy("pax", "missing"), copy("kit", "failed")]),
    }),
    shown({ copies: crewCopies([copy("theo", "ready"), copy("pax", "setting-up")]) }),
    shown({ copies: crewCopies([copy("theo", "ready"), copy("pax", null)]) }),
    shown({
      copies: crewCopies([copy("theo", "ready"), { ...copy("pax", null), kind: "reader" }]),
    }),
    shown({ seats: [builder, reviewer] }),
  ]).toEqual([
    { kind: "work" },
    { kind: "up-next", task: "Write the README", need: null },
    { kind: "setup-failed", handle: "pax", said: "Pax's copy is missing", need: null },
    { kind: "setup", need: null },
    { kind: "setup", need: null },
    { kind: "give", off: null, need: null },
    { kind: "give", off: "no-lead", need: null },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts | (card.upNext === undefined || card.upNextGoes === true) → (card.upNext === undefined)
it("CA73: A crew's card offers Remove crew only while the crew is not at work and no Board task waits up next in it, one of a chat going with the crew, and Remove crew's question stands only while it may be removed, the card standing as it was otherwise; breaks: a crew whose task waits up next is removed and the task it holds is lost", () => {
  expect([
    crewRemovable({ atWork: false, upNext: undefined }),
    crewRemovable({ atWork: true, upNext: undefined }),
    crewRemovable({ atWork: false, upNext: null }),
    crewRemovable({ atWork: false, upNext: null, upNextGoes: true }),
    crewRemovable({ atWork: true, upNext: null, upNextGoes: true }),
    shown({ mode: "removing" }).kind,
    shown({ mode: "removing", upNext: "Write the README" }).kind,
    shown({ mode: "editing" }).kind,
  ]).toEqual([true, false, false, true, false, "remove", "up-next", "edit"]);
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts |     if (input.asks.has(row.handle)) return "asks"; →     if (input.asks.has(row.handle) && row.kind !== "writer") return "asks";
it("CA64: A crew's card stands its standing crew in order, then whoever its home seats that it lacks; a face's corner is the needs-you dot while something waits on the reader for it, else the failed mark where its copy could not be made or is gone, else the spinner while its copy is being made or its turn runs; breaks: a builder whose question waits on the reader only spins, so the reader never sees it ask", () => {
  const row = (
    handle: string,
    kind: Crewmate["kind"],
    lane: ReturnType<typeof copy>["lane"],
    openTaskId: string | null = null,
  ) => ({
    handle,
    displayName: handle,
    tint: "sky" as const,
    kind,
    lane,
    openTaskId: openTaskId as Crewmate["openTaskId"],
  });
  const seats = crewCardSeats({
    crewmates: [
      row("ines", "lead", null, "task-1"),
      row("theo", "writer", copy("theo", "ready").lane, "task-2"),
      row("pax", "writer", copy("pax", "ready").lane, "task-3"),
      row("kit", "writer", copy("kit", "failed").lane),
      row("rui", "writer", copy("rui", "creating").lane),
      row("edda", "writer", copy("edda", "ready").lane),
      row("mira", "reader", null),
    ],
    members: [
      { handle: "theo", displayName: "Theo", kind: "writer", tint: "amber" },
      { handle: "vale", displayName: "Vale", kind: "reader", tint: "olive" },
    ],
    working: new Set(["theo", "pax"]),
    asks: new Set(["pax", "mira"]),
  });
  expect(seats.map((seat) => [seat.handle, seat.state])).toEqual([
    ["ines", "idle"],
    ["theo", "working"],
    ["pax", "asks"],
    ["kit", "failed"],
    ["rui", "working"],
    ["edda", "idle"],
    ["mira", "asks"],
    ["vale", "idle"],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts |     return made || input.working.has(row.handle) ? "working" : "idle"; →     return made || input.working.size > 0 ? "working" : "idle";
it("CA-SPINTURN: A crewmate's face, its lead's too, spins only while its own turn runs; one whose piece waits in review for its reviewer, with no turn of its own, stands idle while another crewmate works; breaks: the Crew tab draws a builder Working with a spinner while it is idle and its piece waits on the reviewer", () => {
  const writer = (handle: string) => ({
    handle,
    displayName: handle,
    tint: "sky" as const,
    kind: "writer" as const,
    lane: copy(handle, "ready").lane,
  });
  expect(
    crewCardSeats({
      crewmates: [{ ...writer("ines"), kind: "lead", lane: null }, writer("theo"), writer("pax")],
      members: [],
      working: new Set(["ines", "pax"]),
      asks: new Set(),
    }).map((seat) => [seat.handle, seat.state]),
  ).toEqual([
    ["ines", "working"],
    ["theo", "idle"],
    ["pax", "working"],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts |   if (crew.held) return "held"; →   if (crew.held && !crew.seated) return "held";
it("CA65: A crew the Mate applied is made; one the page holds as its own new crew stays the page's until it is made, whatever its home says; one whose home seats someone and was never made is written; one seating nobody is no crew; breaks: a new crew the page holds turns into a written one as soon as its first seat is filled, and its Cancel removes a crew from the Mate", () => {
  expect([
    crewCardKind({ made: true, held: true, seated: true }),
    crewCardKind({ made: false, held: true, seated: true }),
    crewCardKind({ made: false, held: true, seated: false }),
    crewCardKind({ made: false, held: false, seated: true }),
    crewCardKind({ made: false, held: false, seated: false }),
  ]).toEqual(["made", "held", "held", "written", "none"]);
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts |   return held !== null && made.has(held.id) ? null : held; →   return held;
it("CA66: A new crew the page holds is spent once the Mate makes it, and only then: it stays the page's while it is not made, whatever other crews are made; breaks: a crew made from New crew, then removed, comes back as an unsaved New crew card that takes a second press to clear", () => {
  const held = { id: "two" };
  expect([
    crewHeldAfter(held, new Set(["two"])),
    crewHeldAfter(held, new Set(["one"])),
    crewHeldAfter(held, new Set()),
    crewHeldAfter(null, new Set(["two"])),
  ]).toEqual([null, held, held, null]);
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts |   const need = crewTabNeed(card); →   const need = null;
it("CA67: A crew's card not at work, with something of it waiting on the reader, ends its line in one press: the first need in the words the menu's Needs you says it in, naming the crewmate it stands on (the lead where it names nobody), the count of the rest, opening that crewmate's conversation in this crew or its page where it has none there yet; breaks: a stopped crew whose lead's plan waits says only Give it a task, and nothing leads to the plan", () => {
  const crewmates = [
    { handle: "ines", kind: "lead" as const, displayName: "Ines", currentThreadId: "thread-ines" },
    { handle: "theo", kind: "writer" as const, displayName: "Theo", currentThreadId: null },
  ].map((row) => ({
    ...row,
    currentThreadId: row.currentThreadId === null ? null : ThreadId.make(row.currentThreadId),
    login: claudeLogin,
  }));
  const plan = { kind: "plan" as const, handle: null };
  const question = { kind: "question" as const, handle: "theo" };
  expect([
    shown({ crewmates, needs: [plan] }),
    shown({ crewmates, needs: [question, plan], upNext: "Write the README" }),
  ]).toEqual([
    {
      kind: "give",
      off: null,
      need: {
        words: "Accept Ines' plan",
        more: 0,
        opens: { kind: "conversation", thread: "thread-ines" },
      },
    },
    {
      kind: "up-next",
      task: "Write the README",
      need: {
        words: "Answer Theo",
        more: 1,
        opens: { kind: "page", handle: "theo", crewId: "guestbook" },
      },
    },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts |   return handles.filter((handle) => !elsewhere.has(handle)); →   return handles;
it("CA70: Remove crew's question names the crewmates no other of the Mate's crews seats, who go from the Mate with it, and none another crew seats; breaks: removing a crew deletes crewmates the person was never told about, or names one that stays in another crew", () => {
  const leaving = (others: ReadonlyArray<ReadonlyArray<string>>) => {
    const line = shown({
      mode: "removing",
      leaving: crewmatesOnlyHere(["ines", "theo", "mira"], others),
    });
    return line.kind === "remove" ? line.leaving : null;
  };
  expect({
    alone: leaving([]),
    shared: leaving([["theo"], ["mira", "pax"]]),
    allShared: leaving([["ines", "theo", "mira"]]),
  }).toEqual({ alone: ["ines", "theo", "mira"], shared: ["ines"], allShared: [] });
});

// witness: packages/client-runtime/src/zerops/crew/phrases.ts | const crewNamed = (crewName: string | null): string => crewName ?? "the crew"; → const crewNamed = (crewName: string | null): string => crewName ?? "";
it("CA71: A crewmate's page in a new crew with no name yet says the crew where the crew's name would stand, and New crew for the way back; breaks: the page reads Job in, Add to and a bare arrow, with nothing where the name should be", () => {
  const words = (crew: string | null) => [
    CREWMATE_WORDS.back(crew),
    CREWMATE_WORDS.jobIn(crew),
    CREWMATE_WORDS.jobPlaceholder(null, crew),
    CREWMATE_WORDS.add(crew),
  ];
  expect({ named: words("Guestbook crew"), unnamed: words(null) }).toEqual({
    named: [
      "Guestbook crew",
      "Job in Guestbook crew",
      "What it does in Guestbook crew.",
      "Add to Guestbook crew",
    ],
    unnamed: ["New crew", "Job", "What it does in the crew.", "Add to the crew"],
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts | crewNeedKind(first) === "agent-refused" || first.kind === "delivery-failed" → crewNeedKind(first) === "agent-refused"
it("CA-DELIVERYFIX: A failed delivery opens the page of the crewmate who can resolve it even when a conversation exists", () => {
  const { crewmates } = crewSnapshotFixture();
  const opens = (handle: string | null) => {
    const line = shown({
      crewId: "second",
      crewmates,
      needs: [{ kind: "delivery-failed", handle }],
    });
    return line.kind === "give" ? line.need?.opens : null;
  };
  expect([null, "backend"].map(opens)).toEqual([
    { kind: "page", crewId: "second", handle: "lead" },
    { kind: "page", crewId: "second", handle: "backend" },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts | needs: crewNeedsByHandle(card.needs, card.crewmates).get(handle) ?? [], → needs: card.needs,
it("CA-MATEWAITS: A crewmate's page says what of its crew waits on the reader at it, counting the rest, and opens its conversation: a builder's piece to accept on the builder, the lead's plan on the lead even where the need names nobody, and nothing on a crewmate nothing waits on; breaks: a builder whose work waits for your Accept reads on its page as if nothing waited, or the lead's plan goes unsaid", () => {
  const crewmates = [
    {
      handle: "ines",
      kind: "lead" as const,
      displayName: "Ines",
      currentThreadId: ThreadId.make("crew-docs-ines-1"),
    },
    {
      handle: "theo",
      kind: "writer" as const,
      displayName: "Theo",
      currentThreadId: ThreadId.make("crew-docs-theo-1"),
    },
    { handle: "mira", kind: "reader" as const, displayName: "Mira", currentThreadId: null },
  ].map((row) => ({ ...row, login: claudeLogin }));
  const card = {
    crewId: "docs",
    crewmates,
    needs: [
      { kind: "ready-to-land" as const, handle: "theo" },
      { kind: "plan" as const, handle: null },
      { kind: "ready-to-land" as const, handle: "theo" },
    ],
  };
  const waits = (handle: string) => {
    const need = crewmateNeed(card, handle);
    return need === null ? null : [need.more, need.opens];
  };
  expect([waits("theo"), waits("ines"), waits("mira")]).toEqual([
    [1, { kind: "conversation", thread: "crew-docs-theo-1" }],
    [0, { kind: "conversation", thread: "crew-docs-ines-1" }],
    null,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts |       ...(row.kind === "writer" && failed(row) ? { reason: copyFailedReason(row) } : {}), →       ...{},
it("CA-SEATREASON: A builder whose copy failed says why on its face's hover, in the crew's own words, and one whose copy is gone says so; breaks: the Crew tab shows only a red dot, and the person cannot tell what failed or what to do", () => {
  const failedOn = (detail: string | null, state: "failed" | "missing") => ({
    ...copy("kit", state),
    displayName: "Kit",
    tint: "sky" as const,
    lane: { ...copy("kit", state).lane!, detail },
  });
  const tipOf = (row: ReturnType<typeof failedOn>) =>
    crewLineUp({
      seats: crewCardSeats({
        crewmates: [row],
        members: [],
        working: new Set(),
        asks: new Set(),
      }),
      you: null,
      editing: false,
      size: 44,
    }).groups[1].faces[0]?.tip;
  expect([
    tipOf(failedOn("npm install failed on main: no package.json in this copy", "failed")),
    tipOf(failedOn(null, "missing")),
  ]).toEqual([
    "Kit · Builds · Set-up failed: npm install failed on main: no package.json in this copy",
    "Kit · Builds · Set-up failed: its copy is missing",
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts | if (crewRunActive(crew.run) || crew.starting !== undefined) return []; → if (crew.run !== null) return [];
it("CA-PLANNED: What the lead planned with no run on waits for the crew's next task, and who may give it is said; a piece of a run that goes, or one nobody's lead planned, is no such row; breaks: the Crew tab says nothing of pieces that wait, and nobody knows what starts them", () => {
  const fixture = crewSnapshotFixture();
  const piece = (id: string, fields: object) => ({ ...fixture.board.tasks[0]!, id, ...fields });
  const board = {
    tasks: [
      piece("waits", { source: "lead", state: "queued" }),
      piece("asked", { source: "lead", state: "proposed" }),
      piece("landed", { source: "lead", state: "landed" }),
      piece("persons", { source: "person", state: "queued" }),
    ],
  };
  const ids = (run: typeof fixture.run) => crewPlannedPieces({ board, run }).map((task) => task.id);
  expect(ids(null)).toEqual(["waits", "asked"]);
  expect(ids({ ...fixture.run!, state: "finished" })).toEqual(["waits", "asked"]);
  expect(ids(fixture.run)).toEqual([]);

  const words = { lock: null, owner: null, upNext: false, held: null } as const;
  const held = "The crew can't start yet: appdev isn't on main.";
  expect(crewPlannedWords({ ...words, held })).toBe(held);
  expect(crewPlannedWords({ ...words, lock: "reads-along", owner: "Dana Novak" })).toBe(
    "Starts when Dana Novak presses Start",
  );
  expect(crewPlannedWords({ ...words, upNext: true })).toBe("Starts with the task up next");
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts | (task) => task.standing === "started" && !asks.has(task.id) → (task) => task.standing === "started"
it("CA-LEFT: What a run its person stopped left begun is a row of its crew, but for a piece that waits on the person already, and none is while a run is on; breaks: a stopped crew reads Free while a builder holds half-done work nobody goes on with", () => {
  const fixture = crewSnapshotFixture();
  const piece = (id: string, standing: string) => ({
    ...fixture.board.tasks[0]!,
    id,
    standing: standing as "started",
  });
  const board = {
    tasks: [piece("begun", "started"), piece("asks", "started"), piece("landed", "in")],
  };
  const attention = [{ ...fixture.attention[0]!, taskId: "asks" as never }];
  const ids = (run: typeof fixture.run) =>
    crewLeftPieces({ board, run, attention }).map((task) => task.id);
  expect(ids({ ...fixture.run!, state: "stopped" })).toEqual(["begun"]);
  expect(ids(fixture.run)).toEqual([]);
  expect(ids(null)).toEqual([]);
});
