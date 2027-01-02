import { crewRunsIn, crewTaskCardHold } from "@t3tools/client-runtime/zerops/crew/crews";
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import type { CrewRun, CrewRunEndReceipt, CrewSnapshot } from "@t3tools/contracts";
import { mateBarSeats } from "@t3tools/client-runtime/zerops/mateBar";
import { expect, it } from "vite-plus/test";

import {
  type CrewOnCardInput,
  type CrewProposal,
  crewCardSheet,
  crewOnCard,
  withCrewPress,
  crewTaskTitle,
} from "./crewOnCard.logic";
import {
  type CrewRunCard,
  type CrewRunCardInput,
  type CrewRunNowInput,
  crewRunCard,
  crewRunNow,
} from "./crewRunCard.logic";

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |   if (appId !== null && chapterTask !== null) →   if (appId !== null && chapterTask !== null && draft === null)
it("AK-CARDHEAD: A task's card's head opens, in a taken Board task's chapter, that task's sheet, Draft or none; elsewhere, once a Draft holds the work, that change's sheet; else the crew task's own sheet, which it also opens while the Mate's application is unread; breaks: the head of a crew task's card opens the Crew tab, or a chapter's card opens the change's sheet in place of its task's", () => {
  const head = (chapterTask: string | null, draft: number | null, appId: string | null = "shop") =>
    crewCardSheet({ appId, chapterTask, draft, row: false });
  expect([
    head("t-hours", 12),
    head(null, 12),
    head(null, null),
    head("t-hours", 12, null),
  ]).toEqual([
    { kind: "task", groupId: "shop", taskId: "t-hours" },
    { kind: "change", groupId: "shop", number: 12 },
    { kind: "crew" },
    { kind: "crew" },
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |   if (appId !== null && draft !== null && input.row) →   if (appId !== null && draft !== null && input.row && chapterTask === null)
it("AK-DRAFTROW: The ended row a task's card becomes once a Draft holds its work brings that Draft's card into view, in a Board task's chapter too, never a second card or a sheet in its place; breaks: the row at the proposal opens the task's sheet while the Draft's card waits for Accept further down", () => {
  expect([
    crewCardSheet({ appId: "shop", chapterTask: "t-hours", draft: 12, row: true }),
    crewCardSheet({ appId: "shop", chapterTask: null, draft: 12, row: true }),
  ]).toEqual([
    { kind: "draft", groupId: "shop", number: 12 },
    { kind: "draft", groupId: "shop", number: 12 },
  ]);
});

/** A card's run, read off the fixture crew as its host reads it, with its end report. */
const runOf = (run: Partial<CrewRun>, report: CrewRunEndReceipt | null, waits = false) =>
  crewRunCard({
    key: "card-a",
    proposal: null,
    // Nothing of it waits on the reader (no piece to review, nothing asked), unless `waits`.
    crew: crewSnapshotFixture({
      ...(waits ? {} : { attention: [], board: { ...crewSnapshotFixture().board, tasks: [] } }),
      run: { ...crewSnapshotFixture().run!, ask: "card-a", ...run },
    }),
    report,
    answered: new Set(),
    working: new Set(),
    mateName: "Fen",
    viewer: { kind: "runs" },
    ready: true,
    stops: true,
    draftHeld: null,
    meter: "plan",
    plan: "your Claude plan",
    nowMs: Date.parse("2026-09-27T10:00:00.000Z"),
    clock: "24-hour",
    opensChanges: true,
    openLogins: [],
  });

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |     draft: run.row && over ? run.draft : null, →     draft: null,
it("AK-DRAFTCARD: A task's card whose run is over with its work in a Draft is that work's row, numbered as the Draft, where it was proposed; while the run works in that Draft it stays the task's card, and a run over with no Draft is an ended row with no number; breaks: the proposal and the Draft draw two full cards of one piece of work", () => {
  const report: CrewRunEndReceipt = {
    run: crewSnapshotFixture().run!.id,
    ask: "card-a",
    end: {
      kind: "draft",
      drafts: [{ host: "webdev", branch: "crew/catalogue", head: "abc123", number: 12 }],
      holding: [],
    },
    landed: ["Catalogue grid"],
  };
  const drawn = (run: Partial<CrewRun>, ended: CrewRunEndReceipt | null) => {
    const card = crewOnCard({
      proposal: null,
      pressed: false,
      copies: null,
      run: runOf(run, ended),
      short: null,
      removed: false,
      endedWhen: "11:42 AM",
      mateName: "Fen",
    });
    return { row: card?.ended !== null, draft: card?.draft ?? null };
  };
  expect([
    drawn({ state: "finished" }, report),
    drawn({ state: "running", draft: { number: 12, branch: "crew/catalogue" } }, null),
    drawn({ state: "finished" }, { ...report, end: { kind: "no-draft" } }),
  ]).toEqual([
    { row: true, draft: 12 },
    { row: false, draft: null },
    { row: true, draft: null },
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |     finished: over && run.phase === "ended", →     finished: over && run.phase === "stopped",
it("AK-FINISHEDPASSED: A task's card whose run finished with no Draft is over as finished, a passed stretch, while one the person stopped is over as stopped; breaks: a finished run's row wears the struck glyph and reads as stopped", () => {
  const over = (state: CrewRun["state"]) => {
    const card = crewOnCard({
      proposal: null,
      pressed: false,
      copies: null,
      run: runOf({ state }, null),
      short: null,
      removed: false,
      endedWhen: "11:42 AM",
      mateName: "Fen",
    });
    return [card?.over !== null, card?.finished];
  };
  expect([over("finished"), over("stopped")]).toEqual([
    [true, true],
    [true, false],
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |       byHand && bare →       byHand
it("AK-TASKWAYS: A crew's card that is its Board task's one card in its chapter carries the task's ways behind ···, and Mark done as its press only where the task is done by hand and the card offers nothing else, else behind ···; breaks: Mark done stands beside the plan's Accept as a second press, or the chapter's ways vanish with its heading", () => {
  const ended = runOf({ state: "finished" }, null);
  // Its pieces wait for the reader's review: the card offers that press.
  const asking = runOf({ state: "running" }, null, true);
  const drawn = (run: ReturnType<typeof runOf>) => {
    const card = crewOnCard({
      proposal: null,
      pressed: false,
      copies: null,
      run,
      short: null,
      removed: false,
      endedWhen: "11:42 AM",
      mateName: "Fen",
      task: { done: true, ways: [{ label: "Open on the Board", way: { kind: "board" } }] },
    });
    return {
      // Mark done as the card's press, beside however many of the crew's.
      done: (card?.presses ?? []).some((press) => press.act.kind === "task"),
      presses: (card?.presses ?? []).length,
      menu: (card?.menu ?? []).flatMap((item) =>
        item.action.kind === "task" ? [item.action.way.kind] : [],
      ),
    };
  };
  expect([drawn(ended), drawn(asking)]).toEqual([
    { done: true, presses: 1, menu: ["board"] },
    { done: false, presses: 3, menu: ["done", "board"] },
  ]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts |       : { end, say: leadSaysWhy(end, input.crew?.crewmates ?? []) ?? card.say }), →       : {}),
it("AK-NOTHINGTOADD: A Board task's card whose crew run finished with nothing to add says why in its lead's words and offers the task's Mark done as its press, Put back behind ···, the card a crew ask drew and the run's own card Give it a task draws alike; a run that finished into a Draft offers neither; breaks: the task stays In progress with no ask and its Mark done hidden in a menu, and nothing says why the crew added nothing", () => {
  const why = "The search box already shipped: nothing is left to build.";
  // The run's own card, as Give it a task draws it: no card names it, its report comes by its run.
  const now: CrewRunNowInput = {
    crew: crewSnapshotFixture({
      attention: [],
      board: { ...crewSnapshotFixture().board, tasks: [] },
      run: { ...crewSnapshotFixture().run!, ask: "card-a", state: "finished" },
    }),
    working: new Set(),
    mateName: "Fen",
    viewer: { kind: "runs" },
    ready: true,
    stops: true,
    meter: "plan",
    plan: "your Claude plan",
    nowMs: Date.parse("2026-09-27T10:00:00.000Z"),
    clock: "24-hour",
    opensChanges: true,
    openLogins: [],
  };
  const ended = (end: CrewRunEndReceipt["end"], own = false) => {
    const report: CrewRunEndReceipt = {
      run: crewSnapshotFixture().run!.id,
      ask: "card-a",
      end,
      landed: [],
      summary: why,
    };
    const card = crewOnCard({
      proposal: null,
      pressed: false,
      copies: null,
      run: own
        ? crewRunNow(now, { report, answered: new Set() })
        : runOf({ state: "finished" }, report),
      short: null,
      removed: false,
      endedWhen: "11:42 AM",
      mateName: "Fen",
      task: {
        done: false,
        ways: [
          { label: "Mark done", way: { kind: "done" } },
          { label: "Put back", way: { kind: "release" } },
        ],
      },
    });
    return {
      says: card?.notice?.words ?? null,
      presses: (card?.presses ?? []).flatMap((press) =>
        press.act.kind === "task" ? [press.act.way.kind] : [],
      ),
      menu: (card?.menu ?? []).flatMap((item) =>
        item.action.kind === "task" ? [item.action.way.kind] : [],
      ),
    };
  };
  expect([
    ended({ kind: "no-draft" }),
    ended({ kind: "no-draft" }, true),
    ended({
      kind: "draft",
      drafts: [{ host: "webdev", branch: "crew/search", head: "abc123", number: 12 }],
      holding: [],
    }),
  ]).toEqual([
    { says: why, presses: ["done"], menu: ["release"] },
    { says: why, presses: ["done"], menu: ["release"] },
    { says: null, presses: [], menu: ["done", "release"] },
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |     unfolds: run.unfolds, →     unfolds: run.unfolds && input.copies === null,
it("AK-PLANWAITS: The lead's plan waits on the task's one card — its pieces open, Accept, Ask the lead to change it — whichever way its run started: a crew ask that made its crew, a builder's copy still being made, a crew ask on a standing crew, a crew run, and Give it a task or the Board's Take; breaks: the card says Setting up while the plan waits, and the plan is accepted only in the lead's own conversation", () => {
  const key = "card-a";
  const conversation = "thread-main";
  const plan = crewSnapshotFixture();
  const choice = (snapshot: CrewSnapshot) => [{ crewId: "main", snapshot }];
  const read = (
    snapshot: CrewSnapshot,
    card: { readonly key: string; readonly proposal: CrewRunCardInput["proposal"] } | null,
  ): CrewRunCard | null => {
    const shared = {
      crew: snapshot,
      working: new Set<string>(),
      mateName: "Fen",
      viewer: { kind: "runs" } as const,
      ready: true,
      stops: true,
      meter: "plan" as const,
      plan: "your Claude plan",
      nowMs: Date.parse("2026-09-27T10:00:00.000Z"),
      clock: "24-hour" as const,
      opensChanges: true,
      openLogins: [],
    };
    return card === null
      ? crewRunNow(shared)
      : crewRunCard({ ...shared, ...card, report: null, answered: new Set(), draftHeld: null });
  };
  const drawn = (
    held: boolean,
    run: CrewRunCard | null,
    copies: CrewOnCardInput["copies"] = null,
  ) => {
    const card = crewOnCard({
      proposal: null,
      pressed: false,
      copies,
      run,
      short: null,
      removed: false,
      endedWhen: null,
      mateName: "Fen",
    });
    return {
      held,
      unfolds: card?.unfolds ?? false,
      presses: (card?.presses ?? []).map((press) =>
        press.act.kind === "command" ? press.act.command._tag : press.act.kind,
      ),
    };
  };
  // A crew ask's press made the crew and started it: its run names the card, as the crew does.
  const made = { ...plan, crew: { ...plan.crew!, ask: key }, run: { ...plan.run!, ask: key } };
  // A standing crew a card offered: only its run names the card.
  const standing = { ...plan, run: { ...plan.run!, ask: key } };
  // Give it a task, or the Board's Take: a run that names no card, reporting to the conversation.
  const given = { ...plan, run: { ...plan.run!, from: { conversationId: conversation } } };
  const taken = (snapshot: CrewSnapshot) =>
    crewTaskCardHold(choice(snapshot), key, null, false).kind === "taken";
  const coming = { rows: [{ handle: "frontend", name: "Pax", state: "running" as const }] };
  // The fixture's stopped piece keeps its retry beside the plan's presses.
  const waits = { held: true, unfolds: true, presses: ["planAccept", "chat", "taskRetry"] };
  expect([
    drawn(taken(made), read(made, { key, proposal: null })),
    drawn(taken(made), read(made, { key, proposal: null }), coming),
    drawn(taken(standing), read(standing, { key, proposal: null })),
    drawn(taken(standing), read(standing, { key, proposal: { why: null, goal: "Add a map." } })),
    drawn(crewRunsIn(choice(given), conversation).length === 1, read(given, null)),
  ]).toEqual([waits, waits, waits, waits, waits]);
});

/** A builder's copy being made, as its Mate says it while the crew sets up and as it gives one back. */
const COPY_COMING: CrewOnCardInput["copies"] = {
  rows: [{ handle: "frontend", name: "Pax", state: "running" }],
};

/** The card of a run on the fixture's crew, at `state` with `tasks`, a copy of its being made. */
const withCopyComing = (state: CrewRun["state"] | null, tasks: CrewSnapshot["board"]["tasks"]) => {
  const base = crewSnapshotFixture();
  const run =
    state === null
      ? null
      : crewRunCard({
          key: "card-a",
          proposal: null,
          crew: crewSnapshotFixture({
            attention: [],
            board: { ...base.board, tasks },
            crewmates: base.crewmates.map((crewmate) =>
              crewmate.lane === null
                ? crewmate
                : { ...crewmate, lane: { ...crewmate.lane, state: "ready" } },
            ),
            run: { ...base.run!, ask: "card-a", state },
          }),
          report: null,
          answered: new Set(),
          working: new Set(),
          mateName: "Fen",
          viewer: { kind: "runs" },
          ready: true,
          stops: true,
          draftHeld: null,
          meter: "plan",
          plan: "your Claude plan",
          nowMs: Date.parse("2026-09-27T10:00:00.000Z"),
          clock: "24-hour",
          opensChanges: true,
          openLogins: [],
        });
  return crewOnCard({
    proposal: null,
    pressed: false,
    copies: COPY_COMING,
    run,
    short: null,
    removed: false,
    endedWhen: null,
    mateName: "Fen",
  });
};
const LANDED = crewSnapshotFixture().board.tasks.map((task) => ({
  ...task,
  state: "landed" as const,
}));

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |   const copies = run !== null && PAST_SET_UP.has(run.phase) ? null : input.copies; →   const copies = input.copies;
it("AK-SETUPONCE: A crew's card says its builders' copies are being made only until its run is at its pieces: a copy made again while it builds, or given back once it finished, is no set-up; breaks: a copy made again in the middle of a run takes its pieces off the card and says it is being made, as though the task began again", () => {
  const sets = (state: CrewRun["state"] | null, tasks: CrewSnapshot["board"]["tasks"]) =>
    withCopyComing(state, tasks)?.progress?.meter === true;
  expect([
    sets(null, []),
    sets("running", LANDED),
    sets("finishing", LANDED),
    sets("finished", LANDED),
    sets("stopped", LANDED),
  ]).toEqual([true, false, false, false, false]);
});

// witness: packages/client-runtime/src/zerops/crew/crewLineUp.ts | state === "working" || state === "coming"; → state === "working";
it("AK-SAMEFACES: A builder whose copy is being made as its crew starts wears the ring on the task's card and in the app bar alike, and whoever is at nothing wears none in either; breaks: the bar shows two builders at work over a card on which the whole crew is grey", () => {
  const base = crewSnapshotFixture();
  const { run: _run, ...rest } = base;
  const crew: CrewSnapshot = {
    ...rest,
    run: null,
    attention: [],
    starting: { run: "run-1", ask: "card-a", waiting: 1 },
    board: { tasks: [] },
    crewmates: base.crewmates.map((crewmate) =>
      crewmate.lane === null
        ? crewmate
        : { ...crewmate, lane: { ...crewmate.lane, state: "creating" } },
    ),
  };
  const run = crewRunCard({
    key: "card-a",
    proposal: null,
    crew,
    report: null,
    answered: new Set(),
    working: new Set(),
    mateName: "Fen",
    viewer: { kind: "runs" },
    ready: true,
    stops: true,
    draftHeld: null,
    meter: "plan",
    plan: "your Claude plan",
    nowMs: Date.parse("2026-09-27T10:00:00.000Z"),
    clock: "24-hour",
    opensChanges: true,
    openLogins: [],
  });
  const onCard = run?.seats.flatMap((seat) =>
    seat.faces.flatMap((face) => (face.corner === "working" ? [face.handle] : [])),
  );
  const inBar = mateBarSeats(crew.crewmates, run?.roster ?? [], null).flatMap((seat) =>
    seat.working ? [seat.handle] : [],
  );
  const builders = base.crewmates.flatMap(({ handle, lane }) => (lane === null ? [] : [handle]));
  expect({ onCard, inBar }).toEqual({ onCard: builders, inBar: builders });
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |     lineUp: !planless →     lineUp: planless
it("AK-KEEPSPEOPLE: From its offer until its lead has a plan a task's card seats its crew in the same line-up, whoever is at it in their ring, its builders from the press on, and says what runs in the place its press stood; from its first piece on the crew is one line over its pieces; breaks: the card folds its crew to a small grey line between the press and the plan, so it is another card at every step of its start and looks as if nobody is at it", () => {
  const base = crewSnapshotFixture();
  const offer: CrewProposal = {
    name: "Catalogue crew",
    kind: "use",
    atWork: false,
    behind: null,
    seats: (["lead", "writer", "reader"] as const).flatMap((kind) =>
      base.crewmates
        .filter((crewmate) => crewmate.kind === kind)
        .map(({ handle, displayName, tint }) => ({
          handle,
          name: displayName,
          tint,
          kind,
          state: "idle" as const,
        })),
    ),
    you: null,
    jobs: null,
    held: null,
    where: null,
    missing: [],
    signIns: [],
    mateName: "Fen",
    acts: true,
  };
  const card = (more: Partial<CrewOnCardInput>) =>
    crewOnCard({
      proposal: offer,
      pressed: false,
      copies: null,
      run: null,
      short: null,
      removed: false,
      endedWhen: null,
      mateName: "Fen",
      ...more,
    });
  const places = (drawn: ReturnType<typeof crewOnCard>) => ({
    people: drawn?.lineUp?.seats.map((seat) => seat.handle) ?? null,
    moves: drawn?.lineUp?.seats.flatMap((seat) => (seat.state === "working" ? [seat.kind] : [])),
    runs: drawn?.progress !== null,
  });
  const people = offer.seats.map((seat) => seat.handle);
  const builders = offer.seats.flatMap(({ kind }) => (kind === "writer" ? [kind] : []));
  const coming = { rows: [{ handle: "backend", name: "Theo", state: "running" as const }] };
  expect([
    places(card({})),
    places(card({ pressed: true })),
    places(card({ copies: coming })),
    { people: places(withCopyComing("running", [])).people },
    { people: places(withCopyComing("running", LANDED)).people },
  ]).toEqual([
    { people, moves: [], runs: false },
    { people, moves: builders, runs: true },
    { people, moves: builders, runs: true },
    { people },
    { people: null },
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |         ...(stop === undefined ? [] : [stop]), →         ...[],
it("AK-ONEPRESS: A card that offers a crew has one filled press, Create crew and start or Start with it, Edit crew beside it for a new and a standing crew alike, and the ways to put it off, Not now or the Mate alone, behind ···; a run whose crew stopped short keeps the field for its lead, with Finish and Stop behind ···; breaks: the card counts several start verbs side by side, or Stop stands beside the field as a press", () => {
  const proposal = (kind: "create" | "use"): CrewProposal => ({
    name: "Catalogue crew",
    kind,
    atWork: false,
    behind: null,
    seats: [
      { handle: "nell", name: "Nell", tint: "violet", kind: "lead", state: "idle" },
      { handle: "theo", name: "Theo", tint: "sky", kind: "writer", state: "idle" },
    ],
    you: null,
    jobs: null,
    held: null,
    where: null,
    missing: [],
    signIns: [],
    mateName: "Fen",
    acts: true,
  });
  const drawn = (card: ReturnType<typeof crewOnCard>) => ({
    presses: (card?.presses ?? []).map((press) => `${press.act.kind}:${press.look}`),
    menu: (card?.menu ?? []).map((item) =>
      item.action.kind === "command" ? item.action.command._tag : item.action.kind,
    ),
    reply: card?.reply?.kind ?? null,
  });
  const offered = (kind: "create" | "use") =>
    crewOnCard({
      proposal: proposal(kind),
      pressed: false,
      copies: null,
      run: null,
      short: null,
      removed: false,
      endedWhen: null,
      mateName: "Fen",
    });
  const short = crewOnCard({
    proposal: null,
    pressed: false,
    copies: null,
    run: runOf({ state: "running" }, null),
    short: { handle: "lead", words: null },
    removed: false,
    endedWhen: null,
    mateName: "Fen",
  });
  expect([drawn(offered("create")), drawn(offered("use")), drawn(short)]).toEqual([
    { presses: ["create:primary", "edit:secondary"], menu: ["notNow"], reply: null },
    { presses: ["use:primary", "edit:secondary"], menu: ["alone"], reply: null },
    { presses: [], menu: ["finish", "stop"], reply: "tell" },
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |           disabled: unread || proposal.opening === true, →           disabled: proposal.opening === true,
it("AK-PLACESUNREAD: A crew ask's presses wait while the Mate's places are unread: Create crew and start and Edit crew hold where they stand, and take once the places are read; breaks: Edit writes builders without the places the Mate named, or Create does nothing", () => {
  const offer = (placesUnread: boolean): CrewProposal => ({
    name: "Catalogue crew",
    kind: "create",
    atWork: false,
    behind: null,
    seats: [
      { handle: "nell", name: "Nell", tint: "violet", kind: "lead", state: "idle" },
      { handle: "theo", name: "Theo", tint: "sky", kind: "writer", state: "idle" },
    ],
    you: null,
    jobs: null,
    held: null,
    where: null,
    missing: [],
    signIns: [],
    mateName: "Fen",
    acts: true,
    placesUnread,
  });
  const presses = (placesUnread: boolean) =>
    (
      crewOnCard({
        proposal: offer(placesUnread),
        pressed: false,
        copies: null,
        run: null,
        short: null,
        removed: false,
        endedWhen: null,
        mateName: "Fen",
      })?.presses ?? []
    ).map((press) => `${press.act.kind}:${press.disabled ? "held" : "takes"}`);
  expect([presses(true), presses(false)]).toEqual([
    ["create:held", "edit:held"],
    ["create:takes", "edit:takes"],
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |         ? held.edit →         ? true
it("AK-NODEADPRESS: A new or a standing crew that cannot start says why and draws no start press: Edit crew stands alone where changing the crew clears it, and nothing where its Draft takes no crew, with Not now or the Mate alone still behind ···; breaks: a card offers a press that is refused, or a greyed one nobody can use", () => {
  const card = (kind: CrewProposal["kind"], edit: boolean) =>
    crewOnCard({
      proposal: { ...DOCS_CREW, kind, held: { words: "Why it waits", edit } },
      pressed: false,
      copies: null,
      run: null,
      short: null,
      removed: false,
      endedWhen: null,
      mateName: "Fen",
    });
  const drawn = (["create", "use"] as const).flatMap((kind) =>
    [true, false].map((edit) => {
      const each = card(kind, edit);
      return [
        each?.notice?.words,
        each?.presses.map((press) => `${press.act.kind}:${press.look}`),
        each?.menu.map((item) => item.action.kind),
      ];
    }),
  );
  expect(drawn).toEqual([
    ["Why it waits", ["edit:primary"], ["notNow"]],
    ["Why it waits", [], ["notNow"]],
    ["Why it waits", ["edit:primary"], ["alone"]],
    ["Why it waits", [], ["alone"]],
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |   const unstarted = run === null || run.phase === "proposed" || run.phase === "refused"; →   const unstarted = run === null || run.phase === "proposed";
it("AK-UNSHIPPED: A start on main the crew's last work held back says the crew's refusal on the task's card with one press, Ask the Mate to ship it, on a crew ask's offer and on a crew run's refused start alike; another refusal keeps Start again; breaks: the card offers Start again into the same refusal, or says it only as text with no way on", () => {
  const words =
    "The crew's last work isn't in a Draft yet (Pax's copy holds Catalogue grid). Ask your Mate to ship it, then start again.";
  const refusal = (unshipped: boolean) => ({
    id: "draft-start:apppool-6",
    kind: "draft-refused" as const,
    handle: "frontend",
    taskId: null,
    text: words,
    paths: [],
    host: null,
    ask: "card-a",
    ...(unshipped ? { unshipped: true as const } : {}),
    at: "2026-12-12T11:31:30.000Z",
  });
  const refusedRun = (unshipped: boolean) =>
    crewRunCard({
      key: "card-a",
      proposal: { why: null, goal: "Add a map." },
      crew: crewSnapshotFixture({ run: null, attention: [refusal(unshipped)] }),
      report: null,
      answered: new Set(),
      working: new Set(),
      mateName: "Fen",
      viewer: { kind: "runs" },
      ready: true,
      stops: true,
      draftHeld: null,
      meter: "plan",
      plan: "your Claude plan",
      nowMs: Date.parse("2026-12-12T11:32:00.000Z"),
      clock: "24-hour",
      opensChanges: true,
      openLogins: [],
    });
  const offer: CrewProposal = {
    name: "Catalogue crew",
    kind: "use",
    atWork: false,
    behind: null,
    seats: [
      { handle: "nell", name: "Nell", tint: "violet", kind: "lead", state: "idle" },
      { handle: "theo", name: "Theo", tint: "sky", kind: "writer", state: "idle" },
    ],
    you: null,
    jobs: null,
    held: null,
    where: null,
    missing: [],
    signIns: [],
    mateName: "Fen",
    acts: true,
  };
  const drawn = (
    proposal: CrewProposal | null,
    run: CrewRunCard | null,
    unshipped: string | null,
  ) => {
    const card = crewOnCard({
      proposal,
      pressed: false,
      copies: null,
      run,
      short: null,
      removed: false,
      held: unshipped === null ? null : { kind: "unshipped", refusal: unshipped },
      endedWhen: null,
      mateName: "Fen",
    });
    return {
      says: card?.notice?.words === words.replace("your Mate", "Fen"),
      presses: (card?.presses ?? []).map((press) => press.act.kind),
    };
  };
  const ship = { says: true, presses: ["ship"] };
  expect([
    drawn(offer, null, words),
    drawn(null, refusedRun(true), words),
    drawn(null, refusedRun(false), null).presses,
  ]).toEqual([ship, ship, ["start"]]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |                     act: { kind: "move", refusal: held.refusal }, →                     act: { kind: "ship", refusal: held.refusal },
it("AK-OFFMAIN: A standing crew whose builder's dev service is off main is offered with the crew's own words and one press, Ask the Mate to move it, in place of Start with; breaks: the card offers a Start the crew refuses and then says so in red with no way on, in one tab only", () => {
  const offer: CrewProposal = {
    name: "Catalogue crew",
    kind: "use",
    atWork: false,
    behind: null,
    seats: [
      { handle: "nell", name: "Nell", tint: "violet", kind: "lead", state: "idle" },
      { handle: "theo", name: "Theo", tint: "sky", kind: "writer", state: "idle" },
    ],
    you: null,
    jobs: null,
    held: null,
    where: null,
    missing: [],
    signIns: [],
    mateName: "Hana",
    acts: true,
  };
  const card = crewOnCard({
    proposal: offer,
    pressed: false,
    copies: null,
    run: null,
    short: null,
    removed: false,
    held: { kind: "offMain", refusal: "appdev isn't on main" },
    endedWhen: null,
    mateName: "Hana",
  });
  expect({
    says: card?.notice?.words,
    presses: (card?.presses ?? []).map((press) => `${press.act.kind}:${press.label}`),
  }).toEqual({ says: "appdev isn't on main.", presses: ["move:Ask Hana to move it"] });
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |         ...(failedCopy.gone === true →         ...(failedCopy.gone !== true
it("AK-SETUPAGAIN: A builder's copy whose setup failed holds the task's card with Try again, which sets it up again where it stands, and the Mate's fix behind ···; a copy made and gone since is made again, with no fix to ask; breaks: the only way on from a failed setup is to ask the Mate, while a run's start or Try again would set it up again", () => {
  const drawn = (gone: boolean) => {
    const card = crewOnCard({
      proposal: null,
      pressed: false,
      copies: {
        rows: [
          {
            handle: "frontend",
            name: "Pax",
            state: "failed",
            reason: "npm install failed on main: no package.json in this copy",
            ...(gone ? { gone: true } : {}),
          },
        ],
      },
      run: null,
      short: null,
      removed: false,
      endedWhen: null,
      mateName: "Fen",
    });
    return {
      failed: card?.failed,
      presses: (card?.presses ?? []).map((press) =>
        press.act.kind === "command" ? press.act.command._tag : press.act.kind,
      ),
      menu: (card?.menu ?? []).map((item) => item.action.kind),
    };
  };
  expect([drawn(false), drawn(true)]).toEqual([
    { failed: true, presses: ["rebuildCopy"], menu: ["fixCopy"] },
    { failed: true, presses: ["rebuildCopy"], menu: [] },
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts | ? { ...press, disabled: true, working: { word: pressing.word, cue: pressing.cue } } → ? { ...press }
it("AK-CREWPRESS: The crew's press under way says its working word on its own button, which holds, with the wait cue past a second, and every other command press of the card holds beside it; with none under way the card is as drawn; breaks: Rebuild its copy pressed shows nothing until the crew's line moves, and a second press sends it again", () => {
  const card = crewOnCard({
    proposal: null,
    pressed: false,
    copies: { rows: [{ handle: "frontend", name: "Pax", state: "failed", reason: "npm failed" }] },
    run: null,
    short: null,
    removed: false,
    endedWhen: null,
    mateName: "Fen",
  });
  if (card === null) throw new Error("no card");
  const key = (command: { readonly _tag: string }) => command._tag;
  const presses = (pressing: Parameters<typeof withCrewPress>[1]) =>
    withCrewPress(card, pressing, key).presses.map(({ disabled, working }) => ({
      disabled,
      working: working ?? null,
    }));
  expect([
    presses(null),
    presses({
      command: { _tag: "rebuildCopy", handle: "frontend" },
      word: "Setting up its copy…",
      cue: true,
    }),
    presses({ command: { _tag: "resume", runId: "run-1" }, word: "Sending…", cue: false }),
  ]).toEqual([
    [{ disabled: false, working: null }],
    [{ disabled: true, working: { word: "Setting up its copy…", cue: true } }],
    [{ disabled: true, working: null }],
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |     ...(pressed._tag === "stop" ? stopping(crew, pressing.word) : {}), →     ...{},
it("AK-STOPSAID: A Stop under way is said in the place of the crew's count, or in the presses' seat before a plan, and leaves the rest of the card as it stands; breaks: Stop pressed behind ··· shows nothing until the crew's record comes, and the person presses it again", () => {
  const card = crewOnCard({
    proposal: null,
    pressed: false,
    copies: { rows: [{ handle: "frontend", name: "Pax", state: "running" }] },
    run: null,
    short: null,
    removed: false,
    endedWhen: null,
    mateName: "Fen",
  });
  if (card === null) throw new Error("no card");
  const meter = { segments: ["done", "left"] as const, done: 1, total: 2 };
  const stop = {
    command: { _tag: "stop" as const, runId: "run-1" },
    word: "Stopping…",
    cue: false,
  };
  const key = (command: { readonly _tag: string }) => command._tag;
  const works = withCrewPress(
    { ...card, progress: null, end: { kind: "meter", meter } },
    stop,
    key,
  );
  const setsUp = withCrewPress(card, stop, key);
  expect([
    works.end?.kind === "meter" ? [works.end.meter, works.end.last?.word] : null,
    works.progress,
    setsUp.progress?.steps,
    { ...setsUp, progress: card.progress },
  ]).toEqual([[meter, "Stopping…"], null, ["Stopping…"], card]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |       pressed.taskId === reply.taskId) || →       true) ||
it("AK-CREWANSWER: An answer under way says its working word where the reader gave it, and the reply holds; an answer to another crewmate's question, or another press, only holds it; breaks: Accept plan pressed on the lead's question shows nothing until the feed moves, or says it is answering a question it never answered", () => {
  const card = crewOnCard({
    proposal: null,
    pressed: false,
    copies: { rows: [{ handle: "frontend", name: "Pax", state: "failed", reason: "npm failed" }] },
    run: null,
    short: null,
    removed: false,
    endedWhen: null,
    mateName: "Fen",
  });
  if (card === null) throw new Error("no card");
  const asking = {
    ...card,
    reply: {
      kind: "answer" as const,
      handle: "lead",
      taskId: null,
      choices: ["Accept plan", "Drop plan"],
      placeholder: "Something else…",
    },
  };
  const key = (command: { readonly _tag: string }) => JSON.stringify(command);
  const replyOf = (command: Parameters<typeof withCrewPress>[1]) => {
    const reply = withCrewPress(asking, command, key).reply;
    return { held: reply?.held ?? false, working: reply?.working ?? null };
  };
  const answer = (taskId: string | null) => ({
    command: { _tag: "answer" as const, handle: "lead", taskId, text: "Accept plan" },
    word: "Answering…",
    cue: false,
  });
  expect([replyOf(null), replyOf(answer(null)), replyOf(answer("task-12"))]).toEqual([
    { held: false, working: null },
    { held: true, working: { text: "Accept plan", word: "Answering…", cue: false } },
    { held: true, working: null },
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |             behind === null ? CREW_TASK_WORDS.createAndStart : CREW_TASK_WORDS.createAndStartNext, →             CREW_TASK_WORDS.createAndStart,
it("AK-TAKESTURNS: A crew offered while another of the Mate's crews works says on its press that the task starts next, a crew still to be made and a standing one alike, and the card holds no line more than with the others at rest; breaks: the person presses Create crew and start and only then learns the task waits, or an offer grows as another crew starts and shrinks at its own press", () => {
  const offered = (kind: CrewProposal["kind"], behind: string | null) => {
    const card = crewOnCard({
      proposal: {
        name: "Build crew",
        kind,
        atWork: false,
        behind,
        seats: [
          { handle: "nell", name: "Nell", tint: "violet", kind: "lead", state: "idle" },
          { handle: "theo", name: "Theo", tint: "sky", kind: "writer", state: "idle" },
        ],
        you: null,
        jobs: null,
        held: null,
        where: null,
        missing: [],
        signIns: [],
        mateName: "Fen",
        acts: true,
      },
      pressed: false,
      copies: null,
      run: null,
      short: null,
      removed: false,
      endedWhen: null,
      mateName: "Fen",
    });
    return { press: card?.presses[0]?.label, notes: card?.notes };
  };
  expect([
    offered("create", "Load crew"),
    offered("use", "Load crew"),
    offered("create", null),
    offered("use", null),
  ]).toEqual([
    { press: "Create crew and start next", notes: [] },
    { press: "Start next with Build crew", notes: [] },
    { press: "Create crew and start", notes: [] },
    { press: "Start with Build crew", notes: [] },
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |   if (input.upNext != null) { →   if (input.upNext === undefined) {
it("AK-UPNEXT: A task's card whose start waits up next says it waits its turn behind the crew whose turn it is, by name, with nothing running and no stop of its path lit, though its press was taken; breaks: the card says In progress and Starting with a spinner while its crew only waits behind another", () => {
  const offer: CrewProposal = {
    name: "Search crew",
    kind: "use",
    atWork: false,
    behind: null,
    seats: [
      { handle: "nell", name: "Nell", tint: "violet", kind: "lead", state: "idle" },
      { handle: "theo", name: "Theo", tint: "sky", kind: "writer", state: "idle" },
    ],
    you: null,
    jobs: null,
    held: null,
    where: null,
    missing: [],
    signIns: [],
    mateName: "Fen",
    acts: true,
  };
  const card = crewOnCard({
    proposal: offer,
    pressed: true,
    copies: null,
    run: null,
    short: null,
    removed: false,
    upNext: { crew: "Search crew", behind: "Catalogue crew" },
    endedWhen: null,
    mateName: "Fen",
  });
  expect([card?.rests, card?.progress, card?.pulse, card?.offered]).toEqual([
    "Waits its turn behind Catalogue crew",
    null,
    false,
    true,
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts | proposal?.acts !== true || input.upNext.key === undefined → proposal?.acts !== true
it("AK-DONTSTART: A card whose start waits its turn offers Don't start it to whoever may run the crew, where its Mate can take that start off, and nothing to a reader or on an older Mate; breaks: a start waits with no way to take it back", () => {
  const presses = (key: string | undefined, acts: boolean) =>
    crewOnCard({
      proposal: { ...DOCS_CREW, acts },
      pressed: false,
      copies: null,
      run: null,
      short: null,
      removed: false,
      upNext: { crew: "Docs crew", behind: "Catalogue crew", key },
      endedWhen: null,
      mateName: "Fen",
    })?.presses.map(({ label, act }) => [label, act]);
  expect([presses("17", true), presses("17", false), presses(undefined, true)]).toEqual([
    [["Don't start it", { kind: "command", command: { _tag: "dropUpNext", key: "17" } }]],
    [],
    [],
  ]);
});

/** A standing crew offered for a task on main while the Mate has a Draft open. */
const DOCS_CREW: CrewProposal = {
  name: "Search crew",
  kind: "use",
  atWork: false,
  behind: null,
  seats: [
    { handle: "nell", name: "Nell", tint: "violet", kind: "lead", state: "idle" },
    { handle: "theo", name: "Theo", tint: "sky", kind: "writer", state: "idle" },
  ],
  you: null,
  jobs: null,
  held: null,
  where: "Builds on the merged code, not on Draft · Add a contributors line",
  missing: [],
  signIns: [],
  mateName: "Fen",
  acts: true,
};

/** Its card while a builder's dev service stands on Draft #12's work. */
const offMainCard = (missed: boolean) =>
  crewOnCard({
    proposal: DOCS_CREW,
    pressed: false,
    copies: null,
    run: null,
    short: null,
    removed: false,
    missed,
    held: { kind: "offMain", refusal: "appdev is on Draft #12's work" },
    endedWhen: null,
    mateName: "Fen",
  });

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |         words: input.missed === true ? CREW_TASK_WORDS.turnCame(why) : why, →         words: why,
it("AK-MISSEDTURN: A task whose start waited up next and could not begin when its turn came says on its card that its turn came and why it couldn't start, with the one press that clears it; breaks: the card falls back to a fresh offer of the crew, and nothing says the task waited and its turn came", () => {
  const card = offMainCard(true);
  expect({
    says: card?.notice?.words,
    presses: (card?.presses ?? []).map((press) => `${press.act.kind}:${press.label}`),
  }).toEqual({
    says: "Its turn came, but it couldn't start: appdev is on Draft #12's work.",
    presses: ["move:Ask Fen to move it"],
  });
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |     const offer = proposal === null ? null : proposed({ ...proposal, where: null }, false); →     const offer = proposal === null ? null : proposed(proposal, false);
it("AK-HELDONELINE: A start held until the Mate acts says why in one line, with no line beside it of where the task would build; breaks: the card says a dev service is on a Draft and beside it that the task builds on main, not on that Draft", () => {
  expect(offMainCard(false)?.notes).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts |   if (missed !== undefined) return { kind: "missed", crewId: missed.crewId }; →   if (missed !== undefined) return { kind: "offer" };
it("AK-MISSEDHOLD: A card whose start up next the crew dropped when its turn came is held by that crew as a turn it missed, never offered afresh, until a start is given again; breaks: with several crews the card asks which crew to pick, as if nothing had waited", () => {
  const missed = crewSnapshotFixture({
    missedTurn: { at: "2026-12-13T11:07:00.000Z", ask: "card-c" },
  });
  expect([
    crewTaskCardHold([{ crewId: "docs", snapshot: missed }], "card-c", null, false),
    crewTaskCardHold([{ crewId: "docs", snapshot: crewSnapshotFixture() }], "card-c", null, false)
      .kind,
  ]).toEqual([{ kind: "missed", crewId: "docs" }, "offer"]);
});

/** A task's card on the fixture crew's run, which nobody reviews in: the reader sits in Reviews. */
const taskCard = (fields: Partial<CrewOnCardInput>, waits: boolean) =>
  crewOnCard({
    proposal: null,
    pressed: false,
    copies: null,
    run: runOf({}, null, waits),
    short: null,
    removed: false,
    endedWhen: null,
    mateName: "Fen",
    ...fields,
  });

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |   waits: card.waits && you.colleague !== true, →   waits: you.colleague !== true,
it("AK-YOURSEAT: The reader's own seat on a crew's line wears their mark while something of the task waits on them and none while nothing does, and a colleague's Mate's owner standing there is never marked for the reader; breaks: the person whose move it is finds no mark on themselves, or their seat stays marked while the crew builds", () => {
  const seat = (waits: boolean, colleague = false) =>
    taskCard({ you: { name: "Dana", colleague } }, waits)?.you?.waits;
  expect([seat(true), seat(false), seat(true, true)]).toEqual([true, false, false]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |         about: words, →         about: undefined,
it("AK-NEEDSYOU: A crew task's card whose lead stopped short asks its reader to tell the lead what to do next, with how the lead stopped under it, and a copy that failed says its reason alone; breaks: a card that waits on the person asks them to act without saying what the lead said, or a failure is dressed as a request", () => {
  const short = taskCard({ short: { handle: "lead", words: null } }, false);
  const failed = taskCard(
    { copies: { rows: [{ handle: "backend", name: "Theo", state: "failed", reason: "no disk" }] } },
    false,
  );
  expect([
    [short?.waits, short?.notice?.words, short?.notice?.about],
    [failed?.waits, failed?.notice?.tone, failed?.notice?.about],
  ]).toEqual([
    [true, "Tell Lead what to do next", "Lead stopped without finishing the task."],
    [true, "failed", undefined],
  ]);
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |   if (task === undefined || input.takenAgain === true) return seated; →   if (task === undefined) return seated;
it("AK-TAKENAGAIN: A crew's card of a take its person gave back says how that take ended and has none of the task's presses; one nobody started, or that still waits its turn, says the task was taken again and starts nothing; breaks: an old card's Mark done or Start with acts on the task's new take", () => {
  const task = {
    done: true,
    ways: [{ label: "Put back", way: { kind: "release" as const } }],
  };
  const offer = { ...DOCS_CREW, kind: "use" as const, held: null };
  const read = (fields: Partial<CrewOnCardInput>) => {
    const card = taskCard({ task, ...fields }, false);
    return {
      over: card?.over ?? null,
      presses: card?.presses.length,
      ways: card?.menu.filter(({ action }) => action.kind === "task").length,
    };
  };
  const ended = { run: runOf({ state: "stopped" }, null) };
  const its = read(ended);
  expect(its.ways).toBeGreaterThan(0);
  expect({
    ended: read({ ...ended, takenAgain: true }),
    offered: read({ run: null, proposal: offer, takenAgain: true }),
    waiting: read({
      run: null,
      proposal: offer,
      upNext: { crew: "Docs crew", behind: null, key: "card-a" },
      takenAgain: true,
    }),
  }).toEqual({
    ended: { over: its.over, presses: 0, ways: 0 },
    offered: { over: "Taken again since", presses: 0, ways: 0 },
    waiting: { over: "Taken again since", presses: 0, ways: 0 },
  });
});

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |   return workTitleOf(draft, work); →   return own;
it("AK-TASKNAME: A crew task's card that wears a Draft's number is named as that change is named everywhere, by HQ's title for it, and keeps the task's own words until a Draft holds its work or while HQ's title is unread; breaks: an ended run's row and the Draft's card under it name one piece of work by two different titles", () => {
  const own = "Put a credits line under the title";
  const work = { title: "Credits on the start screen", state: "draft" };
  expect([
    crewTaskTitle({ own, draft: 30, work }),
    crewTaskTitle({ own, draft: null, work: undefined }),
    crewTaskTitle({ own, draft: 30, work: undefined }),
    crewTaskTitle({ own, draft: 30, work: { title: "", state: "unknown" } }),
  ]).toEqual([work.title, own, own, own]);
});
