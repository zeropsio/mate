import * as Schema from "effect/Schema";
import { CrewAccept, type CrewRun, type CrewTask } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { changeCard } from "../work/changeCard.ts";
import type { ProcessMate, ProcessPerson } from "../work/processSteps.ts";
import {
  builderPieceProcess,
  builderPieces,
  crewAcceptWaits,
  handedAcceptWaits,
  handedPieceProcess,
  handedPieces,
  pieceDraft,
  type OpenDraft,
} from "./builderWork.ts";
import { crewSnapshotFixture } from "./testing/fixtures.ts";

const fixture = crewSnapshotFixture();
const builder = { ...fixture.crewmates[1]!, part: "storefront" };
const lark: ProcessMate = { id: "lark", name: "Lark", tint: "violet" };
const dana: ProcessPerson = { id: "dana", name: "Dana" };

const piece = (id: string, state: CrewTask["state"], direct = true): CrewTask => ({
  ...fixture.board.tasks[0]!,
  id,
  state,
  owner: builder.handle,
  source: direct ? "message" : "you",
  ...(direct ? { direct: true as const } : {}),
});

/** The crew of a handed piece, its run at `state`, whose pieces the person or the lead lets in. */
const crewAt = (state: CrewRun["state"], landing: "lead" | "person" = "person") => ({
  run: { ...fixture.run!, state, options: { stopAtUsagePercent: null, landing, devGrant: false } },
  crewmates: fixture.crewmates,
  attention: [],
  board: { ...fixture.board, tasks: [] },
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts | if (carried === undefined && crewPieceRead(task).finished) return []; → if (carried === undefined && crewPieceRead(task).discarded) return [];
it("CA49: The Mate's In progress holds each builder's own piece from the person's message until it lands, with its builder; a piece a run or the board opened, and one that landed or closed, is not there; breaks: a builder's work never shows in the Mate's In progress, or counts twice once its Draft opens", () => {
  const pieces = builderPieces(
    {
      crewmates: [fixture.crewmates[0]!, builder],
      board: {
        tasks: [
          piece("task-1", "working"),
          piece("task-2", "checking"),
          piece("task-3", "landed"),
          piece("task-4", "discarded"),
          piece("task-5", "working", false),
        ],
      },
    },
    "lark",
    [],
  );
  expect(pieces.map(({ task, builder: by }) => [task.id, by.handle])).toEqual([
    ["task-1", builder.handle],
    ["task-2", builder.handle],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts | return part.check === "done" → return part.check !== "waiting"
it("CA50: A builder's own piece is built by its builder while it builds, checked on the builder's part while its check runs, and the Mate's to open a Draft for once its check passed; breaks: the card names the Mate as building it, or has the Mate open a Draft before the builder's check passed", () => {
  const moment = (state: CrewTask["state"]) => {
    const work = builderPieceProcess({
      task: piece("task-1", state),
      builder,
      mate: lark,
      owner: dana,
      nowMs: 0,
      turn: "runs",
    });
    return [work.at, work.part?.check, work.part?.builder.id, work.part?.place];
  };
  expect([moment("working"), moment("checking"), moment("ready")]).toEqual([
    ["building", "waiting", builder.handle, "storefront"],
    ["building", "running", builder.handle, "storefront"],
    ["opening", "done", builder.handle, "storefront"],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts | ...(turn === "runs" ? {} : ({ rests: turn === "none" ? "no-turn" : "unseen" } as const)), →
it("CA-OWNRESTS: A builder's own piece shows its builder at work only while its turn runs: one whose turn was stopped or ended waits for its next turn, and one whose Mate is not reached stands as it last said, each with its builder at rest; breaks: a builder whose piece was stopped, or whose Mate sleeps, still reads as working", () => {
  const seen = (turn: "runs" | "none" | "unseen") => {
    const { status, moves } = changeCard(
      builderPieceProcess({
        task: piece("task-1", "working"),
        builder,
        mate: lark,
        owner: dana,
        nowMs: 0,
        turn,
      }),
      { person: dana, now: 0, clock: (iso) => iso },
    );
    return [status?.who?.at, status?.says, moves];
  };
  const builds = `${builder.displayName} is building it`;
  expect([seen("runs"), seen("none"), seen("unseen")]).toEqual([
    ["work", builds, true],
    ["rest", "Waits for its next turn", false],
    ["rest", builds, false],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts | return "review"; → return "building";
it("CA51: A piece a builder was handed has its card in the builder's own conversation from the plan's Accept until it closes: built by its builder while it builds, the owner's to accept once built, done once on its way in; one not accepted, closed with nothing to add, or discarded has none, nor one the run on screen builds; breaks: a finished piece reads as building in its builder's conversation, or a proposed piece grows a card", () => {
  const tasks = [
    piece("task-1", "working", false),
    piece("task-2", "ready", false),
    piece("task-3", "landed", false),
    piece("task-4", "proposed", false),
    piece("task-5", "answered", false),
    piece("task-6", "working"),
  ];
  const handed = handedPieces(tasks, builder, false);
  expect(
    handed.map((task) => [
      task.id,
      handedPieceProcess({
        task,
        builder: lark,
        owner: dana,
        nowMs: 0,
        crew: null,
        mate: "Wren",
        heldForUpdate: false,
        working: null,
      }).at,
    ]),
  ).toEqual([
    ["task-1", "building"],
    ["task-2", "review"],
    ["task-3", "done"],
  ]);
  expect(handedPieces(tasks, { handle: builder.handle, kind: "lead" }, false)).toEqual([]);
  // The run on screen says itself that its piece is being built.
  expect(handedPieces(tasks, builder, true).map((task) => task.id)).toEqual(["task-2", "task-3"]);
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts |     stopped && (handed === "building" || handed === "queued" || handed === "checks") →     stopped && handed === "queued"
it("CA-PIECESTOP: A handed piece its crew's run stopped before it was built reads Stopped, while one built still waits on its owner's Accept; breaks: the builder's page says it is building a piece nobody works on since the person stopped the crew", () => {
  const tasks = [piece("task-1", "working", false), piece("task-2", "ready", false)];
  const at = (state: "running" | "stopped") =>
    handedPieces(tasks, builder, false).map(
      (task) =>
        handedPieceProcess({
          task,
          builder: lark,
          owner: dana,
          nowMs: 0,
          crew: crewAt(state),
          mate: "Wren",
          heldForUpdate: false,
          working: null,
        }).at,
    );
  expect([at("running"), at("stopped")]).toEqual([
    ["building", "review"],
    ["stopped", "review"],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts |       return "queued"; →       return "building";
it("CA-PIECEWAIT: A handed piece its builder has not started reads as waiting for it, and one parked reads Stopped, never Building; breaks: the builder's conversation says it is building a piece whose turn never started", () => {
  const tasks = [piece("task-1", "queued", false), piece("task-2", "parked", false)];
  expect(
    handedPieces(tasks, builder, false).map(
      (task) =>
        handedPieceProcess({
          task,
          builder: lark,
          owner: dana,
          nowMs: 0,
          crew: crewAt("running"),
          mate: "Wren",
          heldForUpdate: false,
          working: null,
        }).at,
    ),
  ).toEqual(["queued", "stopped"]);
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts | asks ? "waits" → !asks ? "waits"
it("CA-PIECEASKS: A handed piece whose builder asked and waits reads as waiting, for its Mate by name where it asked the Mate for its copy, never as building; breaks: the builder's conversation says it is building while it is blocked on a variable only its Mate can set", () => {
  const asked = { ...piece("task-1", "blocked", false), waitsFor: "mate" as const };
  const question = piece("task-2", "blocked", false);
  expect(
    [asked, question].map((task) => {
      const moment = handedPieceProcess({
        task,
        builder: lark,
        owner: dana,
        nowMs: 0,
        crew: crewAt("running"),
        mate: "Wren",
        heldForUpdate: false,
        working: null,
      });
      return [moment.at, moment.waitsFor];
    }),
  ).toEqual([
    ["waits", "Wren"],
    ["waits", undefined],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts |       return "checks"; →       return "building";
it("CA-PIECECHECKS: A handed piece its builder is done with reads as checked while its check runs, its work ended when that began; breaks: the builder's conversation says the piece waits for its next turn, and its sheet shows no step of it", () => {
  const checking = {
    ...piece("task-1", "checking", false),
    startedAt: "2026-09-27T10:00:00.000Z",
    check: { state: "running", output: "", startedAt: "2026-09-27T11:11:00.000Z" },
  } as CrewTask;
  const { at, tookMs } = handedPieceProcess({
    task: checking,
    builder: lark,
    owner: dana,
    nowMs: Date.parse("2026-09-27T11:13:00.000Z"),
    crew: crewAt("running"),
    mate: "Wren",
    heldForUpdate: false,
    working: false,
  });
  expect([at, tookMs]).toEqual(["checks", 71 * 60_000]);
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts | input.heldForUpdate ? "held" → !input.heldForUpdate ? "held"
it("CA-PIECEHELD: A handed piece whose builder's next turn waits for its Mate's update reads as held for that Mate, never as building, while one whose builder asked still waits for the answer; breaks: the builder's conversation says it is building while the update holds its turn and nothing of it runs", () => {
  const working = piece("task-1", "working", false);
  const asked = piece("task-2", "blocked", false);
  expect(
    [
      [working, true],
      [working, false],
      [asked, true],
    ].map(([task, heldForUpdate]) => {
      const moment = handedPieceProcess({
        task: task as CrewTask,
        builder: lark,
        owner: dana,
        nowMs: 0,
        crew: crewAt("running"),
        mate: "Wren",
        heldForUpdate: heldForUpdate as boolean,
        working: null,
      });
      return [moment.at, moment.waitsFor];
    }),
  ).toEqual([
    ["held", "Wren"],
    ["building", undefined],
    ["waits", undefined],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts | (draft) => draft.mateProjectId === mateProjectId && draft.branch === on, → (draft) => draft.branch === on,
it("CA54: The Draft that carries a builder's own piece is the Mate's one open Draft on the branch its landing went out on; none where it did not go out, only another Mate's Draft is on that branch, or two stand on it; breaks: a piece's card and the Draft's row name a Draft that does not carry the piece", () => {
  const draft = (number: number, branch: string, facts: Partial<OpenDraft> = {}): OpenDraft => ({
    number,
    branch,
    mateProjectId: "lark",
    ...facts,
  });
  const drafts = [
    draft(15, "mate/lark/15"),
    draft(16, "pot-size"),
    draft(20, "sort", { mateProjectId: "moss" }),
    draft(30, "twice"),
    draft(31, "twice"),
  ];
  const carrying = (deliveredOn: string | undefined) =>
    pieceDraft(deliveredOn === undefined ? {} : { deliveredOn }, "lark", drafts)?.number;
  expect(["mate/lark/15", "pot-size", "sort", "twice", "gone", undefined].map(carrying)).toEqual([
    15,
    16,
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts | if ((task.reviewing ?? []).length > 0) → if ((task.reviewing ?? []).length > 1)
it("CA-ACCEPTWAITS: A built piece's Accept waits while its reviewers judge it, naming them, and while its builder's turn runs, naming the builder, and is free otherwise, as the Mate refuses it in both; breaks: the sheet offers Accept that the Mate refuses with a bare handle, and the person's press only fails", () => {
  const built = piece("task-1", "review", false);
  const waits = (reviewing: ReadonlyArray<string>, working: ReadonlyArray<string>) =>
    crewAcceptWaits(
      { ...built, reviewing: [...reviewing] },
      crewAt("running"),
      new Set(working),
      "Wren",
    )?.line ?? null;
  expect([waits(["frontend"], []), waits([], [builder.handle]), waits([], [])]).toEqual([
    "Frontend is reviewing it",
    "Backend is working on it",
    null,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPieceStands.ts |     run.landing === "lead" && →     run.landing !== "lead" &&
it("CA-LEADJUDGES: A built piece is its lead's to judge, said by name, while its run is on and gives its reviews to the lead, until the Mate passes it on to the person; a reviewer who has it comes first; it is the person's where the person lands pieces, once its run stands, and once it is ready or waits on their edits; breaks: a builder's card asks the owner to accept a piece the lead is looking at, or a piece the lead left unattended is offered to nobody", () => {
  const lead = fixture.crewmates.find((crewmate) => crewmate.kind === "lead")!;
  const built = piece("task-1", "review", false);
  const judge = (task: CrewTask, crew: Parameters<typeof handedPieceProcess>[0]["crew"]) =>
    handedPieceProcess({
      task,
      builder: lark,
      owner: dana,
      nowMs: 0,
      crew,
      mate: "Wren",
      heldForUpdate: false,
      working: null,
    }).reviewer?.name;
  const leads = crewAt("running", "lead");
  const passedOn = (taskId: string) => ({
    ...leads,
    attention: fixture.attention.slice(0, 1).map((need) => ({
      ...need,
      kind: "review-wait" as const,
      taskId,
    })),
  });
  expect([judge(built, leads), judge(built, passedOn("task-2"))]).toEqual([
    lead.displayName,
    lead.displayName,
  ]);
  expect(judge({ ...built, reviewing: [builder.handle] }, leads)).toBe(builder.displayName);
  expect([
    judge(built, passedOn("task-1")),
    judge(built, crewAt("running")),
    judge(built, crewAt("paused", "lead")),
    judge({ ...built, standing: "lead-reviews", leadAtIt: false }, crewAt("paused", "lead")),
    judge(built, null),
    judge(piece("task-1", "ready", false), leads),
    judge(piece("task-1", "waiting-on-you", false), leads),
  ]).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
  // Its turn on the piece still ends in a paused run.
  expect(
    judge({ ...built, standing: "lead-reviews", leadAtIt: true }, crewAt("paused", "lead")),
  ).toBe(lead.displayName);
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts | const leftToOwner = judge?.kind === "lead" && review?.now === false && !reading.busy; → const leftToOwner = judge?.kind === "lead" && review?.now === false && reading.phase !== "running";
it("CA-FINISHJUDGE: While a run wraps up, the piece its lead has for review stays with the lead though it is in no turn on it; breaks: a builder's card asks the person to accept a piece the lead still looks at", () => {
  const reviewed = {
    ...piece("task-1", "review", false),
    standing: "lead-reviews" as const,
    leadAtIt: false,
  };
  const reviewer = (state: CrewRun["state"]) =>
    handedPieceProcess({
      task: reviewed,
      builder: lark,
      owner: dana,
      nowMs: 0,
      crew: crewAt(state, "lead"),
      mate: "Mate",
      heldForUpdate: false,
      working: null,
    }).reviewer?.id;
  expect([reviewer("finishing"), reviewer("paused")]).toEqual([
    fixture.crewmates.find((crewmate) => crewmate.kind === "lead")!.handle,
    undefined,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts |   return moment === "building" && input.working === false ? "next-turn" : moment; →   return moment;
it("CA-PIECETURN: A handed piece under way reads as built by its builder only while its crew's pulse names the builder in a turn; named in none it waits for its next turn, and from a Mate that sends no pulse its state says it as before; breaks: the builder's conversation says it is building while nobody of the crew has a turn running", () => {
  const working = piece("task-1", "working", false);
  expect(
    [true, false, null].map(
      (on) =>
        handedPieceProcess({
          task: working,
          builder: lark,
          owner: dana,
          nowMs: 0,
          crew: crewAt("running"),
          mate: "Wren",
          heldForUpdate: false,
          working: on,
        }).at,
    ),
  ).toEqual(["building", "next-turn", "building"]);
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts | process.reviewer !== undefined && (task.reviewing ?? []).length === 0 ? null : waits; → waits;
it("CA-LEADHOLDS: A piece its lead judges offers no Accept while the Mate works, as it offers none before and after; one its reviewers judge, or nobody, says why Accept waits; breaks: the person is promised an Accept that is gone when the Mate's turn ends", () => {
  const built = piece("task-1", "review", false);
  const waits = (task: CrewTask, landing: "lead" | "person") => {
    const crew = crewAt("running", landing);
    const process = handedPieceProcess({
      task,
      builder: lark,
      owner: dana,
      nowMs: 0,
      crew,
      mate: "Wren",
      heldForUpdate: false,
      working: null,
    });
    return handedAcceptWaits(task, process, "waits");
  };
  expect(waits({ ...built, standing: "lead-reviews", leadAtIt: true }, "lead")).toBeNull();
  expect(waits({ ...built, reviewing: [builder.handle] }, "lead")).toBe("waits");
  expect(waits(built, "person")).toBe("waits");
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts | case "mate-works": → case "mate-works": if (working.size === 0) return null;
it("CA-ACCEPTWHY: A Mate turn in this folder disables Accept", () => {
  const ready = piece("piece", "ready", false);
  const read = (accept: CrewAccept, working: string[] = []) =>
    crewAcceptWaits({ ...ready, accept }, crewAt("running"), new Set(working), "Demo");
  const held = { act: "land", not: "mate-works", line: "A turn is running" } as const;
  expect(read(held)).toEqual({
    disabled: true,
    line: "Demo is working here. Accept once its turn ends.",
  });
  expect(read(Schema.decodeUnknownSync(CrewAccept)({ ...held, not: "later" }))).toEqual({
    disabled: true,
    line: held.line,
  });
  const free = { act: "landNow", version: 0 } as const;
  expect(read(free, [builder.handle])).toBeNull();
  expect(
    crewAcceptWaits({ ...ready, accept: free }, crewAt("running"), new Set(), "Demo", false)
      ?.disabled,
  ).toBe(true);
  expect(read({ ...held, not: "builder-works" })?.line).toBe("Backend is working on it");
  expect(read({ ...held, not: "on-dev" })?.line).toBe(
    "Backend's copy shows at Demo's dev address. Accept once Backend reports.",
  );
  expect(read({ ...held, not: "copy-busy" })?.line).toBe("Its copy is busy for a moment");
  expect(read({ act: "land", version: 1, again: "index-lock" })).toEqual({
    disabled: false,
    line: "Another git step held the code. Press again.",
  });
});
