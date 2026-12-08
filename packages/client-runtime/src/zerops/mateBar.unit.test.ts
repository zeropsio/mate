import { describe, expect, it } from "vite-plus/test";

import { ThreadId } from "@t3tools/contracts";

import {
  barVersion,
  MATE_BAR_WORDS,
  mateBar,
  mateBarLineUp,
  mateBarSeats,
  upNextOnMate,
  workSiteOf,
  type MateBarCrewInput,
  type MateBarInput,
  type MateBarSeat,
  type MateBarTask,
} from "./mateBar.ts";
import { crewSeatOpens } from "./crew/crewLineUp.ts";
import { crewAsking } from "./crew/crewRunStanding.ts";
import { isCrewWork, type MateWorkLine } from "./mateWork.ts";

const LARK = "lark-project";

const task = (id: string, extra: Partial<MateBarTask>): MateBarTask => ({
  id,
  title: id,
  state: "queued",
  startedAt: null,
  taker: null,
  change: null,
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

const input = (extra: Partial<MateBarInput>): MateBarInput => ({
  mateProjectId: LARK,
  tasks: [],
  works: [],
  looseWork: [],
  builderWork: [],
  crews: [],
  live: "v0.4.1",
  release: {
    offered: false,
    releasing: false,
    failed: false,
    carries: 0,
    tag: null,
    progress: null,
  },
  ...extra,
});

describe("mateBar", () => {
  // witness: packages/client-runtime/src/zerops/mateBar.ts | (task) => UNTAKEN.has(task.state) && (task.taker ?? null) === null, → (task) => UNTAKEN.has(task.state) || task.state === "taken",
  it("ZV524: A Mate's app bar counts on the Board only the tasks nobody has taken; breaks: the Board's figure counts what waits on the person, or a task already taken into a Mate", () => {
    const bar = mateBar(
      input({
        tasks: [
          task("a", { state: "queued" }),
          task("b", { state: "held" }),
          task("c", { state: "taken", taker: takenInto(LARK), startedAt: null }),
          task("d", { state: "taken", taker: takenInto("moss-project"), startedAt: "t" }),
          task("e", { state: "done" }),
          task("f", { state: "working", taker: { kind: "pool", mateProjectId: "wren" } }),
        ],
      }),
    );
    expect(bar.board).toBe(2);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts | !nextOnItsMate(task) && → true &&
  it("ZV525: A task taken into a Mate and not started counts as its \"+N\" waiting its turn, never as In progress, while a started one with no Draft yet counts In progress once and its crew's question inks that stop; breaks: a waiting task inflates In progress, or a crew's question stays quiet on the pill", () => {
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
        works: [
          {
            change: { repo: "shop", number: 12 },
            title: "tips",
            stop: 2,
            waits: true,
            need: "Merge",
          },
        ],
        crews: [
          crewOf(
            "Feature crew",
            {
              kind: "at-work",
              task: { id: "wrap", title: "Offer gift wrapping at checkout" },
              meter: { done: 0, total: 4 },
            },
            [seat("nell", { kind: "lead" }), seat("pax", { asks: true })],
          ),
        ],
      }),
    );
    expect(bar.queued).toBe(2);
    expect(bar.inProgress?.map(({ title, waits }) => [title, waits])).toEqual([["wrap", true]]);
    expect(bar.inReview?.map(({ title, waits }) => [title, waits])).toEqual([["tips", true]]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |     .sort((a, b) => (a.takenAt ?? "").localeCompare(b.takenAt ?? "")); →     .slice();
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
  it("ZV539: A Mate's app bar counts at In progress and In review exactly the rows its popover lists there: a started task with no Draft yet, a builder's own piece and the Mate's work that is no Draft yet each stand as a row, and a Draft that carries a builder's piece stands once, wearing the builder's face; breaks: the pill says In progress 2 while its popover lists no work, or one work stands twice", () => {
    const piece = (id: string, draft?: { repo: string; number: number }) => ({
      crewName: "Parts crew",
      task: { id, state: "review" as const, title: id },
      builder: { handle: "pax", displayName: "Pax", tint: "coral" as const, currentThreadId: null },
      ...(draft === undefined ? {} : { draft }),
    });
    const bar = mateBar(
      input({
        tasks: [task("wrap", { state: "working", taker: takenInto(LARK), startedAt: "t" })],
        works: [
          {
            change: { repo: "shop", number: 15 },
            title: "pot size",
            stop: 1,
            waits: true,
            need: "Accept",
          },
        ],
        looseWork: [{ key: "shop/fix-cart", branch: "fix-cart" }],
        builderWork: [piece("sort"), piece("pot", { repo: "shop", number: 15 })],
      }),
    );
    expect(bar.inProgress?.map(({ title, crew }) => [title, crew?.seats[0]?.handle])).toEqual([
      ["wrap", undefined],
      ["sort", "pax"],
      ["pot size", "pax"],
      ["Work not in a Draft yet", undefined],
    ]);
    expect(bar.inReview).toEqual([]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts | work.taskId !== undefined && startedIds.has(work.taskId); → false;
  it("ZV542: Work in a Mate's copies that its inventory names as a started task's stands in that task's row, Not a Draft yet, and counts once; work no started task claims stands alone, named in words with its branch as a quiet fact; breaks: one task's work is counted and listed twice, or a row is titled with a machine branch", () => {
    const started = (id: string) =>
      task(id, { state: "working", taker: takenInto(LARK), startedAt: "t" });
    const bar = mateBar(
      input({
        tasks: [started("wrap"), started("tips")],
        looseWork: [
          { key: "own", branch: "mate/k3v9q2x8m1c7w4z6p0r5ty", taskId: "wrap" },
          { key: "other", branch: "fix-cart" },
        ],
      }),
    );
    expect(bar.inProgress?.map(({ title, word, note }) => [title, word, note])).toEqual([
      ["wrap", "Not a Draft yet", null],
      ["tips", null, null],
      ["Work not in a Draft yet", null, "fix-cart"],
    ]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts | ofTask(work) || work.crew === true → ofTask(work)
  it("ZV545: A crew's own copies of the code and the branches it keeps, a finished run's leftovers included, never stand as its Mate's work not in a Draft yet, while a started task they belong to still says so; breaks: the Mate's work lists a row per crew branch and counts each as work in progress", () => {
    const line = (branch: string, kind: MateWorkLine["kind"], holder?: MateWorkLine["holder"]) =>
      ({
        repo: "shop",
        host: "appdev",
        branch,
        head: "a".repeat(40),
        kind,
        unsaved: 0,
        unpushed: 2,
        at: "2026-12-07T10:00:00Z",
        ...(holder === undefined ? {} : { holder }),
      }) satisfies MateWorkLine;
    const lines = [
      line("fix-cart", "branch"),
      line("crew/main-nell", "crew-copy", { crewmate: { handle: "nell", name: "Nell" } }),
      line("crewtree/main-nell", "lease", { crewmate: { handle: "nell", name: "Nell" } }),
      line("helper/search", "helper"),
      // What a finished run left behind: plain branches under the crew's names.
      line("crew/pax", "branch"),
      line("crewtree/pax", "branch"),
      line("crew/main-theo", "crew-copy", { taskId: "wrap" }),
    ];
    expect(lines.map(isCrewWork)).toEqual([false, true, true, true, true, true, true]);
    const bar = mateBar(
      input({
        tasks: [task("wrap", { state: "working", taker: takenInto(LARK), startedAt: "t" })],
        looseWork: lines.map((work) => ({
          key: work.branch,
          branch: work.branch,
          taskId: work.holder?.taskId,
          crew: isCrewWork(work),
        })),
      }),
    );
    expect(bar.inProgress?.map(({ title, word, note }) => [title, word, note])).toEqual([
      ["wrap", "Not a Draft yet", null],
      ["Work not in a Draft yet", null, "fix-cart"],
    ]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |       .sort((a, b) => SEAT_ORDER[a.kind] - SEAT_ORDER[b.kind]) →       .sort(() => 0)
  it("ZV546: A Mate's app bar lists its crews in the order they were made whatever each does, each crewmate in seat order (lead, builders, reviewers) and working where its crew's run or its own piece works, and stands them all as one cluster, the first crew's lead first and each crewmate once, its corner asking over working; breaks: the crew at work jumps to the top of the popover, a reviewer stands before the lead, a crewmate seated in two crews takes two faces, or a builder at its own piece rests on the pill", () => {
    const bar = mateBar(
      input({
        builderWork: [
          {
            crewName: "Fix crew",
            task: { id: "sort", state: "working", title: "Sort orders" },
            builder: { handle: "theo", displayName: "Theo", tint: "sky", currentThreadId: null },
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
            { kind: "at-work", task: { id: null, title: "Gift wrapping" }, meter: null },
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
          ["theo", true],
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
    expect(bar.crew?.cluster).toMatchObject({
      faces: [
        { key: "nell", state: "working" },
        { key: "theo", state: "working" },
        { key: "mira", state: "idle" },
      ],
      more: 1,
      corner: "asks",
    });
    expect(bar.crew?.names).toEqual(["nell", "theo", "mira", "pax"]);
    expect(mateBar(input({ crews: [] })).crew).toBeNull();
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |       asks: asking !== null && (mood === "asks" || asking.has(crewmate.handle)), →       asks: asking !== null && mood === "asks",
  it("ZV548: A crewmate's face on the pill asks wherever its crew's waiting list names it, whether or not that crew is at work, and a need that names nobody stands on the crew's lead, as the Crew tab's card says it; breaks: the Crew tab marks a lead whose plan waits while the pill's cluster and its crews' popover show nobody asking, so the pill hides that a crew waits on the reader", () => {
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
    expect({
      cluster: bar.crew?.cluster.corner,
      faces:
        docs &&
        mateBarLineUp(docs, null, null).groups.flatMap((group) =>
          group.faces.map((face) => [face.handle, face.corner]),
        ),
    }).toEqual({
      cluster: "asks",
      faces: [
        ["nell", "asks"],
        ["theo", null],
      ],
    });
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

  // witness: packages/client-runtime/src/zerops/mateBar.ts | const whole = tasks !== null && works !== null && crews !== null; → const whole = true;
  it("ZV541: A Mate's app bar counts its stops only once its tasks, its works and every crew's feed are read, and its Board only once its tasks are; breaks: the pill says one number and then another while a conversation opens", () => {
    const started = task("wrap", { state: "working", taker: takenInto(LARK), startedAt: "t" });
    expect(mateBar(input({ tasks: [started], crews: null }))).toMatchObject({
      board: 0,
      inProgress: null,
      inReview: null,
    });
    expect(mateBar(input({ tasks: null }))).toMatchObject({ board: null, inProgress: null });
    expect(mateBar(input({ tasks: [started], works: null })).inProgress).toBeNull();
    expect(mateBar(input({ tasks: [started] })).inProgress?.length).toBe(1);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts | address.mate?.projectId === mateProjectId && → true &&
  it("ZV529: A work's row on a Mate's app bar opens its own Draft's site, and only once it answers; breaks: the press opens another Mate's Draft of the same change, or a site that does not answer yet", () => {
    const change = { repo: "acme/shop", number: 11 };
    const draft = (projectId: string, answers: "serves" | "unknown") =>
      ({ place: "draft", answers, mate: { projectId, name: projectId }, change }) as const;
    expect(workSiteOf([draft("moss", "serves")], LARK, change)).toBeUndefined();
    expect(workSiteOf([draft(LARK, "unknown")], LARK, change)).toBeUndefined();
    const site = draft(LARK, "serves");
    expect(workSiteOf([draft("moss", "serves"), site], LARK, change)).toBe(site);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts | if (bar.release.kind === "releasing" && bar.release.tag !== null) { → if (false) {
  it("ZV532: While a release runs, a Mate's app bar shows the coming version, busy, where production's stood; otherwise the version production runs, calm; breaks: the chip keeps the old version through a release, or a version waiting to be released shows as coming", () => {
    const releasing = {
      kind: "releasing",
      tag: "v0.4.2",
      progress: { done: 2, total: 3 },
    } as const;
    expect(barVersion({ version: "v0.4.1", release: releasing })).toEqual({
      tag: "v0.4.2",
      coming: true,
    });
    expect(barVersion({ version: null, release: releasing })).toEqual({
      tag: "v0.4.2",
      coming: true,
    });
    expect(
      barVersion({ version: "v0.4.1", release: { kind: "ready", count: 2, tag: "v0.4.2" } }),
    ).toEqual({ tag: "v0.4.1", coming: false });
    expect(barVersion({ version: null, release: { kind: "none" } })).toBeNull();
  });
});

// witness: packages/client-runtime/src/zerops/mateBar.ts |       ? `${projectName} settings` →       ? projectName
it('ZV562: The pill\'s project press says it opens the project\'s settings, named with the project and with or without the version production runs, never only the project\'s name it shows; breaks: the press "Watchlist" says "Watchlist" on hover and never where it leads', () => {
  for (const version of [null, { tag: "v12", coming: false }, { tag: "v13", coming: true }]) {
    const said = MATE_BAR_WORDS.projectSaid("Watchlist", version);
    expect(said).not.toBe("Watchlist");
    expect(said).toContain("Watchlist");
    expect(said).toMatch(/settings/u);
  }
});

// witness: packages/client-runtime/src/zerops/mateBar.ts |     `Board: all tasks of this project${count === 0 →     `Board${count === 0
it('ZV563: The pill\'s Board press says it opens the project\'s Board of all its tasks, with or without tasks nobody has taken, never only the word Board it shows; breaks: the press "Board" says "Board" on hover and never what it opens', () => {
  for (const count of [0, 3]) {
    const said = MATE_BAR_WORDS.boardSaid(count);
    expect(said).not.toBe(MATE_BAR_WORDS.board);
    expect(said).toContain(MATE_BAR_WORDS.board);
    expect(said).toMatch(/all tasks/u);
  }
});
