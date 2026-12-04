import {
  appWorkBatchOffer,
  changeWorkKey,
  type AppWorkRow,
  type BoardAsk,
} from "@t3tools/client-runtime/data";
import { flowChange } from "@t3tools/client-runtime/zerops";
import { namedWorkAskKind } from "@t3tools/client-runtime/zerops/standingTable";
import {
  overviewStandingLiterals as literals,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { expect, it } from "vite-plus/test";

import { boardChangeRows, type BoardChangeRow } from "./projectAutomation/boardChanges.logic";
import type { BoardView } from "./projectAutomation/boardView";
import {
  boardLanes,
  boardOf,
  boardWorkRow,
  type BoardItem,
} from "./projectAutomation/taskBoard.logic";
import { boardPreviewChanges, boardStageEvidence } from "../../design/project-board.fixtures";
import { changeBarFixtures } from "../../design/work/bar.states";
import { workBatchOffer } from "./work/workBatch.logic";

function published(changes: ReadonlyArray<HqChange> | undefined, taskId?: string) {
  return new Map<string, AppWorkRow>(
    (changes ?? [])
      .filter(
        ({ heldBy, acceptedVersion }) => heldBy === undefined || acceptedVersion !== undefined,
      )
      .map((change) => {
        const key = changeWorkKey(change.repo, change.number);
        const state =
          change.state === "merged" || change.landedWith != null
            ? "merged"
            : change.state === "closed"
              ? "ended"
              : change.standing.change?.kind === "newer-work"
                ? "making"
                : change.standing.change != null || change.acceptedVersion !== undefined
                  ? "checked"
                  : "making";
        const ask = namedWorkAskKind(change);
        return [
          key,
          {
            key,
            state,
            task: change.number === 24 ? (taskId ?? null) : null,
            change: { repo: change.repo, number: change.number },
            title: change.title,
            ask: ask === undefined ? null : { kind: ask, since: change.updatedAt },
            mine: false,
            holder: null,
            busy: [],
            failed: [],
            stands: null,
          } satisfies AppWorkRow,
        ] as const;
      }),
  );
}

const { mates } = literals;
const read = (changes: ReadonlyArray<HqChange> | undefined, userId = "dana") =>
  boardChangeRows({
    changes: changes?.map((change) => flowChange(change, "https://hq.example")),
    workRows: published(changes, "layout-task"),
    mateOf: (projectId) => {
      const mate = mates.find((mate) => mate.projectId === projectId);
      return mate === undefined ? undefined : { name: mate.name, mine: mate.owner === userId };
    },
    reader: { userId, person: () => undefined, clock: (at) => at },
  });
const numbers = (rows: ReadonlyArray<BoardChangeRow>) => rows.map(({ pull }) => pull.number);
const activeRows = (rows: ReadonlyArray<BoardChangeRow>) =>
  rows.filter(({ lane }) => lane === "making" || lane === "checked");

// witness: apps/web/src/components/zerops/work/workBatch.logic.ts | entries.length < minimum → entries.length < 1
it("MN414: A Board batch press needs two offers pinned to Drafts or Accepted versions", () => {
  const ready = changeBarFixtures["bar-ready"].change;
  const checked = changeBarFixtures["bar-accepted"].change;
  const revision = ready.revision!;
  const version = checked.acceptedVersion!;
  for (const [action, state, first, pin] of [
    [
      "accept",
      "making",
      ready,
      {
        kind: "accept-revision",
        expectedHead: revision.head,
        expectedText: revision.text,
        wish: "change",
      },
    ],
    [
      "merge",
      "checked",
      checked,
      { kind: "merge-reviewed-change", expectedVersion: version.number },
    ],
  ] as const) {
    const changes = [first, { ...first, number: first.number + 1 }];
    const reads = published(changes);
    const rows = changes.map((change) => {
      const row = reads.get(changeWorkKey(change.repo, change.number))!;
      const waiting = { ...row, state, ask: { kind: action, since: change.updatedAt } };
      const batch = appWorkBatchOffer(waiting, change);
      return { ...waiting, ...(batch === undefined ? {} : { batch }) };
    });
    expect(workBatchOffer(action, rows.slice(0, 1))).toBeUndefined();
    const both = workBatchOffer(action, rows);
    expect(both?.label).toBe(action === "accept" ? "Accept all 2…" : "Merge all 2…");
    expect(both?.items.map(({ write }) => write)).toMatchObject(
      changes.map(({ appId, repo, number }) => ({ ...pin, link: { appId, repo, number } })),
    );
  }
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const source = ask.kind === "task" ? byTask.get(ask.taskId) : byChange.get(ask.key); → const source = byChange.get(ask.key);
it("MN401: A task with an open Draft keeps its question and answer field in the Board's waiting box; breaks: its question is replaced by a bare row and its Draft is listed again in a lane", () => {
  const task = {
    ...boardStageEvidence.stageTask,
    id: "layout-task",
    title: "Layout",
    state: "waiting",
    detail: "Should the postcard leave room for a stamp?",
    source: { kind: "board", putBy: "dana", title: "Layout" },
    change: { repo: "web", number: 24 },
    work: { key: changeWorkKey("web", 24), state: "making", stands: null },
    endedAt: null,
  } satisfies HqAppTask;
  const wait = {
    appId: "postcards",
    appName: "Postcards",
    taskId: task.id,
    title: task.title,
    at: "2026-01-20T08:15:00Z",
  };
  const now = Date.parse(wait.at);
  const board = boardOf([task], now, {
    appId: wait.appId,
    viewerId: "dana",
    waits: { asksYou: [wait], heldBroken: [] },
  });
  const { box, lanes } = boardLanes(
    { state: "known", board },
    read(literals.readers.author),
    new Set(),
    {
      nowMs: now,
      asks: [{ ...wait, kind: "task", key: `t:${task.id}` }],
    },
  );
  expect(box.entries).toHaveLength(1);
  expect(box.entries[0]?.item).toMatchObject({
    kind: "task",
    row: { id: task.id, question: task.detail, act: { kind: "answer", wait } },
  });
  expect(lanes.flatMap(({ items }) => items.map(({ key }) => key))).not.toContain("web#24");
});

function stageLines(reported: boolean) {
  const { changes, stageTask } = boardStageEvidence;
  const workRows = published(changes);
  if (reported) {
    for (const [key, row] of workRows) {
      if (row.change?.number === 32) workRows.set(key, { ...row, busy: ["stage"] });
      if (row.change?.number === 33)
        workRows.set(key, {
          ...row,
          stands: { stage: true, reason: null, release: null, liveIn: null },
        });
    }
  }
  const sections = boardChangeRows({
    changes: changes.map((change) => flowChange(change, "https://hq.example")),
    reader: { person: () => undefined, clock: (at) => at },
    workRows,
  });
  const now = Date.parse("2026-01-20T08:15:00Z");
  const board = boardOf([stageTask], now, { workRows });
  const { lanes } = boardLanes({ state: "known", board }, sections, new Set(), {
    nowMs: now,
  });
  const items = lanes.find(({ id }) => id === "merged")?.items ?? [];
  const lines = new Map(
    items.flatMap((item) =>
      item.change === undefined
        ? []
        : [
            [
              item.change.pull.number,
              boardWorkRow(item, workRows.get(item.workKey), {
                mateName: () => undefined,
                nowMs: now,
              }).line,
            ] as const,
          ],
    ),
  );
  return lines;
}

// witness: packages/client-runtime/src/zerops/work/workStep.ts | if (busy.includes("stage")) return cell("M1", { stage }, opts); → if (busy.includes("stage")) return cell("M15", {}, opts);
it("MN320: The Board gives Stage activity only to the merged work HQ marks busy", () => {
  const unread = stageLines(false);
  const read = stageLines(true);
  expect([...unread.keys()]).toEqual([...read.keys()]);
  expect(read.get(31)?.words).toBe("in main");
  expect(unread.get(32)?.activity).toBeUndefined();
  expect(read.get(32)?.activity).toMatchObject({ tone: "busy", words: "in main · going to Stage" });
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts | M15: ({ releaseReason }) => quiet(inMain, → M15: ({ releaseReason }) => quiet("on Stage",
it("MN321: The Board keeps a staged work in main before Production membership is reported", () => {
  const lines = stageLines(true);
  expect(lines.get(33)?.words).toBe("in main");
  expect(lines.get(33)?.activity).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | || draft?.kind === "accepting" || change?.kind === "rebuilding") → || draft?.kind === "accepting")
it("MN323: The Board uses Work's checking activity for Accept and for rebuilds", () => {
  const sections = read(boardPreviewChanges);
  const items = boardLanes(
    { state: "known", board: boardOf([], 0, {}) },
    sections,
    new Set(),
  ).lanes.flatMap(({ items }) => items);
  for (const number of [41, 42]) {
    const item = items.find(({ change }) => change?.pull.number === number);
    const line = boardWorkRow(item, undefined, { mateName: () => undefined }).line;
    expect(line.activity).toMatchObject({
      tone: "busy",
      words: expect.stringMatching(/^checking/),
    });
  }
});

const readers = [
  { id: "dana", changes: literals.readers.author, counts: [2, 1, 1], waiting: [25] },
  { id: "sam", changes: literals.readers.conflictAuthor, counts: [2, 1, 0], waiting: [24] },
  { id: "lee", changes: literals.readers.colleague, counts: [2, 0, 1], waiting: [] },
] as const;

const changeItem = (change: BoardChangeRow): BoardItem => ({
  kind: "change",
  change,
  key: `${change.pull.repository}#${change.pull.number}`,
  workKey: change.work.key,
  task: null,
});

const changeAsk = ({ pull, work }: BoardChangeRow): BoardAsk => ({
  kind: "change",
  appId: "postcards",
  appName: "Postcards",
  key: work.key,
  title: pull.title,
  change: { repo: pull.repository, number: pull.number },
  mateProjectId: pull.mateProjectId,
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | if (Array.isArray(who)) { → if (Array.isArray(who) && who.length > 1) {
it("MN261: An older named Draft identifies who needs to accept it when that person is not the reader", () => {
  const change = literals.colleague[0];
  const { rows } = boardChangeRows({
    changes: [
      flowChange(
        {
          ...change,
          work: { key: changeWorkKey(change.repo, change.number), state: "making", stands: null },
          next: { who: ["sam"], move: "accept" },
        },
        "https://hq.example",
      ),
    ],
    reader: {
      userId: "lee",
      person: (id) => (id === "sam" ? "Sam" : undefined),
      clock: (at) => at,
    },
  });
  const row = boardWorkRow(changeItem(rows[0]!), undefined);
  expect(row.holder).toMatchObject({ kind: "person", id: "sam" });
  expect(row.line.owner).toBe("Sam");
  expect(row.step.waits).toBe(false);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | if (!step.waits) return undefined; → if (step.tone === "busy") return undefined;
it("MN201: Each open change has one Board work row and joins Waits for you only while Work says it waits on the reader", () => {
  const readerBoard = { state: "known", board: boardOf([], 0, {}) } as const;
  const waitingFor = (sections: ReturnType<typeof read>) =>
    boardLanes(readerBoard, sections, new Set(), {
      asks: activeRows(sections.rows).map(changeAsk),
    }).box.entries.flatMap(({ item }) =>
      item?.change === undefined ? [] : [item.change.pull.number],
    );
  for (const { id, changes, waiting } of readers) {
    const sections = read(changes, id);
    expect(waitingFor(sections)).toEqual(waiting);
    expect(numbers(activeRows(sections.rows)).toSorted()).toEqual([24, 25]);
  }
  expect(waitingFor(read(literals.drafts))).toEqual([26, 25]);
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("D10", {}, writesWith()); → return cell("unknown");
it("MN374: The Board distinguishes a newer revision still being made from one ready to try", () => {
  const accepted = literals.author[1];
  for (const [id, evidence, cell, waits] of [
    ["dana", standingLiterals.newerWorkAuthorWorking, "D10", false],
    ["sam", standingLiterals.newerWorkMerger, "D10", false],
    ["lee", standingLiterals.newerWorkReader, "D10", false],
    ["dana", standingLiterals.newerWorkAuthor, "D3", true],
  ] as const) {
    const { rows } = read([{ ...accepted, ...evidence }], id);
    expect(
      rows.map((row) => {
        const { step } = boardWorkRow(changeItem(row), undefined);
        return { lane: row.lane, cell: step.cell, waits: step.waits };
      }),
    ).toEqual([{ lane: "making", cell, waits }]);
  }
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | const verdict = work ?? pull.work; → const verdict = work ?? pull.work ?? { key: "", state: "ended" as const, stands: null };
it("MN202: The Board skips a change with no Work verdict and still shows changes with a projected or named verdict", () => {
  const [projected, named] = literals.readers.author;
  const { work: _work, ...unproved } = {
    ...named,
    number: Math.max(projected.number, named.number) + 1,
  };
  const pulls = [
    projected,
    {
      ...named,
      work: {
        key: changeWorkKey(named.repo, named.number),
        state: "checked" as const,
        stands: null,
      },
    },
    unproved,
  ].map((change) => flowChange(change, "https://hq.example"));
  const workRows = published([projected]);
  const result = boardChangeRows({
    changes: pulls,
    workRows,
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  expect(numbers(result.rows).toSorted((a, b) => a - b)).toEqual(
    [projected.number, named.number].toSorted((a, b) => a - b),
  );
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | !boxed.has(item) && models.get(item.key)?.step.cell !== "M18" → models.get(item.key)?.step.cell !== "M18"
it("MN205: The Board puts questions before change asks in the box and each lane counts its boxed work once", () => {
  const task: HqAppTask = {
    id: "layout-task",
    title: "Layout",
    label: "Board",
    url: null,
    // HQ sets this state for a task whose linked change is open (`with=review`).
    state: "review",
    mate: null,
    requestedBy: null,
    createdAt: "2026-01-15T08:00:00.000Z",
    startedAt: null,
    endedAt: null,
    spentUsd: null,
    workedMs: null,
    detail: null,
    change: { repo: "web", number: 24 },
    work: { key: "c:web:24", state: "checked" as const, stands: null },
    pullRequest: { number: 61, url: "https://github.example/postcards/web/pull/61" },
    link: null,
  };
  const board = boardOf(
    [
      task,
      {
        ...task,
        id: "other-repo",
        change: { repo: "docs", number: 24 },
        work: { key: "c:docs:24", state: "checked" as const, stands: null },
      },
      {
        ...task,
        id: "question",
        work: { key: "t:question", state: "making", stands: null },
        state: "waiting",
        change: null,
        pullRequest: null,
        detail: "Which colour should we use?",
        source: { kind: "board", putBy: "dana", title: "Pick a colour" },
      },
    ],
    0,
    {
      appId: "postcards",
      viewerId: "dana",
      waits: {
        asksYou: [
          {
            appId: "postcards",
            appName: "Postcards",
            taskId: "question",
            title: "Pick a colour",
            at: "2026-01-15T08:01:00Z",
          },
        ],
        heldBroken: [],
      },
    },
  );
  const known = { state: "known", board } as const;
  const reading: BoardView["read"] = {
    state: "reading",
    predicted: {
      box: 1,
      making: 0,
      checked: 0,
      notStarted: 0,
      merged: 0,
      live: 0,
      ended: 0,
    },
  };
  const said = (item: BoardItem) =>
    item.kind === "task"
      ? item.row.id
      : `#${String(item.change.pull.number)}${item.task === null ? "" : ` ${item.task.id}`}`;
  // This HQ answer names the current open and closed work keys and omits the earlier merge list.
  const current = (changes: ReadonlyArray<HqChange>) =>
    changes.filter(({ state }) => state !== "merged");
  const app = { appId: "postcards", appName: "Postcards" };
  const question: BoardAsk = {
    ...app,
    kind: "task",
    key: "t:question",
    taskId: "question",
    title: "Pick a colour",
  };
  const asksFor = (number: number): BoardAsk => ({
    ...app,
    kind: "change",
    key: `c:web:${number}`,
    title: `Change #${number}`,
    change: { repo: "web", number },
    mateProjectId: undefined,
  });
  const cases = [
    {
      tasks: known,
      changes: read(current(literals.readers.author)),
      asks: [question, asksFor(25)],
      box: [["question", "#25"], 0],
      lanes: [
        ["making", 1, []],
        ["checked", 2, ["#24 layout-task", "other-repo"]],
        ["merged", 1, ["#19"]],
        ["ended", 1, ["#20"]],
      ],
    },
    {
      tasks: known,
      changes: read(current(literals.readers.conflictAuthor), "sam"),
      asks: [question, asksFor(24)],
      box: [["question", "#24 layout-task"], 0],
      lanes: [
        ["making", 1, []],
        ["checked", 2, ["#25", "other-repo"]],
        ["merged", 1, ["#19"]],
        ["ended", 1, ["#20"]],
      ],
    },
    {
      tasks: known,
      changes: read(undefined),
      asks: [question],
      box: [["question"], 0],
      lanes: [
        ["making", 1, []],
        ["checked", 2, ["layout-task", "other-repo"]],
      ],
    },
    {
      tasks: reading,
      changes: read(current(literals.readers.author)),
      asks: [question, asksFor(25)],
      box: [["Pick a colour", "#25"], 0],
      lanes: [
        ["checked", 1, ["#24"]],
        ["merged", 1, ["#19"]],
        ["ended", 1, ["#20"]],
      ],
    },
  ];
  for (const { tasks, changes, asks, box, lanes } of cases) {
    const board = boardLanes(tasks, changes, new Set(["ended"]), { asks });
    expect([
      board.box.entries.map(({ ask, item }) => (item === undefined ? ask.title : said(item))),
      board.box.placeholders,
    ]).toEqual(box);
    expect(board.lanes.map((lane) => [lane.id, lane.count, lane.items.map(said)])).toEqual(lanes);
  }
  expect(board.lanes.checked.map((row) => row.id)).toEqual(["layout-task", "other-repo"]);

  const changes = [30, 31].map((number) =>
    flowChange(
      { ...literals.readers.author[0], number, state: "merged", ...standingLiterals.mergedInMate },
      "https://hq.example",
    ),
  );
  const followup = boardChangeRows({
    changes,
    reader: { person: () => undefined, clock: (at) => at },
    workRows: new Map(
      changes.map(({ repository, number, title }) => {
        const key = changeWorkKey(repository, number);
        return [
          key,
          {
            key,
            title,
            state: number === 30 ? "merged" : "live",
            task: task.id,
            change: { repo: repository, number },
            ask: null,
            mine: false,
            holder: null,
            busy: [],
            failed: [],
            stands: null,
          },
        ];
      }),
    ),
  });
  const sharedBrief = boardOf(
    [
      {
        ...task,
        state: "merged",
        work: { key: "c:web:30", state: "merged" as const, stands: null },
        change: null,
        changes: changes.map(({ repository, number }) => ({ repo: repository, number })),
      },
    ],
    0,
    {},
  );
  const separate = boardLanes({ state: "known", board: sharedBrief }, followup, new Set());
  expect(
    separate.lanes.flatMap(({ id, items }) =>
      items.map((item) => [id, item.key, item.kind === "task" ? item.row.id : null]),
    ),
  ).toEqual([
    ["merged", "web#30", task.id],
    ["live", "web#31", task.id],
  ]);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | rows.toSorted((a, b) => newest(b).localeCompare(newest(a))) → rows.toSorted((a, b) => newest(a).localeCompare(newest(b)))
it("MN337: Within a Working on or Checked group the Board lists recent change rows first", () => {
  const [draft] = literals.author;
  const [checked] = literals.readers.colleague;
  const changes = [draft, checked].flatMap((change, index) => {
    const number = 30 + index * 2;
    return [
      { ...change, number, updatedAt: "2026-01-02T08:00:00Z" },
      { ...change, number: number + 1, updatedAt: "2026-01-03T08:00:00Z" },
    ];
  });
  const sections = read(changes);
  const readBoard = { state: "known", board: boardOf([], 0, {}) } as const;
  const { lanes } = boardLanes(readBoard, sections, new Set());
  expect(lanes.map(({ id, items }) => [id, items.map(({ key }) => key)])).toEqual([
    ["making", ["web#31", "web#30"]],
    ["checked", ["web#33", "web#32"]],
  ]);
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (move !== undefined) return isWorkAsk(move) ? move : undefined; → if (move !== undefined) return isWorkAsk(move) ? move : "review";
it("MN209: The Board skips an unsupported legacy next move even if the change still claims to wait on the reader", () => {
  const change = literals.author[0];
  const key = changeWorkKey(change.repo, change.number);
  const sections = boardChangeRows({
    changes: [
      flowChange(
        {
          ...change,
          work: { key, state: "making", stands: null },
          next: { who: ["dana"], move: "stop" },
        },
        "https://hq.example",
      ),
    ],
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  const { box, lanes } = boardLanes(
    { state: "known", board: boardOf([], 0, {}) },
    sections,
    new Set(),
    {
      asks: [changeAsk(sections.rows[0]!)],
    },
  );
  expect(lanes.find(({ id }) => id === "making")?.items.map(({ workKey }) => workKey)).toEqual([
    key,
  ]);
  expect(box.entries).toHaveLength(0);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | if (step.cell === "C8" || step.cell === "C13") return step.cell; → if (step.cell === "C13") return step.cell;
it("MN210: A clash gets the C8 group in Checked for a watcher and in Waits for you for the reader asked to fix it", () => {
  const board = { state: "known", board: boardOf([], 0, {}) } as const;
  const watcher = read(literals.readers.colleague, "lee");
  const checked = boardLanes(board, watcher, new Set()).lanes.find(({ id }) => id === "checked");
  expect(checked?.count).toBe(1);
  expect(checked?.groups?.find(({ key }) => key === "C8")?.items.map(({ key }) => key)).toEqual([
    "web#24",
  ]);
  const owner = read(literals.readers.conflictAuthor, "sam");
  const { box } = boardLanes(board, owner, new Set(), {
    asks: activeRows(owner.rows).map(changeAsk),
  });
  expect(box.entries.map(({ group, item }) => [group, item?.key])).toEqual([["C8", "web#24"]]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | const verdict = work ?? pull.work; → const verdict = pull.work ?? work;
it("MN299: The Board follows a published Work verdict ahead of a stale named verdict and leaves out a combined Draft with no verdict", () => {
  const [draft, change] = literals.author;
  const mergedAt = "2026-12-01T10:00:00Z";
  const merged = [
    { ...change, number: 30, mergedAt, state: "merged" as const },
    {
      ...change,
      number: 31,
      mergedAt,
      state: "merged" as const,
      work: { key: changeWorkKey(change.repo, 31), state: "merged" as const, stands: null },
    },
  ];
  const workRows = published([change, ...merged]);
  const liveKey = changeWorkKey(change.repo, 31);
  workRows.set(liveKey, { ...workRows.get(liveKey)!, state: "live" });
  const sections = boardChangeRows({
    changes: [{ ...draft, heldBy: change.number }, change, ...merged].map((row) =>
      flowChange(row, "https://hq.example"),
    ),
    workRows,
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  const board = { state: "known", board: boardOf([], 0, {}) } as const;
  expect(
    boardLanes(board, sections, new Set(), { nowMs: Date.parse(mergedAt) }).lanes.map(
      ({ id, items }) => [id, items.map(({ key }) => key)],
    ),
  ).toEqual([
    ["checked", [`${change.repo}#${String(change.number)}`]],
    ["merged", [`${change.repo}#30`]],
    ["live", [`${change.repo}#31`]],
  ]);
});
