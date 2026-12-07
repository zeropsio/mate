import type { Crewmate } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  crewCardKind,
  crewTabLine,
  crewCardSeats,
  crewHeldAfter,
  crewCopies,
  type CrewTabLineInput,
} from "./crewTabLine.ts";

const lead = { kind: "lead" as const };
const reviewer = { kind: "reader" as const };
const builder = { kind: "writer" as const };

const shown = (fields: Partial<CrewTabLineInput>) =>
  crewTabLine({
    mode: "shown",
    seats: [lead, builder],
    atWork: false,
    copies: { kind: "stand" },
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
    crewTabLine({ mode: "new", seats, atWork: false, copies: { kind: "stand" } });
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

// witness: packages/client-runtime/src/zerops/crew/crewTabLine.ts |   if (card.copies.kind === "failed") return { kind: "setup-failed", handle: card.copies.handle }; →   if (card.copies.kind === "failed") return { kind: "setup" };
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
    { kind: "up-next", task: "Write the README" },
    { kind: "setup-failed", handle: "pax" },
    { kind: "setup" },
    { kind: "setup" },
    { kind: "give", off: null },
    { kind: "give", off: "no-lead" },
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
    { kind: "remove" },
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
