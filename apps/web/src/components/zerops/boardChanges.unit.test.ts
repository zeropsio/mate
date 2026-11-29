import { flowChange } from "@t3tools/client-runtime/zerops";
import {
  mateWorkLiterals,
  overviewStandingLiterals as literals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { expect, it } from "vite-plus/test";

import {
  boardChangesCaption,
  boardChangesLine,
  overviewSections,
  type BoardChangeRow,
} from "./projectAutomation/boardChanges.logic";
import type { BoardView } from "./projectAutomation/boardView";
import { boardLanes, boardOf } from "./projectAutomation/taskBoard.logic";
import { pageChanges } from "./project/projectPage.logic";
import { lineChangeKey, projectLine } from "./system/projectLine.logic";

const { mates } = literals;
const read = (
  changes: ReadonlyArray<HqChange> | undefined,
  userId = "dana",
  failed = false,
  workReports?: Parameters<typeof overviewSections>[0]["workReports"],
) =>
  overviewSections({
    changeReadFailed: failed,
    changes: changes?.map((change) => flowChange(change, "https://hq.example")),
    mateOf: (projectId) => {
      const mate = mates.find((mate) => mate.projectId === projectId);
      return mate === undefined ? undefined : { name: mate.name, mine: mate.owner === userId };
    },
    workReports,
    reader: { userId, person: () => undefined, clock: (at) => at },
  });
const numbers = (rows: ReadonlyArray<BoardChangeRow>) => rows.map(({ pull }) => pull.number);

const readers = [
  { id: "dana", changes: literals.readers.author, counts: [2, 1, 1], waiting: [25] },
  { id: "sam", changes: literals.readers.conflictAuthor, counts: [2, 1, 0], waiting: [24] },
  { id: "lee", changes: literals.readers.colleague, counts: [2, 0, 1], waiting: [] },
] as const;

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | asks ? "waits" : isStuck(pull) → asks && !isStuck(pull) ? "waits" : isStuck(pull)
it("MN200: The same open changes have one waiting or stuck bead per reader", () => {
  for (const { id, changes, counts, waiting } of readers) {
    const { track } = read(changes, id);
    expect([track?.open, track?.waits, track?.stuck]).toEqual(counts);
    expect(
      track?.beads.filter((bead) => bead.kind === "waits").map(({ pull }) => pull.number),
    ).toEqual(waiting);
    expect(track?.beads.filter((bead) => bead.kind === "stuck")).toHaveLength(counts[2]);
  }
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | } else if (accepted) { → } if (accepted) {
it("MN201: Each item asking this reader appears once and contributes one For you row", () => {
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

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | const complete = read.length === input.changes?.length; → const complete = read.length === (input.changes?.length ?? 0);
it("MN202: An unread or failed HQ read cannot announce an empty changes track", () => {
  expect(read(undefined).track).toBeUndefined();
  const [{ standing: _standing, ...change }] = literals.readers.author;
  expect(read([change]).track).toBeUndefined();
  expect(read([], "dana", true).track).toBeUndefined();
  expect(read([]).track).toMatchObject({ open: 0, waits: 0, stuck: 0, drafts: 0, beads: [] });
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | if (draft !== null) { → if (draft !== null && accepted) {
it("MN204: An admitted Draft draws a dashed bead and a waiting ring is specific to the addressee", () => {
  const mark = (track: ReturnType<typeof read>["track"]) =>
    track?.beads.map(({ pull, kind }) => [pull.number, kind]);
  const author = read(literals.legend).track;
  expect(mark(author)).toEqual([
    [27, "draft"],
    [23, "solid"],
    [24, "stuck"],
    [25, "waits"],
  ]);
  expect(author).toMatchObject({ open: 3, waits: 1, stuck: 1, drafts: 1 });

  const colleague = read(literals.readers.colleague, "lee").track;
  expect(mark(colleague)).toEqual([
    [25, "solid"],
    [24, "stuck"],
  ]);
  expect(colleague).toMatchObject({ waits: 0, drafts: 0 });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | !row.changeKeys?.some((key) => keys.has(key)) → row.changeKeys?.some((key) => keys.has(key))
it("MN205: The Board puts waiting changes and tasks in one lane and gives a linked review task one row through its listed change", () => {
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
  const cases = [
    {
      tasks: known,
      changes: read(literals.readers.author),
      lanes: [
        ["waiting", 2, [25], ["question"], 0],
        ["review", 2, [24], ["other-repo"], 0],
      ],
    },
    {
      tasks: known,
      changes: read(literals.readers.conflictAuthor, "sam"),
      lanes: [
        ["waiting", 2, [24], ["question"], 0],
        ["review", 2, [25], ["other-repo"], 0],
      ],
    },
    {
      tasks: known,
      changes: read(undefined),
      lanes: [
        ["waiting", 1, [], ["question"], 0],
        ["review", 2, [], ["layout-task", "other-repo"], 0],
      ],
    },
    {
      tasks: reading,
      changes: read(literals.readers.author),
      lanes: [
        ["waiting", 1, [25], [], 1],
        ["review", 1, [24], [], 0],
      ],
    },
  ];
  for (const { tasks, changes, lanes } of cases) {
    expect(
      boardLanes(tasks, changes, new Set()).map((lane) => [
        lane.id,
        lane.count,
        numbers(lane.changes),
        lane.tasks.map((row) => row.id),
        lane.placeholders,
      ]),
    ).toEqual(lanes);
  }
  expect(board.lanes.review.map((row) => row.id)).toEqual(["layout-task", "other-repo"]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | asks || (line.draft && line.presses.length === 0) → line.draft && line.presses.length === 0
it("MN206: Review is the press on the requested merger's waiting row and the other change opens from the open section", () => {
  const { waiting, inReview } = read(literals.merger, "ada");
  expect(waiting.map(({ pull, press }) => [pull.number, press])).toEqual([[25, "Review"]]);
  expect(inReview.map(({ pull, press }) => [pull.number, press])).toEqual([[23, null]]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | const inReview = [...open, ...drafts] → const inReview = [...drafts, ...open]
it("MN207: In review lists open changes newest first followed by visible Drafts", () => {
  const { inReview } = read(literals.legend);
  expect(numbers(inReview)).toEqual([24, 23, 27]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | key: accepted ? `${key}:draft` : key, → key,
it("MN208: An accepted change with a newer draft has separate beads and a single waiting row", () => {
  const { track, waiting, inReview } = read(literals.newerWork);
  expect(track).toMatchObject({ open: 1, waits: 1, stuck: 0, drafts: 1 });
  expect(track?.beads.map(({ key, kind }) => [key, kind])).toEqual([
    ["web#25:draft", "draft"],
    ["web#25", "waits"],
  ]);
  expect(numbers(waiting)).toEqual([25]);
  expect(inReview).toEqual([]);

  const colleague = read(literals.newerWorkColleague, "lee");
  expect(colleague.track).toMatchObject({ open: 1, waits: 0, stuck: 0, drafts: 1 });
  expect(colleague.track?.beads.map(({ key, kind }) => [key, kind])).toEqual([
    ["web#25:draft", "draft"],
    ["web#25", "solid"],
  ]);
  expect(colleague.waiting).toEqual([]);
  expect(numbers(colleague.inReview)).toEqual([25]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | const accepted = change !== null || pull.acceptedVersion !== undefined; → const accepted = change !== null;
it("MN209: A Rebuild keeps its accepted change in open while HQ withholds its standing", () => {
  const { track, inReview } = read(literals.rebuilding);
  expect(track).toMatchObject({ open: 1, waits: 0, stuck: 0, drafts: 0 });
  expect(track?.beads[0]?.kind).toBe("solid");
  expect(numbers(inReview)).toEqual([25]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | pull.pullRequest?.checks === "failing" → pull.pullRequest?.checks === "pending"
it("MN210: Failed GitHub checks and failed Rebuilds draw stuck beads for the reader they do not ask", () => {
  const { track, waiting } = read(literals.checksAndRebuild, "lee");
  expect(track).toMatchObject({ open: 2, waits: 0, stuck: 2 });
  expect(track?.beads.map(({ kind }) => kind)).toEqual(["stuck", "stuck"]);
  expect(waiting.length).toBe(0);
  const branches = read(literals.stuckBranches, "lee");
  expect(branches.track).toMatchObject({ open: 2, waits: 0, stuck: 2 });
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | asks || (line.draft && line.presses.length === 0) → asks
it("MN211: A shared Draft is counted for each reader and offers View to a colleague with no HQ presses", () => {
  const author = read(literals.author);
  const colleague = read(literals.colleague, "lee");
  const cases = [
    { track: author.track, waits: 2, accepted: "waits" },
    { track: colleague.track, waits: 0, accepted: "solid" },
  ];
  for (const { track, waits, accepted } of cases) {
    expect(track).toMatchObject({ open: 1, waits, stuck: 0, drafts: 1 });
    expect(track?.beads.map(({ pull, kind }) => [pull.number, kind])).toEqual([
      [26, "draft"],
      [25, accepted],
    ]);
  }
  expect(numbers(author.waiting)).toEqual([26, 25]);
  expect(colleague.waiting).toEqual([]);
  expect(colleague.inReview.map(({ pull, press }) => [pull.number, press])).toEqual([
    [25, null],
    [26, "View"],
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | input.mateOf?.(projectId)?.mine === true → input.mateOf?.(projectId) !== undefined
it("MN218: The Board counts Draft rows for every reader and separately counts work without a Draft for its Mate's owner", () => {
  const workReports = { wren: { work: mateWorkLiterals.list, linked: true } };
  const cases = [
    {
      userId: "dana",
      changes: [literals.author[0]],
      caption: "1 waits on you · 1 draft · 2 not a draft yet",
      beads: [undefined, undefined, 26],
      waiting: [26],
      inReview: [],
    },
    {
      userId: "lee",
      changes: [literals.colleague[0]],
      caption: "1 draft",
      beads: [26],
      waiting: [],
      inReview: [26],
    },
    {
      userId: "dana",
      changes: [],
      caption: "2 not a draft yet",
      beads: [undefined, undefined],
      waiting: [],
      inReview: [],
    },
    {
      userId: "lee",
      changes: [],
      caption: "Nothing waits for review",
      beads: [],
      waiting: [],
      inReview: [],
    },
  ];
  for (const scenario of cases) {
    const { track, waiting, inReview } = read(
      scenario.changes,
      scenario.userId,
      false,
      workReports,
    );
    const [line] = boardChangesLine(track, undefined, () => undefined).segments;
    expect(line?.caption.map(({ text }) => text).join("")).toBe(scenario.caption);
    expect(line?.beads.map(({ mark, pull }) => [mark, pull?.number])).toEqual(
      scenario.beads.map((number) => ["work", number]),
    );
    expect(numbers(waiting)).toEqual(scenario.waiting);
    expect(numbers(inReview)).toEqual(scenario.inReview);
  }
});

// witness: apps/web/src/components/zerops/system/projectLine.logic.ts | caption: workCaption.caption, → caption: workCaption.short,
it("MN226: The project page and the Board say one changes caption", () => {
  const cases = [
    { userId: "dana", changes: [literals.author[0]], caption: "1 waits on you · 1 draft" },
    { userId: "dana", changes: literals.author, caption: "1 open · 2 wait on you · 1 draft" },
    {
      userId: "lee",
      changes: [literals.colleague[1], literals.merger[1]],
      caption: "2 open",
    },
  ];
  for (const { userId, changes, caption } of cases) {
    const { track, waiting } = read(changes, userId);
    const flow = {
      mates: [],
      stages: [],
      production: { kind: "absent" as const },
      pullRequests: changes.map((change) => ({ pull: flowChange(change, "https://hq.example") })),
    };
    const project = projectLine({
      flow,
      places: [],
      tintOf: () => undefined,
      changes: pageChanges({ flow, read: undefined }),
      changesKnown: true,
      waiting: new Set(waiting.map(({ pull }) => lineChangeKey(pull))),
      release: { view: { kind: "none" }, ready: undefined },
      workCaption: boardChangesCaption(track),
    });
    const board = boardChangesLine(track, undefined, () => undefined);
    expect(project.segments[0]?.caption).toEqual(board.segments[0]?.caption);
    expect(project.segments[0]?.caption.map(({ text }) => text).join("")).toBe(caption);
  }
});
