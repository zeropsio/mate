import { expect, it } from "vite-plus/test";
import { EMPTY_APP_WORK, type AppWorkRow } from "@t3tools/client-runtime/data";
import { runVersionOffer, type AppAddress } from "@t3tools/client-runtime/zerops";
import { runVersionLiterals } from "@t3tools/client-runtime/zerops/standingLiterals";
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
  waits: patch.ask != null,
});
const work = (rows: ReadonlyArray<AppWorkRow>) => {
  const keys = (state: string) =>
    rows.filter((entry) => entry.state === state).map((entry) => entry.key);
  return {
    ...EMPTY_APP_WORK,
    rows: new Map(rows.map((entry) => [entry.key, entry])),
    answer: {
      phases: {
        making: keys("making"),
        checked: keys("checked"),
        merged: keys("merged"),
        live: keys("live"),
      },
      notStarted: keys("notStarted"),
      release: {
        candidate: "candidate",
        carries: ["carried"],
        gate: "open",
        reason: null,
        tag: "v1.0.0",
        inFlight: null,
        outside: 0,
      },
      live: null,
    },
  };
};

// witness: apps/web/src/components/zerops/work/work.logic.ts | phase(show(work.answer?.phases.merged)) → phase(show(work.answer?.release.carries))
it("WK1: Mine filters the reader’s active rows while Merged counts all of HQ’s merged work", () => {
  const read = work([
    row("mine", { mine: true }),
    row("colleague"),
    row("carried", { state: "merged" }),
    row("pending", { state: "merged" }),
  ]);
  expect(workView(read, false).phases.draft.count).toBe(2);
  expect(workView(read, true).phases.draft.count).toBe(1);
  expect(workView(read, true).phases.stage.count).toBe(2);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | phase(show(work.answer?.phases.making, filtered), true) → phase(show(work.answer?.phases.checked, filtered), true)
it("WK2: Work counts the newer Draft once in Working on for each reader and leaves ended work out of the tabs", () => {
  const read = work([
    row("newer", { mine: true }),
    row("checked", { state: "checked" }),
    row("ended", { state: "ended" }),
  ]);
  const { phases } = workView(read, false);
  expect(phases.draft.items.map(({ key }) => key)).toEqual(["newer"]);
  expect(phases.preview.items.map(({ key }) => key)).toEqual(["checked"]);
  expect(
    Object.values(phases)
      .flatMap(({ items }) => items)
      .map(({ key }) => key),
  ).not.toContain("ended");
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | const filtered = mine && hasOthers; → const filtered = false;
it("WK3: A reader's Mine list keeps a colleague's work that needs the reader's answer", () => {
  const read = work([row("asking", { ask, mine: true }), row("colleague")]);
  expect(workView(read, true).phases.draft.items.map(({ key, waits }) => [key, waits])).toEqual([
    ["asking", true],
  ]);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "") → (a.updatedAt ?? "").localeCompare(b.updatedAt ?? "")
it("WK4: Working on sorts waits, the reader's and others' work newest first within each group", () => {
  const read = work([
    row("old", { updatedAt: "2026-02-17" }),
    row("mine", { updatedAt: "2026-02-18", mine: true }),
    row("new", { updatedAt: "2026-02-20" }),
    row("waiting", { ask, updatedAt: "2026-02-16" }),
  ]);
  expect(workView(read, false).phases.draft.items.map(({ key }) => key)).toEqual([
    "waiting",
    "mine",
    "new",
    "old",
  ]);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | const hasOthers = [...work.rows.values()].some((row) => row.mine === false); → const hasOthers = false;
it("WK5: A colleague's queued task offers Mine without counting as work in progress", () => {
  const read = work([row("mine", { mine: true }), row("queue", { state: "notStarted" })]);
  expect(workView(read, false)).toMatchObject({
    hasOthers: true,
    phases: { draft: { count: 1 } },
    notStarted: [{ key: "queue" }],
  });
  expect(workView(read, true).notStarted).toEqual([]);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | failed = rows.find((row) => row.failed.length > 0) → failed = undefined
it("WK6: A reported build or failure marks the phase containing its work", () => {
  const read = work([
    row("build", { state: "checked", busy: ["preview"] }),
    row("failure", { state: "merged", failed: ["stage"] }),
  ]);
  const { draft, preview, stage, production } = workView(read, false).phases;
  expect(draft.runs).toBeUndefined();
  expect(preview.runs).toBeDefined();
  expect(stage.failed).toBeDefined();
  expect(production.failed).toBeUndefined();
});

const queue = [row("queued", { state: "notStarted" })];
const groups = (count: number) =>
  workGroups(
    [
      row("asking", { ask, holder: { kind: "mate", id: "sol" }, holderName: "Sol" }),
      row("mine", { mine: true }),
      row("sam", { holder: { kind: "person", id: "sam" }, holderName: "Sam" }),
      ...Array.from({ length: count - 3 }, (_, i) =>
        row(`sol-${i}`, { holder: { kind: "mate", id: "sol" }, holderName: "Sol" }),
      ),
    ],
    queue,
    "Other work",
  );

// witness: apps/web/src/components/zerops/work/work.logic.ts | const grouped = size > FLAT_WORK_LIMIT; → const grouped = size >= FLAT_WORK_LIMIT;
it("WK41: Twelve active works stay flat and the thirteenth groups the list by holder", () => {
  expect(groups(12).find(({ key }) => key === "remaining")?.holders).toBeUndefined();
  expect(groups(13).find(({ key }) => key === "remaining")?.holders).toMatchObject([
    { key: "yours" },
    { key: "person:sam" },
    { key: "mate:sol", fold: "closed" },
  ]);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | return [...groups, ...people.values(), ...mates.values()]; → return [...mates.values(), ...people.values(), ...groups];
it("WK42: A hundred works put waits and yours first and keep each holder and the queue separate", () => {
  const displayed = groups(100).flatMap((group) => group.holders ?? [group]);
  expect(displayed.map(({ key, fold, rows }) => [key, fold, rows.length])).toEqual([
    ["waits", "open", 1],
    ["yours", "open", 1],
    ["person:sam", "closed", 1],
    ["mate:sol", "closed", 97],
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

// witness: apps/web/src/components/zerops/work/work.logic.ts | { hideCount: true } → {}
it("WK60: Below twelve active works, Not started shows its queued rows without a count", () => {
  expect(groups(11).at(-1)).toMatchObject({ key: "queued", hideCount: true, rows: queue });
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | size >= FLAT_WORK_LIMIT ? → size > FLAT_WORK_LIMIT ?
it("WK61: At twelve active works, Not started folds with a count of its queued rows", () => {
  expect(groups(12).at(-1)).toMatchObject({ key: "queued", fold: "closed", rows: queue });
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
