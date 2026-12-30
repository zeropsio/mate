import { describe, expect, it } from "vite-plus/test";

import { ThreadId } from "@t3tools/contracts";
import { changeWorkKey, taskWorkKey } from "@t3tools/shared/hqWork";

import {
  barSeatState,
  MATE_BAR_WORDS,
  mateBar,
  mateBarSeats,
  mateBarRelease,
  isUnderWayGroup,
  mateTaskGroupName,
  mateTaskGroups,
  upNextOnMate,
  type MateBarRelease,
  type MateBarRow,
  type MateBarCrewInput,
  type MateBarHqWork,
  type MateBarInput,
  type MateBarSeat,
  type MateBarTask,
} from "./mateBar.ts";
import { hqFiled } from "./__fixtures__/hqTaskFiled.ts";
import { WORK_CARD_WORDS } from "./phaseWords.ts";
import { crewSeatOpens } from "./crew/crewLineUp.ts";
import { crewAsking } from "./crew/crewRunStanding.ts";
import type { MergedGateState } from "./work/mergedGate.ts";

const LARK = "lark-project";

const task = (id: string, extra: Partial<MateBarTask>): MateBarTask => ({
  id,
  title: id,
  state: "queued",
  startedAt: null,
  taker: null,
  change: null,
  ...hqFiled(id, id, extra.state ?? "queued", extra.change ?? null, extra.work),
  ...extra,
});

/** A task HQ holds as open Work with no Draft yet, of Lark's unless said otherwise. */
const held = (taskId: string, extra: Partial<MateBarHqWork> = {}): MateBarHqWork => ({
  task: taskId,
  change: null,
  title: taskId,
  state: "making",
  ask: null,
  mate: LARK,
  failed: [],
  ...extra,
});

const takenInto = (mateProjectId: string) =>
  ({ kind: "person", userId: "dana", mateProjectId }) as const;

const seat = (handle: string, extra: Partial<MateBarSeat> = {}): MateBarSeat => ({
  handle,
  name: handle,
  tint: "violet",
  kind: "writer",
  working: false,
  asks: false,
  chat: null,
  ...extra,
});

const crewOf = (
  id: string,
  doing: MateBarCrewInput["doing"],
  seats: ReadonlyArray<MateBarSeat>,
): MateBarCrewInput => ({ id, name: id, doing, seats });

/** The bar's input, where Needs you lists each open Work HQ asks the reader about (`asks`). */
const input = (extra: Partial<MateBarInput>): MateBarInput => ({
  mateProjectId: LARK,
  tasks: [],
  openWork: [],
  asks: new Map(
    extra.openWork?.flatMap(({ ask, change, task }) =>
      ask == null
        ? []
        : [[change === null ? taskWorkKey(task ?? "") : changeWorkKey(change), ask] as const],
    ),
  ),
  builderWork: [],
  crews: [],
  live: "v0.4.1",
  release: { look: "rest", said: "", opens: { kind: "card" }, waits: null },
  ...extra,
});

describe("mateBar", () => {
  // witness: packages/client-runtime/src/zerops/mateBar.ts | filter(inBacklog).length; → filter((task) => task.lane === "notStarted" || task.lane === "making").length;
  it("ZV524: The app bar counts only tasks in the Board's Backlog, even when a queued task's change is live", () => {
    const bar = mateBar(
      input({
        tasks: [
          task("a", { state: "queued" }),
          task("b", { state: "held" }),
          task("c", { state: "taken", taker: takenInto(LARK), startedAt: null }),
          task("d", { state: "taken", taker: takenInto("moss-project"), startedAt: "t" }),
          task("e", { state: "done" }),
          task("f", { state: "working", taker: { kind: "pool", mateProjectId: "wren" } }),
          // Never taken, and its linked change already went out: Live, not the Backlog.
          task("g", {
            state: "queued",
            work: { key: "c:26", title: "g", state: "live", stands: null },
          }),
        ],
      }),
    );
    expect(bar.board).toBe(2);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |     waits: waits || (runDoing !== null && runAsks), →     waits: waits,
  it("ZV525: A crew's question marks its task in Drafts while tasks waiting their turn stay unmarked", () => {
    const bar = mateBar(
      input({
        tasks: [
          task("wrap", { state: "taken", taker: takenInto(LARK), startedAt: "t1" }),
          task("pot", { state: "taken", taker: takenInto(LARK), startedAt: null }),
          task("address", { state: "taken", taker: takenInto(LARK), startedAt: null }),
          task("tips", {
            state: "taken",
            taker: takenInto(LARK),
            startedAt: "t0",
            change: { repo: "shop", number: 12 },
          }),
        ],
        openWork: [
          held("wrap"),
          held("pot"),
          held("address"),
          held("tips", {
            change: 12,
            state: "checked",
            ask: { kind: "merge", since: "2026-12-08T10:00:00Z" },
          }),
        ],
        crews: [
          crewOf(
            "Feature crew",
            {
              kind: "at-work",
              task: { id: "wrap", title: "Offer gift wrapping at checkout" },
              draft: null,
            },
            [seat("nell", { kind: "lead" }), seat("pax", { asks: true })],
          ),
        ],
      }),
    );
    expect(bar.inProgress?.map(({ title, waits }) => [title, waits])).toEqual([
      ["wrap", true],
      ["pot", false],
      ["address", false],
    ]);
    expect(bar.inReview?.map(({ title, waits }) => [title, waits])).toEqual([["tips", true]]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts | ask?.kind === "mark-done" ? WORK_CARD_WORDS.replied → ask !== undefined ? WORK_CARD_WORDS.replied
  it("ZV-REPLIEDASK: A task its Mate replied to says Replied on the Mate's app bar and waits on the reader exactly where HQ asks them to mark it done, the one answer its menu row, Needs you and the Board read; breaks: the pill says Replied while nothing asks the reader, or wears the waits-on-you mark while the menu row and Needs you hold nothing", () => {
    const row = (ask: MateBarHqWork["ask"]) =>
      mateBar(
        input({
          tasks: [task("box", { state: "taken", taker: takenInto(LARK), startedAt: "t1" })],
          openWork: [held("box", { ask })],
        }),
      ).inProgress?.map(({ word, waits }) => [word === WORK_CARD_WORDS.replied, waits]);
    expect(row({ kind: "mark-done", since: "t2" })).toEqual([[true, true]]);
    expect(row({ kind: "answer", since: "t2" })).toEqual([[false, true]]);
    expect(row(null)).toEqual([[false, false]]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |     crewRun: true, →     crewRun: undefined,
  it("ZV-RUNROW: The row the crew's run works says so, the Draft that carries its task once one does and its task's own row before, and no other row of the Mate's does; breaks: the crew's pieces done of planned stand on another Draft's row, or on no row once the crew's task has a Draft, so the Mate's card no longer says how far the run is", () => {
    const taken = { state: "taken", taker: takenInto(LARK), startedAt: "t1" } as const;
    const rows = (change: number | null) =>
      mateBar(
        input({
          tasks: [
            task("wrap", {
              ...taken,
              change: change === null ? null : { repo: "shop", number: change },
            }),
          ],
          openWork: [
            held("wrap", { change, title: "Wrap" }),
            held("faq", { change: 7, title: "FAQ" }),
          ],
          crews: [
            crewOf(
              "Feature crew",
              { kind: "at-work", task: { id: "wrap", title: "Wrap" }, draft: null },
              [seat("nell", { kind: "lead" })],
            ),
          ],
        }),
      ).inProgress?.map(({ title, crewRun }) => [title, crewRun === true]);
    expect(rows(null)).toEqual([
      ["Wrap", true],
      ["FAQ", false],
    ]);
    expect(rows(12)).toEqual([
      ["Wrap", true],
      ["FAQ", false],
    ]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |   const runDraft = runTask?.change?.number ?? runDoing?.draft ?? null; →   const runDraft = runTask?.change?.number ?? null;
  it("ZV-CREWWORK: A crew's task in the crews' card is the row the Mate's work list draws for it, and its press opens the work itself: at work the Draft its run works in, whose row it is, else its task on the Board, else its own task's card; up next its task on the Board ending in Up next; a free crew has none; breaks: a crew at work in a Draft on what the person asked in the chat stands beside that Draft as a second row whose press opens no work", () => {
    const taken = { state: "taken", taker: takenInto(LARK), startedAt: "t1" } as const;
    const lead = [seat("nell", { kind: "lead" })];
    const works = (doing: MateBarCrewInput["doing"], tasks: ReadonlyArray<MateBarTask> = []) => {
      const bar = mateBar(
        input({
          tasks,
          openWork: [
            held("box", { task: null, change: 25, title: "Redesign the box" }),
            held("wrap", { title: "Wrap" }),
          ],
          crews: [
            crewOf("Feature crew", doing, lead),
            crewOf("Docs crew", { kind: "up-next", taskId: "care", title: "Care guide" }, lead),
            crewOf("Fix crew", { kind: "free" }, lead),
          ],
        }),
      );
      return bar.crew?.crews.map(({ work }) =>
        work === null ? null : [work.title, work.number ?? work.word ?? work.knownBy, work.open],
      );
    };
    const upNext = ["Care guide", WORK_CARD_WORDS.upNext, { kind: "task", taskId: "care" }];
    const request = (draft: number | null) =>
      ({ kind: "at-work", task: { id: null, title: "Redesign the box" }, draft }) as const;
    expect(works(request(25))).toEqual([
      ["Redesign the box", 25, { kind: "change", number: 25 }],
      upNext,
      null,
    ]);
    expect(works(request(null))).toEqual([
      ["Redesign the box", "request", { kind: "crew-run", crewId: "Feature crew" }],
      upNext,
      null,
    ]);
    expect(
      works({ kind: "at-work", task: { id: "wrap", title: "Wrap" }, draft: null }, [
        task("wrap", taken),
      ]),
    ).toEqual([["Wrap", "task", { kind: "task", taskId: "wrap" }], upNext, null]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |     .toSorted((a, b) => (a.takenAt ?? "").localeCompare(b.takenAt ?? "")); →     .slice();
  it("ZV533: The tasks waiting their turn on a Mate are those taken into it and not started, in the order they were taken, the order they start; breaks: the chat folds a later task above an earlier one, or one taken into another Mate", () => {
    const taken = (
      id: string,
      mateProjectId: string,
      takenAt: string,
      startedAt: string | null,
    ) => ({
      ...task(id, { state: "taken", taker: takenInto(mateProjectId), startedAt }),
      takenAt,
    });
    const waiting = upNextOnMate(
      [
        taken("tips", LARK, "2026-12-06T10:20:00Z", null),
        taken("wrap", LARK, "2026-12-06T10:00:00Z", "2026-12-06T10:01:00Z"),
        taken("pot", "moss-project", "2026-12-06T10:05:00Z", null),
        taken("address", LARK, "2026-12-06T10:10:00Z", null),
      ],
      LARK,
    );
    expect(waiting.map(({ id }) => id)).toEqual(["address", "tips"]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts | piece.draft === undefined → true
  it("ZV539: A Mate's app bar counts at In progress and In review exactly the rows its popover lists there: a task HQ holds in progress with no Draft yet and a builder's own piece each stand as a row, and a Draft that carries a builder's piece stands once; breaks: the pill says In progress 2 while its popover lists no work, or one work stands twice", () => {
    const piece = (id: string, draft?: { number: number }) => ({
      task: { id, state: "review" as const, title: id },
      builder: { displayName: "Pax", tint: "coral" as const },
      working: false,
      ...(draft === undefined ? {} : { draft }),
    });
    const bar = mateBar(
      input({
        openWork: [
          held("wrap"),
          held("pot", {
            change: 15,
            title: "pot size",
            ask: { kind: "accept", since: "2026-12-08T10:00:00Z" },
          }),
        ],
        builderWork: [piece("sort"), piece("pot", { number: 15 })],
      }),
    );
    expect(bar.inProgress?.map(({ title }) => title)).toEqual(["wrap", "sort", "pot size"]);
    expect(bar.inReview).toEqual([]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |     if (work.mate !== mateProjectId) return []; →     if (work.mate === null) return [];
  it("ZV575: A Mate's app bar lists at In progress only the work HQ holds as that Mate's: a task HQ holds in progress with no Draft yet stands waiting on the reader where HQ asks them, failed or not and whatever the task's own state, while another Mate's task stands nowhere; breaks: the pill drops a failed task HQ keeps in progress with a retry asked of the reader, or counts another Mate's work as its own", () => {
    const bar = mateBar(
      input({
        // The task's own state says it failed; HQ keeps its Work in progress, asking for a retry.
        tasks: [task("404", { state: "failed", taker: takenInto(LARK), startedAt: "t" })],
        openWork: [
          held("404", {
            title: "Add a 404 page",
            failed: ["task"],
            ask: { kind: "retry", since: "2026-12-08T10:00:00Z" },
          }),
          held("footer", { title: "Add a footer", mate: "moss-project" }),
        ],
      }),
    );
    expect(bar.inProgress?.map(({ title, failed, waits }) => [title, failed, waits])).toEqual([
      ["Add a 404 page", true, true],
    ]);
    // The Mate with nothing HQ holds open lists nothing, whatever its copies keep.
    expect(mateBar(input({ mateProjectId: "rhea-project" })).inProgress).toEqual([]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |     if (change === null || work.mate !== mateProjectId) return []; →     if (change === null) return [];
  it("ZV578: A Mate's open work is the open Work rows HQ lists for it: its Drafts stand at their Work state's stop, waiting on the reader where HQ asks them, and another Mate's Draft stands nowhere on its pill; breaks: the pill counts a colleague's Mate's Draft as this Mate's and says In review 2 while the Board's In review holds 1", () => {
    const bar = mateBar(
      input({
        openWork: [
          held("menu", { change: 3, title: "Menu" }),
          held("faq", {
            change: 7,
            title: "FAQ",
            state: "checked",
            ask: { kind: "merge", since: "2026-12-08T10:00:00Z" },
          }),
          held("footer", {
            change: 9,
            title: "Footer",
            state: "checked",
            mate: "moss-project",
          }),
        ],
      }),
    );
    expect({
      inProgress: bar.inProgress?.map(({ title, waits }) => [title, waits]),
      inReview: bar.inReview?.map(({ title, waits }) => [title, waits]),
    }).toEqual({ inProgress: [["Menu", false]], inReview: [["FAQ", true]] });
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |     const failed = mark?.tone === "failed"; →     const failed = (work.failed?.length ?? 0) > 0;
  it("ZV585: A Draft's row on a Mate's app bar is failed only where its card stands failed (its mark), whatever HQ's Work lists as failed; breaks: a change brought over before the Preview existed, which HQ's Work lists as failed on the Preview, wears a failed row on the pill while its card stands it In review", () => {
    const bar = mateBar(
      input({
        openWork: [
          // Brought over before the Preview existed: HQ lists its Preview failed, it never ran there.
          held("contact", {
            change: 44,
            title: "Contact page",
            state: "checked",
            failed: ["preview"],
          }),
          held("menu", {
            change: 45,
            title: "Menu",
            failed: ["preview"],
          }),
        ],
        marks: { "c:44": { stop: 2, tone: "busy" }, "c:45": { stop: 1, tone: "failed" } },
      }),
    );
    expect(
      [...(bar.inProgress ?? []), ...(bar.inReview ?? [])].map(({ title, failed }) => [
        title,
        failed === true,
      ]),
    ).toEqual([
      ["Menu", true],
      ["Contact page", false],
    ]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |       knownBy: "task", →       knownBy: undefined,
  it("ZV-KNOWNBY: Every row of a Mate's work list that no Draft numbers says what it is known by, as its card's head does: a task HQ holds for the Mate, the one its crew works included, by its task on the Board; a crew's run no task holds and a builder's own piece by the person's request, the piece with its builder; breaks: a crew's task with no Draft yet stands in the Mate's card as a bare title with nothing before it, while its card in the chat wears the Board's mark", () => {
    const taken = { state: "taken", taker: takenInto(LARK), startedAt: "t1" } as const;
    const atWork = (id: string | null, title: string) =>
      crewOf("Feature crew", { kind: "at-work", task: { id, title }, draft: null }, [
        seat("nell", { kind: "lead" }),
      ]);
    const bar = mateBar(
      input({
        tasks: [task("wrap", taken), task("cats", taken)],
        openWork: [held("wrap"), held("cats"), held("pot", { change: 15, title: "pot" })],
        builderWork: [
          {
            task: { id: "sort", state: "working", title: "sort" },
            builder: { displayName: "Pax", tint: "coral" },
            working: true,
          },
        ],
        crews: [atWork("wrap", "wrap")],
      }),
    );
    expect(
      bar.inProgress?.map(({ title, number, knownBy, open, builder }) => [
        title,
        number ?? knownBy,
        open.kind,
        builder?.name,
      ]),
    ).toEqual([
      ["wrap", "task", "task", undefined],
      ["cats", "task", "task", undefined],
      ["sort", "request", "piece", "Pax"],
      ["pot", 15, "change", undefined],
    ]);
    // A crew at work on what the person asked in the chat, which no task holds.
    const alone = mateBar(input({ crews: [atWork(null, "Fix the footer")] }));
    expect(alone.inProgress?.map(({ title, knownBy }) => [title, knownBy])).toEqual([
      ["Fix the footer", "request"],
    ]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts | (each, index) => holds.findIndex((other) => sameHold(other, each)) !== index, → (each, index) => holds.findIndex((other) => sameHold(other, each)) === index,
  it("ZV-HOLDONCE: A Mate's app bar says the hold two or more of its Drafts share once, and those rows keep their mark without its words; a Draft held alone says its own; breaks: the Mate's card repeats GitHub disconnected on every row, as Needs you and the Board no longer do", () => {
    const disconnected = {
      need: "reconnect",
      cause: "GitHub disconnected",
      press: "Reconnect GitHub…",
      repo: "shop",
    } as const;
    const work = [
      held("menu", { change: 44, title: "Menu" }),
      held("faq", { change: 45, title: "FAQ", state: "checked" }),
      held("footer", { change: 46, title: "Footer" }),
    ];
    const heldRows = (bar: ReturnType<typeof mateBar>) =>
      [...(bar.inProgress ?? []), ...(bar.inReview ?? [])].map(({ title, held }) => [
        title,
        held === true,
      ]);
    const shared = mateBar(
      input({
        openWork: work,
        marks: {
          "c:44": { stop: 1, tone: "ok", hold: disconnected },
          "c:45": { stop: 2, tone: "ok", hold: disconnected },
          "c:46": { stop: 1, tone: "busy" },
        },
      }),
    );
    expect({ hold: shared.hold, rows: heldRows(shared) }).toEqual({
      hold: disconnected,
      rows: [
        ["Menu", true],
        ["Footer", false],
        ["FAQ", true],
      ],
    });
    const alone = mateBar(
      input({ openWork: work, marks: { "c:44": { stop: 1, tone: "ok", hold: disconnected } } }),
    );
    expect({ hold: alone.hold, rows: heldRows(alone) }).toEqual({
      hold: undefined,
      rows: [
        ["Menu", false],
        ["Footer", false],
        ["FAQ", false],
      ],
    });
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |     seats: crew.seats.toSorted((a, b) => SEAT_ORDER[a.kind] - SEAT_ORDER[b.kind]), →     seats: crew.seats.toSorted(() => 0),
  it("ZV546: A Mate's app bar lists its crews in the order they were made whatever each does, each crewmate in seat order (lead, builders, reviewers) and working only where its own crew says it does, and says them together, the crew at work first and each crewmate once; breaks: the crew at work jumps to the top of the popover, a reviewer stands before the lead, a crewmate seated in two crews is said twice, or a builder at a piece in one crew lights in every crew it sits in", () => {
    const bar = mateBar(
      input({
        builderWork: [
          {
            task: { id: "sort", state: "working", title: "Sort orders" },
            builder: { displayName: "Theo", tint: "sky" },
            working: true,
          },
        ],
        crews: [
          crewOf("Fix crew", { kind: "free" }, [
            seat("mira", { kind: "reader" }),
            seat("theo"),
            seat("nell", { kind: "lead" }),
          ]),
          crewOf(
            "Feature crew",
            { kind: "at-work", task: { id: null, title: "Gift wrapping" }, draft: null },
            [seat("nell", { kind: "lead", working: true }), seat("pax", { asks: true })],
          ),
        ],
      }),
    );
    expect(
      bar.crew?.crews.map(({ id, seats }) => [
        id,
        seats.map(({ handle, working }) => [handle, working]),
      ]),
    ).toEqual([
      [
        "Fix crew",
        [
          ["nell", false],
          ["theo", false],
          ["mira", false],
        ],
      ],
      [
        "Feature crew",
        [
          ["nell", true],
          ["pax", false],
        ],
      ],
    ]);
    expect(bar.crew?.crewmates.map((mate) => [mate.name, mate.state])).toEqual([
      ["nell", "working"],
      ["pax", "asks"],
      ["theo", "idle"],
      ["mira", "idle"],
    ]);
    expect(mateBar(input({ crews: [] })).crew).toBeNull();
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |       asks: asking !== null && (mood === "asks" || asking.has(crewmate.handle)), →       asks: asking !== null && mood === "asks",
  it("ZV548: A crewmate's face on the pill asks wherever its crew's waiting list names it, whether or not that crew is at work, and a need that names nobody stands on the crew's lead, as the Crew tab's card says it; breaks: the Crew tab marks a lead whose plan waits while the bar's lights and its crews' card show nobody asking, so the bar hides that a crew waits on the reader", () => {
    const crewmate = (handle: string, kind: "lead" | "writer") => ({
      handle,
      displayName: handle,
      tint: "olive" as const,
      kind,
      currentThreadId: null,
    });
    const crew = [crewmate("nell", "lead"), crewmate("theo", "writer")];
    // The crew is free; a plan of a run that was stopped still waits, and names nobody.
    const seats = mateBarSeats(crew, [], crewAsking([{ handle: null }], crew));
    const bar = mateBar(input({ crews: [crewOf("Docs crew", { kind: "free" }, seats)] }));
    const [docs] = bar.crew?.crews ?? [];
    expect(docs?.seats.map((face) => [face.handle, barSeatState(face)])).toEqual([
      ["nell", "asks"],
      ["theo", "idle"],
    ]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |       asks: asking !== null && (mood === "asks" || asking.has(crewmate.handle)), →       asks: mood === "asks" || (asking?.has(crewmate.handle) ?? false),
  it("ZV552: A reader who only reads along in a colleague's Mate sees none of its crewmates asking, at work or not: what its crews need waits on its owner; breaks: a watcher's pill and its crews' popover mark a colleague's crew as waiting on them, a need they cannot answer", () => {
    const crewmate = (handle: string, kind: "lead" | "writer") => ({
      handle,
      displayName: handle,
      tint: "olive" as const,
      kind,
      currentThreadId: null,
    });
    const crew = [crewmate("nell", "lead"), crewmate("theo", "writer")];
    // The crew's run says its builder asks, and its waiting list names its lead.
    const moods = [{ handle: "theo", state: "asks" }];
    const asks = (asking: ReadonlySet<string> | null) =>
      mateBarSeats(crew, moods, asking).map((seat) => [seat.handle, seat.asks]);
    expect({ owner: asks(new Set(["nell"])), readsAlong: asks(null) }).toEqual({
      owner: [
        ["nell", true],
        ["theo", true],
      ],
      readsAlong: [
        ["nell", false],
        ["theo", false],
      ],
    });
  });

  // witness: packages/client-runtime/src/zerops/crew/crewLineUp.ts |   const chat = crew.seats.find((seat) => seat.handle === handle)?.chat ?? null; →   const chat = crew.seats[0]?.chat ?? null;
  it("ZV547: A crewmate's face in a crew's block of a Mate's crews opens its conversation in that crew, one per seat, and one with no conversation there yet opens its page in that crew; breaks: the builder's face opens the lead's conversation, the lead's face in the second crew opens its conversation in the first, or a face with no conversation is a dead press", () => {
    const crewmate = (handle: string, kind: "lead" | "writer", chat: string | null) => ({
      handle,
      displayName: handle,
      tint: "olive" as const,
      kind,
      currentThreadId: chat === null ? null : ThreadId.make(chat),
    });
    const bar = mateBar(
      input({
        crews: [
          crewOf(
            "Fix crew",
            { kind: "free" },
            mateBarSeats(
              [crewmate("nell", "lead", "fix-nell"), crewmate("theo", "writer", null)],
              [],
              new Set(),
            ),
          ),
          crewOf(
            "Docs crew",
            { kind: "free" },
            mateBarSeats([crewmate("nell", "lead", "docs-nell")], [], new Set()),
          ),
        ],
      }),
    );
    const [fix, docs] = bar.crew?.crews ?? [];
    expect(fix && crewSeatOpens(fix, "nell")).toEqual({
      kind: "conversation",
      thread: "fix-nell",
    });
    expect(docs && crewSeatOpens(docs, "nell")).toEqual({
      kind: "conversation",
      thread: "docs-nell",
    });
    expect(fix && crewSeatOpens(fix, "theo")).toEqual({
      kind: "page",
      handle: "theo",
      crewId: "Fix crew",
    });
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts | const whole = tasks !== null && input.openWork !== null && crews !== null; → const whole = true;
  it("ZV541: A Mate's app bar counts its stops only once its tasks, HQ's open Work and every crew's feed are read, and its Board only once its tasks are; breaks: the pill says one number and then another while a conversation opens", () => {
    const started = task("wrap", { state: "working", taker: takenInto(LARK), startedAt: "t" });
    expect(mateBar(input({ tasks: [started], crews: null }))).toMatchObject({
      board: 0,
      inProgress: null,
      inReview: null,
    });
    expect(mateBar(input({ tasks: null }))).toMatchObject({ board: null, inProgress: null });
    expect(mateBar(input({ tasks: [started], openWork: null })).inProgress).toBeNull();
    expect(mateBar(input({ tasks: [started], openWork: [held("wrap")] })).inProgress?.length).toBe(
      1,
    );
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts | crew: whole ? crew : null, → crew,
  it("ZV-ONESTEP: A Mate's app bar stands its crews and its count only once its tasks, HQ's open Work and every crew's feed are all read, so they join the pill in one step; breaks: while a conversation opens the crews' faces and the count each widen the pill a moment apart", () => {
    const crews = [crewOf("Docs crew", { kind: "free" }, [seat("nell", { kind: "lead" })])];
    const unread = [
      mateBar(input({ crews, tasks: null })),
      mateBar(input({ crews, openWork: null })),
      mateBar(input({ crews: null })),
    ];
    expect(unread.map((bar) => [bar.crew, bar.inProgress])).toEqual([
      [null, null],
      [null, null],
      [null, null],
    ]);
    const read = mateBar(input({ crews }));
    expect([read.crew?.crews.map(({ id }) => id), read.inProgress]).toEqual([["Docs crew"], []]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts | release: input.release, → release: whole ? input.release : null,
  it("ZV-RELEASEALONE: A project's Release stands on the bar as soon as its Merged gate is read, whatever the Mate's own reads say: its crews' feeds, its tasks or HQ's open Work unread; breaks: the project's pages lose their Release while a crew of the current Mate is not read off its conversation", () => {
    const release = {
      look: "offered",
      said: "You can release v0.4.2 · 1 change",
      opens: { kind: "card" },
      waits: null,
    } as const;
    const bars = [
      mateBar(input({ release, crews: null })),
      mateBar(input({ release, tasks: null })),
      mateBar(input({ release, openWork: null })),
    ];
    expect(bars.map((bar) => bar.release?.look)).toEqual(["offered", "offered", "offered"]);
    expect(mateBar(input({ release: null })).release).toBeNull();
  });
});

// witness: packages/client-runtime/src/zerops/mateBar.ts | version === null ? `${projectName} settings` : → version === null ? projectName :
it('ZV562: The pill\'s project press says it opens the project\'s settings, named with the project and with or without the version production runs, never only the project\'s name it shows; breaks: the press "Watchlist" says "Watchlist" on hover and never where it leads', () => {
  for (const version of [null, "v12"]) {
    const said = MATE_BAR_WORDS.projectSaid("Watchlist", version);
    expect(said).not.toBe("Watchlist");
    expect(said).toContain("Watchlist");
    expect(said).toMatch(/settings/u);
  }
});

// witness: packages/client-runtime/src/zerops/mateBar.ts | opens: { kind: "rollback", tag: goesBackTo }, → opens: { kind: "card" },
it("ZV-PILLOPENS: The header's Release opens the release's card in every state of the Merged gate, but a roll back says its own act: on its way it opens its own sheet, just landed it says it rolled back; after a release failed, the card of the release that waits now where the reader may make one, else the failed release's own; it stands nowhere until the gate is read; breaks: a roll back on its way opens the release's card or reads as a release, or a failed v0.1.1 stands between the person and the v0.1.2 that waits", () => {
  const view = { head: "said", tone: "ok" } as const;
  const at = (g: MergedGateState["g"]) => ({ g }) as MergedGateState;
  const failed = (next: string | null): MergedGateState => ({
    g: "failed",
    version: "v0.1.1",
    runs: "v0.1.0",
    next,
    count: 3,
  });
  const releasing: MergedGateState = {
    g: "releasing",
    version: "v0.4.3",
    count: 0,
    runs: "v0.4.1",
  };
  const landed: MergedGateState = { g: "released", version: "v0.4.3", count: 2, at: null };
  const rolledBack = { "v0.4.3": "v0.4.1" };
  const table: ReadonlyArray<
    readonly [
      MergedGateState,
      Readonly<Record<string, string>>,
      MateBarRelease["look"],
      MateBarRelease["opens"],
    ]
  > = [
    [
      { g: "noProduction", count: 0, first: { kind: "waits", empty: true } },
      {},
      "rest",
      { kind: "card" },
    ],
    [at("noRelease"), {}, "rest", { kind: "card" }],
    [at("ready"), {}, "offered", { kind: "card" }],
    [releasing, {}, "releasing", { kind: "card" }],
    [releasing, rolledBack, "rollingBack", { kind: "rollback", tag: "v0.4.1" }],
    [landed, {}, "released", { kind: "card", tag: "v0.4.3" }],
    [landed, rolledBack, "rolledBack", { kind: "card", tag: "v0.4.3" }],
    [failed("v0.1.2"), {}, "failed", { kind: "card" }],
    [failed(null), {}, "failed", { kind: "card", tag: "v0.1.1" }],
  ];
  for (const [gate, rollbacks, look, opens] of table)
    expect(
      mateBarRelease(gate, view, rollbacks),
      `${gate.g} ${JSON.stringify(rollbacks)}`,
    ).toMatchObject({ look, opens });
  expect(mateBarRelease(at("unread"), null, {})).toBeNull();
});

// witness: packages/client-runtime/src/zerops/mateBar.ts | if (view.tone !== "ok" || (gate.count === 0 && wentBackTo === undefined)) → if (gate.count === 0 && wentBackTo === undefined)
it("ZV-NOTHINGWAITS: With nothing merged that Production lacks, Release says so on every bar: for a day after a release landed it is that release, its version beside the word, opening its card, then current, opening what Production runs, as where nothing was ever released; breaks: a day after a release the bar offers Release with nothing to release", () => {
  const landed: MergedGateState = {
    g: "released",
    version: "v0.4.1",
    count: 2,
    at: "2026-12-01T10:00:00Z",
  };
  const release = (gate: MergedGateState, tone: "ok" | "neutral") =>
    mateBarRelease(gate, { head: "said", tone }, {});
  expect({
    today: release(landed, "ok"),
    dayOver: release(landed, "neutral"),
    nothing: release({ g: "nothing", runs: "v0.4.1" }, "neutral"),
  }).toEqual({
    today: {
      look: "released",
      said: "said",
      opens: { kind: "card", tag: "v0.4.1" },
      waits: null,
      version: "v0.4.1",
    },
    dayOver: { look: "current", said: "said", opens: { kind: "card" }, waits: null },
    nothing: { look: "current", said: "said", opens: { kind: "card" }, waits: null },
  });
});

// witness: packages/client-runtime/src/zerops/mateBar.ts | view.tone !== "ok" || (gate.count === 0 && wentBackTo === undefined) → view.tone !== "ok"
it("ZV-RELEASEWAITS: The Release button says, with no version, whether merged work waits and whose it is to release: a count the reader may release now (a first release where HQ's Put live verdict allows, even uncounted, but none where only the project's own setup is merged), a team's count where it waits for someone else's release, no number where nobody can tell what Production has, nothing where nothing is merged; and a release that carried no change (a new project's first Production) reads as at rest, never as Released; breaks: a new project reads Released, a project nobody has merged a change in says its release waits, or merged work that waits for Ana reads as nothing to release", () => {
  const release = (gate: MergedGateState) => mateBarRelease(gate, { head: "said", tone: "ok" }, {});
  const pick = (gate: MergedGateState) => {
    const bar = release(gate);
    return { look: bar?.look, waits: bar?.waits, word: bar && MATE_BAR_WORDS.release[bar.look] };
  };
  expect({
    start: pick({ g: "noProduction", count: 0, first: { kind: "waits", empty: true } }),
    firstYours: pick({ g: "noProduction", count: 0, first: { kind: "yours", empty: false } }),
    firstSetup: pick({ g: "noProduction", count: 0, first: { kind: "yours", empty: true } }),
    firstTeam: pick({ g: "noProduction", count: 2, first: { kind: "theirs", releasers: null } }),
    ready: pick({ g: "ready", next: "v0.4.2", count: 3, runs: null, halves: null }),
    unknown: pick({
      g: "unknown",
      next: "v0.4.2",
      count: 3,
      runs: null,
      halves: null,
    }),
    ask: pick({ g: "noRelease", count: 3, runs: null, says: null, releasers: null }),
    fresh: pick({ g: "released", version: "v0.1.0", count: 0, at: null }),
    nothing: pick({ g: "nothing", runs: "v0.4.1" }),
  }).toEqual({
    start: { look: "rest", waits: null, word: "Release" },
    firstYours: { look: "offered", waits: { can: true, count: null }, word: "Release" },
    firstSetup: { look: "rest", waits: null, word: "Release" },
    firstTeam: { look: "rest", waits: { can: false, count: 2 }, word: "Release" },
    ready: { look: "offered", waits: { can: true, count: 3 }, word: "Release" },
    unknown: { look: "offered", waits: { can: true, count: null }, word: "Release" },
    ask: { look: "rest", waits: { can: false, count: 3 }, word: "Release" },
    fresh: { look: "current", waits: null, word: "Release" },
    nothing: { look: "current", waits: null, word: "Release" },
  });
});

// witness: packages/client-runtime/src/zerops/mateBar.ts |   { id: "progress", others: true }, →   { id: "progress" },
it("ZV-TASKGROUPS: A Mate's work files each of its rows once, in the Board's lane of the stop it stands at and by that lane's name, whatever it waits on: its own In progress and In review, then the Task Board's Backlog, the other Mates' In progress and In review in lanes of their own, then what landed, Merged and Live; in each lane what waits on the reader leads, and a lane with nothing in it stands nowhere; breaks: a change whose check still runs stands under a group the Board has no lane for, the Backlog's tasks crowd out the work under way, or another Mate's Draft stands among this Mate's own", () => {
  const row = (key: string, extra: Partial<MateBarRow>): MateBarRow => ({
    key,
    title: key,
    stop: 1,
    waits: false,
    open: { kind: "change", number: 1 },
    ...extra,
  });
  const groups = mateTaskGroups({
    inProgress: [
      row("building", {}),
      row("draft", { waits: true, act: { press: "accept", word: "Accept" } }),
    ],
    inReview: [row("checking", { stop: 2 }), row("red", { stop: 2, failed: true, waits: true })],
    backlog: [row("next", { stop: 0, word: WORK_CARD_WORDS.upNext }), row("idea", { stop: 0 })],
    others: [row("wren's", { stop: 2, mate: "wren" })],
    merged: [],
    live: [row("shipped", { stop: 4 })],
  });
  expect(
    groups.map((group) => [
      mateTaskGroupName(group.id),
      group.others === true,
      isUnderWayGroup(group),
      group.rows.map(({ key }) => key),
    ]),
  ).toEqual([
    ["Drafts", false, true, ["draft", "building"]],
    ["Pull requests", false, true, ["red", "checking"]],
    ["Backlog", false, false, ["next", "idea"]],
    ["Pull requests", true, false, ["wren's"]],
    ["Production", false, false, ["shipped"]],
  ]);
  expect(
    mateTaskGroups({
      inProgress: null,
      inReview: null,
      backlog: [],
      others: [],
      merged: [],
      live: [],
    }),
  ).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/mateBar.ts | filter(inBacklog).map(backlogRow) → filter((task) => inBacklog(task) || nextOnItsMate(task)).map(backlogRow)
it("ZV-BACKLOG: The work panel lists only tasks in the Board's Backlog, whoever took the other tasks", () => {
  const bar = mateBar(
    input({
      tasks: [
        task("idea", { state: "queued" }),
        task("pot", { state: "taken", taker: takenInto(LARK), startedAt: null }),
        task("theirs", { state: "taken", taker: takenInto("other-project"), startedAt: null }),
        task("wrap", { state: "taken", taker: takenInto(LARK), startedAt: "t1" }),
      ],
      openWork: [held("wrap")],
    }),
  );
  expect(bar.backlog.map(({ title, word, stop }) => [title, word, stop])).toEqual([
    ["idea", undefined, 0],
  ]);
});

// witness: packages/client-runtime/src/zerops/mateBar.ts | word: waitingTurn.get(work.task) → word: undefined
it("ZV-WAITINGLANE: A task waiting its turn appears once in its taker's Drafts with its waiting reason", () => {
  for (const { mate, own, group } of [
    { mate: LARK, own: 1, group: { id: "progress" } },
    { mate: "other", own: 0, group: { id: "progress", others: true } },
  ]) {
    const bar = mateBar(
      input({
        tasks: [task("next", { state: "taken", taker: takenInto(mate) })],
        openWork: [held("next", { mate })],
      }),
    );
    expect([bar.board, bar.backlog, bar.inProgress?.length]).toEqual([0, [], own]);
    expect(mateTaskGroups(bar)).toEqual([
      {
        ...group,
        rows: [
          expect.objectContaining({
            word: WORK_CARD_WORDS.upNext,
            open: { kind: "task", taskId: "next" },
          }),
        ],
      },
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/mateBar.ts | task.stands?.label ?? WORK_CARD_WORDS.upNext → WORK_CARD_WORDS.upNext
it("ZV-NOTBEGUN: A task its Mate could not begin has a row in the app bar that says Not begun, also where an older Mate's reads as started from its take, once and with no spinner; one HQ says nothing of says Up next; breaks: the app bar says Up next for good of a task that will never start", () => {
  const stands = {
    word: "not-begun",
    label: "Not begun",
    line: "Lark could not begin it: sign in again.",
    tone: "danger",
    moving: false,
    since: null,
    seen: null,
  } as const;
  const mine = (id: string, extra: Partial<MateBarTask>) =>
    task(id, { state: "taken", taker: takenInto(LARK), ...extra });
  const bar = mateBar(
    input({
      tasks: [
        mine("pot", { startedAt: null, stands }),
        mine("sort", { startedAt: "2026-12-24T10:00:00Z", stands }),
        mine("next", { startedAt: null }),
      ],
      openWork: [held("pot"), held("sort"), held("next")],
    }),
  );
  expect(bar.inProgress?.map(({ title, word }) => [title, word])).toEqual([
    ["pot", "Not begun"],
    ["sort", "Not begun"],
    ["next", WORK_CARD_WORDS.upNext],
  ]);
  expect(bar.backlog).toEqual([]);
});

// witness: packages/shared/src/hqIntake.ts | || saysNotBegun(task.stands)); → || task.stands !== undefined);
it("ZV-BEGUNSTANDS: A started task HQ says another word of stays among the app bar's work under way, never in its Backlog; breaks: HQ says where every task stands and the Mate's work under way falls back to Up next", () => {
  const stands = {
    word: "with-mate",
    label: "With Lark",
    line: "Lark works on it.",
    tone: "neutral",
    moving: true,
    since: null,
    seen: null,
  } as const;
  const wrap = task("wrap", {
    state: "taken",
    taker: takenInto(LARK),
    startedAt: "2026-12-24T10:00:00Z",
    stands,
  });
  const bar = mateBar(input({ tasks: [wrap], openWork: [held("wrap")] }));
  expect(bar.inProgress?.map((row) => row.word)).toEqual([MATE_BAR_WORDS.noDraft]);
});

// witness: packages/client-runtime/src/zerops/mateBar.ts |     if (stop === undefined || change === null) return []; →     if (stop === undefined || change === null || work.mate !== mateProjectId) return [];
it("ZV-LANDEDLANES: A Mate's work lists the project's changes HQ's Work stands Merged and Live, every Mate's, each under its lane and opening its change, and never a change still open or a task with no change; breaks: the Task Board's Merged leaves out a colleague's Mate's change, or a change In review stands as Merged too", () => {
  const bar = mateBar(
    input({
      landedWork: [
        held("a", { change: 7, state: "merged" }),
        held("b", { change: 5, state: "live" }),
        held("c", { change: 6, state: "merged", mate: "other-project" }),
        held("d", { change: 8, state: "checked" }),
        held("e", { change: null, state: "merged" }),
      ],
    }),
  );
  expect(
    [bar.merged, bar.live].map((rows) => rows.map(({ number, open }) => [number, open])),
  ).toEqual([
    [
      [7, { kind: "change", number: 7 }],
      [6, { kind: "change", number: 6 }],
    ],
    [[5, { kind: "change", number: 5 }]],
  ]);
});

// witness: packages/client-runtime/src/zerops/mateBar.ts |     if (stop === undefined || work.mate === mateProjectId) return []; →     if (stop === undefined) return [];
it("ZV-OTHERS: A Mate's work lists every other Mate's work HQ's Work stands In progress or In review, each naming its Mate, a Draft opening its review and a task with no Draft its card, marked where Needs you asks the reader about it, never with a press of its own and never this Mate's own; breaks: this Mate's Draft stands again among the other Mates', another Mate's Draft offers its Accept in this Mate's panel, or reads as nobody's step while Needs you asks the reader for it", () => {
  const bar = mateBar(
    input({
      openWork: [
        held("own", { change: 3 }),
        held("wren", {
          change: 9,
          state: "checked",
          mate: "wren",
          ask: { kind: "accept", since: "2026-12-08T10:00:00Z" },
        }),
        held("ivy", { mate: "ivy" }),
        held("gone", { change: 4, state: "merged", mate: "wren" }),
      ] as ReadonlyArray<MateBarHqWork>,
    }),
  );
  expect(
    bar.others.map(({ key, stop, mate, waits, act, open }) => [key, stop, mate, waits, act, open]),
  ).toEqual([
    ["#9", 2, "wren", true, undefined, { kind: "change", number: 9 }],
    ["task:ivy", 1, "ivy", false, undefined, { kind: "task", taskId: "ivy" }],
  ]);
  expect(bar.inProgress?.map(({ key }) => key)).toEqual(["#3"]);
});
