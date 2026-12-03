import {
  flowChange,
  homeOf,
  runVersionOffer,
  works,
  workState,
  type AppAddress,
} from "@t3tools/client-runtime/zerops";
import {
  overviewStandingLiterals,
  readyDraftReader,
  runVersionLiterals,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { expect, it } from "vite-plus/test";

import { WORK_TAB_OF_HOME } from "~/zerops/workPhase";
import { overviewSections } from "../projectAutomation/boardChanges.logic";
import { boardItems, boardOf } from "../projectAutomation/taskBoard.logic";
import { releaseOfferRows } from "../review/ZeropsReview.logic";
import {
  workGroups,
  workOpenOffer,
  workPhases,
  workingChatsWithoutRows,
  type RunningWorkChat,
  type WorkPhaseTrack,
} from "./work.logic";

const NOW = Date.parse("2026-02-20T12:00:00Z");
const MERGED_AT = "2026-01-20T12:00:00Z";
const { acceptedVersion, ...changeFields } = runVersionLiterals.change;
const change = (number: number, patch: Partial<HqChange>): HqChange => ({
  ...changeFields,
  number,
  repo: "web",
  mateProjectId: "wren",
  authorUserId: "dana",
  ...patch,
});

const boardSource = (putBy: string) => ({ kind: "board", title: "From the Board", putBy }) as const;
const task = (
  id: string,
  state: HqAppTask["state"],
  patch: Partial<HqAppTask> = {},
): HqAppTask => ({
  id,
  state,
  title: id,
  label: "",
  url: null,
  mate: null,
  requestedBy: null,
  createdAt: "2026-01-19T12:00:00Z",
  startedAt: null,
  endedAt: null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: null,
  pullRequest: null,
  link: null,
  ...patch,
});

function readBoard(
  userId: string,
  tasks: ReadonlyArray<HqAppTask>,
  changes: ReadonlyArray<HqChange> = [],
  asksYou: ReadonlyArray<string> = [],
) {
  const mateOf = (projectId: string) => {
    const mate = overviewStandingLiterals.mates.find(
      (candidate) => candidate.projectId === projectId,
    );
    return mate === undefined ? undefined : { name: mate.name, mine: mate.owner === userId };
  };
  const board = boardOf(tasks, NOW, {
    appId: "postcards",
    viewerId: userId,
    waits: {
      asksYou: asksYou.map((taskId) => ({
        appId: "postcards",
        appName: "Postcards",
        taskId,
        title: taskId,
        at: "2026-02-19T10:00:00Z",
      })),
      heldBroken: [],
    },
    waitsOnViewer: (projectId) => mateOf(projectId)?.mine === true,
    released: (row) => (row.id.startsWith("live-") ? "live" : "waiting"),
  });
  const read = { state: "known", board } as const;
  const sections = overviewSections({
    changes: changes.map((row) => flowChange(row, "https://hq.example")),
    mateOf,
    reader: { userId, person: () => undefined, clock: (at) => at },
  });
  return { read, sections, viewer: { mateOf } };
}

const keys = (rows: ReadonlyArray<{ readonly key: string }>) => rows.map(({ key }) => key);

const readers = [
  {
    id: "dana",
    draft: standingLiterals.ready,
    checked: standingLiterals.mergeableAuthorWaitsForSoleMerger,
    mine: [1, 1, 1, 1],
    waits: [1, 0, 0, 0],
  },
  {
    id: "sam",
    draft: readyDraftReader,
    checked: standingLiterals.mergeableMergerAsked,
    mine: [0, 1, 1, 0],
    waits: [0, 1, 0, 0],
  },
  {
    id: "lee",
    draft: readyDraftReader,
    checked: standingLiterals.mergeableReader,
    mine: [0, 0, 1, 0],
    waits: [0, 0, 0, 0],
  },
];

// witness: apps/web/src/components/zerops/work/work.logic.ts | count: items.length, → count: id === "production" ? 0 : items.length,
it("WK1: Work counts the rows each reader sees and counts the whole HQ offer in Merged", () => {
  for (const role of readers) {
    for (const size of [0, 1, 3, 12, 100]) {
      const numbers = Array.from({ length: size }, (_, index) => index + 1);
      const tasks = numbers.flatMap((number) =>
        ["stage", "live"].map((phase) =>
          task(`${phase}-${number}`, "merged", { endedAt: MERGED_AT, source: boardSource("dana") }),
        ),
      );
      const changes = numbers.flatMap((number) => [
        change(number, role.draft),
        change(number + 100, { ...role.checked, acceptedVersion }),
      ]);
      const { read, sections, viewer } = readBoard(role.id, tasks, changes);
      const items = boardItems(read, sections, NOW);
      const offered = numbers.map((number) => ({
        repo: "web",
        number: number + 200,
        title: "Work",
      }));
      const release = releaseOfferRows({
        carried: { state: "known", changes: offered },
        known: changes,
      });
      const everyone = Object.values(workPhases(items, undefined, viewer, false, release).phases);
      const mineOnly = workPhases(items, undefined, viewer, true, release);
      const mine = Object.values(mineOnly.phases);
      const scenario = `${role.id}, ${size} works per phase`;
      expect(
        everyone.map(({ count }) => count),
        scenario,
      ).toEqual([size, size, size, size]);
      expect(
        everyone.map(({ items }) => items.length),
        scenario,
      ).toEqual([size, size, size, size]);
      expect(
        everyone.map(({ waits }) => waits),
        scenario,
      ).toEqual(role.waits.map((n) => n * size));
      expect(
        mine.map(({ waits }) => waits),
        scenario,
      ).toEqual(everyone.map(({ waits }) => waits));
      expect(
        mine.map(({ items }) => items.length),
        scenario,
      ).toEqual(role.mine.map((n) => n * size));
      expect(
        mine.map(({ count }) => count),
        scenario,
      ).toEqual(role.mine.map((n) => n * size));
      expect(keys(mineOnly.phases.stage.items), scenario).toEqual(
        offered.map(({ repo, number }) => `${repo}#${number}`),
      );
    }
  }
});

// witness: apps/web/src/zerops/workPhase.ts | merged: "stage", → merged: "draft",
it("WK48: Review opens a merged change in its listed phase before HQ supplies its review standing", () => {
  const merged = change(8, {
    state: "merged",
    mergedAt: MERGED_AT,
    standing: { draft: null, change: null },
    may: [],
    asks: false,
  });
  const { read, viewer } = readBoard("dana", []);
  const pull = flowChange(merged, "https://hq.example");
  for (const [release, tab] of [
    ["waiting", "stage"],
    ["live", "production"],
  ] as const) {
    const sections = overviewSections({
      changes: [pull],
      reader: { userId: "dana", person: () => undefined, clock: (at) => at },
      releaseOf: () => release,
    });
    const offer = releaseOfferRows({
      carried: { state: "known", changes: release === "waiting" ? [merged] : [] },
      known: [merged],
    });
    const { phases } = workPhases(boardItems(read, sections, NOW), undefined, viewer, false, offer);
    expect(
      WORK_TAB_OF_HOME[homeOf(workState({ kind: "change", change: merged, task: null }, release))],
    ).toBe(tab);
    expect(keys(phases[tab].items)).toEqual(["web#8"]);
  }
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | const state = item.kind === "task" ? item.row.lane : item.change.status.phase; → const state = item.kind === "task" ? item.row.lane : item.change.pull.acceptedVersion === undefined ? "making" : "checked";
it("WK2: Work counts the newer Draft once in Working on for each reader and leaves ended work out of the tabs", () => {
  const tasks = [
    task("task-for-8", "waiting", { change: { repo: "web", number: 8 } }),
    task("queued", "queued"),
    task("done", "done"),
    task("live-10", "merged", { endedAt: MERGED_AT }),
  ];
  for (const [reader, newer] of [
    ["dana", standingLiterals.newerWorkAuthorWorking],
    ["sam", standingLiterals.newerWorkMerger],
    ["lee", standingLiterals.newerWorkReader],
  ] as const) {
    const changes = [
      change(8, { ...newer, acceptedVersion }),
      change(9, { ...standingLiterals.mergeableReader, acceptedVersion }),
    ];
    const { read, sections, viewer } = readBoard(reader, tasks, changes);
    const joined = works({
      tasks: Object.values(read.board.lanes).flat(),
      changes: sections.rows.map(({ pull }) => pull),
    });
    const { phases, notStarted } = workPhases(
      boardItems(read, sections, NOW),
      undefined,
      viewer,
      false,
    );
    expect(keys(phases.draft.items), reader).toEqual(["web#8"]);
    expect(phases.draft.items[0], reader).toMatchObject({
      task: { id: "task-for-8" },
      change: { status: { short: "has newer work" } },
    });
    expect(keys(notStarted), reader).toEqual(["queued"]);
    expect(keys(phases.preview.items), reader).toEqual(["web#9"]);
    expect(
      Object.values(phases).reduce((sum, { count }) => sum + count, 0),
      reader,
    ).toBe(joined.length - notStarted.length - 1);
  }
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | [projectId, line.repo, line.change ?? line.branch] → [projectId, line.repo, line.branch]
it("WK+2: A running conversation counts once until its own draft takes its place", () => {
  const { read, sections, viewer } = readBoard(
    "dana",
    [],
    [change(8, { ...standingLiterals.newerWorkAuthorWorking, branch: "opening-hours" })],
  );
  const items = boardItems(read, sections, NOW);
  const chat = {
    projectId: "wren",
    ref: { environmentId: EnvironmentId.make("wren"), threadId: ThreadId.make("hours") },
    title: "Update the opening hours",
    at: "2026-02-20T11:59:00Z",
  } satisfies RunningWorkChat;
  const lines = [
    {
      kind: "lease" as const,
      repo: "web",
      host: "web-1",
      change: 8,
      branch: "old-branch",
      head: "",
      unsaved: 0,
      unpushed: 0,
      at: chat.at,
      holder: { conversationId: chat.ref.threadId },
    },
  ];
  const reports = { wren: { work: { at: chat.at, lines } } };
  const before = workPhases(
    [],
    undefined,
    viewer,
    false,
    [],
    workingChatsWithoutRows([chat], [], reports),
  );
  expect(before.running.map(({ title }) => title)).toEqual([chat.title]);
  expect(before.phases.draft.count).toBe(1);
  const after = workPhases(
    items,
    undefined,
    viewer,
    false,
    [],
    workingChatsWithoutRows([chat], items, reports),
  );
  expect(after.running).toHaveLength(0);
  expect(after.phases.draft.count).toBe(1);
  expect(keys(after.phases.draft.items)).toEqual(["web#8"]);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | taskLife({ row: item.row, proposal: null, holder: null, mood: null }).yours → item.row.holder?.kind === "person"
it("WK3: A reader's Mine list keeps a colleague's work that needs the reader's answer", () => {
  const { read, sections, viewer } = readBoard(
    "sam",
    [
      task("a-question-to-me", "waiting", {
        mate: { projectId: "sol", name: "Sol" },
        source: boardSource("sam"),
        detail: "Which format?",
      }),
      task("a-question-to-dana", "waiting", { source: boardSource("dana") }),
    ],
    [],
    ["a-question-to-me"],
  );
  const lanes = boardItems(read, sections, NOW);
  const mine = workPhases(lanes, undefined, viewer, true).phases.draft;
  expect(mine.items.map(({ key, waits, mine }) => ({ key, waits, mine }))).toEqual([
    { key: "a-question-to-me", waits: true, mine: true },
  ]);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | latestAt(right) - latestAt(left) → latestAt(left) - latestAt(right)
it("WK4: Working on sorts waits, the reader's and others' work newest first within each group", () => {
  const { read, sections, viewer } = readBoard(
    "dana",
    [
      task("wait-task", "waiting", {
        source: boardSource("dana"),
        history: [{ kind: "asked", at: "2026-02-19T10:00:00Z", question: "Which format?" }],
      }),
      task("taken-task", "taken", {
        source: boardSource("sam"),
        taker: { kind: "person", userId: "dana", mateProjectId: "unlisted" },
        takenAt: "2026-02-19T11:00:00Z",
        history: [{ kind: "edited", at: "2026-02-19T08:00:00Z", by: "sam" }],
      }),
      task("my-mates-task", "working", {
        mate: { projectId: "wren", name: "Wren" },
        startedAt: "2026-02-19T07:00:00Z",
      }),
      task("other-task", "working", { startedAt: "2026-02-19T12:00:00Z" }),
    ],
    [
      change(1, { ...standingLiterals.ready, updatedAt: "2026-02-19T09:00:00Z" }),
      change(2, { ...standingLiterals.working, updatedAt: "2026-02-19T10:00:00Z" }),
      change(3, {
        ...standingLiterals.working,
        authorUserId: "sam",
        mateProjectId: "lark",
        updatedAt: "2026-02-19T13:00:00Z",
      }),
    ],
    ["wait-task"],
  );
  const { phases } = workPhases(boardItems(read, sections, NOW), undefined, viewer, false);
  expect(keys(phases.draft.items)).toEqual([
    "wait-task",
    "web#1",
    "taken-task",
    "web#2",
    "my-mates-task",
    "web#3",
    "other-task",
  ]);
});

function groupsForReader(reader: string, count: number, leadingCount = 0) {
  const dana = { kind: "person", userId: "dana", mateProjectId: "wren" } as const;
  const sam = { kind: "person", userId: "sam", mateProjectId: "lark" } as const;
  const sol = { projectId: "sol", name: "Sol" };
  const pim = { projectId: "pim", name: "Sol" };
  const tasks = [
    task("handed-over", "review", { taker: dana, change: { repo: "web", number: 901 } }),
    task("sam-work", "working", { taker: sam }),
    task("wait-dana", "waiting", { taker: dana, source: boardSource("dana") }),
    task("wait-sam", "waiting", { taker: sam, source: boardSource("sam") }),
    task("wait-reader", "waiting", { mate: sol, source: boardSource(reader) }),
    task("pool-sol", "working", { mate: sol, startedAt: "2026-02-18T12:00:00Z" }),
    task("pool-pim", "working", { mate: pim, startedAt: "2026-02-17T12:00:00Z" }),
    ...Array.from({ length: count - 8 }, (_, index) =>
      task(`pool-${index}`, "working", { mate: sol }),
    ),
    task("queue-2", "queued", { position: 2 }),
    task("queue-1", "queued", { position: 1 }),
  ];
  const changes = [
    change(901, {
      ...standingLiterals.working,
      authorUserId: "sam",
      updatedAt: "2026-02-19T13:00:00Z",
    }),
    change(902, {
      ...standingLiterals.working,
      authorUserId: "sam",
      mateProjectId: "lark",
      updatedAt: "2026-02-19T12:00:00Z",
    }),
  ];
  const { read, sections, viewer } = readBoard(reader, tasks, changes, ["wait-reader"]);
  const { phases, notStarted } = workPhases(
    boardItems(read, sections, NOW),
    undefined,
    viewer,
    false,
  );
  const { items } = phases.draft;
  return workGroups(
    items.slice(leadingCount),
    notStarted,
    viewer.mateOf,
    "In the making",
    leadingCount === 0
      ? undefined
      : { key: "leading", label: "Could not accept", rows: items.slice(0, leadingCount) },
  );
}

// witness: apps/web/src/components/zerops/work/work.logic.ts | const grouped = size > FLAT_WORK_LIMIT; → const grouped = size >= FLAT_WORK_LIMIT;
it("WK41: Twelve active works stay flat and the thirteenth groups the list by holder", () => {
  for (const { id } of readers) {
    const flat = groupsForReader(id, 12);
    expect(
      flat.slice(0, -1).map(({ key, fold }) => [key, fold]),
      id,
    ).toEqual([
      ["waits", undefined],
      ["remaining", undefined],
    ]);
    expect(flat[0]!.rows.length + flat[1]!.rows.length, id).toBe(12);

    const grouped = groupsForReader(id, 13);
    const groups = grouped.find(({ key }) => key === "remaining")?.holders;
    expect(groups?.find(({ key }) => key === "mate:sol")?.fold, id).toBe("closed");
    expect(
      grouped.slice(0, -1).flatMap(({ rows }) => rows),
      id,
    ).toHaveLength(13);

    const withLeading = groupsForReader(id, 13, 1);
    const holders = withLeading.find(({ key }) => key === "remaining")?.holders;
    expect(holders?.find(({ key }) => key === "mate:sol")?.fold, id).toBe("closed");
  }
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | holder?.kind === "person") → holder?.kind === "person" && row.kind === "task")
it("WK42: A hundred works put waits and yours first and keep each holder and the queue separate", () => {
  const roles = [
    {
      id: "dana",
      opening: [
        ["waits", "open", 2],
        ["yours", "open", 1],
        ["person:sam", "closed", 3],
      ],
      handover: "yours",
    },
    {
      id: "sam",
      opening: [
        ["waits", "open", 2],
        ["yours", "open", 2],
        ["person:dana", "closed", 2],
      ],
      handover: "person:dana",
    },
    {
      id: "lee",
      opening: [
        ["waits", "open", 1],
        ["person:dana", "closed", 2],
        ["person:sam", "closed", 3],
      ],
      handover: "person:dana",
    },
  ];
  for (const { id, opening, handover } of roles) {
    const groups = groupsForReader(id, 100).flatMap((group) => group.holders ?? [group]);
    expect(
      groups.map(({ key, fold, rows }) => [key, fold, rows.length]),
      id,
    ).toEqual([
      ...opening,
      ["mate:sol", "closed", 93],
      ["mate:pim", "closed", 1],
      ["queued", "closed", 2],
    ]);
    expect(keys(groups.find(({ key }) => key === handover)!.rows), id).toContain("web#901");
    expect(keys(groups.at(-1)!.rows), id).toEqual(["queue-1", "queue-2"]);
  }
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | count: items.length, → count: items.length + (id === "draft" ? notStarted.length : 0),
it("WK5: A colleague's queued task offers Mine without counting as work in progress", () => {
  const tasks = [
    task("third", "queued", { position: 3, source: boardSource("dana") }),
    task("first", "queued", { position: 1, source: boardSource("sam") }),
    task("second", "queued", { position: 2, source: boardSource("dana") }),
    task("ended", "done", { source: boardSource("sam") }),
  ];
  const readAsDana = (show: ReadonlyArray<HqAppTask>, mine: boolean) => {
    const { read, sections, viewer } = readBoard("dana", show);
    return workPhases(boardItems(read, sections, NOW), undefined, viewer, mine);
  };
  const everyone = readAsDana(tasks, false);
  const mine = readAsDana(tasks, true);
  expect(everyone.hasOthers).toBe(true);
  expect(keys(everyone.notStarted)).toEqual(["first", "second", "third"]);
  expect(keys(mine.notStarted)).toEqual(["second", "third"]);
  expect(mine.phases.draft.count).toBe(0);
  expect(
    readAsDana(
      tasks.filter(({ id }) => id !== "first"),
      true,
    ).hasOthers,
  ).toBe(false);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | size >= FLAT_WORK_LIMIT ? → size >= FLAT_WORK_LIMIT - 1 ?
it("WK60: Below twelve active works, Not started shows its queued rows without a count", () => {
  const queue = groupsForReader("dana", 11).at(-1)!;
  expect([queue.key, queue.fold, queue.hideCount, keys(queue.rows)]).toEqual([
    "queued",
    undefined,
    true,
    ["queue-1", "queue-2"],
  ]);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | size >= FLAT_WORK_LIMIT ? → size > FLAT_WORK_LIMIT ?
it("WK61: At twelve active works, Not started folds with a count of its queued rows", () => {
  const queue = groupsForReader("dana", 12).at(-1)!;
  expect([queue.key, queue.fold, queue.hideCount, queue.rows.length]).toEqual([
    "queued",
    "closed",
    undefined,
    2,
  ]);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | ({ dot }) => dot === "here" → ({ dot }) => dot === "passed"
it("WK6: Only the phase where the track says a build runs or failed receives its mark", () => {
  const { read, sections, viewer } = readBoard("lee", []);
  const lanes = boardItems(read, sections, NOW);
  const building = {
    face: { kind: "building", word: "Checking" },
    dots: [
      { id: "draft", dot: "passed" },
      { id: "preview", dot: "here" },
    ],
  } as const satisfies WorkPhaseTrack;
  const failed = {
    face: { kind: "failed", word: "Build ran out of memory" },
    dots: [
      { id: "preview", dot: "passed" },
      { id: "stage", dot: "here" },
    ],
  } as const satisfies WorkPhaseTrack;
  const phases = (track: WorkPhaseTrack) =>
    Object.values(workPhases(lanes, track, viewer, false).phases);
  expect(phases(building).map(({ runs, failed }) => [runs, failed])).toEqual([
    [undefined, undefined],
    [building.face.word, undefined],
    [undefined, undefined],
    [undefined, undefined],
  ]);
  expect(phases(failed).map(({ runs, failed }) => [runs, failed])).toEqual([
    [undefined, undefined],
    [undefined, undefined],
    [undefined, failed.face.word],
    [undefined, undefined],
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
