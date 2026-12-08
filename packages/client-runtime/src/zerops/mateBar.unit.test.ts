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
  type MateBarHqWork,
  type MateBarInput,
  type MateBarSeat,
  type MateBarTask,
} from "./mateBar.ts";
import { crewSeatOpens } from "./crew/crewLineUp.ts";
import { standingLiterals } from "./standingLiterals.ts";
import { crewAsking } from "./crew/crewRunStanding.ts";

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

const input = (extra: Partial<MateBarInput>): MateBarInput => ({
  mateProjectId: LARK,
  tasks: [],
  openWork: [],
  changes: [],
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
  // witness: packages/client-runtime/src/zerops/mateBar.ts | filter((task) => taskNotStarted(task)); → filter((task) => task.state === "queued" || task.state === "held");
  it("ZV524: A Mate's app bar counts on the Board exactly the tasks the Board's Backlog files, by HQ's verdict on a task's work where HQ gives one, else by its own record, so never a task taken into a Mate; breaks: the pill says Board 2 while the Backlog shows 1, counting a queued task whose work already went live, or counts a task already taken into a Mate", () => {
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
            work: { key: "c:shop:26", title: "g", state: "live", stands: null },
          }),
        ],
      }),
    );
    expect(bar.board).toBe(2);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |           waits: waits || runAsks, →           waits: waits,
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
        openWork: [
          held("wrap"),
          held("pot"),
          held("address"),
          held("tips", {
            change: { repo: "shop", number: 12 },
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
  it("ZV539: A Mate's app bar counts at In progress and In review exactly the rows its popover lists there: a task HQ holds in progress with no Draft yet and a builder's own piece each stand as a row, and a Draft that carries a builder's piece stands once, wearing the builder's face; breaks: the pill says In progress 2 while its popover lists no work, or one work stands twice", () => {
    const piece = (id: string, draft?: { repo: string; number: number }) => ({
      crewName: "Parts crew",
      task: { id, state: "review" as const, title: id },
      builder: { handle: "pax", displayName: "Pax", tint: "coral" as const, currentThreadId: null },
      ...(draft === undefined ? {} : { draft }),
    });
    const bar = mateBar(
      input({
        openWork: [
          held("wrap"),
          held("pot", {
            change: { repo: "shop", number: 15 },
            title: "pot size",
            ask: { kind: "accept", since: "2026-12-08T10:00:00Z" },
          }),
        ],
        builderWork: [piece("sort"), piece("pot", { repo: "shop", number: 15 })],
      }),
    );
    expect(bar.inProgress?.map(({ title, crew }) => [title, crew?.seats[0]?.handle])).toEqual([
      ["wrap", undefined],
      ["sort", "pax"],
      ["pot size", "pax"],
    ]);
    expect(bar.inReview).toEqual([]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |     if (work.mate !== mateProjectId || waitingTurn.has(work.task)) return []; →     if (work.mate === null || waitingTurn.has(work.task)) return [];
  it("ZV575: A Mate's app bar lists at In progress only the work HQ holds as that Mate's: a task HQ holds in progress with no Draft yet stands with HQ's ask of the reader as its word, failed or not and whatever the task's own state, while another Mate's task stands nowhere; breaks: the pill drops a failed task HQ keeps in progress with a retry asked of the reader, or counts another Mate's work as its own", () => {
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
    expect(
      bar.inProgress?.map(({ title, failed, waits, word }) => [title, failed, waits, word]),
    ).toEqual([["Add a 404 page", true, true, "Try again"]]);
    // The Mate with nothing HQ holds open lists nothing, whatever its copies keep.
    expect(mateBar(input({ mateProjectId: "rhea-project" })).inProgress).toEqual([]);
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |     if (stop === undefined || change === null || work.mate !== mateProjectId) return []; →     if (stop === undefined || change === null) return [];
  it("ZV578: A Mate's open work is the open Work rows HQ lists for it: its Drafts stand at their Work state's stop with HQ's ask of the reader as their word, and another Mate's Draft or a Draft another Draft holds stands nowhere on its pill; breaks: the pill counts a colleague's Mate's Draft as this Mate's, or a held Draft beside its holder, and says In review 2 while the Board's In review holds 1", () => {
    const bar = mateBar(
      input({
        openWork: [
          held("menu", { change: { repo: "shop", number: 3 }, title: "Menu" }),
          held("faq", {
            change: { repo: "shop", number: 7 },
            title: "FAQ",
            state: "checked",
            ask: { kind: "merge", since: "2026-12-08T10:00:00Z" },
          }),
          held("footer", {
            change: { repo: "shop", number: 9 },
            title: "Footer",
            state: "checked",
            mate: "moss-project",
          }),
          held("hours", { change: { repo: "shop", number: 11 }, title: "Hours", state: "checked" }),
        ],
        changes: [
          { repo: "shop", number: 11, heldBy: 7, standing: standingLiterals.working.standing },
        ],
      }),
    );
    expect({
      inProgress: bar.inProgress?.map(({ title, waits }) => [title, waits]),
      inReview: bar.inReview?.map(({ title, waits }) => [title, waits]),
    }).toEqual({ inProgress: [["Menu", false]], inReview: [["FAQ", true]] });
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

  // witness: packages/client-runtime/src/zerops/mateBar.ts | tasks !== null && input.openWork !== null && input.changes !== null && crews !== null; → true;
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
