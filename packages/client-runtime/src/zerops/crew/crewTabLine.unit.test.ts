import { ThreadId, type Crewmate } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewmatesOnlyHere } from "./crews.ts";

import {
  crewCardKind,
  crewTabLine,
  crewCardSeats,
  crewHeldAfter,
  crewCopies,
  type CrewTabLineInput,
} from "./crewTabLine.ts";
import { CREWMATE_WORDS } from "./phrases.ts";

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
    { kind: "create", missing: ["lead", "writer"] },
    { kind: "create", missing: ["lead"] },
    { kind: "create", missing: ["writer"] },
    { kind: "create", missing: [] },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts |     return { kind: "setup-failed", handle: card.copies.handle, need }; →     return { kind: "setup", need };
it("CA62: A standing crew's line is its task while it works, its task up next while that waits, Ask to fix it naming the first builder whose copy failed or is gone, Setting up while a copy is still made, and otherwise Give it a task, off while nobody leads; breaks: a failed set-up spins as Setting up forever, a crew at work is offered another task, or a leaderless crew is offered a task it cannot plan", () => {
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
    { kind: "setup-failed", handle: "pax", need: null },
    { kind: "setup", need: null },
    { kind: "setup", need: null },
    { kind: "give", off: null, need: null },
    { kind: "give", off: "no-lead", need: null },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts |   const removable = !card.atWork && card.upNext === undefined; →   const removable = !card.atWork;
it("CA63: A crew being edited offers Remove crew only while it holds no task, at work or up next, and Remove crew's question stands only while it may be removed; breaks: a crew whose task waits up next is removed and the task it holds is lost", () => {
  expect([
    shown({ mode: "editing" }),
    shown({ mode: "editing", atWork: true }),
    shown({ mode: "editing", upNext: null }),
    shown({ mode: "removing" }),
    shown({ mode: "removing", upNext: "Write the README" }),
  ]).toEqual([
    { kind: "edit", removable: true },
    { kind: "edit", removable: false },
    { kind: "edit", removable: false },
    { kind: "remove", leaving: [] },
    { kind: "edit", removable: false },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts |     if (input.asks.has(row.handle)) return "asks"; →     if (input.asks.has(row.handle) && row.kind !== "writer") return "asks";
it("CA64: A crew's card stands its standing crew in order, then whoever its home seats that it lacks; a face's corner is the needs-you dot while something waits on the reader for it, else the failed mark where its copy could not be made or is gone, else the spinner while its copy is being made or, at work, while it holds a piece; breaks: a builder whose question waits on the reader only spins, so the reader never sees it ask", () => {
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
    atWork: true,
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
it("CA67: A crew's card not at work, with something of it waiting on the reader, ends its line in one press: the first need in the words the menu's Needs you says it in, naming the crewmate it stands on (the lead where it names nobody), the count of the rest, opening that crewmate's conversation in this crew or its page where it has none there yet; at work its line holds no such press; breaks: a stopped crew whose lead's plan waits says only Give it a task, and nothing leads to the plan", () => {
  const crewmates = [
    { handle: "ines", kind: "lead" as const, displayName: "Ines", currentThreadId: "thread-ines" },
    { handle: "theo", kind: "writer" as const, displayName: "Theo", currentThreadId: null },
  ].map((row) => ({
    ...row,
    currentThreadId: row.currentThreadId === null ? null : ThreadId.make(row.currentThreadId),
  }));
  const plan = { kind: "plan" as const, handle: null };
  const question = { kind: "question" as const, handle: "theo" };
  expect([
    shown({ crewmates, needs: [plan] }),
    shown({ crewmates, needs: [question, plan], upNext: "Write the README" }),
    shown({ crewmates, needs: [plan], atWork: true }),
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
    { kind: "work" },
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
