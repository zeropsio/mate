import {
  crewSnapshotFixture,
  withCrewWork,
} from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import type {
  CrewAttention,
  CrewRun,
  CrewRunEndReceipt,
  CrewSnapshot,
  CrewTask,
} from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  crewPieceShelves,
  type CrewRunCardInput,
  type CrewRunPiece,
  type CrewRunViewer,
  crewRunCard,
  crewRunCardSharer,
  crewRunNotice,
  crewRunNow,
} from "./crewRunCard.logic.ts";
import { crewTaskSheetVerdict } from "~/zerops/useCrewTaskSheet";
import { crewOnCard } from "./crewOnCard.logic.ts";
import { crewRunTell } from "./crewRunAsk.logic.ts";
import {
  CREW_ROW_VERBS,
  CREW_YOUR_ROW,
  crewFarWords,
  crewInReviewWords,
  crewShowFailedWords,
} from "@t3tools/client-runtime/zerops/crew/phrases";

const KEY = "card-a";
const NOW = Date.parse("2026-09-27T10:00:00.000Z");
const FIXTURE = crewSnapshotFixture();
const RUN: CrewRun = { ...FIXTURE.run!, ask: KEY };
const OWNER: CrewRunViewer = { kind: "runs" };

const input = (
  crew: CrewSnapshot | null,
  fields: Partial<CrewRunCardInput> = {},
): CrewRunCardInput => ({
  key: KEY,
  proposal: { why: "Two builders can do it at once.", goal: "Add a map." },
  crew,
  report: null,
  answered: new Set(),
  working: new Set(["backend"]),
  mateName: "Fen",
  viewer: OWNER,
  ready: true,
  stops: true,
  draftHeld: null,
  meter: "plan",
  plan: "your Claude plan",
  nowMs: NOW,
  clock: "24-hour",
  opensChanges: true,
  openLogins: [],
  ...fields,
});

/** The fixture crew on the card's run, with any field replaced. */
const crewOn = (fields: Partial<CrewSnapshot> = {}): CrewSnapshot =>
  crewSnapshotFixture({ run: RUN, ...fields });

const taskOf = (id: string): CrewTask => FIXTURE.board.tasks.find((task) => task.id === id)!;

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | return run !== null && (ask === null || run.ask === ask) ? run : null; → return run;
it("AK4: A crew run card says it started the crew only once the crew's latest run names that card, and then what became of that run; another run under way took its place, one that is paused gives way to a start, and a Mate with no crew, or crews off, has nothing to start; breaks: a card nobody pressed says the crew is on it, or a card offers Start while another run works", () => {
  const at = (crew: CrewSnapshot | null) => {
    const card = crewRunCard(input(crew));
    return card === null ? null : `${card.phase}: ${card.press?.kind ?? "no press"}`;
  };
  expect([
    at(crewOn()),
    at(crewOn({ run: { ...RUN, state: "finished" } })),
    at(crewOn({ run: { ...RUN, ask: "card-b" } })),
    at(crewOn({ run: { ...FIXTURE.run!, state: "paused", reason: "person" } })),
    at(crewOn({ run: { ...RUN, state: "stopped", ask: "card-b" } })),
    at(crewOn({ run: null })),
    at(null),
    at(crewOn({ status: "none", run: null })),
    at(crewOn({ status: "off", run: null })),
  ]).toEqual([
    "running: command",
    "ended: review",
    "elsewhere: no press",
    "proposed: start",
    "proposed: start",
    "proposed: start",
    "proposed: start",
    "unavailable: no press",
    "unavailable: no press",
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | } else if (lead === undefined) { → } else if (false) {
it("AK5: A crew run card's Start tells the crew's lead to plan the new goal once the run is on, and a crew with no lead has nobody to plan it, so its card offers no Start; breaks: the run starts and nobody works, its clock never moving", () => {
  const ask = { goal: "Show one quiet line above the form.\n\n## Done when\n- It shows." };
  const offered = (crew: CrewSnapshot) => crewRunCard(input(crew))?.press?.kind ?? null;
  const leaderless = crewOn({
    run: null,
    crewmates: FIXTURE.crewmates.filter((crewmate) => crewmate.kind !== "lead"),
  });
  expect([crewRunTell(ask), offered(crewOn({ run: null })), offered(leaderless)]).toEqual([
    {
      _tag: "tell",
      text: "Plan and run the crew's new goal: Show one quiet line above the form",
      mentions: [],
    },
    "start",
    null,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | ownRun.id === card.report.run → ownRun.id !== card.report.run
it("AK23: A crew run card, once its run's end report arrived in the conversation, says how the run ended in the report's own words and tone, whichever run the crew is on since, until the card's press starts the crew again; breaks: the card says Finished while its report says the run stopped with work left, or an earlier run's report stands for the run the card started again", () => {
  const report: CrewRunEndReceipt = {
    run: RUN.id,
    ask: KEY,
    end: { kind: "not-finished", holding: [{ task: "Search: the box", copy: "Backend" }] },
    landed: ["Health endpoint for the load balancer"],
  };
  const told = (run: CrewRun) => {
    const card = crewRunCard(input(crewOn({ run }), { report }));
    return { phase: card?.phase, end: card?.end?.tone ?? null };
  };
  expect({
    ended: told({ ...RUN, state: "stopped" }),
    anotherCardsRun: told({ ...RUN, id: "run-4", ask: "card-b" }),
    startedAgain: told({ ...RUN, id: "run-4" }),
  }).toEqual({
    ended: { phase: "stopped", end: "stopped" },
    anotherCardsRun: { phase: "ended", end: "stopped" },
    startedAgain: { phase: "running", end: null },
  });
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |     input.report?.crew === undefined || input.crew?.crewId === input.report.crew →     true
it("AK-REPORTCREW: A crew run card its report settles names the crew the report names, as it was called when the run ended, and draws none of another crew read in its place, whose faces and run are not the card's; breaks: a task whose crew was removed draws the next crew's name and faces on its ended row", () => {
  const report: CrewRunEndReceipt = {
    run: RUN.id,
    ask: KEY,
    crew: "catalogue",
    crewName: "Catalogue crew",
    end: { kind: "no-draft" },
    landed: ["Health endpoint for the load balancer"],
  };
  const other = crewOn({ crewId: "docs", run: { ...RUN, id: "run-9", ask: "card-b" } });
  const card = crewRunCard(input(other, { report }));
  expect({
    phase: card?.phase,
    crew: card?.crewName,
    faces: card?.roster.length,
  }).toEqual({ phase: "ended", crew: "Catalogue crew", faces: 0 });
});

// witness: packages/client-runtime/src/zerops/crew/crewTaskDraft.ts |     return more.length === 0 ? (only.number ?? worked) : null; →     return null;
it("AK-REPORTDRAFT: A crew run card names the Draft that holds its work by the one its run worked in, or, once its crew is on another task, by the one open Draft its report says the work went into; a report of work in a tree of its own, in several Drafts, or of nothing added, names none; breaks: a finished task whose crew took another task loses its way to its Draft, or a run that added nothing stands numbered as its Draft", () => {
  const ended = (drafts: ReadonlyArray<{ readonly number?: number }>) => {
    const [first, ...rest] = drafts.map((draft) => ({
      host: "webdev",
      branch: "crew/catalogue",
      head: "abc123",
      ...draft,
    }));
    const report: CrewRunEndReceipt = {
      run: RUN.id,
      ask: KEY,
      end: { kind: "draft", drafts: [first!, ...rest], holding: [] },
      landed: ["Catalogue grid"],
    };
    // The crew is on another card's run since.
    const crew = crewOn({ run: { ...RUN, id: "run-9", ask: "card-b" } });
    return crewRunCard(input(crew, { report }))?.draft ?? null;
  };
  // Its run worked in Draft 11 and added nothing there.
  const nothing = crewRunCard(
    input(
      crewOn({ run: { ...RUN, state: "finished", draft: { number: 11, branch: "catalogue" } } }),
      {
        report: { run: RUN.id, ask: KEY, end: { kind: "no-draft" }, landed: [] },
      },
    ),
  )?.draft;
  expect([
    ended([{ number: 12 }]),
    ended([{}]),
    ended([{ number: 12 }, { number: 13 }]),
    nothing,
  ]).toEqual([12, null, null, null]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPieceStands.ts | count: { inCode: work.done, total: work.counted.length }, → count: { inCode: work.done, total: work.tasks.length },
it("AK38: A crew run card counts each piece of its own run once — in the Mate's code, being built, and on the plan in all — and leaves out the pieces of an earlier run, pieces taken off the plan and pieces closed with nothing to add; breaks: the card counts another run's work, or a dropped piece, as work left to do", () => {
  const later = { createdAt: "2026-09-27T09:30:00.000Z" };
  const crew = crewOn({
    board: {
      tasks: [
        // task-10 is an earlier run's piece, in the code before this run started.
        ...FIXTURE.board.tasks,
        {
          ...taskOf("task-11"),
          ...later,
          id: "task-18",
          number: 18,
          state: "answered",
          landedCommit: null,
          landedAt: null,
        },
        { ...taskOf("task-12"), ...later, id: "task-19", number: 19, state: "discarded" },
      ],
    },
  });
  const own = crew.board.tasks.filter((task) => task.id !== "task-10");
  const { work } = withCrewWork({ ...crew, board: { tasks: own } });
  const card = crewRunCard(input({ ...crew, ...(work === undefined ? {} : { work }) }));
  // Agreed: one to come, a stuck piece, a question, one being built, one to review, one in the code;
  // the earlier run's piece, the one proposed, the empty one and the dropped one count nowhere.
  expect({
    inCode: card?.progress?.inCode,
    building: card?.progress?.building,
    total: card?.progress?.total,
  }).toEqual({ inCode: 1, building: 1, total: 6 });
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts | const runs = viewer.kind === "runs" && standing.known; → const runs = viewer.kind !== "runs" && standing.known;
it("AK26: A crew run card offers one press, for what waits on its reader first — Accept for the lead's plan, which starts its pieces, a finished piece's review where the run leaves it to the person, a stopped piece — and none while a crewmate's question waits, which comes before a piece to review, which its reply answers, nor to a reader who may not run the crew, who is told who may; breaks: the card asks for a review while the lead's plan holds the crew, or offers a colleague a press the server refuses", () => {
  const noPlan = FIXTURE.attention.filter((row) => row.kind !== "plan");
  const without = (...ids: ReadonlyArray<string>) =>
    FIXTURE.board.tasks.filter((task) => !ids.includes(task.id));
  const pressed = (crew: CrewSnapshot, viewer: CrewRunViewer = OWNER) => {
    const card = crewRunCard(input(crew, { viewer }));
    const press = card?.press ?? null;
    return {
      press:
        press === null
          ? null
          : press.kind === "review"
            ? `review ${press.taskId}`
            : press.kind === "command"
              ? `${press.command._tag}`
              : press.kind,
      told: card?.watch !== null,
    };
  };
  const reading: CrewRunViewer = { kind: "reads", lock: "reads-along", owner: "Dana" };
  expect([
    pressed(crewOn()),
    pressed(crewOn({ attention: noPlan })),
    pressed(
      crewOn({
        attention: noPlan,
        run: { ...RUN, options: { ...RUN.options, landing: "lead" } },
        board: { tasks: [...without("task-13"), { ...taskOf("task-13"), state: "review" }] },
      }),
    ),
    pressed(crewOn({ attention: noPlan, board: { tasks: without("task-13") } })),
    pressed(crewOn({ attention: [], board: { tasks: without("task-13", "task-14") } })),
    pressed(crewOn({ attention: noPlan }), reading),
    pressed(crewOn({ attention: [], board: { tasks: without("task-14") } })),
  ]).toEqual([
    { press: "planAccept", told: false },
    { press: null, told: false },
    { press: null, told: false },
    { press: null, told: false },
    { press: "taskRetry", told: false },
    { press: null, told: true },
    { press: "review task-13", told: false },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |     if (running && devAsk !== undefined) →     if (false)
it("AK-DEVASK: A crewmate's ask to show its work on the shared dev site, which names no piece, is what waits on the run card's reader, ahead of a built piece to accept: its line says who wants the dev site, Let it is the press and Not now stands beside it, each naming the dev service; breaks: the ask shows a face waiting and no press anywhere, or a built piece's Accept holds the card and the builder waits for nothing", () => {
  const ask: CrewAttention = {
    id: "show-on-dev:appdev",
    kind: "show-on-dev",
    handle: "backend",
    taskId: null,
    text: "Check the placeholder on the shared dev site before accepting.",
    paths: [],
    host: "appdev",
    at: "2026-09-27T09:58:00.000Z",
  };
  const built: CrewTask = { ...taskOf("task-12"), state: "ready" };
  const card = crewRunCard(input(crewOn({ attention: [ask], board: { tasks: [built] } })));
  const commandOf = (action: { readonly kind: string; readonly command?: unknown } | undefined) =>
    action?.kind === "command" ? action.command : null;
  expect({
    waits: card?.waits?.kind,
    press: commandOf(card?.press ?? undefined),
    beside: commandOf(card?.beside ?? undefined),
  }).toEqual({
    waits: "dev",
    press: { _tag: "claimGrant", host: "appdev" },
    beside: { _tag: "claimDeny", host: "appdev" },
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | at == null ? null : formatCrewDuration(Math.max(0, nowMs - Date.parse(at))); → at == null ? null : `${Math.max(0, nowMs - Date.parse(at))} ms`;
it("AK32: A crew run's card read again from a crew that says the same — its feed answered anew, its threads joined anew, the clock on within the minute — is the card already drawn, and a crew that changed is a new card; breaks: the card and the header's popover are drawn again on every unrelated thread update or clock tick", () => {
  const read = crewRunCardSharer();
  const first = read(crewRunCard(input(crewOn({ attention: FIXTURE.attention }))));
  // The same crew, every object of it new, twenty seconds on.
  const again = read(
    crewRunCard(
      input(structuredClone(crewOn({ attention: FIXTURE.attention })), {
        working: new Set(["backend"]),
        nowMs: NOW + 20_000,
      }),
    ),
  );
  const changed = read(crewRunCard(input(crewOn({ attention: [] }))));
  expect([again === first, changed === first]).toEqual([true, false]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | need.taskId === null && need.handle === lead?.handle, → need.taskId === null && need.handle !== lead?.handle,
it("AK35: A crew run card counts the lead's own question for the person as what waits on its reader, as a builder's is: while the lead plans with no piece yet and while pieces are built, with the lead's face and its words, answered in the task's work card; breaks: a lead waiting on the person shows nothing and the header names nobody", () => {
  const asked: CrewAttention = {
    id: "question:lead",
    kind: "question",
    handle: "lead",
    taskId: null,
    text: "Should the export include archived entries?",
    paths: [],
    host: null,
    at: "2026-09-27T09:40:00.000Z",
  };
  const waits = (crew: CrewSnapshot) => {
    const card = crewRunCard(input(crew));
    const waiting = card?.waits;
    const asks =
      waiting?.kind === "asks"
        ? {
            kind: waiting.kind,
            who: waiting.who,
            face: waiting.face,
            waited: waiting.waited,
            words: waiting.detail,
          }
        : (waiting ?? null);
    return { phase: card?.phase, waits: asks, press: card?.press?.kind ?? null };
  };
  const asks = {
    kind: "asks",
    who: "Lead",
    face: "lead",
    waited: "20 m",
    words: "Should the export include archived entries?",
  };
  expect([
    waits(crewOn({ attention: [asked], board: { tasks: [] } })),
    waits(
      crewOn({
        attention: [asked],
        board: { tasks: FIXTURE.board.tasks.filter((task) => task.id !== "task-13") },
      }),
    ),
  ]).toEqual([
    { phase: "planning", waits: asks, press: null },
    { phase: "running", waits: asks, press: null },
  ]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts | waits?.kind === "paused" && ownRun !== null && input.stops → false
it("AK-STOPMENU: A crew run card offers Stop wherever its run can be stopped: behind ··· while the crew works, beside Resume while the run is paused, and none once it is over; breaks: a run that paused itself offers only Resume where no ··· is drawn, and the person cannot end it", () => {
  const drawn = (run: CrewRun) => {
    const card = crewRunCard(input(crewOn({ run })));
    return {
      menu: card?.menu.map((item) => item.label) ?? [],
      beside: card?.beside?.label ?? null,
    };
  };
  // What a running run's menu holds is its Stop.
  const [stop] = drawn(RUN).menu;
  const stops = (run: CrewRun) => {
    const { menu, beside } = drawn(run);
    return { menu: stop !== undefined && menu.includes(stop), beside };
  };
  expect({
    running: drawn(RUN).menu.length,
    paused: stops({ ...RUN, state: "paused", reason: "person" }),
    atLimit: stops({ ...RUN, state: "paused", reason: "usage" }),
    over: stops({ ...RUN, state: "stopped" }).menu,
  }).toEqual({
    running: 1,
    paused: { menu: false, beside: stop },
    atLimit: { menu: false, beside: stop },
    over: false,
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | return line(words, ownRun.reason === "refused" ? "tryAgain" : "resume"); → return line(words, "resume");
it("AK-REFUSEDSTOP: After a refused turn, the card's press says Try again as the crew's page does, with Stop beside it for readers who can stop the run; breaks: the card says Resume where the page says Try again", () => {
  const crew = crewOn({
    run: { ...RUN, state: "paused", reason: "refused" },
    attention: [],
    board: { tasks: [] },
  });
  for (const stops of [true, false]) {
    const card = crewOnCard({
      proposal: null,
      pressed: false,
      copies: null,
      run: crewRunCard(input(crew, { stops, working: new Set() })),
      short: null,
      removed: false,
      endedWhen: null,
      mateName: "Crew",
    });
    const presses = card?.presses.map(({ label, act }) => [
      label,
      act.kind === "command" && act.command,
    ]);
    expect(presses).toEqual([
      ["Try again", { _tag: "resume", runId: RUN.id }],
      ...(stops ? [["Stop", { _tag: "stop", runId: RUN.id }]] : []),
    ]);
    expect(card?.menu).toEqual([]);
  }
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |       phase === "running" || phase === "planning" || phase === "paused" || phase === "finishing"; →       phase === "running" || phase === "planning" || phase === "paused";
it("AK-FINISHSTOP: The card says Wrapping up once, at the end of the crew's line where its pieces stand and in the presses' seat where it has none, and adds no line of its own. Only Stop stays in the menu; breaks: a person sees no handover and cannot find Stop during a slow push", () => {
  const landed = FIXTURE.board.tasks.map((task) => ({ ...task, state: "landed" as const }));
  for (const tasks of [landed, []]) {
    const run = crewRunCard(
      input(crewOn({ run: { ...RUN, state: "finishing" }, attention: [], board: { tasks } }), {
        working: new Set(),
      }),
    );
    const card = crewOnCard({
      proposal: null,
      pressed: false,
      copies: null,
      run,
      short: null,
      removed: false,
      endedWhen: null,
      mateName: "Mate",
    });
    expect({
      said: card?.end?.kind === "meter" ? card.end.last?.word : card?.progress?.steps[0],
      say: card?.notice?.words,
      notes: card?.notes,
      menu: card?.menu.map((item) => item.label),
      presses: card?.presses,
    }).toEqual({
      said: "Wrapping up",
      say: undefined,
      notes: [],
      menu: ["Stop"],
      presses: [],
    });
  }
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |       choices: need.choices ?? [], →       choices: [],
it("AK44: A crewmate's question that waits on the reader is answered on the run card, in its press's place, to the crewmate who asked and about its piece: by a press per choice the asker offers, else in the reader's own words, with the question's key where the Mate sends one, and a reader who may not run the crew is offered no answer; breaks: an answer goes to the wrong crewmate, a question's choices go missing, or a colleague is offered an answer the server refuses", () => {
  const question = FIXTURE.attention.filter((row) => row.kind === "question");
  const reply = (choices: ReadonlyArray<string> | undefined, viewer: CrewRunViewer = OWNER) =>
    crewRunCard(
      input(
        crewOn({
          attention: question.map((row) =>
            choices === undefined ? row : { ...row, choices, replyKey: "question:task-14:1" },
          ),
          // Nothing to review ahead of it: the question waits first.
          board: { tasks: FIXTURE.board.tasks.filter((task) => task.id !== "task-13") },
        }),
        { viewer },
      ),
    )?.reply ?? null;
  expect([
    reply(undefined),
    reply(["Per plant", "Per order"]),
    reply(["Per plant"], { kind: "reads", lock: "reads-along", owner: "Dana" }),
  ]).toEqual([
    { handle: "erik", taskId: "task-14", choices: [] },
    {
      handle: "erik",
      taskId: "task-14",
      replyKey: "question:task-14:1",
      choices: ["Per plant", "Per order"],
    },
    null,
  ]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts | ...(need.replyKey === undefined ? {} : { replyKey: need.replyKey }), → ...{},
it("AK-REPLYKEY: The answer to a crewmate's question on the run card carries that question's key where the Mate sends one; breaks: words written for one question answer the next", () => {
  const question = FIXTURE.attention.filter((row) => row.kind === "question");
  const card = crewRunCard(
    input(
      crewOn({
        attention: question.map((row) => ({ ...row, replyKey: "question:task-14:1" })),
        board: { tasks: FIXTURE.board.tasks.filter((task) => task.id !== "task-13") },
      }),
      { viewer: OWNER },
    ),
  );
  expect(card?.reply?.replyKey).toBe("question:task-14:1");
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |   const finishIsReaders = allIn && lead === undefined; →   const finishIsReaders = allIn && (lead === undefined || !working.has(lead.handle));
it("AK45: A crew run with every piece in and nothing asked is its lead's to finish, at work or at rest until its next turn, its line saying so in the lead's face, Finish above Stop behind ··· should it not; with no lead the run waits on the reader and Finish is the reader's press; breaks: the person is pressed to do the lead's act for the minutes before the lead's next turn, or a run that has no lead waits for a finish nobody will give", () => {
  const allIn = (crewmates: CrewSnapshot["crewmates"], working = ["backend", "lead"]) => {
    const card = crewRunCard(
      input(
        crewOn({
          crewmates,
          attention: [],
          board: {
            tasks: FIXTURE.board.tasks.map((task) => ({
              ...task,
              state: "landed" as const,
              landedAt: "2026-09-27T09:59:00.000Z",
            })),
          },
        }),
        { working: new Set(working) },
      ),
    );
    return {
      say: card?.say === null ? null : { words: card?.say?.words, face: card?.say?.face },
      waits: card?.waits?.kind ?? null,
      press: card?.press?.kind === "command" ? card.press.command._tag : null,
      menu: card?.menu.map((item) => item.label),
    };
  };
  expect([
    allIn(FIXTURE.crewmates),
    allIn(FIXTURE.crewmates, ["backend"]),
    allIn(FIXTURE.crewmates.filter((crewmate) => crewmate.kind !== "lead")),
  ]).toEqual([
    {
      say: { words: "Lead finishes the run, then Fen opens a Draft", face: "lead" },
      waits: null,
      press: null,
      menu: ["Finish", "Stop"],
    },
    {
      say: { words: "Lead finishes the run, then Fen opens a Draft", face: "lead" },
      waits: null,
      press: null,
      menu: ["Finish", "Stop"],
    },
    { say: null, waits: "finish", press: "finish", menu: ["Finish", "Stop"] },
  ]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |           (allIn || waits?.kind === "idle" || waits?.kind === "still") && →           (waits?.kind === "idle" || waits?.kind === "still") &&
it("AK-FINISHMENU: A crew run with every piece in offers Finish behind ··· while something else of the crew waits on the reader and its lead is not at work; breaks: a run whose one piece landed offers only Stop, and the person can end it only by stopping it", () => {
  const card = crewRunCard(
    input(
      crewOn({
        attention: [],
        crewmates: FIXTURE.crewmates.map((crewmate) =>
          crewmate.handle === "backend" && crewmate.lane !== null
            ? { ...crewmate, lane: { ...crewmate.lane, state: "failed" as const } }
            : crewmate,
        ),
        board: {
          tasks: FIXTURE.board.tasks.map((task) => ({
            ...task,
            state: "landed" as const,
            landedAt: "2026-09-27T09:59:00.000Z",
          })),
        },
      }),
      { working: new Set() },
    ),
  );
  expect([card?.waits?.kind, card?.menu.map((item) => item.label)]).toEqual([
    "copy",
    ["Finish", "Stop"],
  ]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |           return waits.moved →           return false
it("AK-FINISHMOVED: A crew run whose lead's finish was refused because the Mate's code moved on since its work went in offers Stop and keep its work as its one press, the lead's reply beside it, and no Finish behind ···; breaks: the card's press is a Finish the crew refuses again, and the run stays on", () => {
  const card = crewRunCard(
    input(
      crewOn({
        attention: [
          {
            id: "finish-left:lead",
            kind: "finish-left",
            handle: "lead",
            taskId: null,
            text: "The landed work is no longer on appdev's branch.",
            paths: [],
            host: null,
            unverified: true,
            at: "2026-09-27T09:59:00.000Z",
          },
        ],
        board: {
          tasks: FIXTURE.board.tasks.map((task) => ({
            ...task,
            state: "landed" as const,
            landedAt: "2026-09-27T09:59:00.000Z",
          })),
        },
      }),
      { working: new Set() },
    ),
  );
  expect([
    card?.press?.label,
    card?.press?.kind === "command" ? card.press.command._tag : null,
    card?.reply?.handle,
    card?.menu.map((item) => item.label),
  ]).toEqual(["Stop and keep its work", "stop", "lead", ["Stop"]]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |     row: over && card.waits === null && card.reply === null, →     row: over && card.reply === null,
it("AK-ENDEDROW: A crew run that ended is one row where it happened once nothing of it is left for the reader, saying no line under it, and stays a card while a built piece of it waits for the reader's review, with Review it and Drop it; breaks: a stopped run's card hides the piece that waits for the person behind a folded row, or every old run stands as a whole card", () => {
  const stopped = { ...RUN, state: "stopped" as const };
  const landing = FIXTURE.attention.filter((row) => row.kind === "landing-wait");
  const drawn = (crew: CrewSnapshot) => {
    const card = crewRunCard(input(crew));
    return card === null
      ? null
      : {
          row: card.row,
          notice: crewRunNotice(card) === null,
          presses: [card.press, card.beside].flatMap((press) =>
            press?.kind === "review"
              ? ["review"]
              : press?.kind === "command"
                ? [press.command._tag]
                : [],
          ),
        };
  };
  expect([
    drawn(crewOn({ attention: [], run: stopped, board: { tasks: [] } })),
    drawn(crewOn({ attention: landing, run: stopped })),
  ]).toEqual([
    { row: true, notice: true, presses: [] },
    { row: false, notice: false, presses: ["review", "discard"] },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPieceStands.ts | if ((task.reviewing ?? []).length > 0 || works) return "checking"; → if (works) return "checking";
it("AK-REVIEWWAITS: A crew run card offers no Accept for a built piece its reviewers still judge, as the piece's sheet holds it, and so a builder's ask for the shared dev site is what waits on the reader; breaks: the card reads 1 to review and Accept while the piece is in review, its Accept refused, and the dev-site ask has no press anywhere", () => {
  const reviewed = FIXTURE.board.tasks
    .filter((task) => task.id === "task-12" || task.id === "task-13")
    .map((task) => (task.id === "task-13" ? { ...task, reviewing: ["erik"] } : task));
  const ask: CrewAttention = {
    id: "show-on-dev:appdev",
    kind: "show-on-dev",
    handle: "backend",
    taskId: null,
    text: null,
    paths: [],
    host: "appdev",
    at: "2026-09-27T09:58:00.000Z",
  };
  const pressOf = (attention: ReadonlyArray<CrewAttention>) => {
    const card = crewRunCard(input(crewOn({ attention, board: { tasks: reviewed } })));
    const press = card?.press ?? null;
    return press === null ? null : press.kind === "command" ? press.command._tag : press.kind;
  };
  expect([pressOf([]), pressOf([ask])]).toEqual([null, "claimGrant"]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |         running →         true
it("AK-STOPCLOCK: A crew run card's wait on a piece to review counts how long it waited while the run works, and counts nothing on once the run stopped; breaks: a stopped run's card reads 1 to review · 16 m, then 48 m half an hour later", () => {
  const ready = FIXTURE.board.tasks.filter((task) => task.id === "task-13");
  const need: CrewAttention = {
    id: "ready-to-land:task-13",
    kind: "ready-to-land",
    handle: "frontend",
    taskId: "task-13",
    text: null,
    paths: [],
    host: null,
    at: "2026-09-27T09:40:00.000Z",
  };
  const waited = (state: CrewRun["state"]) =>
    crewRunCard(
      input(crewOn({ attention: [need], run: { ...RUN, state }, board: { tasks: ready } })),
    )?.waits?.waited ?? null;
  expect([waited("running") !== null, waited("stopped")]).toEqual([true, null]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |             need.kind === "question" && need.handle !== null && need.handle !== lead?.handle, →             false,
it("AK-BUILDERASKS: A crew run card answers a builder's question that waits on the reader before a piece to review, whatever the question's piece's state, with the builder's face and its reply; breaks: a builder asks about a built piece and the card reads only 1 to review · Accept, the question nowhere", () => {
  const question: CrewAttention = {
    id: "question:task-12",
    kind: "question",
    handle: "backend",
    taskId: "task-12",
    text: "May I free port 3001?",
    paths: [],
    host: null,
    at: "2026-09-27T09:50:00.000Z",
  };
  const card = crewRunCard(
    input(
      crewOn({
        attention: [question],
        board: {
          tasks: FIXTURE.board.tasks.filter(
            (task) => task.id === "task-12" || task.id === "task-13",
          ),
        },
      }),
    ),
  );
  expect([card?.waits?.kind, card?.reply?.handle]).toEqual(["asks", "backend"]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |     } else if (lapsed !== undefined && devAsk === undefined) { →     } else if (false) {
it("AK-LAPSED: A crew run card says once a builder's ask to show its work on the shared dev site lapsed unanswered, with what the builder goes on with, while the Mate keeps that lapse; breaks: the ask vanishes from the card with no word to the person", () => {
  const theo = FIXTURE.crewmates.find((crewmate) => crewmate.handle === "backend")!;
  const card = crewRunCard(
    input(
      crewOn({
        attention: [],
        crewmates: FIXTURE.crewmates.map((crewmate) =>
          crewmate.handle === theo.handle
            ? {
                ...crewmate,
                openTaskId: "task-12",
                claimLapsed: { host: "appdev", at: "2026-09-27T09:55:00.000Z" },
              }
            : crewmate,
        ),
        board: { tasks: FIXTURE.board.tasks.filter((task) => task.id === "task-12") },
      }),
    ),
  );
  const said = card === null ? null : crewRunNotice(card);
  expect([said?.words.includes(theo.displayName), said?.words.includes("Add pagination")]).toEqual([
    true,
    true,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | return review?.words ?? null; → return null;
it("AK-REVIEWROW: A crew run card lists and counts only the pieces of work, never a review of one, and a piece's row says who reviews it while they do and nothing once they did, the verdict being the piece's sheet's; breaks: the card lists two rows under a count of one, or its rows read Checking while the sheet names the reviewer", () => {
  const built: CrewTask = {
    ...taskOf("task-12"),
    id: "task-built",
    state: "ready",
    reviewing: ["erik"],
  };
  const review: CrewTask = {
    ...taskOf("task-12"),
    id: "task-review",
    number: 40,
    owner: "erik",
    state: "working",
    reviews: built.id,
  };
  const verdict = { verdict: "accept", note: "Tidy" } as const;
  const rows = (tasks: ReadonlyArray<CrewTask>) => {
    const card = crewRunCard(input(crewOn({ board: { tasks: [...tasks] }, attention: [] })));
    return {
      total: card?.progress?.total,
      rows: card?.pieces.map((piece) => [piece.id, piece.words]),
    };
  };
  expect([
    rows([built, review]),
    rows([
      { ...built, reviewing: [] },
      { ...review, state: "reviewed", verdict },
    ]),
  ]).toEqual([
    {
      total: 1,
      rows: [["task-built", "Erik is reviewing it"]],
    },
    {
      total: 1,
      rows: [["task-built", null]],
    },
  ]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts | judge: review, → judge: review === null ? null : { ...review, now: true },
it("AK-REVIEWRING: Of the pieces one reviewer has, only the one the reviewer is at turns the ring on its face; the review that waits and those not begun show the face still; breaks: the crew's panel turns the reviewer's ring on three rows while the line above says the reviewer waits", () => {
  const pieces = ["one", "two", "three"].map((id, index): CrewTask => ({
    ...taskOf("task-12"),
    id,
    number: index + 1,
    state: "review",
    standing: "checking",
    reviewing: ["erik"],
  }));
  const reviews = (first: CrewTask["standing"]) =>
    pieces.map((piece, index): CrewTask => ({
      ...taskOf("task-12"),
      id: `review-${piece.id}`,
      number: index + 10,
      owner: "erik",
      state: index === 0 ? "working" : "queued",
      ...(index > 0
        ? { standing: "next" as const }
        : first === undefined
          ? {}
          : { standing: first }),
      reviews: piece.id,
    }));
  const rows = (first: CrewTask["standing"]) =>
    crewRunCard(
      input(crewOn({ board: { tasks: [...pieces, ...reviews(first)] }, attention: [] })),
    )?.pieces.map((row) => [row.judge?.handle, row.judge?.now, row.place]);
  const rest = [
    ["erik", false, "Waits for Erik"],
    ["erik", false, "Waits for Erik"],
  ];
  expect([rows("building"), rows("asks-lead")]).toEqual([
    [["erik", true, "Erik reviews"], ...rest],
    [["erik", false, "Erik waits for Lead"], ...rest],
  ]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts | : { since: reviewSince }, → : time,
it("AK-ROWTIME: On a crew's list a piece under review counts that review's time, and a begun one held for its lead's word counts none and still stands among those under way; breaks: a review minutes old reads as seventeen hours, or a finished piece on hold reads as at work or as not begun", () => {
  const begun = { begunAt: "2026-09-27T01:00:00.000Z", startedAt: "2026-09-27T08:00:00.000Z" };
  const built: CrewTask = { ...taskOf("task-12"), ...begun, state: "review", reviewing: ["erik"] };
  const review: CrewTask = {
    ...taskOf("task-12"),
    id: "task-review",
    number: 40,
    owner: "erik",
    state: "working",
    reviews: built.id,
    startedAt: "2026-09-27T09:55:00.000Z",
  };
  const held: CrewTask = {
    ...taskOf("task-12"),
    ...begun,
    id: "task-held",
    number: 41,
    owner: "nobody",
    state: "working",
    waitsForWord: true,
  };
  const card = crewRunCard(
    input(crewOn({ board: { tasks: [built, review, held] }, attention: [] })),
  );
  expect(crewPieceShelves(card?.pieces ?? []).now.map(({ id, time }) => [id, time])).toEqual([
    [built.id, { since: review.startedAt }],
    [held.id, null],
  ]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts | (piece.kind === "next" && crewPieceRead(piece.task).stage !== "proposed"); → false;
it("AK-NEXTOPENS: A piece nobody has begun opens its own panel from its row, where its brief and Drop it are, while one being built opens its builder's conversation and one only proposed is read in the plan; breaks: a waiting piece can never be taken off the plan, and its run never finishes", () => {
  const { begunAt: _begun, startedAt: _started, ...unbegun } = taskOf("task-12");
  const of = (id: string, number: number, state: CrewTask["state"]): CrewTask => ({
    ...unbegun,
    id,
    number,
    state,
  });
  const tasks = [of("queued", 1, "queued"), of("working", 2, "working"), of("plan", 3, "proposed")];
  const card = crewRunCard(input(crewOn({ attention: [], board: { tasks } })));
  expect(Object.fromEntries(card!.pieces.map(({ id, opens }) => [id, opens?.taskId]))).toEqual({
    queued: "queued",
    working: undefined,
    plan: undefined,
  });
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |         const time = crewPieceTime(piece.task, standing.board.busy, { →         const time = crewPieceTime(piece.task, phase === "running", {
it("AK-FINISHTIME: A piece still under way on a card whose run wraps up counts its time on; breaks: the times of a crew's pieces vanish for as long as its push takes", () => {
  const begunAt = "2026-09-27T09:00:00.000Z";
  const card = crewRunCard(
    input(
      crewOn({
        run: { ...RUN, state: "finishing" },
        attention: [],
        board: { tasks: [{ ...taskOf("task-12"), state: "working", begunAt, owner: "backend" }] },
      }),
    ),
  );
  expect(card?.pieces.map(({ time }) => time)).toEqual([{ since: begunAt }]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |     const inPlan = placed.toSorted((a, b) => a.task.number - b.task.number); →     const inPlan = placed.toSorted((a, b) => b.task.number - a.task.number);
it("AK-PIECEORDER: A crew run card lists its pieces in the plan's order whatever each stands at; breaks: the rows reorder on every move of a piece", () => {
  const piece = (id: string, number: number, fields: Partial<CrewTask>): CrewTask => ({
    ...taskOf("task-12"),
    id,
    number,
    ...fields,
  });
  const clock = piece("clock", 1, { state: "ready" });
  const weather = piece("weather", 2, { state: "blocked", question: "Rain in winter?" });
  const reviewsWeather = piece("reviews-weather", 3, {
    owner: "erik",
    state: "queued",
    reviews: "weather",
  });
  const reviewsClock = piece("reviews-clock", 4, {
    owner: "erik",
    state: "reviewed",
    reviews: "clock",
    verdict: { verdict: "reject", note: "The sky jumps." },
  });
  const card = crewRunCard(
    input(
      crewOn({
        board: { tasks: [reviewsClock, weather, reviewsWeather, clock] },
        attention: [],
      }),
    ),
  );
  expect(card?.pieces.map((row) => row.id)).toEqual(["clock", "weather"]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |             : (inPlan.find((each) => each.task.reviews === piece.task.id && needsReader(each)) ?? →             : (inPlan.find((each) => each.task.reviews === piece.task.id && false) ??
it("AK-REVIEWDRAWN: A review that stopped is drawn in the row of the piece it reviews, with its reviewer and its stop, so the card lists as many rows as its meter counts and still shows what stopped; breaks: a reviewer's stopped review vanishes from the card, its piece reading Checking", () => {
  const built: CrewTask = {
    ...taskOf("task-12"),
    id: "task-built",
    state: "review",
    reviewing: ["erik"],
  };
  const review: CrewTask = {
    ...taskOf("task-12"),
    id: "task-review",
    number: 40,
    owner: "erik",
    state: "parked",
    reviews: built.id,
  };
  const card = crewRunCard(input(crewOn({ board: { tasks: [built, review] }, attention: [] })));
  expect({
    total: card?.meter?.total,
    rows: card?.pieces.map((row) => [row.id, row.shows, row.who, row.tone]),
  }).toEqual({ total: 1, rows: [["task-built", "task-review", "erik", "failed"]] });
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |           ...(over || crew?.progress?.review === undefined ? {} : { review: crew.progress.review }), →
it("AK-REVIEWMETER: A crew run card's figure counts its done pieces for the whole run, and beside it says the Mate's own count of those in review; a piece in review stays on the meter's track; breaks: three pieces are built and the card says only 0 of 3, or its meter fills with pieces not done", () => {
  const of = (review: number | undefined, ...states: ReadonlyArray<CrewTask["state"]>) => {
    const tasks = states.map((state, index): CrewTask => ({
      ...taskOf("task-12"),
      id: `t-${String(index)}`,
      state,
    }));
    const done = states.filter((state) => state === "landed").length;
    const progress = {
      done,
      total: states.length,
      ...(review === undefined ? {} : { review }),
    };
    const meter = crewRunCard(input(crewOn({ board: { tasks }, attention: [], progress })))?.meter;
    return meter == null ? null : [meter.segments, crewFarWords(meter), crewInReviewWords(meter)];
  };
  expect([
    of(2, "review", "queued", "review"),
    of(1, "queued", "landed", "review"),
    of(0, "queued", "queued"),
    // An older Mate says no pieces in review.
    of(undefined, "review", "queued"),
  ]).toEqual([
    [["left", "left", "left"], "0 of 3 done", "2 in review"],
    [["done", "left", "left"], "1 of 3 done", "1 in review"],
    [["left", "left"], "0 of 2 done", null],
    [["left", "left"], "0 of 2 done", null],
  ]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts | (piece) => piece.tone !== "off" && !piece.proposed → (piece) => piece.tone !== "off"
it("AK-PROPOSEDMETER: A crew run card counts the pieces the person agreed to: none while the lead's first plan waits on them, and a later proposed piece joins the count once accepted; breaks: the card says 0 of 4 before the plan is accepted, and 1 of 3 where the Crew tab says 1 of 2", () => {
  const proposed: CrewTask = { ...taskOf("task-12"), id: "task-later", state: "proposed" };
  const meterOf = (...tasks: ReadonlyArray<CrewTask>) => {
    const card = crewRunCard(input(crewOn({ board: { tasks }, attention: [] })));
    return { total: card?.meter?.total ?? null, rows: card?.pieces.length };
  };
  expect([meterOf(proposed), meterOf(taskOf("task-12"), proposed)]).toEqual([
    { total: null, rows: 1 },
    { total: 1, rows: 2 },
  ]);
});

// witness: apps/web/src/zerops/useCrewTaskSheet.ts | state: leftByStop ? "queued" : stage, → state: stage,
it("AK-STOPLEFT: A piece its run's stop put down before anybody started it stands Not started on the card and its sheet, and stays in the card's count, while one taken off the plan reads dropped and counts nowhere; breaks: the person stops a crew and reads that somebody took a piece off the plan", () => {
  const gone = (id: string, standing: CrewTask["standing"]): CrewTask => ({
    ...taskOf("task-12"),
    id,
    state: "discarded",
    ...(standing === undefined ? {} : { standing }),
  });
  const tasks = [gone("left", "next"), gone("dropped", "dropped")];
  const run: CrewRun = { ...RUN, state: "stopped" };
  const work = { run: run.id, tasks: ["left", "dropped"], counted: ["left"], done: 0, proposed: 0 };
  const card = crewRunCard(input(crewOn({ run, work, board: { tasks }, attention: [] })));
  const sheets = tasks.map(
    (task) =>
      crewTaskSheetVerdict({
        task,
        ownerName: "Nico",
        mateName: "Opal",
        conflicts: [],
        press: { kind: "idle" },
        pressedAt: undefined,
        lock: null,
        acceptWaits: null,
      }).model.verdict.state,
  );
  expect({
    total: card?.meter?.total,
    rows: card?.pieces.map(({ id, place, dropped }) => [id, place, dropped]),
    sheets,
  }).toEqual({
    total: 1,
    rows: [
      ["left", "Not started", false],
      ["dropped", "Dropped", true],
    ],
    sheets: ["land-not-yet", "land-discarded"],
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |     if (showFailed !== null) return showFailed; →     if (false) return showFailed;
it("AK-SHOWFAILED: A crew run card says, on the row of the piece a builder works on, why its copy did not start on dev at its last Show on dev, until its next ask; breaks: Show on dev fails and the card says nothing while Try it waits", () => {
  const built: CrewTask = { ...taskOf("task-12"), state: "ready" };
  const backend = FIXTURE.crewmates.find((crewmate) => crewmate.handle === built.owner)!;
  const failed = {
    ...backend,
    openTaskId: built.id,
    showFailure: { host: "appdev", reason: "port 3000 is busy" },
  };
  const words = (crewmate: CrewSnapshot["crewmates"][number]) =>
    crewRunCard(
      input(
        crewOn({
          crewmates: FIXTURE.crewmates.map((each) =>
            each.handle === crewmate.handle ? crewmate : each,
          ),
          board: { tasks: [built] },
          attention: [],
        }),
      ),
    )?.pieces.find((piece) => piece.id === built.id)?.words ?? null;
  const shown = words(failed);
  expect([shown, words({ ...backend, openTaskId: built.id }) === shown]).toEqual([
    crewShowFailedWords(failed),
    false,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/phrases.ts | (part) => !part.reached && part.used >= CREW_LIMIT_NEAR * (part.stop ?? 1), → (part) => !part.reached && part.used >= CREW_LIMIT_NEAR,
it("AK-NEARLIMIT: A crew run under way comes up on its card with its plan's stop only once it nears it — most of its plan's use up to where that stops — and says nothing while it is far off or once its run is over; breaks: the card shows the stop at once, or the run hits its plan's stop with no word before it", () => {
  // Nothing waits on the reader: a limit's line is the card's one line.
  const tasks = FIXTURE.board.tasks.filter((task) =>
    ["landed", "working", "queued"].includes(task.state),
  );
  const near = (run: CrewRun) =>
    crewRunCard(input(crewOn({ attention: [], run, board: { tasks } })))?.near != null;
  expect({
    far: near(RUN),
    plan: near({ ...RUN, usagePercent: 75 }),
    over: near({ ...RUN, state: "stopped", usagePercent: 75 }),
  }).toEqual({ far: false, plan: true, over: false });
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts | (ownRun === null || onPlan.length === 0) → (ownRun === null || standing.progress === null)
it("AK-OLDERSTOP: A stopped run's card keeps its built piece and Start again on what's left where its Mate counts nothing, the piece planned before the run began; breaks: the stop's report takes the place of both, and the built piece has no way to its review", () => {
  const report: CrewRunEndReceipt = {
    run: RUN.id,
    ask: KEY,
    end: { kind: "not-finished", holding: [{ task: "Search: the box", copy: "Backend" }] },
    landed: [],
  };
  const { standing: _standing, ...built } = {
    ...taskOf("task-12"),
    state: "ready" as const,
    createdAt: new Date(Date.parse(RUN.startedAt) - 60_000).toISOString(),
  };
  const {
    work: _work,
    progress: _progress,
    ...older
  } = crewOn({
    run: { ...RUN, state: "stopped" },
    board: { tasks: [built] },
    attention: [],
  });
  const card = crewRunCard(input(older, { report }));
  expect([card?.pieces.map(({ id }) => id), card?.menu.map(({ action }) => action.kind)]).toEqual([
    [built.id],
    ["finish"],
  ]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |     meter: card.meter ?? crewReportRow(report).meter, →     meter: card.meter,
it("AK-ROWMETER: A run's own card in the conversation whose feed no longer counts its pieces counts what its end report says, as the row of a run whose crew is gone does; breaks: the same stopped run reads as a row with no meter where its card stands and 0 of 1 where its crew is gone", () => {
  const {
    key: _key,
    proposal: _proposal,
    report: _report,
    answered: _answered,
    draftHeld: _held,
    ...now
  } = input(
    crewSnapshotFixture({
      run: { ...FIXTURE.run!, state: "stopped" },
      board: { ...FIXTURE.board, tasks: [] },
    }),
  );
  const stopped: CrewRunEndReceipt = {
    end: { kind: "not-finished", holding: [{ task: "Footer line", copy: "Bram" }] },
    landed: [],
  };
  expect([
    crewRunNow(now)?.meter ?? null,
    crewRunNow(now, { report: stopped, answered: new Set() })?.meter ?? null,
  ]).toEqual([null, { segments: ["left"], done: 0, total: 1 }]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts | const held = crew?.attention.find((each) => each.id === waits.needId); → const held = crew?.attention.find((each) => each.id === waits.face);
it("AK-USEDUPRUN: A crew run whose crewmate's plan is used up waits on its reader for that, the crewmate's face marked, and its one press continues the crewmate's work on another login the Mate runs; breaks: the task's card says Planning with no word and no press while its lead sits at a limit for days", () => {
  const lead = FIXTURE.crewmates.find((crewmate) => crewmate.kind === "lead")!;
  const usedUp: CrewAttention = {
    id: `usage-limit:${lead.handle}`,
    kind: "usage-limit",
    handle: lead.handle,
    taskId: null,
    text: null,
    paths: [],
    host: null,
    limit: { login: "claudeAgent", resetsAt: "2026-09-30T02:00:00.000Z" },
    at: "2026-09-27T09:58:00.000Z",
  };
  const card = crewRunCard(
    input(crewOn({ attention: [usedUp], board: { tasks: [] } }), {
      working: new Set(),
      openLogins: [{ id: "codex", label: "Codex", tools: true }],
    }),
  );
  expect({
    waits: [card?.waits?.kind, card?.waits?.face],
    press: card?.press?.kind === "command" ? card.press.command : null,
  }).toEqual({
    waits: ["held", lead.handle],
    press: { _tag: "continueOn", handle: lead.handle, login: "codex" },
  });
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |         : need.kind !== "cant-start" && →         : true &&
it("AK-CANTSTART: A piece that couldn't start because its builder's copy isn't set up stops the run on the task's card with that reason and the row's own Try again, which starts it again and sets the copy up again; breaks: the card asks the builder to try again, as if its own work had failed, while its copy is what holds it", () => {
  const queued = { ...taskOf("task-15"), dependsOn: [] };
  const cantStart: CrewAttention = {
    id: "cant-start:task-15",
    kind: "cant-start",
    handle: "frontend",
    taskId: "task-15",
    text: "its copy isn't set up (npm install failed on main: no package.json in this copy)",
    paths: [],
    host: null,
    at: "2026-09-27T09:50:00.000Z",
  };
  const card = crewRunCard(
    input(crewOn({ attention: [cantStart], board: { ...FIXTURE.board, tasks: [queued] } })),
  );
  expect({
    waits: card?.waits?.kind,
    face: card?.waits?.face,
    press:
      card?.press?.kind === "command"
        ? { command: card.press.command._tag, label: card.press.label }
        : null,
  }).toEqual({
    waits: "stuck",
    face: "frontend",
    press: { command: "taskRetry", label: CREW_ROW_VERBS.tryAgain },
  });
});

const READS_ALONG: CrewRunViewer = { kind: "reads", lock: "reads-along", owner: "Dana" };
/** The fixture crew with its lead's plan accepted: a crewmate's question waits first. */
const ASKED = () => crewOn({ attention: FIXTURE.attention.filter((row) => row.kind !== "plan") });
/** The fixture crew with nothing asked: its built piece waits for a review. */
const BUILT = () =>
  crewOn({
    attention: [],
    board: { tasks: FIXTURE.board.tasks.filter((task) => task.id !== "task-14") },
  });

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |       return act("question"); →       return act("plan");
it("AK-YOURMOVE: A crew run card's line is what its reader is asked to do, as the run's wait names it and as every list of what waits says it: accept the lead's plan, answer the crewmate who asks, accept the builder's work for a built piece; a colleague who reads along is asked nothing; breaks: the card tells the person whose answer holds the crew to do something else, or only that a piece is ready", () => {
  const asked = (crew: CrewSnapshot, viewer: CrewRunViewer = OWNER) => {
    const card = crewRunCard(input(crew, { viewer }));
    return card === null || card.waits === null ? null : (crewRunNotice(card)?.words ?? null);
  };
  expect([asked(crewOn()), asked(ASKED()), asked(BUILT()), asked(BUILT(), READS_ALONG)]).toEqual([
    "Accept Lead's plan",
    "Answer Erik",
    "Review Frontend's work",
    null,
  ]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts | const asks = card.waits !== null && card.waits.asks ? card.waits.face : null; → const asks = card.waits !== null ? card.waits.face : null;
it("AK-YOURFACE: A crew run card marks no crewmate for what waits on its reader: the builder of a piece that waits for review is at rest, its part done, and a crewmate who asks the reader something shows that on its own face; breaks: the waits-on-you mark sits on a builder who has finished while nothing marks the person whose move it is", () => {
  const corners = (crew: CrewSnapshot) => {
    const card = crewRunCard(input(crew, { working: new Set() }));
    return Object.fromEntries(
      (card?.seats ?? []).flatMap((seat) => seat.faces.map((face) => [face.handle, face.corner])),
    );
  };
  const builder = taskOf("task-13").owner;
  expect([corners(BUILT())[builder], corners(ASKED()).erik]).toEqual([null, "asks"]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | if (working.has(handle) && !upNextOnly(onPlan, handle) && digest.current !== false) → if (working.has(handle) && !upNextOnly(onPlan, handle))
it("AK-UNSEEN: A crew run card whose Mate is not reached keeps every piece's words as they last stood and draws nobody at work: no face in its line-up, no builder on a row, no turning stop; breaks: a sleeping Mate's crew keeps its working rings, or its rows change their words the moment the link drops", () => {
  const at = (current: boolean) => {
    const card = crewRunCard(input(crewOn(), { current }))!;
    return {
      words: card.pieces.map((piece) => [piece.title, piece.place, piece.busy]),
      works: card.seats.flatMap((seat) => seat.faces).some((face) => face.corner === "working"),
      builds: card.pieces.some((piece) => piece.busy && piece.unseen !== true),
      judges: card.pieces.some((piece) => piece.judge?.now === true && piece.unseen !== true),
    };
  };
  const [seen, unseen] = [at(true), at(false)];
  expect(unseen.words).toEqual(seen.words);
  expect([seen.works, seen.builds]).toEqual([true, true]);
  expect([unseen.works, unseen.builds, unseen.judges]).toEqual([false, false, false]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |         return CREW_YOUR_ROW.review; →         return "Ready";
it("AK-YOURROW: A built piece's row on a crew run card says whose move it is to the reader who reviews it, and only that it is ready to a colleague who reads along; breaks: the row of the piece that holds the crew reads Ready to the one person who must act on it", () => {
  const place = (viewer: CrewRunViewer) =>
    crewRunCard(input(BUILT(), { viewer }))?.pieces.find((piece) => piece.id === "task-13")?.place;
  expect([place(OWNER), place(READS_ALONG)]).toEqual([CREW_YOUR_ROW.review, "Ready"]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |     if (piece?.kind !== "broke" || (phase !== "running" && phase !== "planning")) return null; →     if (piece?.kind !== "broke") return null;
it("AK-PIECEFIX: A piece that broke while its run works carries its own way on, the press the card offers once it waits first, even while something else waits first, so its builder's page offers it too; once the run stopped no piece does; breaks: a stopped piece's builder page says Stopped with no way on while the Mate's card holds the press far up, or offers a retry on a run that is over", () => {
  const card = (run: CrewRun) => crewRunCard(input(crewOn({ run })));
  const fixOf = (run: CrewRun) => {
    const fix = card(run)?.fixes["task-17"];
    return fix?.kind === "command" ? fix.command : null;
  };
  const press = card(RUN)?.press;
  expect([
    press?.kind === "command" ? press.command._tag : null,
    fixOf(RUN),
    fixOf({ ...RUN, state: "stopped" }),
  ]).toEqual(["planAccept", { _tag: "taskRetry", taskId: "task-17" }, null]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |     const also = fixes.flatMap(([taskId, fix]) => (taskId === fixed ? [] : [fix])); →     const also: typeof thePress[] = [];
it("AK-EVERYPRESS: A crew run card whose lead asks the person after a builder's piece stopped offers the answer and that piece's retry together, and offers a retry once where the stopped piece waits first; breaks: the lead's question takes the retry off the card, so the person can answer but no longer retry", () => {
  const parked = FIXTURE.attention.find((need) => need.id === "parked:task-17")!;
  const asked: CrewAttention = {
    id: "question:lead",
    kind: "question",
    handle: "lead",
    taskId: null,
    text: "Should the export include archived entries?",
    paths: [],
    host: null,
    at: "2026-09-27T09:40:00.000Z",
  };
  const presses = (attention: ReadonlyArray<CrewAttention>) => {
    const card = crewRunCard(
      input(crewOn({ attention: [...attention], board: { tasks: [taskOf("task-17")] } })),
    );
    return {
      reply: card?.reply?.handle ?? null,
      presses: [card?.press, ...(card?.also ?? [])].flatMap((press) =>
        press?.kind === "command" ? [press.command] : [],
      ),
    };
  };
  const retry = { _tag: "taskRetry", taskId: "task-17" };
  expect([presses([parked, asked]), presses([parked])]).toEqual([
    { reply: "lead", presses: [retry] },
    { reply: null, presses: [retry] },
  ]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |     const first = also.length === 0 ? undefined : fixes.find( →     const first = false ? undefined : fixes.find(
it("AK-TWORETRIES: Two stopped pieces of one builder each say why beside their own press, and one alone is the card's line", () => {
  const stopped = taskOf("task-17");
  const presses = (tasks: ReadonlyArray<typeof stopped>) => {
    const card = crewRunCard(input(crewOn({ attention: [], board: { tasks: [...tasks] } })));
    return [card?.press, ...(card?.also ?? [])].flatMap((press) =>
      press ? [[press.about?.split(":")[0], press.label, press.piece]] : [],
    );
  };
  const other = { ...stopped, id: "task-18", number: stopped.number + 1, title: "Product card" };
  expect(presses([stopped])).toEqual([[undefined, "Ask Erik to try again", undefined]]);
  expect(presses([{ ...stopped, title: "Checkout" }, other])).toEqual([
    ["Checkout stopped.", "Ask Erik to try again", "task-17"],
    ["Product card stopped.", "Ask Erik to try again", "task-18"],
  ]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts | about: stop === undefined ? undefined : sentence(stop) → about: stop === undefined ? undefined : `${stop}.`
it("AK-ONESTOP: A stopped piece's reason that already ends its sentence keeps its one full stop beside the piece's press", () => {
  const stopped = taskOf("task-17");
  const parked = FIXTURE.attention.find((need) => need.id === "parked:task-17")!;
  const card = crewRunCard(
    input(
      crewOn({
        attention: [{ ...parked, text: "Codex stopped unexpectedly." }],
        board: { tasks: [stopped, { ...stopped, id: "task-18", number: stopped.number + 1 }] },
      }),
    ),
  );
  expect(card?.press?.about?.endsWith(": codex stopped unexpectedly.")).toBe(true);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts | piece.built || rank(piece) < 3 || piece.begun; → piece.built || rank(piece) < 3;
it("AK-PIECESHELVES: A crew's pieces read what waits on the reader, what broke and what was begun first, then what is planned in the plan's order, then what is finished or dropped, each once; breaks: a plan's finished pieces push the ones under way out of sight, or one begun an hour ago reads as next", () => {
  const piece = (id: string, fields: Partial<CrewRunPiece> = {}): CrewRunPiece => ({
    id,
    shows: id,
    name: id,
    title: id,
    who: "frontend",
    busy: false,
    judge: null,
    place: "",
    words: null,
    tone: null,
    opens: null,
    done: false,
    built: false,
    dropped: false,
    proposed: false,
    begun: false,
    time: null,
    ...fields,
  });
  const { now, next, over } = crewPieceShelves([
    piece("in the code", { done: true }),
    piece("dropped", { dropped: true, tone: "off" }),
    piece("in review", { built: true }),
    piece("being built", { busy: true, tone: "busy" }),
    piece("planned"),
    piece("broke", { tone: "failed" }),
    piece("planned later"),
    piece("begun, its builder waits", { begun: true }),
    piece("yours", { built: true, tone: "attention" }),
  ]);
  expect([now, next, over].map((shelf) => shelf.map(({ id }) => id))).toEqual([
    ["yours", "broke", "being built", "in review", "begun, its builder waits"],
    ["planned", "planned later"],
    ["in the code", "dropped"],
  ]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts | input.draftHeld === null → input.draftHeld !== undefined
it("AK-RUNHELD: A crew run's card draws its Start only while a crew can work in its Draft; breaks: the card of a merged Draft, or of one with code in several repositories, keeps a press that is refused", () => {
  const card = (draftHeld: string | null) =>
    crewRunCard({
      ...input(crewSnapshotFixture({ run: null })),
      proposal: { why: null, goal: "Count the entries" },
      draftHeld,
    });
  expect([card(null)?.press?.disabled, card("That Draft is no longer open")?.press]).toEqual([
    false,
    null,
  ]);
});
