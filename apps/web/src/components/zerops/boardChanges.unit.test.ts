import { BUILD_SUMMARY_WORDS, flowChange } from "@t3tools/client-runtime/zerops";
import { overviewStandingLiterals as literals } from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { expect, it } from "vite-plus/test";

import { overviewSections, type BoardChangeRow } from "./projectAutomation/boardChanges.logic";
import type { BoardView } from "./projectAutomation/boardView";
import {
  boardLanes,
  boardOf,
  boardStagesOf,
  changeLine,
  rowLine,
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

function stageLines(environments: Parameters<typeof boardStagesOf>[1]) {
  const { changes, stageTask } = boardStageEvidence;
  const stages = boardStagesOf(changes, environments);
  const sections = overviewSections({
    changes: changes.map((change) => flowChange(change, "https://hq.example")),
    reader: { person: () => undefined, clock: (at) => at },
    releaseOf: () => "waiting",
  });
  const now = Date.parse("2026-01-20T08:15:00Z");
  const board = boardOf([stageTask], now, { released: () => "waiting" });
  const { lanes } = boardLanes({ state: "known", board }, sections, new Set(), now, stages);
  const items = lanes.find(({ id }) => id === "main")?.items ?? [];
  return new Map(
    items.map((item) =>
      item.kind === "task"
        ? [stageTask.change.number, rowLine(item.row, { kind: "idle" }, null, stages)]
        : [item.change.pull.number, changeLine(item.change, item.stage)],
    ),
  );
}

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | if (linked.includes("building")) return "building"; → if (linked.includes("building")) return "live";
it("MN320: The Board gives a queued or building Stage deploy to its merged change's own row as the jobs arrive; breaks: a task reports Stage is live while its deploy runs", () => {
  const unread = stageLines(undefined);
  const read = stageLines(boardStageEvidence.environments);
  expect([...unread.keys()]).toEqual([...read.keys()]);
  expect(unread.get(32)).not.toContainEqual({ text: BUILD_SUMMARY_WORDS.stage.building });
  expect(read.get(31)?.at(-1)).toEqual({ text: BUILD_SUMMARY_WORDS.stage.waiting });
  expect(read.get(32)?.at(-1)).toEqual({ text: BUILD_SUMMARY_WORDS.stage.building });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | text: BUILD_SUMMARY_WORDS.stage[stage], → text: BUILD_SUMMARY_WORDS.stage[stage === "live" ? "building" : stage],
it("MN321: The Board marks the merged change whose Stage deploy went live while it still waits for Production; breaks: the completed Stage deploy still looks underway", () => {
  const lines = stageLines(boardStageEvidence.environments);
  expect(lines.get(33)?.at(-1)).toEqual({ text: BUILD_SUMMARY_WORDS.stage.live });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | ...(stage === "failed" ? { tone: "attention" } : {}), → ...(stage === "failed" ? { tone: "failed" } : {}),
it("MN322: The Board marks the failed Stage deploy with attention on its own merged change; breaks: a Stage failure looks like a failed task", () => {
  const lines = stageLines(boardStageEvidence.environments);
  expect(lines.get(34)?.at(-1)).toEqual({
    text: BUILD_SUMMARY_WORDS.stage.failed,
    tone: "attention",
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | case "rebuilding": → case "mergeable":
it("MN323: The Board shows the Preview underway for both Accept and a rebuild; breaks: the review title takes the place of the rebuild's row summary", () => {
  const { inReview } = read(boardPreviewChanges);
  for (const number of [41, 42]) {
    const row = inReview.find(({ pull }) => pull.number === number);
    expect(row === undefined ? [] : changeLine(row)).toContainEqual({
      text: BUILD_SUMMARY_WORDS.preview.building,
    });
  }
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | text: BUILD_SUMMARY_WORDS.preview.failed[phrase === "failed" ? "accept" : "rebuild"], → text: BUILD_SUMMARY_WORDS.preview.failed.rebuild,
it("MN324: The Board marks a failed Accept in For you as a failure on the Preview; breaks: a failed Accept reads as a failed try on the current main", () => {
  const row = read(boardPreviewChanges).waiting.find(({ pull }) => pull.number === 43);
  expect(row === undefined ? [] : changeLine(row)).toContainEqual({
    text: BUILD_SUMMARY_WORDS.preview.failed.accept,
    tone: "attention",
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | text: BUILD_SUMMARY_WORDS.preview.failed[phrase === "failed" ? "accept" : "rebuild"], → text: BUILD_SUMMARY_WORDS.preview.failed.accept,
it("MN325: The Board marks a failed rebuild as a failure on the current main; breaks: a reader is told their previously accepted Preview failed", () => {
  const row = read(boardPreviewChanges).inReview.find(({ pull }) => pull.number === 44);
  expect(row === undefined ? [] : changeLine(row)).toContainEqual({
    text: BUILD_SUMMARY_WORDS.preview.failed.rebuild,
    tone: "attention",
  });
});

const readers = [
  { id: "dana", changes: literals.readers.author, counts: [2, 1, 1], waiting: [25] },
  { id: "sam", changes: literals.readers.conflictAuthor, counts: [2, 1, 0], waiting: [24] },
  { id: "lee", changes: literals.readers.colleague, counts: [2, 0, 1], waiting: [] },
] as const;

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts |         button: asks ? line.button : undefined, →         button: line.button,
it("MN261: The Board offers Review for the author's ready Draft in its box; a row in review offers no press and names who moves next, a colleague's Draft its author; breaks: a row in review invites the reader to a move that is someone else's, or leaves unsaid whose move it is", () => {
  const { waiting } = read(literals.author);
  const [draft, change] = literals.author;
  expect(waiting.map(({ pull, button }) => [pull.number, button])).toEqual([
    [draft.number, "Review"],
  ]);
  const { inReview } = overviewSections({
    changes: literals.colleague.map((change) =>
      flowChange(
        change.standing?.draft === null
          ? change
          : { ...change, next: { who: ["sam"], move: "accept" } },
        "https://hq.example",
      ),
    ),
    reader: {
      userId: "lee",
      person: (id) => (id === "sam" ? "Sam" : id === "dana" ? "Dana" : undefined),
      clock: (at) => at,
    },
  });
  expect(inReview.map(({ pull, button }) => [pull.number, button])).toEqual([
    [change.number, undefined],
    [draft.number, undefined],
  ]);
  expect(inReview[0]?.next).toBeDefined();
  expect(inReview[1]?.next).toContain("Sam");
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | else if (accepted) open.push(row); → if (accepted) open.push(row);
it("MN201: Each change that asks this reader appears once, in the box of the Board and never also under In review; breaks: the reader sees the same change twice, or misses the one that asks them", () => {
  for (const { id, changes, waiting: expected } of readers) {
    const { waiting, inReview } = read(changes, id);
    expect(numbers(waiting)).toEqual(expected);
    expect(numbers(inReview).toSorted()).toEqual(
      [24, 25].filter((number) => !(expected as readonly number[]).includes(number)),
    );
    expect(
      numbers(inReview).filter((number) => (expected as readonly number[]).includes(number)),
    ).toEqual([]);
  }
  const { waiting, inReview } = read(literals.drafts);
  expect(numbers(waiting)).toEqual([27, 26, 25]);
  expect(inReview).toEqual([]);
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
  expect([numbers(partly.waiting), numbers(partly.inReview)]).toEqual([[], []]);
  const whole = sections(pulls);
  expect(whole.waiting.length + whole.inReview.length).toBe(2);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const tasks = (lanes?.[lane.id] ?? []).filter((row) => !absorbed.has(row.id)); → const tasks = lanes?.[lane.id] ?? [];
it("MN205: The Board's box holds its Mates' questions, then the changes that ask the reader; a change and the task it became are one row, in the box or under In review, and the task leaves the lane it stood in; breaks: the reader sees a task and its change as two pieces of work, or a question to them below the fold", () => {
  const task: HqAppTask = {
    id: "layout-task",
    title: "Layout",
    label: "Board",
    url: null,
    // In review is HQ's word for a task whose linked change is open (`with=review`).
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
    { viewerId: "dana" },
  );
  const known = { state: "known", board } as const;
  const reading: BoardView["read"] = {
    state: "reading",
    predicted: {
      waiting: 1,
      progress: 0,
      review: 0,
      queued: 0,
      main: 0,
      live: 0,
      final: 0,
      done: 0,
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
      lanes: [["review", ["#24 layout-task", "other-repo"]]],
    },
    {
      tasks: known,
      changes: read(literals.readers.conflictAuthor, "sam"),
      box: [["question", "#24 layout-task"], 0],
      lanes: [["review", ["#25", "other-repo"]]],
    },
    {
      tasks: known,
      changes: read(undefined),
      box: [["question"], 0],
      lanes: [["review", ["layout-task", "other-repo"]]],
    },
    {
      tasks: reading,
      changes: read(literals.readers.author),
      box: [["#25"], 1],
      lanes: [["review", ["#24"]]],
    },
  ];
  for (const { tasks, changes, box, lanes } of cases) {
    const board = boardLanes(tasks, changes, new Set());
    expect([board.box.items.map(said), board.box.placeholders]).toEqual(box);
    expect(board.lanes.map((lane) => [lane.id, lane.items.map(said)])).toEqual(lanes);
  }
  expect(board.lanes.review.map((row) => row.id)).toEqual(["layout-task", "other-repo"]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | return { waiting, inReview: [...open, ...drafts], merged }; → return { waiting, inReview: [...drafts, ...open], merged };
it("MN207: In review lists the open changes newest first, then the Drafts the reader may see; breaks: an old change sits above the one just accepted, or a Draft above work ready to merge", () => {
  const { inReview } = read(literals.legend);
  expect(numbers(inReview)).toEqual([24, 23, 27]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | const accepted = change !== null || pull.acceptedVersion !== undefined; → const accepted = change !== null;
it("MN209: A Rebuild keeps its accepted change under In review while HQ withholds its standing; breaks: a change being rebuilt drops off the Board until its build ends", () => {
  const { waiting, inReview } = read(literals.rebuilding);
  expect([numbers(waiting), numbers(inReview)]).toEqual([[], [25]]);
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts |     phrase === "base-dropped" || →     phrase === "sending-diverged" ||
it("MN210: A change with failed GitHub checks or a failed Rebuild, or one whose branch is stuck, says where it stands in the attention ink for a reader it does not ask; breaks: a change that cannot move on reads like any other open change", () => {
  const { waiting, inReview } = read(literals.checksAndRebuild, "lee");
  expect(waiting).toEqual([]);
  expect(inReview.map(({ stuck }) => stuck)).toEqual([true, true]);
  expect(read(literals.stuckBranches, "lee").inReview.map(({ stuck }) => stuck)).toEqual([
    true,
    true,
  ]);
  expect(read(literals.readers.colleague, "lee").inReview.map(({ stuck }) => stuck)).toContain(
    false,
  );
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | (pull) => !pull.merged && (pull.heldBy === undefined || pull.acceptedVersion !== undefined), → (pull) => !pull.merged,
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
  expect([...numbers(sections(false).inReview), ...numbers(sections(false).waiting)]).toEqual([
    change.number,
  ]);
  expect(boardLanes(board, sections(false), new Set()).lanes.map(({ id }) => id)).toEqual([
    "review",
  ]);
  expect(
    boardLanes(board, sections(true), new Set(), Date.parse(mergedAt)).lanes.map(
      ({ id, items }) => [id, items.map(({ key }) => key)],
    ),
  ).toEqual([
    ["review", [`${change.repo}#${String(change.number)}`]],
    ["main", [`${change.repo}#30`]],
    ["live", [`${change.repo}#31`]],
  ]);
});
