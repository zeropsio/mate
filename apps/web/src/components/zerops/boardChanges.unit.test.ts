import { applicationLadder, WORK_STATE_WORDS, flowChange } from "@t3tools/client-runtime/zerops";
import {
  overviewStandingLiterals as literals,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { expect, it } from "vite-plus/test";

import { overviewSections, type BoardChangeRow } from "./projectAutomation/boardChanges.logic";
import type { BoardView } from "./projectAutomation/boardView";
import {
  boardLanes,
  boardOf,
  boardRowKey,
  boardStagesOf,
  changeLine,
  type BoardItem,
} from "./projectAutomation/taskBoard.logic";
import { boardPreviewChanges, boardStageEvidence } from "../../design/project-board.fixtures";

const { mates } = literals;
const read = (changes: ReadonlyArray<HqChange> | undefined, userId = "dana") =>
  overviewSections({
    changes: changes?.map((change) => flowChange(change, "https://hq.example")),
    mateOf: (projectId) => {
      const mate = mates.find((mate) => mate.projectId === projectId);
      return mate === undefined ? undefined : { name: mate.name, mine: mate.owner === userId };
    },
    reader: { userId, person: () => undefined, clock: (at) => at },
  });
const numbers = (rows: ReadonlyArray<BoardChangeRow>) => rows.map(({ pull }) => pull.number);
const activeRows = (rows: ReadonlyArray<BoardChangeRow>) =>
  rows.filter(({ status }) => status.phase === "making" || status.phase === "checked");

function stageLines(environments: typeof boardStageEvidence.environments | undefined) {
  const { changes, stageTask } = boardStageEvidence;
  const ladder = applicationLadder({ environments });
  const stages = boardStagesOf(changes, { ladder, environments }, () => "waiting");
  const sections = overviewSections({
    changes: changes.map((change) => flowChange(change, "https://hq.example")),
    reader: { person: () => undefined, clock: (at) => at },
    releaseOf: () => "waiting",
    ladder,
  });
  const now = Date.parse("2026-01-20T08:15:00Z");
  const board = boardOf([stageTask], now, { released: () => "waiting" });
  const { lanes } = boardLanes({ state: "known", board }, sections, new Set(), now, stages);
  const items = lanes.find(({ id }) => id === "merged")?.items ?? [];
  const lines = new Map(
    items.flatMap(({ change, stage }) =>
      change === undefined ? [] : [[change.pull.number, changeLine(change, stage)] as const],
    ),
  );
  return { lines, stages };
}

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const stage = phase === "merged" ? stages?.get(key) : undefined; → const stage = undefined;
it("MN320: The Board gives a queued or building Stage deploy to its merged change's own row as the jobs arrive; breaks: a task reports Stage is live while its deploy runs", () => {
  const { lines: unread } = stageLines(undefined);
  const { lines: read, stages } = stageLines(boardStageEvidence.environments);
  expect([...unread.keys()]).toEqual([...read.keys()]);
  const queued = stages.get("web#31");
  expect(queued?.kind).toBe("waiting");
  expect(read.get(31)?.slice(-2)).toEqual([
    { text: WORK_STATE_WORDS.merged },
    { text: queued?.short },
  ]);
  const building = stages.get("web#32");
  expect(building?.kind).toBe("building");
  expect(unread.get(32)).not.toContainEqual({ text: building?.short });
  expect(read.get(32)?.at(-1)).toEqual({ text: building?.short });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | if (stage.place === "stage" && stage.build !== undefined) → if (stage.place === "stage" && stage.build !== undefined && stage.kind !== "arrived")
it("MN321: The Board marks the merged change whose Stage deploy went live while it still waits for Production; breaks: the completed Stage deploy still looks underway", () => {
  const { lines, stages } = stageLines(boardStageEvidence.environments);
  const live = stages.get("web#33");
  expect(live?.build?.kind).toBe("live");
  expect(lines.get(33)?.at(-1)).toEqual({ text: live?.short });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const tone = status.kind === "failed" ? "failed" : change.stuck ? "attention" : undefined; → const tone = change.stuck ? "attention" : undefined;
it("MN322: The Board marks a failed Stage deploy on its own merged change with its reported reason", () => {
  const { lines, stages } = stageLines(boardStageEvidence.environments);
  const failure = stages.get("web#34")?.build;
  expect(failure?.kind).toBe("failed");
  if (failure?.kind !== "failed") throw new Error("Missing failed Stage job");
  expect(lines.get(34)?.at(-1)?.text).toContain(failure.reason);
  expect(lines.get(34)?.at(-1)?.tone).toBe("failed");
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | ongoing ? undefined : change.next → change.next
it("MN323: The Board shows the Preview underway for both Accept and a rebuild without adding who builds it", () => {
  const { rows } = read(boardPreviewChanges);
  for (const [phase, number] of [
    ["making", 41],
    ["checked", 42],
  ] as const) {
    const row = rows.find(({ pull }) => pull.number === number);
    if (row === undefined) throw new Error(`Missing change ${number}`);
    expect(row.status.place).toBe("preview");
    expect(row.status.kind).toBe("building");
    if (number === 41) expect(row.next).toBeDefined();
    expect(changeLine(row).map(({ text }) => text)).toEqual([
      row.who,
      `#${number}`,
      WORK_STATE_WORDS[phase],
      row.status.short,
    ]);
  }
});

const readers = [
  { id: "dana", changes: literals.readers.author, counts: [2, 1, 1], waiting: [25] },
  { id: "sam", changes: literals.readers.conflictAuthor, counts: [2, 1, 0], waiting: [24] },
  { id: "lee", changes: literals.readers.colleague, counts: [2, 0, 1], waiting: [] },
] as const;

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts |         button: asks ? line.button : undefined, →         button: line.button,
it("MN261: The Board offers Review for the author's ready Draft in its box; an open row offers no press and names who moves next when its status has not said it; breaks: an open row invites the reader to a move that is someone else's, or leaves unsaid whose move it is", () => {
  const waiting = read(literals.author).rows.filter(({ asks }) => asks);
  const [draft, change] = literals.author;
  expect(waiting.map(({ pull, button }) => [pull.number, button])).toEqual([
    [draft.number, "Review"],
  ]);
  const { rows } = overviewSections({
    changes: literals.colleague.map((change) =>
      flowChange(
        change.standing?.draft === null
          ? change
          : { ...change, next: { who: ["sam"], move: "accept" } },
        "https://hq.example",
      ),
    ),
    mateOf: () => ({
      name: "Mate",
      previews: [
        {
          kind: "version",
          repo: change.repo,
          part: "web",
          number: change.number,
          version: change.acceptedVersion.number,
        },
      ],
    }),
    reader: {
      userId: "lee",
      person: (id) => (id === "sam" ? "Sam" : id === "dana" ? "Dana" : undefined),
      clock: (at) => at,
    },
  });
  const checked = rows.filter(({ status }) => status.phase === "checked");
  const making = rows.filter(({ status }) => status.phase === "making");
  expect(checked.map(({ pull, button }) => [pull.number, button])).toEqual([
    [change.number, undefined],
  ]);
  expect(checked[0]?.status.place).toBe("preview");
  expect(making.map(({ pull, button }) => [pull.number, button])).toEqual([
    [draft.number, undefined],
  ]);
  expect(making[0]?.next).toContain("Sam");
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | const asks = line.tone === "asks"; → const asks = false;
it("MN201: Each open change has one Board work row and only HQ's asks also appear in the box", () => {
  for (const { id, changes, waiting } of readers) {
    const { rows } = read(changes, id);
    expect(numbers(rows.filter(({ asks }) => asks))).toEqual(waiting);
    expect(numbers(activeRows(rows)).toSorted()).toEqual([24, 25]);
  }
  const { rows } = read(literals.drafts);
  expect(numbers(rows.filter(({ asks }) => asks))).toEqual([27, 26, 25]);
  expect(rows.map(({ status }) => status.phase)).toEqual(["making", "making", "checked"]);
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | ? OPEN_WORDS["newer-work"] → ? undefined
it("MN374: A Board row carries HQ's reason for making a newer revision even when it has an accepted version", () => {
  const accepted = literals.author[1];
  for (const [id, evidence] of [
    ["dana", standingLiterals.newerWorkAuthor],
    ["sam", standingLiterals.newerWorkMerger],
    ["lee", standingLiterals.newerWorkReader],
  ] as const) {
    const { rows } = read([{ ...accepted, ...evidence }], id);
    expect(rows.map(({ status }) => [status.phase, status.short])).toEqual([
      ["making", "has newer work"],
    ]);
  }
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | if (read.length === active.length) { → if (read.length > 0) {
it("MN202: While HQ's standing of any open change is unread, the Board lists none of them; breaks: the box says nothing asks the reader while the change that does is still loading", () => {
  const pulls = literals.readers.author.map((change) => flowChange(change, "https://hq.example"));
  const sections = (changes: typeof pulls) =>
    overviewSections({
      changes,
      reader: { userId: "dana", person: () => undefined, clock: (at) => at },
    });
  const partly = sections(
    pulls.map((pull, at) => (at === 1 ? { ...pull, standing: undefined } : pull)),
  );
  expect(activeRows(partly.rows)).toEqual([]);
  expect(activeRows(sections(pulls).rows)).toHaveLength(2);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | ...waitingTasks.filter((row) => row.act !== undefined).map(taskItem), → ...waitingTasks.filter((row) => row.act === undefined).map(taskItem),
it("MN205: The Board's box keeps questions before change asks and each joined work has one state lane", () => {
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
    pullRequest: { number: 61, url: "https://github.example/postcards/web/pull/61" },
    link: null,
  };
  const board = boardOf(
    [
      task,
      { ...task, id: "other-repo", change: { repo: "docs", number: 24 } },
      {
        ...task,
        id: "question",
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
      openChanges: [literals.readers.author[1], { ...literals.readers.author[1], repo: "docs" }],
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
  const cases = [
    {
      tasks: known,
      changes: read(literals.readers.author),
      box: [["question", "#25"], 0],
      lanes: [
        ["making", ["question"]],
        ["checked", ["#25", "#24 layout-task", "other-repo"]],
        ["merged", ["#19"]],
        ["ended", ["#20"]],
      ],
    },
    {
      tasks: known,
      changes: read(literals.readers.conflictAuthor, "sam"),
      box: [["question", "#24 layout-task"], 0],
      lanes: [
        ["making", ["question"]],
        ["checked", ["#25", "#24 layout-task", "other-repo"]],
        ["merged", ["#19"]],
        ["ended", ["#20"]],
      ],
    },
    {
      tasks: known,
      changes: read(undefined),
      box: [["question"], 0],
      lanes: [
        ["making", ["question"]],
        ["checked", ["layout-task", "other-repo"]],
      ],
    },
    {
      tasks: reading,
      changes: read(literals.readers.author),
      box: [["#25"], 1],
      lanes: [
        ["checked", ["#25", "#24"]],
        ["merged", ["#19"]],
        ["ended", ["#20"]],
      ],
    },
  ];
  for (const { tasks, changes, box, lanes } of cases) {
    const board = boardLanes(tasks, changes, new Set());
    expect([board.box.items.map(said), board.box.placeholders]).toEqual(box);
    expect(board.lanes.map((lane) => [lane.id, lane.items.map(said)])).toEqual(lanes);
  }
  expect(board.lanes.checked.map((row) => row.id)).toEqual(["layout-task", "other-repo"]);

  const changes = [30, 31].map((number) =>
    flowChange(
      { ...literals.readers.author[0], number, state: "merged", ...standingLiterals.mergedInMate },
      "https://hq.example",
    ),
  );
  const followup = overviewSections({
    changes,
    reader: { person: () => undefined, clock: (at) => at },
    releaseOf: ({ number }) => (number === 30 ? "waiting" : "live"),
  });
  const sharedBrief = boardOf(
    [
      {
        ...task,
        state: "merged",
        change: null,
        changes: changes.map(({ repository, number }) => ({ repo: repository, number })),
      },
    ],
    0,
    { released: () => "waiting" },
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
  expect(
    separate.lanes.flatMap(({ items }) =>
      items.flatMap(({ change, stage }) =>
        change === undefined
          ? []
          : [
              changeLine(change, stage)
                .slice(1, 3)
                .map(({ text }) => text),
            ],
      ),
    ),
  ).toEqual([
    ["#30", WORK_STATE_WORDS.merged],
    ["#31", WORK_STATE_WORDS.live],
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | (right.updatedAt ?? "").localeCompare(left.updatedAt ?? "") || right.number - left.number, → (left.updatedAt ?? "").localeCompare(right.updatedAt ?? "") || left.number - right.number,
it("MN337: Change rows lead Working on and Checked newest first", () => {
  const sections = read(literals.legend);
  const task = {
    ...boardStageEvidence.stageTask,
    state: "working",
    endedAt: null,
    change: null,
  } as const;
  const board = boardOf([task], 0, {});
  const { lanes } = boardLanes({ state: "known", board }, sections, new Set());
  expect(lanes.find(({ id }) => id === "making")?.items.map(({ key }) => key)).toEqual([
    "web#27",
    task.id,
  ]);
  expect(lanes.find(({ id }) => id === "checked")?.items.map(({ key }) => key)).toEqual([
    "web#25",
    "web#24",
    "web#23",
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   return inBox ? `box:${item.key}` : item.key; →   return item.key;
it("MN380: Each row the Board draws keeps one key of its own across reads of equal data, a question or a change asking in the box apart from the same work's row in its lane; breaks: on every redraw the box's rows slide in from their rows in the lanes", () => {
  // Each read builds its records anew, as a refresh hands over equal data in new objects.
  const keys = (nowMs: number) => {
    const question: HqAppTask = {
      id: "pick-colour",
      title: "Pick a colour",
      label: "Board",
      url: null,
      state: "waiting",
      mate: null,
      requestedBy: null,
      createdAt: "2026-01-15T08:00:00.000Z",
      startedAt: null,
      endedAt: null,
      spentUsd: null,
      workedMs: null,
      detail: "Which colour should we use?",
      change: null,
      pullRequest: null,
      link: null,
      source: { kind: "board", putBy: "dana", title: "Pick a colour" },
    };
    const board = boardOf([question], nowMs, {
      appId: "postcards",
      viewerId: "dana",
      waits: {
        asksYou: [
          {
            appId: "postcards",
            appName: "Postcards",
            taskId: "pick-colour",
            title: "Pick a colour",
            at: "2026-01-15T08:01:00Z",
          },
        ],
        heldBroken: [],
      },
    });
    const { box, lanes } = boardLanes(
      { state: "known", board },
      read(literals.readers.author),
      new Set(),
      nowMs,
    );
    return {
      box: box.items.map((item) => boardRowKey(item, true)),
      lanes: lanes.flatMap(({ items }) => items.map((item) => boardRowKey(item, false))),
    };
  };
  const first = keys(Date.parse("2026-01-20T08:15:00Z"));
  const drawn = [...first.box, ...first.lanes];
  expect(first.box).toHaveLength(2);
  expect(new Set(drawn).size).toBe(drawn.length);
  expect(keys(Date.parse("2026-01-20T08:16:00Z"))).toEqual(first);
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | if (!accepting && phrase !== "rebuilding" && !reporting) return undefined; → if (!accepting && !reporting) return undefined;
it("MN209: HQ's rebuilding standing keeps the accepted current revision under Checked and shows the queued Rebuild", () => {
  const { rows } = read(literals.rebuilding);
  expect(rows.filter(({ asks }) => asks)).toEqual([]);
  expect(rows.map(({ pull, status }) => ({ number: pull.number, status }))).toMatchObject([
    {
      number: literals.rebuilding[0]!.number,
      status: {
        phase: "checked",
        kind: "waiting",
        build: { kind: "waiting", reason: { kind: "queued" } },
      },
    },
  ]);
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts |     phrase === "base-dropped" || →     phrase === "sending-diverged" ||
it("MN210: A change with failed GitHub checks or a failed Rebuild, or one whose branch is stuck, says where it stands in the attention ink for a reader it does not ask; breaks: a change that cannot move on reads like any other open change", () => {
  const { rows } = read(literals.checksAndRebuild, "lee");
  expect(rows.filter(({ asks }) => asks)).toEqual([]);
  expect(rows.map(({ stuck }) => stuck)).toEqual([true, true]);
  const blocked = read(literals.stuckBranches, "lee");
  expect(blocked.rows.map(({ stuck }) => stuck)).toEqual([true, true]);
  expect(read(literals.readers.colleague, "lee").rows.map(({ stuck }) => stuck)).toContain(false);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | } else if (pull.heldBy === undefined || pull.acceptedVersion !== undefined) { → } else {
it("MN299: The Board hides a Draft held by a combination, and merged chat work joins existing ended lanes by its recorded release position; breaks: a combined Draft looks ready on its own or a chat change disappears after merge", () => {
  const [draft, change] = literals.author;
  const mergedAt = "2026-12-01T10:00:00Z";
  const timeline = [
    { ...draft, heldBy: change.number },
    change,
    { ...change, number: 30, mergedAt, state: "merged" as const },
    { ...change, number: 31, mergedAt, state: "merged" as const },
  ].map((row) => flowChange(row, "https://hq.example"));
  const sections = (withPositions: boolean) =>
    overviewSections({
      changes: timeline,
      reader: { userId: "dana", person: () => undefined, clock: (at) => at },
      releaseOf: ({ number }) => (!withPositions ? undefined : number === 30 ? "waiting" : "live"),
    });
  const board = { state: "known", board: boardOf([], 0, {}) } as const;
  expect(numbers(sections(false).rows)).toEqual([change.number]);
  expect(boardLanes(board, sections(false), new Set()).lanes.map(({ id }) => id)).toEqual([
    "checked",
  ]);
  expect(
    boardLanes(board, sections(true), new Set(), Date.parse(mergedAt)).lanes.map(
      ({ id, items }) => [id, items.map(({ key }) => key)],
    ),
  ).toEqual([
    ["checked", [`${change.repo}#${String(change.number)}`]],
    ["merged", [`${change.repo}#30`]],
    ["live", [`${change.repo}#31`]],
  ]);
});
