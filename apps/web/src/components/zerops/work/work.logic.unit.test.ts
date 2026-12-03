import { expect, it } from "vite-plus/test";
import { EMPTY_APP_WORK, type AppWorkRow } from "@t3tools/client-runtime/data";
import { runVersionOffer, type AppAddress } from "@t3tools/client-runtime/zerops";
import { runVersionLiterals } from "@t3tools/client-runtime/zerops/standingLiterals";
import { releaseOfferRows } from "../review/ZeropsReview.logic";
import { mergedBar } from "./mergedTab.logic";
import { workPhaseHead } from "./phaseLook";
import { workForTabPress, workGroups, workOpenOffer, workView, type WorkRow } from "./work.logic";

const { acceptedVersion } = runVersionLiterals.change;
const readers = [{ id: "dana" }, { id: "sam" }, { id: "lee" }];
const ask = { kind: "accept", since: "2026-02-19T10:00:00Z" };
const row = (key: string, patch: Partial<AppWorkRow> = {}): WorkRow => ({
  key,
  title: key,
  change: null,
  task: null,
  state: "making",
  ask: null,
  mine: false,
  holder: null,
  busy: [],
  failed: [],
  stands: null,
  ...patch,
});
const work = (rows: ReadonlyArray<AppWorkRow>, inFlight: string | null = null) => {
  const keys = (state: string) =>
    rows.filter((entry) => entry.state === state).map((entry) => entry.key);
  const liveKeys = keys("live");
  const live = liveKeys.length === 0 ? null : { tag: "v1.0.0", at: null };
  return {
    ...EMPTY_APP_WORK,
    rows: new Map(rows.map((entry) => [entry.key, entry])),
    answer: {
      phases: {
        making: keys("making"),
        checked: keys("checked"),
        merged: keys("merged"),
        live: live === null ? [] : [{ ...live, keys: liveKeys }],
      },
      notStarted: keys("notStarted"),
      release: {
        candidate: "candidate",
        carries: keys("merged"),
        gate: "open",
        reason: null,
        tag: "v1.0.0",
        inFlight,
        outside: 0,
      },
      live,
    },
  };
};

// witness: apps/web/src/components/zerops/work/work.logic.ts | row.mate === mateProjectId → row.holder?.id === mateProjectId
it("WK74: A Mate's phases, queue and asks follow HQ's Mate assignment", () => {
  const mate = (id: string) => ({ kind: "mate", id });
  const a = mate("a");
  const b = mate("b");
  const c = mate("c");
  const read = work([
    row("a-asks", { holder: a, mate: "a", ask }),
    row("a-crew", { holder: { kind: "person", id: "reader" }, mate: "a" }),
    row("b-asks", { holder: b, mate: "b", ask, mine: true }),
    row("c-check", { holder: c, mate: "c", state: "checked", ask }),
    row("a-check", { holder: a, mate: "a", state: "checked" }),
    row("board-check", { holder: c, mate: null, state: "checked", ask }),
    row("a-queue", { mate: "a", state: "notStarted" }),
    row("b-queue", { mate: "b", state: "notStarted" }),
    row("board-queue", { mate: null, state: "notStarted" }),
    row("a-blocked", { mate: "a", state: "notStarted", ask: { ...ask, kind: "broken-need" } }),
    row("a-release", { holder: a, mate: "a", state: "merged" }),
    row("b-release", { holder: b, mate: "b", state: "merged" }),
    row("c-release", { holder: c, mate: "c", state: "merged" }),
    row("c-live", { holder: c, mate: "c", state: "live" }),
  ]);
  const { phases, notStarted, otherCarries } = workView(read, "a");
  const lists = Object.values(phases).map(({ count, waits, items }) => [
    count,
    waits,
    items.map(({ key }) => key),
  ]);
  expect(lists).toEqual([
    [2, 2, ["a-asks", "a-crew"]],
    [1, 0, ["a-check"]],
    [1, 0, ["a-release"]],
    [0, 0, []],
  ]);
  expect(notStarted.map(({ key }) => key)).toEqual(["a-queue", "a-blocked"]);
  expect(
    workGroups(phases.draft.items, notStarted).map(({ key, rows }) => [
      key,
      rows.map((row) => row.key),
    ]),
  ).toEqual([
    ["waits", ["a-asks", "a-blocked"]],
    ["making", ["a-crew"]],
    ["queued", ["a-queue"]],
  ]);
  expect(workView(read).phases.preview.items.map(({ key }) => key)).toContain("board-check");
  expect(workView(read).notStarted.map(({ key }) => key)).toContain("board-queue");
  expect(otherCarries).toBe(2);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | if (index > 0 && rows.length === 0) return []; → if (index > 0 && keys?.length === 0) return [];
it("WK88: Live keeps the current release distinct and folds only earlier releases with visible Work", () => {
  const { answer, ...read } = work([
    row("current-elsewhere", { state: "live", mate: "other" }),
    row("earlier-elsewhere", { state: "live", mate: "other" }),
    row("earlier-here", { state: "live", mate: "this-mate" }),
  ]);
  const phases = {
    ...answer.phases,
    live: [
      { tag: "v1.0.0", at: null, keys: ["current-elsewhere"] },
      { tag: "v0.9.9", at: null, keys: [] },
      { tag: "v0.9.8", at: null, keys: null },
      { tag: "v0.9.7", at: null, keys: ["earlier-elsewhere"] },
      { tag: "v0.9.6", at: null, keys: ["earlier-here"] },
    ],
  };
  const { liveGroups } = workView({ ...read, answer: { ...answer, phases } }, "this-mate");
  expect(liveGroups.map(({ key, fold, rows }) => [key, fold, rows.map(({ key }) => key)])).toEqual([
    ["v1.0.0", undefined, []],
    ["v0.9.6", "closed", ["earlier-here"]],
  ]);
});

// witness: apps/web/src/components/zerops/work/mergedTab.logic.ts | if (action === "release") { → if (action === "release" && release.carries?.length !== 0) {
it("WK78: Merged lists and counts the release carries and keeps the application's release offer when the Mate's list is empty", () => {
  const holder = { kind: "mate", id: "other" };
  const { answer, ...read } = work([
    row("unoffered", { state: "merged" }),
    row("older", { state: "merged", holder, updatedAt: "2026-02-19" }),
    row("newer", { state: "merged", holder, updatedAt: "2026-02-20" }),
  ]);
  const release = { ...answer.release, carries: ["older", "newer"] };
  const offered = { ...read, answer: { ...answer, release }, releaseAction: "release" as const };
  const { stage } = workView(offered).phases;
  expect(stage.count).toBe(2);
  expect(stage.items.map(({ key }) => key)).toEqual(["newer", "older"]);

  const scoped = workView(offered, "this-mate");
  expect(scoped.phases.stage.count).toBe(0);
  expect(scoped.otherCarries).toBe(2);
  const delivery = { release, action: offered.releaseAction, liveTag: "v0.1.0" };
  expect(mergedBar(delivery)?.presses.map(({ action }) => action)).toEqual(["release"]);
  expect(
    mergedBar({ ...delivery, release: { ...release, carries: [], outside: 1 } })?.presses.map(
      ({ action }) => action,
    ),
  ).toEqual(["release"]);
  expect(
    mergedBar({
      ...delivery,
      action: undefined,
      release: { ...release, gate: "closed", candidate: null, carries: [], reason: "nothing-new" },
    }),
  ).toBeNull();
});

// witness: apps/web/src/components/zerops/review/ZeropsReview.logic.ts | work: row, → work: undefined,
it("WK80: The release detail carries the same row evidence as Merged", () => {
  const read = work([
    row("older", { state: "merged", updatedAt: "2026-02-19" }),
    row("newer", { state: "merged", updatedAt: "2026-02-20" }),
    row("left-out", { state: "merged", updatedAt: "2026-02-21" }),
  ]);
  read.answer.release.carries = ["older", "newer"];

  const carried = releaseOfferRows(read);
  expect(carried?.map(({ key }) => key)).toEqual(["newer", "older"]);
  expect(carried?.map(({ work }) => work)).toEqual(workView(read).phases.stage.items);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | const draft = phase(making); → const draft = phase(active.checked.filter(belongs));
it("WK2: Work counts the newer Draft once in Working on for each reader and leaves ended work out of the tabs", () => {
  const read = work([
    row("newer", { mine: true }),
    row("checked", { state: "checked" }),
    row("ended", { state: "ended" }),
  ]);
  const { phases } = workView(read);
  expect(phases.draft.items.map(({ key }) => key)).toEqual(["newer"]);
  expect(phases.preview.items.map(({ key }) => key)).toEqual(["checked"]);
  expect(
    Object.values(phases)
      .flatMap(({ items }) => items)
      .map(({ key }) => key),
  ).not.toContain("ended");
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | if (row.ask !== null) return "waits"; → if (row.ask !== null && row.mine) return "waits";
it("WK75: Every reader ask comes first, busy works have their own head, and mine does not change it", () => {
  const holder = { kind: "mate", id: "a" };
  const rows = [
    row("elsewhere", { state: "checked", mine: true }),
    row("older", { holder, updatedAt: "2026-02-17" }),
    row("newer", { holder, mine: true, updatedAt: "2026-02-20" }),
    row("merging", { holder, busy: ["merging"] }),
    row("checking", { holder, busy: ["preview"] }),
    row("own-failure", { ask, failed: ["preview"], mine: true }),
    row("answer", { ask, busy: ["preview"] }),
  ];
  const queue = [
    row("first", { state: "notStarted" }),
    row("second", { state: "notStarted", updatedAt: "2026-02-20" }),
  ];
  expect(workGroups(rows, queue).map(({ key, rows }) => [key, rows.map(({ key }) => key)])).toEqual(
    [
      ["waits", ["own-failure", "answer"]],
      ["checking", ["checking"]],
      ["merging", ["merging"]],
      ["making", ["newer", "older"]],
      ["others", ["elsewhere"]],
      ["queued", ["first", "second"]],
    ],
  );
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | rows.find((row) => row.failed.length > 0) ?? rows.find((row) => row.busy.length > 0) → rows.find((row) => row.busy.length > 0)
it("WK6: A reported build or failure marks the phase containing its work", () => {
  const read = work([
    row("build", { state: "checked", busy: ["preview"] }),
    row("failure", { state: "merged", failed: ["stage"] }),
  ]);
  const { draft, preview, stage, production } = workView(read).phases;
  expect(draft.activity).toBeUndefined();
  expect(preview.activity).toMatchObject({ tone: "busy", words: "Checking" });
  expect(stage.activity).toMatchObject({ tone: "failed" });
  expect(production.activity).toBeUndefined();
});

// witness: apps/web/src/components/zerops/work/phaseLook.ts | foldWord: !active, → foldWord: false,
it("WK83: One mark per phase takes its highest standing and a closed narrow tab can fold just its word", () => {
  const read = work(
    [
      row("waiting", { ask }),
      row("checking", { state: "checked", busy: ["preview"], ask }),
      row("broken", { state: "merged", failed: ["stage"] }),
      row("on-production", { state: "live" }),
    ],
    "v2",
  );
  const { phases } = workView(read);
  expect(workPhaseHead("draft", phases.draft, false, true)).toEqual({
    mark: "holds",
    count: 1,
    waits: 1,
    foldWord: false,
  });
  expect(workPhaseHead("preview", phases.preview, false, false)).toEqual({
    mark: "busy",
    count: 1,
    waits: 1,
    foldWord: true,
  });
  expect(workPhaseHead("stage", phases.stage, false, false)).toMatchObject({
    mark: "failed",
    count: 1,
    waits: 0,
  });
  expect(workPhaseHead("production", phases.production, false, false)).toMatchObject({
    mark: "holds",
    count: null,
    waits: 0,
  });
  const empty = workView(EMPTY_APP_WORK).phases.preview;
  expect(workPhaseHead("preview", empty, false, false).mark).toBe("empty");
  expect(workPhaseHead("preview", empty, true, false).mark).toBeNull();
});

const queue = [row("queued", { state: "notStarted" })];
const groups = (count: number) =>
  workGroups(
    [
      row("asking", { ask, holder: { kind: "mate", id: "sol" }, holderName: "Sol" }),
      row("mine", { mine: true, holder: { kind: "mate", id: "a" } }),
      row("sam", { holder: { kind: "person", id: "sam" }, holderName: "Sam" }),
      ...Array.from({ length: count - 4 }, (_, i) =>
        row(`sol-${i}`, { holder: { kind: "mate", id: "sol" }, holderName: "Sol" }),
      ),
    ],
    queue,
  );

// witness: apps/web/src/components/zerops/work/work.logic.ts | > FLAT_WORK_LIMIT → >= FLAT_WORK_LIMIT
it("WK41: Twelve works stay flat and the thirteenth groups the list by holder", () => {
  expect(groups(12).find(({ key }) => key === "making")?.holders).toBeUndefined();
  expect(groups(13).find(({ key }) => key === "making")?.holders).toMatchObject([
    { key: "yours", fold: "open" },
    { key: "person:sam", fold: "closed" },
    { key: "mate:sol", fold: "closed" },
  ]);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | grouped && key !== "waits" → grouped
it("WK42: A hundred works keep waits open and each holder and the queue separate", () => {
  const displayed = groups(100).flatMap((group) => group.holders ?? [group]);
  expect(displayed.map(({ key, fold, rows }) => [key, fold, rows.length])).toEqual([
    ["waits", undefined, 1],
    ["yours", "open", 1],
    ["person:sam", "closed", 1],
    ["mate:sol", "closed", 96],
    ["queued", "closed", 1],
  ]);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | phase.count !== 1 → phase.count < 1
it("WK48: A single active Work opens directly from its tab and a list of several opens the list", () => {
  const first = row("first", { change: { repo: "web", number: 2 } });
  expect(workForTabPress("preview", { count: 1, items: [first], waits: 0 })).toEqual({
    repository: "web",
    number: 2,
  });
  expect(
    workForTabPress("preview", { count: 2, items: [first, row("second")], waits: 0 }),
  ).toBeUndefined();
  expect(workForTabPress("stage", { count: 1, items: [first], waits: 0 })).toBeUndefined();
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | ...(grouped ? { fold: "closed" } : {}), → ...{},
it("WK61: A queue larger than twelve is folded with its full count", () => {
  const queued = Array.from({ length: 13 }, (_, index) =>
    row(`queue-${index}`, { state: "notStarted" }),
  );
  expect(workGroups([], queued)).toEqual([
    { key: "queued", label: "Not started", fold: "closed", rows: queued },
  ]);
});

const { repo, number, mateProjectId } = runVersionLiterals.change;
const viewed = { repo, number, mateProjectId };
const checked = { draft: false, version: acceptedVersion };
const runFacts = { supported: true, accepted: true, builtTree: acceptedVersion.builtTree };
const address = (
  key: string,
  kind: "draft" | "preview",
  served: AppAddress["change"],
): AppAddress => ({
  key,
  host: `${key}.example`,
  url: `https://${key}.example`,
  place: kind,
  kind,
  ...(served === undefined ? {} : { change: served }),
  mate: { projectId: mateProjectId, name: "Sprig" },
  answers: "serves",
  tab: key,
  line: [],
  versionKey: undefined,
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | draft ?? previews[0] ?? → draft ??
it("WK7: The work picture opens the copy serving the displayed work before offering a start", () => {
  const older = address("older-preview", "preview", {
    ...viewed,
    preview: { kind: "version", number: acceptedVersion.number - 1 },
  });
  const draft = address("draft", "draft", viewed);
  const preview = address("matching-preview", "preview", {
    ...viewed,
    preview: { kind: "version", number: acceptedVersion.number },
  });
  const otherMate = { ...preview, mate: { projectId: "lark", name: "Lark" } };
  const sleeping = { ...preview, answers: "stopped" } as const;
  expect(workOpenOffer([preview, draft], viewed, { draft: true })).toEqual({
    kind: "open",
    address: draft,
  });
  for (const { id: viewerId } of readers) {
    const start = runVersionOffer({ ...runFacts, viewerId });
    const unsupported = runVersionOffer({ ...runFacts, viewerId, supported: false });
    expect(
      workOpenOffer([older, otherMate, sleeping, draft, preview], viewed, checked, start),
      viewerId,
    ).toEqual({ kind: "open", address: preview });
    expect(workOpenOffer([older, otherMate, sleeping], viewed, checked, start), viewerId).toEqual({
      kind: "start-and-open",
    });
    expect(
      workOpenOffer([older, otherMate, sleeping], viewed, checked, unsupported),
      viewerId,
    ).toEqual({
      kind: "none",
    });
  }
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | run?.kind === "start" ? { kind: "start-and-open" } → run != null ? { kind: "start-and-open" }
it("WK8: A version that is already starting offers no second start", () => {
  const viewerId = "lee";
  const starting = runVersionOffer({ ...runFacts, viewerId, run: runVersionLiterals.starting });
  const running = runVersionOffer({ ...runFacts, viewerId, run: runVersionLiterals.running });
  expect(workOpenOffer([], viewed, checked, starting)).toEqual({ kind: "none" });
  expect(workOpenOffer([], viewed, checked, running)).toMatchObject({
    kind: "open",
    address: { url: runVersionLiterals.running.parts[0]?.address },
  });
});
