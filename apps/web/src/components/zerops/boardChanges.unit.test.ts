import { changeWorkKey } from "@t3tools/client-runtime/data";
import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import { flowChange } from "@t3tools/client-runtime/zerops";
import { changePlacement } from "@t3tools/client-runtime/data/projections/work";
import {
  DROPPED_WORD,
  STOP_WORDS,
  unreadTasksWords,
  WORK_PHASE_WORDS,
  workCellText,
} from "@t3tools/client-runtime/zerops/phaseWords";
import {
  changeDetailLiteral,
  navigationStandingLiteral,
  overviewStandingLiterals as literals,
  standingLiterals,
  versionSummaryLiteral,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { expect, it } from "vite-plus/test";

import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import {
  overviewSections,
  type BoardChangeRow,
  type WorkRows,
} from "./projectAutomation/boardChanges.logic";
import type { BoardChangesView, BoardView } from "./projectAutomation/boardView";
import {
  boardLanes,
  changeLead,
  boardOf,
  boardStagesOf,
  changeRowAsk,
  livePick,
  offersLivePick,
  RECENT_SHOWN,
  rowLook,
  sharedTitleParts,
  taskStageWords,
  type BoardItem,
  type RowLook,
} from "./projectAutomation/taskBoard.logic";
import { boardPreviewChanges, boardStageEvidence } from "../../design/project-board.fixtures";
import { taskLife } from "./board/taskLife.logic";
import { handedMarks } from "@t3tools/client-runtime/data/projections/work/__fixtures__/handedWork";

const { mates } = literals;
const withWork = (change: HqChange): HqChange => ({
  ...change,
  ...(change.state === "open"
    ? { work: navigationStandingLiteral(change.number, change.title, change).work! }
    : {}),
});
/** Each open change's card mark (`draftMarks`), as the Board reads them. */
const marksOf = (changes: ReadonlyArray<HqChange>, userId: string) =>
  handedMarks({
    rows: changes.map((change) => {
      const { acceptedVersion, ...listed } = withWork(change);
      return {
        ...listed,
        repos: change.repos.map(({ repo, pullRequest }) => ({
          repo,
          hasHead: true,
          ...(pullRequest === undefined ? {} : { pullRequest }),
        })),
        ...(acceptedVersion === undefined
          ? {}
          : { acceptedVersion: versionSummaryLiteral(acceptedVersion) }),
      };
    }),
    ended: changes.map(withWork),
    mate: { id: "mate", name: "Its Mate", tint: "violet" },
    userId,
  });
const read = (changes: ReadonlyArray<HqChange> | undefined, userId = "dana") =>
  overviewSections({
    changes: changes?.map((change) => flowChange(withWork(change), "https://hq.example")),
    marks: changes === undefined ? undefined : marksOf(changes, userId),
    workAsks: new Map(
      changes?.flatMap((change) =>
        change.asks === true
          ? [[changeWorkKey(change.number), { kind: "review", since: change.updatedAt }]]
          : [],
      ),
    ),
    mateOf: (projectId) => {
      const mate = mates.find((mate) => mate.projectId === projectId);
      return mate === undefined ? undefined : { name: mate.name, mine: mate.owner === userId };
    },
    reader: { userId, person: () => undefined, clock: (at) => at },
  });
const numbers = (rows: ReadonlyArray<BoardChangeRow>) => rows.map(({ pull }) => pull.number);

function stageLines(
  environments: typeof boardStageEvidence.environments | undefined,
  onStage = true,
) {
  const { changes: source, stageTask } = boardStageEvidence;
  const changes = source.map((change) => ({
    ...change,
    work: {
      key: changeWorkKey(change.number),
      title: "Work title",
      state: "merged" as const,
      stands: {
        stage: onStage && change.number === 33,
        release: "pending" as const,
        reason: null,
        liveIn: null,
        since: null,
      },
    },
  }));
  // Which build runs or failed is said only by each change's `app-work` row.
  const workRows: WorkRows = new Map(
    source.map(({ number }) => [
      changeWorkKey(number),
      {
        busy: environments !== undefined && (number === 31 || number === 32) ? ["stage"] : [],
        failed: environments !== undefined && number === 34 ? ["stage"] : [],
      },
    ]),
  );
  // The work door's answer, over a read that holds these environments alone.
  const placement = changePlacement.derive(
    { derived: () => ({ environments, unread: [] }) } as unknown as Parameters<
      typeof changePlacement.derive
    >[0],
    { orgId: "org", appId: "app" },
  );
  const { ladder } = placement;
  const stages = boardStagesOf(changes, placement, workRows);
  const sections = overviewSections({
    changes: changes.map((change) => flowChange(change, "https://hq.example")),
    reader: { person: () => undefined, clock: (at) => at },
    ladder,
    workRows,
  });
  const now = Date.parse("2026-01-20T08:15:00Z");
  const board = boardOf([stageTask], now, { released: () => "waiting" });
  const { lanes } = boardLanes(
    { state: "known", board },
    { state: "known", sections: sections },
    new Set(),
    now,
    stages,
  );
  const items = lanes.find(({ id }) => id === "merged")?.items ?? [];
  // What each row says: on its line's hover, and in its one word.
  const lines = new Map<number, Pick<RowLook, "said" | "word">>(
    items.map((item) =>
      item.kind === "task"
        ? [
            stageTask.change.number,
            { said: taskStageWords(item.row, stages)?.words ?? "", word: null },
          ]
        : [item.change.pull.number, rowLook({ item, age: "" })],
    ),
  );
  return { lines, stages, items };
}

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | stage: status === "live" ? undefined : stages?.get(key), → stage: undefined,
it("MN320: The Board gives a queued or building Stage deploy to its merged change's own row as the jobs arrive; breaks: a task reports Stage is live while its deploy runs", () => {
  const { lines: unread } = stageLines(undefined);
  const { lines: read, stages, items } = stageLines(boardStageEvidence.environments);
  expect([...unread.keys()]).toEqual([...read.keys()]);
  const building = stages.get("#32")?.word ?? "";
  expect(unread.get(32)?.said).not.toContain(building);
  const queued = stages.get("#31");
  expect(queued?.kind).toBe("waiting");
  expect(read.get(31)?.said).toContain(queued?.word);
  expect(items.find((item) => item.key === "#32")).toMatchObject({
    kind: "change",
    task: { id: boardStageEvidence.stageTask.id },
    stage: { kind: "building", build: { kind: "building" } },
  });
  expect(read.get(32)?.said).toContain(building);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | if (status === undefined) continue; → if (status === undefined || status.kind === "arrived") continue;
it("MN321: The Board marks the merged change whose Stage deploy went live while it still waits for Production; breaks: the completed Stage deploy still looks underway", () => {
  const { lines, stages } = stageLines(boardStageEvidence.environments);
  const live = stages.get("#33");
  expect(live?.build?.kind).toBe("live");
  expect(lines.get(33)?.said).toContain(live?.word);
  expect(stageLines(boardStageEvidence.environments, false).stages.has("#33")).toBe(false);
  expect(stageLines(undefined).stages.get("#33")?.kind).toBe("arrived");
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |             ? capitalized(workWordWithoutTurn(status.word)) →             ? null
it("MN322: The Board marks a failed Stage deploy on its own merged change with its reported reason", () => {
  const { lines, stages } = stageLines(boardStageEvidence.environments);
  const failure = stages.get("#34")?.build;
  expect(failure?.kind).toBe("failed");
  if (failure?.kind !== "failed") throw new Error("Missing failed Stage job");
  expect(lines.get(34)?.word?.text).toContain(failure.reason);
  expect(lines.get(34)?.word?.tone).toBe("failed");
  const unseen = stageLines(
    boardStageEvidence.environments.map((environment) => ({
      ...environment,
      jobs: environment.jobs.map((job) => ({ ...job, state: "unresolved" as const })),
    })),
  );
  for (const number of [31, 32, 33, 34]) {
    expect(unseen.stages.get(`#${number}`)?.kind).toBe("not-known");
    expect(unseen.lines.get(number)?.word).toEqual({ text: "Stage status unknown", tone: "quiet" });
  }
  expect(taskStageWords({ changeKeys: ["#33"], onStage: true }, unseen.stages)).toEqual({
    words: "Stage status unknown",
    failed: false,
  });
});

/**
 * A merged change as HQ says it: its own record names no failure, and HQ's `app-work` row says
 * Stage and its release failed, with a fix asked of the reader.
 */
function failedOnStage() {
  const change = boardStageEvidence.changes.find(({ number }) => number === 34)!;
  const key = changeWorkKey(change.number);
  const ask = { kind: "fix", since: change.updatedAt } as const;
  const merged: HqChange = {
    ...change,
    work: {
      key,
      title: change.title,
      state: "merged",
      stands: { stage: false, release: "carried", reason: null, liveIn: null, since: null },
      ask,
    },
  };
  const workRows: WorkRows = new Map([[key, { busy: [], failed: ["stage", "release"] }]]);
  const sections = overviewSections({
    changes: [flowChange(merged, "https://hq.example")],
    workAsks: new Map([[key, ask]]),
    workRows,
    mateOf: () => ({ name: "Red" }),
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  const now = Date.parse(change.updatedAt);
  const { lanes } = boardLanes(
    { state: "known", board: boardOf([], now, {}) },
    { state: "known", sections: sections },
    new Set(),
    now,
    boardStagesOf([merged], {}, workRows),
  );
  const item = lanes.flatMap(({ items }) => items).find(({ key: row }) => row === "#34");
  if (item?.kind !== "change") throw new Error("Missing merged change #34");
  return item;
}

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts |     const work = withWorkBuilds(pull.work, input.workRows?.get(key)); →     const work = pull.work;
it("MN533: A merged change whose Stage build HQ's Work row says failed stands on the Board as failed, in the failure's ink, though the change's own record names no failure; breaks: a merged change that failed on Stage reads as quiet merged work on the Board while every other surface says it failed", () => {
  const look = rowLook({ item: failedOnStage(), age: "" });
  expect(look.ink).toBe("failed");
  expect(look.word).toEqual({ text: workCellText("M2", { mate: "Red" }).word, tone: "failed" });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   if (need === "fix" && item.work === "merged") return "fix"; →   if (need === "fix" && item.work === "live") return "fix";
it("MN534: A merged change whose failure HQ asks the reader to fix ends its Board row in the press that asks its Mate to fix it; breaks: the reader sees a failed merged change on the Board with no way to act on it", () => {
  expect(changeRowAsk(failedOnStage())).toBe("fix");
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |         status.display?.line, →         `${change.who} builds it`,
it("MN568: The Board shows the Preview underway for both Accept and a rebuild without adding who builds it", () => {
  const { inProgress, inReview } = read(boardPreviewChanges);
  for (const [lane, number] of [
    [inProgress, 41],
    [inReview, 42],
  ] as const) {
    const row = lane.find(({ pull }) => pull.number === number);
    if (row === undefined) throw new Error(`Missing change ${number}`);
    expect(row.status.place).toBe("preview");
    expect(row.status.kind).toBe("building");
    const look = rowLook({
      item: { kind: "change", change: row, work: row.state, task: null },
      age: "",
    });
    expect(look.said).toBe(
      [WORK_PHASE_WORDS[look.phase ?? 0], row.who, `#${number}`, row.status.word].join(" · "),
    );
  }
});

const readers = [
  { id: "dana", changes: literals.readers.author, counts: [2, 1, 1], waiting: [25] },
  { id: "sam", changes: literals.readers.conflictAuthor, counts: [2, 1, 0], waiting: [24] },
  { id: "lee", changes: literals.readers.colleague, counts: [2, 0, 1], waiting: [] },
] as const;

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts |         button: asks ? line.button : undefined, →         button: line.button,
it("MN261: The Board holds the author's ready Draft as theirs to review, in its own lane; an open row whose move is someone else's offers no press and names who moves next when its status has not said it; breaks: an open row invites the reader to a move that is someone else's, or leaves unsaid whose move it is", () => {
  const authored = read(literals.author);
  const [draft, change] = literals.author;
  expect(
    [...authored.inProgress, ...authored.inReview].flatMap(({ pull, button }) =>
      button === undefined ? [] : [[pull.number, button]],
    ),
  ).toEqual([[draft.number, "Review"]]);
  const { inProgress, inReview } = overviewSections({
    changes: literals.colleague.map((change) =>
      change.standing?.draft === null
        ? {
            ...flowChange(
              withWork({
                ...change,
                open: { slot: "preview", address: "https://webc1.example.test", state: "running" },
              }),
              "https://hq.example",
            ),
            copyAt: "preview" as const,
          }
        : flowChange(
            withWork({ ...change, next: { who: ["sam"], move: "accept" } }),
            "https://hq.example",
          ),
    ),
    mateOf: () => ({ name: "Mate" }),
    reader: {
      userId: "lee",
      person: (id) => (id === "sam" ? "Sam" : id === "dana" ? "Dana" : undefined),
      clock: (at) => at,
    },
  });
  expect(inReview.map(({ pull, button }) => [pull.number, button])).toEqual([
    [change.number, undefined],
  ]);
  expect(inReview[0]?.status.place).toBe("preview");
  expect(inProgress.map(({ pull, button }) => [pull.number, button])).toEqual([
    [draft.number, undefined],
  ]);
  expect(inProgress[0]?.status.word).toBe(draft.said?.now.label);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts |       if (state === "checked") open.push(row); →       if (state === "checked") open.push(row), drafts.push(row);
it("MN201: Each change that asks this reader appears once on the Board, in the lane of its stop, marked as the reader's; breaks: the reader sees the same change twice, or misses the one that asks them", () => {
  for (const { id, changes, waiting: expected } of readers) {
    const { inProgress, inReview } = read(changes, id);
    const listed = [...inProgress, ...inReview];
    expect(numbers(listed).toSorted()).toEqual([24, 25]);
    expect(numbers(listed.filter(({ button }) => button !== undefined))).toEqual(expected);
  }
  const { inProgress, inReview } = read(literals.drafts);
  expect(
    numbers([...inProgress, ...inReview].filter(({ button }) => button !== undefined)),
  ).toEqual([27, 26, 25]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | if (step.state !== "making" && step.state !== "checked") continue; → if (step.state !== "making" && step.state !== "checked" && step.state !== "unknown") continue;
it("MN535: A change whose Work HQ has not said, or says is unknown, stands in no lane of the Board, while the changes whose Work is said keep theirs; breaks: an accepted change whose Work is not read yet reads In progress", () => {
  const pulls = literals.readers.author.map((change) =>
    flowChange(withWork(change), "https://hq.example"),
  );
  const sections = (changes: typeof pulls) => {
    const { inProgress, inReview } = overviewSections({
      changes,
      reader: { userId: "dana", person: () => undefined, clock: (at) => at },
    });
    return [numbers(inProgress), numbers(inReview)];
  };
  const [first, second] = pulls.map(({ number }) => number);
  expect(sections(pulls).flat().toSorted()).toEqual([first, second].toSorted());
  const unsaid = pulls.map((pull, at) => (at === 0 ? { ...pull, work: undefined } : pull));
  const unknown = pulls.map((pull, at) =>
    at === 0 && pull.work !== undefined
      ? { ...pull, work: { ...pull.work, state: "unknown" as const } }
      : pull,
  );
  expect(sections(unsaid).flat()).toEqual([second]);
  expect(sections(unknown).flat()).toEqual([second]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | if (read.length === active.length) { → if (read.length > 0) {
it("MN202: While HQ's standing of any open change is unread, the Board lists none of them; breaks: the Board says nothing asks the reader while the change that does is still loading", () => {
  const pulls = literals.readers.author.map((change) =>
    flowChange(withWork(change), "https://hq.example"),
  );
  const sections = (changes: typeof pulls) =>
    overviewSections({
      changes,
      reader: { userId: "dana", person: () => undefined, clock: (at) => at },
    });
  const partly = sections(
    pulls.map((pull, at) => (at === 1 ? { ...pull, said: undefined, standing: undefined } : pull)),
  );
  expect([numbers(partly.inProgress), numbers(partly.inReview)]).toEqual([[], []]);
  const whole = sections(pulls);
  expect(whole.inProgress.length + whole.inReview.length).toBe(2);
});

// witness: packages/client-runtime/src/zerops/work/works.ts | if (!represented.has(task.id)) list.push({ kind: "task", task }); → list.push({ kind: "task", task });
it("MN205: A change and the task it became are one row, in the lane of its stop, and the task leaves the lane it stood in; a question to the reader stands in its own task's lane; breaks: the reader sees a task and its change as two pieces of work, or a question to them drawn apart from its work", () => {
  const task: HqAppTask = {
    id: "layout-task",
    title: "Layout",
    label: "Board",
    url: null,
    // HQ sets this state for a task whose linked change is open (`with=review`).
    state: "review",
    ...hqFiled("layout-task", "Layout", "review", { repo: "web", number: 24 }),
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
  // HQ's Work verdict on each task's change, as the task's own record carries it.
  const checked = (key: string) => ({
    key,
    title: "Work title",
    state: "checked" as const,
    stands: { stage: false, release: null, reason: null, liveIn: null, since: null },
  });
  const board = boardOf(
    [
      { ...task, work: checked("c:24"), lane: "checked" },
      {
        ...task,
        id: "other-change",
        change: { repo: "docs", number: 26 },
        work: checked("c:26"),
        lane: "checked",
      },
      {
        ...task,
        id: "question",
        state: "waiting",
        ...hqFiled("question", "Layout", "waiting"),
        change: null,
        pullRequest: null,
        detail: "Which colour should we use?",
        source: { kind: "board", putBy: "dana", title: "Pick a colour" },
      },
    ],
    0,
    { viewerId: "dana", waitingTasks: new Set(["question"]) },
  );
  const known = { state: "known", board } as const;
  const said = (item: BoardItem) =>
    item.kind === "task"
      ? item.row.id
      : `#${String(item.change.pull.number)}${item.task === null ? "" : ` ${item.task.id}`}`;
  const cases = [
    {
      tasks: known,
      changes: read(literals.readers.author),
      lanes: [
        ["progress", ["question"], 0],
        ["review", ["#25", "#24 layout-task", "other-change"], 0],
        ["stopped", ["#20"], 0],
      ],
    },
    {
      tasks: known,
      changes: read(literals.readers.conflictAuthor, "sam"),
      lanes: [
        ["progress", ["question"], 0],
        ["review", ["#25", "#24 layout-task", "other-change"], 0],
        ["stopped", ["#20"], 0],
      ],
    },
    {
      tasks: known,
      changes: read(undefined),
      lanes: [
        ["progress", ["question"], 0],
        ["review", ["layout-task", "other-change"], 0],
      ],
    },
  ];
  for (const { tasks, changes, lanes } of cases) {
    const board = boardLanes(tasks, { state: "known", sections: changes }, new Set());
    expect(board.lanes.map((lane) => [lane.id, lane.items.map(said), lane.placeholders])).toEqual(
      lanes,
    );
  }
  expect(board.lanes.review.map((row) => row.id)).toEqual(["layout-task", "other-change"]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const all = [...changes, ...tasksInLane]; → const all = [...tasksInLane, ...changes];
it("MN337: Drafts lead the progress lane and accepted changes lead the review lane newest first", () => {
  const sections = read(literals.legend);
  const task = {
    ...boardStageEvidence.stageTask,
    state: "working",
    endedAt: null,
    change: null,
    ...hqFiled(boardStageEvidence.stageTask.id, boardStageEvidence.stageTask.title, "working"),
  } as const;
  const board = boardOf([task], 0, {});
  const { lanes } = boardLanes(
    { state: "known", board },
    { state: "known", sections: sections },
    new Set(),
  );
  expect(lanes.find(({ id }) => id === "progress")?.items.map(({ key }) => key)).toEqual([
    "#27",
    task.id,
  ]);
  expect(lanes.find(({ id }) => id === "review")?.items.map(({ key }) => key)).toEqual([
    "#25",
    "#24",
    "#23",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/checkWords.ts | check.says.word === "queued" → false
it("MN209: HQ's rebuilding standing keeps the accepted change under Ready to merge and shows the queued Rebuild", () => {
  const { inReview } = read(literals.rebuilding);
  expect(inReview.map(({ pull, status }) => ({ number: pull.number, status }))).toMatchObject([
    {
      number: literals.rebuilding[0]!.number,
      status: { kind: "waiting", build: { kind: "waiting", reason: { kind: "queued" } } },
    },
  ]);
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | now.tone === "danger" ? "failed" → false ? "failed"
it("MN210: A change with failed GitHub checks or a failed Rebuild stands as failed for a reader it does not ask, and one GitHub's lost connection holds as waiting for a person, the answer every surface of a change inks it by; breaks: a change that failed reads like any other open change, or one that only waits reads as failed", () => {
  const { inReview } = read(literals.checksAndRebuild, "lee");
  expect(inReview.map(({ tone }) => tone)).toEqual(["failed", "failed"]);
  const blocked = read(literals.stuckBranches, "lee");
  expect([...blocked.inProgress, ...blocked.inReview].map(({ tone }) => tone)).toEqual([
    "your-turn",
    "your-turn",
  ]);
  expect(read(literals.readers.colleague, "lee").inReview.map(({ tone }) => tone)).toContain(
    "quiet",
  );
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | return input.listed === undefined || input.listed.has(key) ? [{ pull, key }] : []; → return [{ pull, key }];
it("MN299: The Board's open lanes hold only the open changes HQ's Work lists, so a Draft another Draft holds stands in none, also one with an accepted version of its own and newer work on it, and merged chat work joins existing ended lanes by its recorded release position; breaks: a combined Draft reads In progress · Building on its own while its holder says it is part of it, or a chat change disappears after merge", () => {
  const [draft, change] = literals.author;
  const mergedAt = "2026-12-01T10:00:00Z";
  const timeline = [
    {
      ...draft,
      ...standingLiterals.newerWorkAuthor,
      acceptedVersion: change.acceptedVersion,
      heldBy: change.number,
    },
    change,
    { ...change, number: 30, mergedAt, state: "merged" as const },
    { ...change, number: 31, mergedAt, state: "merged" as const },
  ].map((row) => flowChange(row.state === "open" ? withWork(row) : row, "https://hq.example"));
  const sections = (withPositions: boolean) =>
    overviewSections({
      changes: timeline.map((change) =>
        !withPositions || !change.merged
          ? change
          : {
              ...change,
              work: {
                key: `c:${change.number}`,
                title: "Work title",
                state: change.number === 30 ? "merged" : "live",
                stands: {
                  stage: true,
                  release: "pending",
                  reason: null,
                  liveIn: null,
                  since: null,
                },
              },
            },
      ),
      // HQ's Work lists the holder alone: the Draft it holds moves with it.
      listed: new Set([`c:${String(change.number)}`]),
      reader: { userId: "dana", person: () => undefined, clock: (at) => at },
    });
  const board = { state: "known", board: boardOf([], 0, {}) } as const;
  expect(numbers(sections(false).inReview)).toEqual([change.number]);
  expect(sections(false).inProgress).toEqual([]);
  expect(
    boardLanes(board, { state: "known", sections: sections(false) }, new Set()).lanes.map(
      ({ id }) => id,
    ),
  ).toEqual(["review"]);
  expect(
    boardLanes(
      board,
      { state: "known", sections: sections(true) },
      new Set(),
      Date.parse(mergedAt),
    ).lanes.map(({ id, items }) => [id, items.map(({ key }) => key)]),
  ).toEqual([
    ["review", [`#${String(change.number)}`]],
    ["merged", ["#30"]],
    ["live", ["#31"]],
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const bare = lane.id === "merged" && releases; → const bare = false;
it("ZV-BOARD-BARE-RELEASE: A release of commits that came in without a change stands under Merged, whose heading offers it and says why no row does; breaks: what waits for production is offered nowhere on the Board", () => {
  const read = { state: "known", board: boardOf([], 0, {}) } as const;
  const stand = (releases: boolean) =>
    boardLanes(read, undefined, new Set(), 0, undefined, undefined, undefined, undefined, releases);
  expect(
    stand(true).lanes.map(({ id, items, placeholders, more }) => [id, items, placeholders, more]),
  ).toEqual([["merged", [], 0, false]]);
  expect(stand(true).lanes[0]).toHaveProperty("note");
  expect(stand(true).standing.kind).toBe("read");
  expect(stand(false).standing.kind).toBe("none");
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | if (work.change.lane !== "merged" && work.change.lane !== "stopped") return []; → if (work.change.lane !== "merged") return [];
it("MN574: A change dropped from chat stands in Stopped by when it was dropped, among the tasks that stopped, saying it was dropped, while a dropped change a task on the Board carries is that task's one row; breaks: a change dropped from chat vanishes from the Board once dropped, or a task's dropped change stands beside its task as a second row", () => {
  const [, change] = literals.author;
  const dropped = (number: number, closedAt: string): HqChange => ({
    ...change,
    ...standingLiterals.droppedInMate,
    number,
    state: "closed",
    closedAt,
  });
  const sections = overviewSections({
    changes: [dropped(40, "2026-12-02T10:00:00Z"), dropped(41, "2026-12-02T11:00:00Z")].map((row) =>
      flowChange(row, "https://hq.example"),
    ),
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  const ended = (id: string, state: HqAppTask["state"], endedAt: string): HqAppTask => ({
    ...hqFiled(id, id, state),
    id,
    title: id,
    label: "Board",
    url: null,
    state,
    mate: null,
    requestedBy: null,
    createdAt: "2026-11-30T08:00:00.000Z",
    startedAt: null,
    endedAt,
    spentUsd: null,
    workedMs: null,
    detail: null,
    change: null,
    pullRequest: null,
    link: null,
  });
  const board = boardOf(
    [
      ended("earlier-stop", "stopped", "2026-12-01T09:00:00Z"),
      {
        ...ended("task-drop", "closed", "2026-12-02T12:00:00Z"),
        change: { repo: "web", number: 41 },
      },
    ],
    0,
    {},
  );
  const lanes = boardLanes(
    { state: "known", board },
    { state: "known", sections: sections },
    new Set(),
    Date.parse("2026-12-03T00:00:00Z"),
  ).lanes;
  const stopped = lanes.find(({ id }) => id === "stopped")?.items ?? [];
  expect(stopped.map(({ key }) => key)).toEqual(["task-drop", "#40", "earlier-stop"]);
  const chat = stopped[1]!;
  expect(
    chat.kind === "change" ? rowLook({ item: chat, age: chat.age ?? "" }).word?.text : undefined,
  ).toBe(DROPPED_WORD);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | return tag !== null && versions.some((each) => each.tag === tag) ? { tag } : undefined; → return versions.find((each) => each.tag === tag) ?? versions[0];
it("MN550: A change on Production with no release attribution is listed under Live: Live holds every change HQ's Work answers live until the reader picks a version, and a picked version holds the changes HQ says it brought live; breaks: a Board whose live release has no recorded history shows only that nothing is known of what it carried and none of the changes running on Production", () => {
  const [, change] = literals.author;
  const mergedAt = "2026-12-01T10:00:00Z";
  const live = (number: number, since: string | null) => ({
    ...flowChange({ ...change, number, mergedAt, state: "merged" as const }, "https://hq.example"),
    work: {
      key: `c:${String(number)}`,
      title: "Work title",
      state: "live" as const,
      stands: { stage: true, release: null, reason: null, liveIn: "v0.1.30", since },
    },
  });
  const sections = overviewSections({
    changes: [live(37, null), live(12, "v0.1.29")],
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  const board = { state: "known", board: boardOf([], 0, {}) } as const;
  const versions = [{ tag: "v0.1.30" }, { tag: "v0.1.29" }];
  const liveLane = (tag: string | null) =>
    boardLanes(
      board,
      { state: "known", sections: sections },
      new Set(),
      Date.parse(mergedAt),
      undefined,
      livePick(versions, tag),
    )
      .lanes.filter(({ id }) => id === "live")
      .map(({ items, note }) => ({ keys: items.map(({ key }) => key), note }));
  expect(liveLane(null)).toEqual([{ keys: ["#37", "#12"], note: undefined }]);
  expect(liveLane("v0.1.29")).toEqual([{ keys: ["#12"], note: undefined }]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |         earlier: (folds && !opened.has(lane.id) ? items.length - fold : 0) + unread, →         earlier: folds && !opened.has(lane.id) ? items.length - fold : 0,
it("MN-LIVEUNREAD: Live's fold says how many it shows earlier, those folded and those to read, until all are read and shown; a picked version holds what HQ says it brought, its counts HQ's; breaks: each new merge pushes the oldest live task out of Live without a word, or the version menu counts only what the Board happens to hold", () => {
  const [, change] = literals.author;
  const mergedAt = "2026-12-01T10:00:00Z";
  const live = (number: number) => ({
    ...flowChange({ ...change, number, mergedAt, state: "merged" as const }, "https://hq.example"),
    work: {
      key: `c:${String(number)}`,
      title: "Work title",
      state: "live" as const,
      stands: { stage: true, release: null, reason: null, liveIn: "v0.1.30", since: "v0.1.30" },
    },
  });
  const sections = overviewSections({
    changes: Array.from({ length: 6 }, (_, at) => live(40 - at)),
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  const board = { state: "known", board: boardOf([], 0, {}) } as const;
  // A week later: Live shows its latest few and folds the rest.
  const nowMs = Date.parse("2026-12-09T10:00:00Z");
  const brought = new Map([["v0.1.30", 29]]);
  const lane = (opened: boolean, unread: number) => {
    const read = boardLanes(
      board,
      { state: "known", sections },
      new Set(opened ? (["live"] as const) : []),
      nowMs,
      undefined,
      undefined,
      undefined,
      { unread, brought },
    );
    const found = read.lanes.find(({ id }) => id === "live");
    return {
      shown: found?.items.length,
      earlier: found?.earlier,
      unread: found?.unread,
      brought: read.brought.get("v0.1.30"),
    };
  };
  expect({
    folded: lane(false, 23),
    opened: lane(true, 23),
    allRead: lane(true, 0),
  }).toEqual({
    folded: {
      shown: RECENT_SHOWN,
      earlier: 6 - RECENT_SHOWN + 23,
      unread: 23,
      brought: 29,
    },
    opened: { shown: RECENT_SHOWN, earlier: 23, unread: 23, brought: 29 },
    allRead: { shown: RECENT_SHOWN, earlier: 0, unread: 0, brought: 29 },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | : [item.row.liveSince, ...(item.row.changeKeys ?? []).map((key) => since.get(key))]; → : [...(item.row.changeKeys ?? []).map((key) => since.get(key))];
it("MN551: A live task whose change the Board does not list goes with the version its own Work says brought it live: a picked version holds the tasks HQ's Work on the task attributes to it; breaks: picking v0.4.2 over a Live lane of tasks says nothing on the Board went live with v0.4.2 although those tasks did", () => {
  const mergedAt = "2026-12-01T10:00:00Z";
  const live = (id: string, number: number, since: string | null): HqAppTask => ({
    ...boardStageEvidence.stageTask,
    id,
    state: "merged",
    endedAt: mergedAt,
    change: { repo: "shop", number },
    work: {
      key: `c:${String(number)}`,
      title: "Work title",
      state: "live",
      stands: { stage: true, release: null, reason: null, liveIn: "v0.4.2", since },
    },
    lane: "live",
  });
  const tasks = [live("70", 70, "v0.4.2"), live("69", 69, "v0.4.1"), live("68", 68, null)];
  const board = {
    state: "known",
    board: boardOf(tasks, Date.parse(mergedAt), { released: () => "live" }),
  } as const;
  const sections = overviewSections({
    changes: [],
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  const versions = [{ tag: "v0.4.2" }, { tag: "v0.4.1" }];
  const liveLane = (tag: string | null) =>
    boardLanes(
      board,
      { state: "known", sections: sections },
      new Set(),
      Date.parse(mergedAt),
      undefined,
      livePick(versions, tag),
    )
      .lanes.filter(({ id }) => id === "live")
      .map(({ items, note }) => ({ keys: items.map(({ key }) => key), note }));
  expect(liveLane(null)).toEqual([{ keys: ["70", "69", "68"], note: undefined }]);
  expect(liveLane("v0.4.2")).toEqual([{ keys: ["70"], note: undefined }]);
  expect(liveLane("v0.4.1")).toEqual([{ keys: ["69"], note: undefined }]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | for (const tag of broughtLiveBy(item, since)) brought.set(tag, (brought.get(tag) ?? 0) + 1); → for (const tag of broughtLiveBy(item, since)) brought.set(tag, 1);
it("MN552: Each version Live offers counts the rows Live holds once it is picked, by the same Work answer (`stands.since`) the pick reads; breaks: a version's count says 5 and picking it says nothing on the Board went live with it", () => {
  const [, change] = literals.author;
  const mergedAt = "2026-12-01T10:00:00Z";
  const live = (number: number, since: string | null) => ({
    ...flowChange({ ...change, number, mergedAt, state: "merged" as const }, "https://hq.example"),
    work: {
      key: `c:${String(number)}`,
      title: "Work title",
      state: "live" as const,
      stands: { stage: true, release: null, reason: null, liveIn: "v0.1.31", since },
    },
  });
  const sections = overviewSections({
    changes: [live(37, null), live(13, "v0.1.30"), live(12, "v0.1.30"), live(11, "v0.1.29")],
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  const board = { state: "known", board: boardOf([], 0, {}) } as const;
  const versions = [{ tag: "v0.1.31" }, { tag: "v0.1.30" }, { tag: "v0.1.29" }];
  const read = (tag: string | null) =>
    boardLanes(
      board,
      { state: "known", sections: sections },
      new Set(),
      Date.parse(mergedAt),
      undefined,
      livePick(versions, tag),
    );
  const counts = Object.fromEntries(read(null).brought);
  const held = Object.fromEntries(
    versions.map(({ tag }) => [
      tag,
      read(tag).lanes.find(({ id }) => id === "live")?.items.length ?? 0,
    ]),
  );
  expect(counts).toEqual({ "v0.1.30": 2, "v0.1.29": 1 });
  expect(held).toEqual({ "v0.1.31": 0, ...counts });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |         ? unreadTasksWords(read.unread ?? 0) →         ? undefined
it("MN-UNREADTASKS: A Board with tasks this build cannot read shows the others and says once how many are missing; breaks: a task is gone from the Board and nothing says why", () => {
  const standing = (unread?: number) =>
    boardLanes({ state: "known", board: boardOf([], 0, {}), unread }, undefined, new Set(), 0)
      .standing;
  expect([standing(2), standing()]).toMatchObject([
    { kind: "read", failures: [{ read: "tasks", words: unreadTasksWords(2) }] },
    { kind: "none" },
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const known = read.state !== "reading" && changeRead?.state !== "reading"; → const known = read.state !== "reading";
it("MN-STANDING: How the Board stands is one answer over every state of its tasks' read, its changes' read with HQ's word on its releases, and that read's failure: rows to come while nothing is in hand, nothing where its tasks are withheld, None yet once all is read and empty, else its lanes under each read that failed or is not whole, as placeholders until every read answered; breaks: a reloaded Board draws rows it then takes back, or a read that failed or left changes out shows as an empty Board", () => {
  const sections = read(literals.legend);
  const mergedAt = "2026-12-01T10:00:00Z";
  const ended = (id: string) =>
    ({
      ...boardStageEvidence.stageTask,
      id,
      state: "done",
      endedAt: mergedAt,
      change: null,
      ...hqFiled(id, boardStageEvidence.stageTask.title, "done"),
    }) as const;
  const tasks = [
    {
      ...ended("working"),
      state: "working",
      endedAt: null,
      ...hqFiled("working", boardStageEvidence.stageTask.title, "working"),
    } as const,
    ...["a", "b", "c", "d", "e", "f", "g"].map(ended),
  ];
  // Keyed by each read's states: a state either read gains fails typecheck until it has its rows.
  const taskReads = {
    reading: { reading: { state: "reading" } },
    known: {
      known: { state: "known", board: boardOf(tasks, Date.parse(mergedAt), {}) },
      empty: { state: "known", board: boardOf([], Date.parse(mergedAt), {}) },
    },
    failed: { failed: { state: "failed", words: "Couldn't read its tasks." } },
    none: { none: { state: "none" } },
  } satisfies {
    readonly [S in BoardView["read"]["state"]]: Readonly<
      Record<string, Extract<BoardView["read"], { readonly state: S }>>
    >;
  };
  // The changes' read stands reading while either the changes or HQ's word on the application
  // reads, with the changes in hand where they are (`placing`); absent where a view has none.
  const changeReads = {
    reading: { reading: { state: "reading" }, placing: { state: "reading", sections } },
    known: { known: { state: "known", sections } },
  } satisfies {
    readonly [S in BoardChangesView["read"]["state"]]: Readonly<
      Record<string, Extract<BoardChangesView["read"], { readonly state: S }>>
    >;
  };
  const changesOf: ReadonlyArray<[string, BoardChangesView["read"] | undefined]> = [
    ["absent", undefined],
    ...Object.values(changeReads).flatMap((each) => Object.entries(each)),
  ];
  const table = Object.values(taskReads).flatMap((each) =>
    Object.entries(each).flatMap(([tasksRead, taskRead]: [string, BoardView["read"]]) =>
      changesOf.flatMap(([changesRead, changes]) =>
        [undefined, "2 changes could not be read"].map((failure) => {
          const { standing, lanes } = boardLanes(
            taskRead,
            changes,
            new Set(),
            Date.parse(mergedAt),
            undefined,
            undefined,
            failure,
          );
          return [
            `${tasksRead} ${changesRead} ${failure === undefined ? "-" : "failure"}`,
            [
              standing.kind,
              ...(standing.kind === "settling" || standing.kind === "read"
                ? standing.failures.map(({ read }) => read)
                : []),
            ].join(" "),
            lanes.map(({ id, items, placeholders }) => [id, items.length, placeholders].join(" ")),
          ];
        }),
      ),
    ),
  );
  expect(table).toEqual([
    ["reading absent -", "reading", []],
    ["reading absent failure", "settling changes", []],
    ["reading reading -", "reading", []],
    ["reading reading failure", "settling changes", []],
    ["reading placing -", "reading", []],
    ["reading placing failure", "settling changes", []],
    ["reading known -", "reading", []],
    ["reading known failure", "settling changes", []],
    ["known absent -", "read", ["progress 1 0", "done 7 0"]],
    ["known absent failure", "read changes", ["progress 1 0", "done 7 0"]],
    ["known reading -", "settling", ["progress 0 1", "done 0 5"]],
    ["known reading failure", "settling changes", ["progress 0 1", "done 0 5"]],
    ["known placing -", "settling", ["progress 0 2", "review 0 3", "done 0 5"]],
    ["known placing failure", "settling changes", ["progress 0 2", "review 0 3", "done 0 5"]],
    ["known known -", "read", ["progress 2 0", "review 3 0", "done 7 0"]],
    ["known known failure", "read changes", ["progress 2 0", "review 3 0", "done 7 0"]],
    ["empty absent -", "none", []],
    ["empty absent failure", "read changes", []],
    ["empty reading -", "reading", []],
    ["empty reading failure", "settling changes", []],
    ["empty placing -", "settling", ["progress 0 1", "review 0 3"]],
    ["empty placing failure", "settling changes", ["progress 0 1", "review 0 3"]],
    ["empty known -", "read", ["progress 1 0", "review 3 0"]],
    ["empty known failure", "read changes", ["progress 1 0", "review 3 0"]],
    ["failed absent -", "read tasks", []],
    ["failed absent failure", "read tasks changes", []],
    ["failed reading -", "settling tasks", []],
    ["failed reading failure", "settling tasks changes", []],
    ["failed placing -", "settling tasks", ["progress 0 1", "review 0 3"]],
    ["failed placing failure", "settling tasks changes", ["progress 0 1", "review 0 3"]],
    ["failed known -", "read tasks", ["progress 1 0", "review 3 0"]],
    ["failed known failure", "read tasks changes", ["progress 1 0", "review 3 0"]],
    ["none absent -", "withheld", []],
    ["none absent failure", "read changes", []],
    ["none reading -", "withheld", []],
    ["none reading failure", "settling changes", []],
    ["none placing -", "settling", ["progress 0 1", "review 0 3"]],
    ["none placing failure", "settling changes", ["progress 0 1", "review 0 3"]],
    ["none known -", "read", ["progress 1 0", "review 3 0"]],
    ["none known failure", "read changes", ["progress 1 0", "review 3 0"]],
  ]);
});

// witness: apps/web/src/components/zerops/board/taskLife.logic.ts |   const line = workLine(row.work, row.reach); →   const line = workLine(row.work, { production: true });
it("MN472: A task's line has a Live stop only where HQ says its work can reach Production, and ends at Merged where HQ says it cannot or has not said; breaks: a task in an application with no Production, or whose repository Production is not delivered from, draws a Live stop it can never reach", () => {
  const underWay: HqAppTask = {
    id: "w",
    title: "Show delivery dates",
    label: "the Board",
    url: null,
    state: "working",
    ...hqFiled("w", "Show delivery dates", "working"),
    mate: { projectId: "p-sol", name: "Sol" },
    requestedBy: null,
    createdAt: "2026-11-20T12:00:00Z",
    startedAt: "2026-11-20T12:05:00Z",
    endedAt: null,
    spentUsd: null,
    workedMs: null,
    detail: null,
    change: null,
    pullRequest: null,
    link: null,
  };
  const taskStops = (reach?: { readonly production: boolean }) => {
    const work = { key: "t:w", title: underWay.title, state: "making" as const, stands: null };
    const [working] = boardOf(
      [{ ...underWay, work: reach === undefined ? work : { ...work, reach } }],
      0,
      {},
    ).lanes.progress;
    if (working === undefined) throw new Error("Missing the task under way");
    return taskLife({ proposal: null, row: working, holder: null, mood: null }).stops.map(
      ({ name }) => name,
    );
  };
  expect({
    reaches: taskStops({ production: true }),
    refused: taskStops({ production: false }),
    unsaid: taskStops(),
  }).toEqual({
    reaches: [...STOP_WORDS],
    refused: STOP_WORDS.slice(0, 3),
    unsaid: STOP_WORDS.slice(0, 3),
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |           return { kind: "glyph", glyph: item.work }; →           return mate;
it("MN473: A change on the Board leads with its Mate, in the needs mood where it waits on the reader, a seat named for a role it waits on, or, while nobody holds it, its mark for where it stands, merged or live; breaks: a lane of merged changes leads with nothing, or a change waiting on the reader leads with the reader", () => {
  const authored = read(literals.author);
  const asking = [...authored.inProgress, ...authored.inReview].find(
    ({ button }) => button !== undefined,
  );
  if (asking === undefined) throw new Error("Missing the change that asks the reader");
  const lead = (change: BoardChangeRow, work: BoardChangeRow["state"]) =>
    changeLead({ change, work });
  const nobody = { ...asking, holder: { kind: "nobody" } as const };
  expect({
    lane: lead(asking, asking.state),
    role: lead({ ...asking, holder: { kind: "nobody", words: "Waits for a merger" } }, "checked"),
    merged: lead(nobody, "merged"),
    live: lead(nobody, "live"),
  }).toEqual({
    lane: { kind: "mate", projectId: asking.pull.mateProjectId, state: "needs" },
    role: { kind: "seat", words: "Waits for a merger" },
    merged: { kind: "glyph", glyph: "merged" },
    live: { kind: "glyph", glyph: "live" },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | holder.kind === "person" && lead.kind === "person" && lead.userId === holder.userId; → false;
it("MN571: A change on the Board marks its phase glyph where HQ asks the reader for its move, and ends in no face; where its lead already is the person whose move it is, in no face and no words, its In review lane's heading saying where it stands while it waits on its merger and nothing naming them again; where it waits on someone its lead is not, in their face or the words that name them; in nobody's while its Mate or nobody holds it; breaks: a change that waits on the reader shows a colleague's face, or a row led by the colleague it waits on names them twice or repeats its lane's name", () => {
  const authored = read(literals.author);
  const asking = [...authored.inProgress, ...authored.inReview].find(
    ({ button }) => button !== undefined,
  );
  if (asking === undefined) throw new Error("Missing the change that asks the reader");
  // Rhea is named to merge it; its Work says so from the reader's side.
  const rhea = { kind: "person", userId: "u-rhea", name: "Rhea" } as const;
  const { need: _need, ...unasked } = asking;
  const end = (holder: BoardChangeRow["holder"]) => {
    const { waits, word } = rowLook({
      item: {
        kind: "change",
        change: {
          ...asking,
          holder,
          pull: { ...asking.pull, next: { who: ["u-rhea"], move: "merge" } },
          status: { kind: "open", word: "waits for Rhea", sentence: "" },
        },
        task: null,
        work: "checked",
      },
      age: "",
      heading: WORK_PHASE_WORDS[2],
    });
    return { waits, word: word?.text ?? null };
  };
  expect({
    yours: (({ asks, waits }) => ({ asks, waits }))(
      rowLook({
        item: { kind: "change", change: asking, task: null, work: asking.state },
        age: "",
      }),
    ),
    ledByColleague: end(rhea),
    mate: end({ kind: "mate" }).waits,
    seat: end({ kind: "nobody", words: "Waits for a merger" }),
    // HQ names the reader for its move with no Work ask: still the reader's turn.
    named: (({ asks, waits }) => ({ asks, waits }))(
      rowLook({
        item: {
          kind: "change",
          change: {
            ...unasked,
            holder: { kind: "person", userId: "u-mara", name: "you" },
          },
          task: null,
          work: asking.state,
        },
        age: "",
      }),
    ),
  }).toEqual({
    yours: { asks: true, waits: null },
    ledByColleague: { waits: null, word: null },
    mate: null,
    seat: { waits: null, word: "Waits for Rhea" },
    named: { asks: true, waits: null },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |       item.kind === "change" && heldByIt(item) ? { ...item, heldOnBoard: true as const } : item, →       item.kind === "change" && waitsOnSomeone(item) && hold !== undefined ? { ...item, heldOnBoard: true as const } : item,
it("MN570: Where two or more of the Board's changes wait for the one press that frees them all, in one repository, the Board says the cause and that press once over its lanes and those rows drop the words, whatever else waits beside them; a different wait, or a change that waits alone, keeps its own words; breaks: changes GitHub's lost connection holds each end in the same words, or a different wait loses its word to the heading", () => {
  const [, accepted] = literals.author;
  const held = { ...accepted, ...standingLiterals.blockedGitHubDisconnected };
  const changes = [41, 42].map((number) => {
    const change = withWork({ ...held, number });
    const ask = { kind: "resume-installation", since: accepted.updatedAt } as const;
    return flowChange(
      {
        ...change,
        next: { who: "structure-writers", move: ask.kind },
        work: { ...change.work!, ask },
      },
      "https://hq.example",
    );
  });
  const sections = overviewSections({
    changes,
    workAsks: new Map(),
    reader: { userId: "reader", person: () => undefined, clock: (at) => at },
  });
  const shared = boardLanes(
    { state: "known", board: boardOf([], 0, {}) },
    { state: "known", sections },
    new Set(),
  );
  expect(shared.hold).toMatchObject({ need: "resume-installation", press: "Resume installation" });
  expect(
    shared.lanes
      .flatMap((lane) => lane.items)
      .map((item) => item.kind === "change" && item.heldOnBoard && item.change.need),
  ).toEqual(["resume-installation", "resume-installation"]);
  const lane = (asks: ReadonlyArray<readonly [number, HqWorkAsk["kind"]]>) => {
    const changes = asks.map(([number, kind]) =>
      kind === "reconnect"
        ? { ...held, number }
        : { ...accepted, ...standingLiterals.mergeableAuthor, number },
    );
    const sections = overviewSections({
      changes: changes.map((change) => flowChange(withWork(change), "https://hq.example")),
      workAsks: new Map(
        asks.map(([number, kind]) => [changeWorkKey(number), { kind, since: accepted.updatedAt }]),
      ),
      mateOf: () => ({ name: "Mate", mine: true }),
      reader: { userId: "dana", person: () => undefined, clock: (at) => at },
    });
    const board = { state: "known", board: boardOf([], 0, {}) } as const;
    const lanes = boardLanes(board, { state: "known", sections: sections }, new Set());
    const review = lanes.lanes.find(({ id }) => id === "review");
    return {
      hold: lanes.hold === undefined ? null : lanes.hold.repo,
      words: (review?.items ?? []).map((item) =>
        item.kind === "change" ? (rowLook({ item, age: "" }).word?.text ?? null) : null,
      ),
    };
  };
  const worded = ({ hold, words }: ReturnType<typeof lane>) => ({
    hold,
    words: words.map((word) => word !== null),
  });
  expect({
    same: worded(
      lane([
        [41, "reconnect"],
        [42, "reconnect"],
        [43, "reconnect"],
      ]),
    ),
    mixed: worded(
      lane([
        [41, "merge"],
        [42, "reconnect"],
        [43, "reconnect"],
      ]),
    ),
    alone: worded(lane([[41, "reconnect"]])),
  }).toEqual({
    same: { hold: accepted.repos[0]?.repo, words: [false, false, false] },
    mixed: { hold: accepted.repos[0]?.repo, words: [false, false, true] },
    alone: { hold: null, words: [true] },
  });
});

/**
 * Wren's two ready Drafts, each asking the reader to accept it, and its accepted change asking the
 * reader to merge it; Wren is at work on #26 again, and a crew's run on the accepted change.
 */
function atWorkDrafts() {
  const ask = { kind: "accept", since: "2026-01-15T08:15:00.000Z" } as const;
  const accepted = { ...literals.colleague[1]!, mateProjectId: "wren" };
  const changes = [literals.drafts[1], { ...literals.drafts[2], mateProjectId: "wren" }, accepted];
  const keys = changes.map((change) => changeWorkKey(change.number));
  const atWork = { tone: "busy", rung: "busy", waits: false, now: "said" } as const;
  // Each card's mark while Wren, or the crew, works on it (`draftMarks`): the crew's run stands the
  // accepted change a Draft.
  const marked = (change: HqChange, word: string) =>
    ({
      title: change.title,
      stop: 1,
      word,
      ...atWork,
      named: {
        source: change.said,
        ink: "busy",
        rung: "busy",
        words: word,
        status: { kind: "building", word, sentence: word },
      },
    }) as const;
  const marks = {
    [keys[0]!]: marked(changes[0]!, "Wren is working"),
    [keys[2]!]: marked(accepted, "Night shift is working on it"),
  } as const;
  const sections = overviewSections({
    changes: changes.map((change) => flowChange(withWork(change), "https://hq.example")),
    workAsks: new Map(
      keys.map((key, index) => [key, index === 2 ? { ...ask, kind: "merge" as const } : ask]),
    ),
    marks,
    mateOf: () => ({ name: "Wren", mine: true }),
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  const rows = new Map(sections.inProgress.map((row) => [row.pull.number, row]));
  return {
    board: changes.map(({ number }) => {
      const row = rows.get(number);
      return {
        word: row?.status.word,
        asks: row?.button !== undefined || row?.need !== undefined || row?.holder.kind !== "mate",
        tone: row?.tone,
      };
    }),
    inReview: sections.inReview.length,
  };
}

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | line !== told || !told.status.display → !told.status.display
it("MN554: A change its Mate or a crew's run is at work on, where its card stands it a Draft (a crew's run in an accepted change too), asks nobody: its Board row stands in progress saying who is changing it, with no press, while the Draft beside it still asks; breaks: the Board asks the reader to accept or merge a change still being changed", () => {
  const { board, inReview } = atWorkDrafts();
  expect(board[0]).toEqual({ word: "Wren is working", asks: false, tone: "busy" });
  expect(board[1]?.asks).toBe(true);
  expect([board[2], inReview]).toEqual([
    { word: "Night shift is working on it", asks: false, tone: "busy" },
    0,
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | ask !== undefined && !held → ask !== undefined
it("MN-REPAIRS: An accepted change its Mate repairs stands on the Board in review, where its card stands it, saying who is fixing it, with no press; breaks: the Board asks for a merge, or lists the change among the Drafts, while its card says its Mate is fixing it", () => {
  const change = { ...literals.colleague[1]!, mateProjectId: "wren" };
  const key = changeWorkKey(change.number);
  const { inProgress, inReview } = overviewSections({
    changes: [flowChange(withWork(change), "https://hq.example")],
    workAsks: new Map([[key, { kind: "merge", since: "2026-01-15T08:15:00.000Z" }]]),
    marks: {
      [key]: {
        title: change.title,
        stop: 2,
        word: "Wren is fixing it",
        named: {
          source: change.said,
          ink: "busy",
          rung: "busy",
          words: "Working",
          status: { kind: "building", word: "Wren is fixing it", sentence: "Working" },
        },
        tone: "busy",
        rung: "busy",
        waits: false,
        now: "said",
      },
    },
    mateOf: () => ({ name: "Wren", mine: true }),
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  expect(inProgress).toEqual([]);
  expect(inReview.map(({ status, button }) => [status.word, button])).toEqual([
    ["Wren is fixing it", undefined],
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | const line = repair ? told : markedLine → const line = markedLine
it("MN-REPAIRHELD: A change whose repository GitHub holds keeps asking for its repair on the Board while its Mate works on a newer Draft of it; breaks: the Board says only that the Mate is working and the reader never learns GitHub must be connected again", () => {
  const change = {
    ...literals.author[1]!,
    ...standingLiterals.blockedGitHubDisconnected,
    mateWork: { at: "changing", seen: null } as const,
  };
  const key = changeWorkKey(change.number);
  const ask = { kind: "reconnect", since: change.updatedAt } as const;
  const listed = withWork({
    ...change,
    said: { ...change.said, may: [{ act: "accept", basis: "newer" }] },
  } as HqChange);
  const { inReview } = overviewSections({
    changes: [flowChange({ ...listed, work: { ...listed.work!, ask } }, "https://hq.example")],
    workAsks: new Map(),
    marks: {
      [key]: {
        title: change.title,
        stop: 2,
        word: "Working",
        tone: "busy",
        rung: "busy",
        waits: false,
        named: {
          source: listed.said,
          ink: "busy",
          rung: "busy",
          words: "Working",
          status: { kind: "building", word: "Working", sentence: "Working" },
        },
        now: "said",
      },
    },
    mateOf: () => ({ name: "Wren", mine: true }),
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  expect(inReview.map(({ need, button, status }) => [need, button, status.word])).toEqual([
    ["reconnect", "Review", "GitHub disconnected"],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | now.moving ? "busy" : "quiet" → "quiet"
it("MN555: An open change's Board row stands in the ink its card stands it (its mark), failed only where its card stands failed; breaks: the Board inks a change red that clashes with main for a reader it does not ask, while its card, its token and its pill row stand it In review", () => {
  const clash = changeDetailLiteral(
    navigationStandingLiteral(5, "Footer links", {
      ...standingLiterals.conflictReader,
      said: standingLiterals.conflictTold.said,
      // HQ tells its Mate at once: bringing main in is its next move.
      next: { who: "mate", move: "merge-main" },
    }),
  );
  const failed = changeDetailLiteral(
    navigationStandingLiteral(6, "Contact form", standingLiterals.rebuildFailedReader),
  );
  const { inReview } = read([clash, failed], "lee");
  expect(inReview.map(({ pull, tone }) => [pull.number, tone])).toEqual([
    [6, "failed"],
    [5, "busy"],
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |     if (item.kind !== "change" || (count.get(titleOf(item)) ?? 0) < 2) continue; →     if (item.kind !== "change") continue;
it("MN-SHARED-TITLE: A change row whose title another row on the Board bears names its repositories beside its title, and a title the Board holds once names none; breaks: two rows read Set up the pooled parts with nothing telling the api one from the web one", () => {
  const change = (key: string, title: string, repos: ReadonlyArray<string>) =>
    ({
      kind: "change",
      key,
      change: { title, pull: { repos: repos.map((repo) => ({ repo })) } },
    }) as const;
  const parts = sharedTitleParts([
    change("c1", "Set up the pooled parts", ["api"]),
    change("c3", "Set up the pooled parts", ["web"]),
    change("c5", "Add web page showing API greeting", ["web"]),
  ]);
  expect([parts.get("c1"), parts.get("c3"), parts.get("c5")]).toEqual(["api", "web", undefined]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | if (pull.merged) return []; → if (pull.merged || pull.kind === "recipe") return [];
it("MN-RECIPEBOARD: An open recipe change HQ's Work lists stands on the Board in the lane of its standing with the presses of a code change; breaks: an open Setup files change that waits on the reader is on no Board column", () => {
  const lanes = (changes: ReadonlyArray<HqChange>) => {
    const { inProgress, inReview } = read(changes);
    const rows = (lane: ReadonlyArray<BoardChangeRow>) =>
      lane.map(({ pull, button, state }) => ({ number: pull.number, button, state }));
    return { inProgress: rows(inProgress), inReview: rows(inReview) };
  };
  const code = literals.readers.author;
  const recipe = code.map((change) => ({
    ...change,
    repos: change.repos.map((entry) => ({ ...entry, repo: RECIPE_REPO })),
  }));
  expect(lanes(recipe)).toEqual(lanes(code));
  const { inProgress, inReview } = lanes(recipe);
  expect([...inProgress, ...inReview].map(({ number }) => number).toSorted()).toEqual([24, 25]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | ...(outside ? { outsideRelease: true as const } : {}), → ...{},
it("MN-MERGEDCOUNT: Merged lists the merged changes HQ stands in no release, each saying Not in the release; breaks: the Board lists five merged changes while the Release card says 3 wait, and nothing says which ones it leaves out", () => {
  const [, change] = literals.author;
  const mergedAt = "2026-12-01T10:00:00Z";
  const merged = (number: number, release: "carried" | "pending" | null) => ({
    ...flowChange({ ...change, number, mergedAt, state: "merged" as const }, "https://hq.example"),
    work: {
      key: `c:${String(number)}`,
      title: "Work title",
      state: "merged" as const,
      stands: { stage: false, release, reason: null, liveIn: null, since: null },
    },
  });
  const sections = overviewSections({
    changes: [merged(8, "carried"), merged(7, null), merged(3, "pending"), merged(1, null)],
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  const lane = boardLanes(
    { state: "known", board: boardOf([], 0, {}) },
    { state: "known", sections },
    new Set(),
    Date.parse(mergedAt),
  ).lanes.find(({ id }) => id === "merged");
  expect(
    lane?.items.map((item) => [
      item.key,
      item.kind === "change" ? (rowLook({ item, age: "" }).word?.text ?? null) : "task",
    ]),
  ).toEqual([
    ["#8", null],
    ["#7", "Not in the release"],
    ["#3", null],
    ["#1", "Not in the release"],
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | anyRelease && (work.change.release → (work.change.release
it("MN-NORELEASE: A merged change says nothing of a release where Mate releases to no production, outside Mate or in another organization; breaks: every merged change says it is not in the release beside a Release card that says there can be none", () => {
  const [, change] = literals.author;
  const mergedAt = "2026-12-01T10:00:00Z";
  const merged = (number: number, reason: "outside-production" | "not-production") => ({
    ...flowChange({ ...change, number, mergedAt, state: "merged" as const }, "https://hq.example"),
    work: {
      key: `c:${String(number)}`,
      title: "Work title",
      state: "merged" as const,
      stands: { stage: false, release: null, reason, liveIn: null, since: null },
    },
  });
  const sections = overviewSections({
    changes: [merged(8, "outside-production"), merged(7, "not-production")],
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  const lane = boardLanes(
    { state: "known", board: boardOf([], 0, {}) },
    { state: "known", sections },
    new Set(),
    Date.parse(mergedAt),
  ).lanes.find(({ id }) => id === "merged");
  expect(
    lane?.items.map((item) => [
      item.key,
      item.kind === "change" ? (rowLook({ item, age: "" }).word?.text ?? null) : "task",
    ]),
  ).toEqual([
    ["#8", null],
    ["#7", "Not in the release"],
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | versions.length > 0 || versionsMore; → versions.length > 0;
it("MN-PICK-OLDER: Live offers its versions while older ones may still be read, also where none of the newest ten went live, and none where there is nothing to read; breaks: after ten releases that did not go live the older live versions cannot be reached", () => {
  expect([
    offersLivePick([], true),
    offersLivePick([{ tag: "v0.1.0" }], false),
    offersLivePick([], false),
  ]).toEqual([true, true, false]);
});
