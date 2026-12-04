import { expect, it } from "vite-plus/test";
import { changeWorkKey, EMPTY_APP_WORK, type AppWorkRow } from "@t3tools/client-runtime/data";
import { runVersionOffer, type AppAddress } from "@t3tools/client-runtime/zerops";
import {
  overviewStandingLiterals,
  runVersionLiterals,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { releaseOfferRows } from "../review/ZeropsReview.logic";
import {
  nextWaitingWork,
  workGroups,
  workOpenOffer,
  workReleaseRows,
  workStatusGroups,
  workStatusLiveReceipt,
  workStatusReceipt,
  workStatusWindow,
  workView,
  type WorkRow,
} from "./work.logic";

const { acceptedVersion } = runVersionLiterals.change;
const readers = [{ id: "dana" }, { id: "sam" }, { id: "lee" }];
const ask = { kind: "accept", since: "2026-02-19T10:00:00Z" } as const;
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
const work = (rows: ReadonlyArray<AppWorkRow>) => {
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
        gate: "open" as const,
        reason: null,
        tag: "v1.0.0",
        inFlight: null,
        outside: 0,
      },
      live,
    },
  };
};

// witness: apps/web/src/components/zerops/work/work.logic.ts | row.mate === mateProjectId → row.holder?.id === mateProjectId
it("WK74: A Mate's status rows and queue follow HQ's Mate assignment", () => {
  const mine = { mate: "a", mine: true } as const;
  const holder = { kind: "mate", id: "a" };
  const change = { repo: "web", number: 12 };
  const read = work([
    row("a-asks", { ...mine, change, task: "a-source", ask, holder }),
    row("a-crew", { ...mine, holder: { kind: "person", id: "reader" } }),
    row("b-asks", { mate: "b", ask, mine: true, holder }),
    row("a-busy", { ...mine, change, state: "checked", busy: ["preview"] }),
    row("board-check", { mate: null, mine: true, state: "checked", ask, holder }),
    row("a-other", { mate: "a", state: "checked", holderIsMine: false }),
    row("a-stranded", { ...mine, task: "stranded" }),
    row("a-queue", { ...mine, task: "queue-here", state: "notStarted" }),
    row("a-other-queue", { ...mine, task: "queue-elsewhere", state: "notStarted" }),
    row("b-queue", { mate: "b", mine: true, state: "notStarted" }),
    row("board-queue", { mate: null, mine: true, state: "notStarted" }),
    row("a-release-failed", { ...mine, state: "merged", failed: ["release"] }),
    row("a-live", { ...mine, state: "live", liveTag: "v1.0.0" }),
  ]);
  const view = workView(read, "a", {
    taskFacts: (task) => ({
      queuedHere: task === "queue-here",
      position: 2,
      stranded: task === "stranded",
    }),
  });
  expect(view.rows.map(({ key, step }) => [key, step.cell])).toEqual([
    ["a-asks", "D3"],
    ["a-stranded", "T3"],
    ["a-busy", "C1"],
    ["a-crew", "T4"],
    ["a-queue", "T1"],
  ]);
  expect(view.waiting).toEqual(new Set(["a-asks", "a-stranded"]));
  expect(nextWaitingWork(view, { taskId: "a-source" })).toEqual({
    position: 1,
    total: 2,
    work: { taskId: "stranded" },
  });
});

// witness: apps/web/src/components/zerops/review/ZeropsReview.logic.ts | work: row, → work: undefined,
it("WK80: The release detail shows the work evidence for the carried keys", () => {
  const mine = { mate: "a", mine: true, state: "merged" } as const;
  const read = work([
    row("older", { ...mine, updatedAt: "2026-02-19", change: { repo: "web", number: 12 } }),
    row("newer", { ...mine, updatedAt: "2026-02-20", change: { repo: "web", number: 13 } }),
    row("left-out", { ...mine, updatedAt: "2026-02-21", change: { repo: "web", number: 14 } }),
    row("other-mate", { ...mine, mate: "b", change: { repo: "web", number: 15 } }),
    row("other-owner", { ...mine, mine: false, change: { repo: "web", number: 16 } }),
  ]);
  read.answer.release.carries = ["older", "newer", "other-mate", "other-owner"];

  const carried = releaseOfferRows(read);
  expect(carried?.map(({ key }) => key)).toEqual(["newer", "older", "other-mate", "other-owner"]);
  expect(carried?.map(({ work }) => work)).toEqual(workReleaseRows(read));
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | count: (existing?.count ?? 0) + 1, → count: 1,
it("WK121: The composer folds the Mate's carried work into one row for its release candidate", () => {
  const mine = { mate: "a", mine: true, state: "merged" } as const;
  const stands = { stage: true, release: "carried", reason: null, liveIn: null } as const;
  const checking = [1, 2, 3, 4].map((number) =>
    row(`c:web:${number}`, {
      mate: "a",
      mine: true,
      state: "checked",
      change: { repo: "web", number },
      busy: ["preview"],
    }),
  );
  const read = work([
    ...checking,
    row("older", { ...mine, stands }),
    row("newer", { ...mine, stands }),
    row("left-out", {
      ...mine,
      stands: { ...stands, release: "not-carried", reason: "outside-candidate" },
    }),
    row("other-mate", { ...mine, mate: "b", stands }),
  ]);
  read.answer.release.carries = ["older", "newer", "other-mate"];
  const view = workView({ ...read, releaseAction: "release" }, "a");
  expect(view.rows.filter(({ kind }) => kind === "release")).toMatchObject([
    { key: "fold:candidate", destination: "release", count: 2 },
  ]);
  const visible = workStatusWindow(view, false);
  expect(visible.rows.map(({ kind }) => kind)).toEqual(["work", "work", "work", "release"]);
  expect(visible.more).toBe(1);
  expect(view.receipts.has("left-out")).toBe(true);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | const row = receipt.kind === "changed" ? view.receipts.get(receipt.key) : undefined; → const row = receipt.kind === "changed" ? view.receipts.values().next().value : undefined;
it("WK122: A confirmed press gets a receipt when that work leaves the composer", () => {
  const own = { mate: "a", mine: true } as const;
  const read = work([
    row("a-checked", { ...own, state: "checked", ask: { ...ask, kind: "merge" } }),
    row("a-merged", { ...own, state: "merged" }),
  ]);
  const view = workView(read, "a");
  expect(
    workStatusReceipt(view, { kind: "changed", title: "#2", key: "a-checked" }),
  ).toBeUndefined();
  expect(workStatusReceipt(view, { kind: "changed", title: "#3", key: "a-merged" })).toMatchObject({
    row: { key: "a-merged", step: { cell: "M15" } },
  });
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | row.state === "live" && row.liveTag === live.tag → row.state === "live"
it("WK123: The release receipt counts only this Mate's works in the live tag since the last message", () => {
  const own = { mate: "a", mine: true, state: "live" } as const;
  const read = work([
    row("latest", { ...own, liveTag: "v1.0.0" }),
    row("older", { ...own, liveTag: "v0.5.0" }),
    row("other-mate", { ...own, mate: "b", liveTag: "v1.0.0" }),
  ]);
  const at = "2026-02-19T10:01:00Z";
  const app = { ...read, answer: { ...read.answer, live: { tag: "v1.0.0", at } } };
  const view = workView(app, "a");
  expect(workStatusLiveReceipt(app, view, "2026-02-19T10:00:00Z")).toEqual({
    tag: "v1.0.0",
    count: 1,
    at,
  });
  expect(workStatusLiveReceipt(app, view, at)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | if (step.waits) return "waits"; → if (step.waits && step.tone !== "failed") return "waits";
it("WK124: A failed work that waits for the reader stays in that group in the composer and list", () => {
  const failed = row("check", {
    mate: "a",
    mine: true,
    state: "checked",
    change: { repo: "web", number: 2 },
    failed: ["preview"],
    ask: { ...ask, kind: "fix" },
  });
  const alsoFailed = row("other-check", { ...failed, key: "other-check" });
  const view = workView(work([failed, alsoFailed]), "a");
  const groups = workStatusGroups(view.rows);
  expect(view.waiting).toEqual(new Set(["check", "other-check"]));
  expect(groups).toMatchObject([
    { kind: "group", action: undefined, rows: [{ key: "check" }, { key: "other-check" }] },
  ]);
  expect(workGroups([failed, alsoFailed])[0]).toMatchObject({ key: "waits" });
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | detail: details.get(row.key), → detail: undefined,
it("WK125: A composer row reflects the next press from the current Work and pinned change reads", () => {
  const detail = { ...overviewStandingLiterals.author[1]!, ...standingLiterals.conflictAuthor };
  const change = { repo: detail.repo, number: detail.number };
  const entry = row(changeWorkKey(change.repo, change.number), {
    mate: "a",
    mine: true,
    state: "checked",
    change,
    ask: { ...ask, kind: "ask-mate" },
  });
  const view = workView(work([entry]), "a", {
    changes: [detail],
    reader: { mateName: "Wren", userId: "dana", person: () => undefined },
  });
  expect(view.rows).toMatchObject([
    { key: entry.key, step: { cell: "C8", waits: true, primary: { id: "ask-mate" } } },
  ]);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | if (step.waits) return "waits"; → if (step.waits) return row.mine ? "waits" : "others";
it("WK75: Every reader ask comes first, busy works have their own head, and mine does not change it", () => {
  const holder = { kind: "mate", id: "a" };
  const rows = [
    row("elsewhere", { state: "checked", mine: true }),
    row("older", { holder, updatedAt: "2026-02-17" }),
    row("newer", { holder, mine: true, updatedAt: "2026-02-20" }),
    row("checking", { holder, change: { repo: "web", number: 9 }, busy: ["preview"] }),
    row("own-failure", { ask, failed: ["preview"], mine: true }),
    row("answer", { ask: { ...ask, kind: "answer" }, task: "t-1" }),
  ];
  const queue = [
    row("first", { state: "notStarted" }),
    row("second", { state: "notStarted", updatedAt: "2026-02-20" }),
  ];
  expect(workGroups(rows, queue).map(({ key, rows }) => [key, rows.map(({ key }) => key)])).toEqual(
    [
      ["waits", ["own-failure", "answer"]],
      ["checking", ["checking"]],
      ["making", ["newer", "older"]],
      ["others", ["elsewhere"]],
      ["queued", ["first", "second"]],
    ],
  );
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
