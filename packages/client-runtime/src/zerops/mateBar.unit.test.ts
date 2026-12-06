import { describe, expect, it } from "vite-plus/test";

import {
  barVersion,
  mateBar,
  upNextOnMate,
  workSiteOf,
  type MateBarInput,
  type MateBarSeat,
  type MateBarTask,
} from "./mateBar.ts";

const LARK = "lark-project";

const task = (id: string, extra: Partial<MateBarTask>): MateBarTask => ({
  id,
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
  lead: false,
  working: false,
  asks: false,
  ...extra,
});

const input = (extra: Partial<MateBarInput>): MateBarInput => ({
  mateProjectId: LARK,
  tasks: [],
  works: [],
  looseWork: 0,
  builderWork: [],
  crew: null,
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
        works: [{ key: "shop#12", stop: 2, waits: true }],
        crew: {
          name: "Feature crew",
          task: { id: "wrap", title: "Offer gift wrapping at checkout" },
          meter: { done: 0, total: 4 },
          seats: [seat("nell", { lead: true }), seat("pax", { asks: true })],
        },
      }),
    );
    expect(bar.queued).toBe(2);
    expect(bar.inProgress).toEqual({ count: 1, waits: true });
    expect(bar.inReview).toEqual({ count: 1, waits: true });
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

  // witness: packages/client-runtime/src/zerops/mateBar.ts | const atWork = crew !== null && crew.task !== null ? { ...crew, task: crew.task } : null; → const atWork = crew !== null ? { ...crew, task: crew.task } : null;
  it("ZV526: A free crew puts no faces on a Mate's app bar, and its stack folds to whoever asks first; breaks: an idle crew's faces stand on the pill, or the folded stack hides the crewmate who asks", () => {
    const seats = [seat("nell", { lead: true }), seat("theo"), seat("pax", { asks: true })];
    const free = mateBar(input({ crew: { name: "Feature crew", task: null, meter: null, seats } }));
    expect(free.crew).toBeNull();
    const busy = mateBar(
      input({
        crew: {
          name: "Feature crew",
          task: { id: "wrap", title: "Offer gift wrapping at checkout" },
          meter: null,
          seats,
        },
      }),
    );
    expect(busy.crew?.keep).toBe("pax");
  });

  // witness: packages/client-runtime/src/zerops/mateBar.ts |         ? builderCrew(input.builderWork) →         ? null
  it("ZV527: Where no crew run is at work, a Mate's app bar stands the faces of its builders at work on their own pieces, each builder once and spinning while any of its pieces builds, and counts each piece in In progress; breaks: a builder asked directly works with no face on the pill, or a builder with two pieces stands twice", () => {
    const piece = (id: string, handle: string, state: "working" | "review") => ({
      crewName: "Parts crew",
      task: { id, state },
      builder: { handle, displayName: handle, tint: "coral" as const },
    });
    const bar = mateBar(
      input({
        builderWork: [
          piece("pot", "pax", "review"),
          piece("sort", "theo", "working"),
          piece("tags", "pax", "working"),
        ],
        crew: { name: "Parts crew", task: null, meter: null, seats: [seat("pax"), seat("theo")] },
      }),
    );
    expect(bar.inProgress.count).toBe(3);
    expect(bar.crew?.name).toBe("Parts crew");
    expect(bar.crew?.seats.map(({ handle, working }) => [handle, working])).toEqual([
      ["pax", true],
      ["theo", true],
    ]);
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
