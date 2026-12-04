import {
  boardWaits,
  hqNavigation,
  inventoryPlacements,
  makeAccountStore,
} from "@t3tools/client-runtime/data";
import { ConversationRow, EnvironmentId, ThreadId, TurnId } from "@t3tools/contracts";
import { currentWorkLine, mateDot } from "@t3tools/client-runtime/zerops";
import {
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { changeWorkKey, type HqWorkAsk } from "@t3tools/shared/hqWork";
import type { CrewDigest } from "@t3tools/shared/mateLink";
import { AtomRegistry } from "effect/reactivity";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import {
  matePlacement,
  projectApp,
  projectEvidence,
  projectFixtureOrg,
} from "~/design/project-page.fixtures";
import { rowAgentActivity, threadAgentActivity } from "../../zerops/agentActivity.ts";
import {
  mateWaitLine,
  mateReviewWait,
  needsYou,
  reviewWork,
  waitLabel,
  waitingPhrase,
  type NeedsYouActivity,
  type NeedsYouMate,
  type WaitingMateItem,
} from "../../zerops/waiting.logic.ts";
import { projectWaitWords } from "./projects/projectCard.logic";

const DAY = Date.parse("2026-11-27T00:00:00Z");

const asking: NeedsYouActivity = {
  threadId: ThreadId.make("t-fen"),
  kind: "input",
  face: "needs",
  snippet: undefined,
  pausedUntil: undefined,
  question: "Stripe or Adyen?",
};

const crew = (over: Partial<CrewDigest>): CrewDigest => ({
  crewmates: [
    {
      handle: "fable",
      displayName: "Fable",
      tint: "violet",
      lead: true,
      threadId: null,
      threadKind: "working",
      loginKey: null,
    },
    {
      handle: "sol",
      displayName: "Sol",
      tint: "sky",
      lead: false,
      threadId: null,
      threadKind: "idle",
      loginKey: null,
    },
  ],
  attention: [],
  readyTasks: [],
  personLands: true,
  ...over,
});

const mate = (over: Partial<NeedsYouMate>): NeedsYouMate => ({
  projectId: "fen",
  name: "Fen",
  tint: "coral",
  shape: "gem",
  connected: true,
  mine: true,
  activity: undefined,
  ...over,
});

const keysOf = (mates: ReadonlyArray<NeedsYouMate>) =>
  needsYou({ mates, order: [], releases: [], dayStart: DAY }).items.map((item) => item.key);

// witness: apps/web/src/zerops/waiting.logic.ts | activity.usageLimited !== true; → true;
it("MN371: Needs you leaves out a Mate sleeping at a usage limit, whether the client follows its shell or its engine row; breaks: only one device asks the person to act on a pause", () => {
  const environmentId = EnvironmentId.make("env-1");
  const now = "2026-11-27T00:00:00Z";
  const thread = {
    id: ThreadId.make("main"),
    environmentId,
    title: "Work on payments",
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    interactionMode: "default",
    latestUserMessageAt: null,
    latestTurn: null,
    session: { status: "error", lastError: "Claude usage limit reached." },
    updatedAt: now,
  } as const;
  const row = Schema.decodeUnknownSync(ConversationRow)({
    conversationId: "main",
    agent: null,
    revision: { environmentId, epoch: 1, seq: 1 },
    state: { kind: "paused", resetsAt: null },
    activeRunId: null,
    latestRun: null,
    subject: "Work on payments",
    snippet: null,
    at: DAY,
    askedAt: null,
  });
  const following = threadAgentActivity(thread, now, DAY);
  const relayed = rowAgentActivity(row, environmentId, now, DAY);
  expect([following.kind, relayed.kind]).toEqual(["failed", "idle"]);
  for (const activity of [following, relayed]) {
    expect(activity.usageLimited).toBe(true);
    expect(keysOf([mate({ activity })])).toEqual([]);
  }
  const failed = threadAgentActivity(
    { ...thread, session: { status: "error", lastError: "Model not found." } },
    now,
    DAY,
  );
  const needs = needsYou({
    mates: [mate({ activity: failed })],
    order: [],
    releases: [],
    dayStart: DAY,
  });
  expect(needs.items).toMatchObject([{ key: "m:fen", kind: "failed", mate: { kind: "failed" } }]);
});

// witness: apps/web/src/zerops/waiting.logic.ts | if (crew === undefined || !crew.current || !mate.mine) return []; → if (crew === undefined || !crew.current) return [];
it("MN119: A crewmate's question on the viewer's own Mate stands as its own item beside the Mate's own question, and a colleague's Mate's crew asks nothing of the viewer; breaks: the person never hears their crew is blocked, or is asked to answer for a colleague's crew", () => {
  const blocked = crew({ attention: [{ id: "a1", kind: "question", handle: "fable" }] });
  const reviewable = () => true;
  expect(
    keysOf([
      mate({ activity: asking, crew: { digest: blocked, current: true, reviewable } }),
      mate({
        projectId: "ada",
        name: "Ada",
        mine: false,
        crew: { digest: blocked, current: true, reviewable },
      }),
    ]),
  ).toEqual(["m:fen", "c:fen:r:a1"]);
});

// witness: apps/web/src/zerops/waiting.logic.ts | const ready = crew.digest.personLands ? crew.digest.readyTasks : []; → const ready = crew.digest.readyTasks;
it("MN120: Finished crew work waits on the viewer once per task, only where the viewer adds it to the Mate's code themselves and may review it, and never again as the crew's ready row; breaks: the person is asked to add work the crew adds itself, or the same work twice", () => {
  const ready = {
    attention: [{ id: "a2", kind: "ready-to-land", handle: "sol" }],
    readyTasks: [
      { id: "t1", owner: "sol" },
      { id: "t2", owner: "sol" },
    ],
  };
  const reviewable = (taskId: string) => taskId === "t1";
  expect(
    keysOf([
      mate({ crew: { digest: crew(ready), current: true, reviewable } }),
      mate({
        projectId: "ada",
        name: "Ada",
        crew: { digest: crew({ ...ready, personLands: false }), current: true, reviewable },
      }),
    ]),
  ).toEqual(["c:fen:t:t1"]);
});

// witness: apps/web/src/zerops/waiting.logic.ts | wait === undefined && → true &&
it("MN121: An automated Mate's task waiting for an answer waits on the viewer only while the Mate's conversation says nothing of its own; breaks: the one question is counted twice", () => {
  const task = { id: "k1", title: "Fix the invoice total", url: null, waiting: true as const };
  expect(
    keysOf([mate({ task }), mate({ projectId: "ada", name: "Ada", activity: asking, task })]),
  ).toEqual(["t:fen:k1", "m:ada"]);
});

// witness: apps/web/src/zerops/waiting.logic.ts | const finishedToday = (at: string) => Date.parse(at) >= input.dayStart; → const finishedToday = (at: string) => Date.parse(at) >= 0;
it("MN433: Running counts the working chats of the viewer's own Mates while their word is of now, and their working crewmates; done today counts the turns they finished since the day began; breaks: yesterday's work or a colleague's is counted as the person's today", () => {
  const results = [
    { completedAt: "2026-11-27T08:00:00Z" },
    { completedAt: "2026-11-26T23:00:00Z" },
  ];
  const { counts } = needsYou({
    mates: [
      mate({
        attention: { live: true, working: 2, results },
        crew: { digest: crew({}), current: true, reviewable: () => true },
      }),
      mate({ projectId: "ada", attention: { live: false, working: 3, results: [] } }),
      mate({ projectId: "bo", mine: false, attention: { live: true, working: 4, results } }),
    ],
    order: [],
    releases: [],
    dayStart: DAY,
  });
  expect(counts).toEqual({ running: 3, doneToday: 1 });
});

const POOL_TASK = {
  id: "task-9",
  title: "Cache the menu",
  url: null,
  waiting: true,
  askedAt: "2026-11-27T09:00:00Z",
  putBy: "ana",
} as const;

// witness: apps/web/src/zerops/waiting.logic.ts | (mate.mine || (input.viewer !== undefined && task.putBy === input.viewer)) → mate.mine
it("MN127: A task the viewer put on the Board that a colleague's automated Mate holds waits on the viewer while it asks, and on nobody else who did not put it; breaks: the person who put the task never hears its question", () => {
  const pool = mate({ projectId: "pool-1", name: "Pool", mine: false, task: POOL_TASK });
  const keysFor = (viewer: string) =>
    needsYou({ mates: [pool], order: [], releases: [], dayStart: DAY, viewer }).items.map(
      (item) => item.key,
    );
  expect({ ana: keysFor("ana"), ben: keysFor("ben") }).toEqual({
    ana: ["t:pool-1:task-9"],
    ben: [],
  });
});

// witness: apps/web/src/zerops/waiting.logic.ts | return snooze === null || aside.get(snooze.item) !== snooze.revision; → return snooze === null || !aside.has(snooze.item);
it("MN128: What the viewer set aside stays out of Needs you while its revision is the one set aside, and comes back once it changes; breaks: a new question on a set-aside task stays hidden, or a snooze hides nothing", () => {
  const pool = (askedAt: string) =>
    mate({ projectId: "pool-1", name: "Pool", mine: false, task: { ...POOL_TASK, askedAt } });
  const snoozes = [{ item: "task:task-9", revision: "2026-11-27T09:00:00Z" }];
  const keysWhen = (askedAt: string) =>
    needsYou({
      mates: [pool(askedAt)],
      order: [],
      releases: [],
      dayStart: DAY,
      viewer: "ana",
      snoozes,
    }).items.map((item) => item.key);
  expect({
    same: keysWhen("2026-11-27T09:00:00Z"),
    askedAgain: keysWhen("2026-11-27T11:30:00Z"),
  }).toEqual({ same: [], askedAgain: ["t:pool-1:task-9"] });
});

// witness: apps/web/src/zerops/waiting.logic.ts | : { item: `${who}:chat`, revision: need.turnId }; → : null;
it("MN142: A crewmate whose chat asks the viewer, set aside, stays out of Needs you while its chat's turn is the one set aside and comes back with a new turn, and one whose Mate names no turn cannot be set aside; breaks: a crewmate's question can never be set aside, or a new question in its chat stays hidden", () => {
  const asks = (turnId: string | undefined): CrewDigest =>
    crew({
      crewmates: [
        {
          handle: "sol",
          displayName: "Sol",
          tint: "sky",
          lead: false,
          threadId: ThreadId.make("t-sol"),
          threadKind: "input",
          loginKey: null,
          ...(turnId === undefined ? {} : { turnId: TurnId.make(turnId) }),
        },
      ],
    });
  const keysWhen = (turnId: string | undefined) =>
    needsYou({
      mates: [mate({ crew: { digest: asks(turnId), current: true, reviewable: () => true } })],
      order: [],
      releases: [],
      dayStart: DAY,
      snoozes: [{ item: "ask:fen:sol:chat", revision: "turn-1" }],
    }).items.map((item) => item.key);
  expect({
    same: keysWhen("turn-1"),
    askedAgain: keysWhen("turn-2"),
    olderMate: keysWhen(undefined),
  }).toEqual({ same: [], askedAgain: ["c:fen:h:sol"], olderMate: ["c:fen:h:sol"] });
});

const ASKED = (taskId: string, at: string) => ({
  appId: "shop",
  appName: "Shop",
  taskId,
  title: `Task ${taskId}`,
  at,
});

// witness: apps/web/src/zerops/waiting.logic.ts | if (!carried.has(board.taskId)) → if (!carried.has(board.appId))
it("MN435: A task the viewer put whose automated Mate asks them, as HQ says it, stands in Needs you though no Mate row of theirs carries it, and one a Mate row carries is said once, by that row; breaks: the person never hears a question from a Mate outside their list, or hears one question twice", () => {
  const pool = mate({ projectId: "pool-1", name: "Pool", mine: false, task: POOL_TASK });
  expect(
    needsYou({
      mates: [pool],
      order: [],
      releases: [{ groupId: "shop", name: "Shop", ahead: 2 }],
      dayStart: DAY,
      viewer: "ana",
      asked: [ASKED("task-9", "2026-11-27T09:00:00Z"), ASKED("task-7", "2026-11-27T08:00:00Z")],
    }).items.map((item) => item.key),
  ).toEqual(["t:pool-1:task-9", "a:shop:task-7", "r:shop"]);
});

// witness: apps/web/src/zerops/waiting.logic.ts | return { item: `task:${item.board.taskId}`, revision: item.board.at }; → return { item: `asked:${item.board.taskId}`, revision: item.board.at };
it("MN436: A task asking the viewer that only HQ says is set aside under the task's own key, so a snooze made where its Mate's row said it holds it too, until the Mate asks again; breaks: a question the person set aside comes back the moment its Mate leaves their list", () => {
  const keysWhen = (at: string) =>
    needsYou({
      mates: [],
      order: [],
      releases: [],
      dayStart: DAY,
      viewer: "ana",
      asked: [ASKED("task-9", at)],
      snoozes: [{ item: "task:task-9", revision: "2026-11-27T09:00:00Z" }],
    }).items.map((item) => item.key);
  expect({
    same: keysWhen("2026-11-27T09:00:00Z"),
    askedAgain: keysWhen("2026-11-27T11:30:00Z"),
  }).toEqual({ same: [], askedAgain: ["a:shop:task-9"] });
});

// witness: apps/web/src/zerops/waiting.logic.ts | return { item: `held:${item.board.taskId}`, revision: item.board.at }; → return null;
it("MN437: A held task the viewer put whose need broke stands in Needs you, set aside it stays out while its need's break is the one set aside, and comes back when a need breaks again; breaks: a broken task can never be set aside, or a new break stays hidden", () => {
  const keysWhen = (at: string) =>
    needsYou({
      mates: [],
      order: [],
      releases: [],
      dayStart: DAY,
      viewer: "ana",
      broken: [ASKED("task-4", at)],
      snoozes: [{ item: "held:task-4", revision: "2026-11-27T09:00:00Z" }],
    }).items.map((item) => item.key);
  expect({
    same: keysWhen("2026-11-27T09:00:00Z"),
    brokeAgain: keysWhen("2026-11-27T12:00:00Z"),
  }).toEqual({ same: [], brokeAgain: ["b:shop:task-4"] });
});

// witness: apps/web/src/zerops/waiting.logic.ts | return `${waitLabel(item)} ${name}'s ${reviewWork(reviewCounts).words}`; → return `${waitLabel(item)} ${name}'s ${reviewWork(undefined).words}`;
it("MN445: A Mate's review wait names Drafts and accepted changes in Needs you, uses the Mate's text under its name for one, and treats absent counts as one change; breaks: a Draft waiting for Accept is called a change in the menu", () => {
  const title = "Save a search";
  for (const [reviewCounts, work, phrase, line] of [
    [{ drafts: 1, changes: 0 }, { words: "draft", single: true }, "Review Wren's draft", title],
    [
      { drafts: 2, changes: 0 },
      { words: "2 drafts", single: false },
      "Review Wren's 2 drafts",
      "2 drafts waiting for you",
    ],
    [{ drafts: 0, changes: 1 }, { words: "change", single: true }, "Review Wren's change", title],
    [
      { drafts: 0, changes: 3 },
      { words: "3 changes", single: false },
      "Review Wren's 3 changes",
      "3 changes waiting for you",
    ],
    [
      { drafts: 1, changes: 2 },
      { words: "1 draft and 2 changes", single: false },
      "Review Wren's 1 draft and 2 changes",
      "1 draft and 2 changes waiting for you",
    ],
    [undefined, { words: "change", single: true }, "Review Wren's change", title],
  ] as const) {
    const item: WaitingMateItem = {
      kind: "change",
      key: "m:wren",
      mate: {
        projectId: "wren",
        name: "Wren",
        tint: "violet",
        shape: "squircle",
        face: "needs",
        kind: "change",
        reviewCounts,
        text: title,
      },
    };
    expect({
      work: reviewWork(reviewCounts),
      phrase: waitingPhrase(item),
      line: mateWaitLine(item),
    }).toEqual({ work, phrase, line });
  }
});

// witness: apps/web/src/zerops/waiting.logic.ts | standing?.asks === true → standing?.asks !== true
it("MN390: The menu and project card name the same waiting change as its Mate's line and open a failed Draft by Review, with its reason and title and the other Drafts in the queue; breaks: a failure hides behind another Draft", () => {
  const failed = navigationStandingLiteral(
    4,
    "Take orders for whole cakes",
    standingLiterals.failed,
  );
  const ready = navigationStandingLiteral(3, "Print the daily menu", standingLiterals.ready);
  const changes = [ready, failed];
  const key = changeWorkKey(failed.repo, failed.number);
  const asks = {
    [changeWorkKey(ready.repo, ready.number)]: { kind: "accept", since: ready.updatedAt },
    [key]: { kind: "accept", since: failed.updatedAt },
  } satisfies Record<string, HqWorkAsk>;
  const standing = currentWorkLine(
    { work: { key, state: "making", standing: failed.standing, title: failed.title } },
    changes,
    asks,
  );
  const review = mateReviewWait({
    groupId: "bakery",
    changes,
    asks,
    standing,
    viewer: "dana",
  });
  const [item] = needsYou({
    mates: [mate({ change: review?.change, reviewCounts: review?.counts })],
    order: [],
    releases: [],
    dayStart: DAY,
  }).items;
  expect(review?.change).toMatchObject({ number: 4, title: failed.title });
  expect(review?.change.queue).toHaveLength(2);
  if (item?.kind !== "change") throw new Error("Missing review wait");
  const line = mateWaitLine(item);
  expect(line).toContain("didn’t pass");
  expect(line).toContain(failed.title);
  expect(
    projectWaitWords({ kind: "review", key: item.key, mate: item.mate, change: item.mate.change }),
  ).toEqual({
    text: `Fen: ${line}`,
    verb: "Review",
  });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | const ref = workReference(work.key); → const ref = workReference(Object.keys(asks ?? {})[0] ?? work.key);
it("MN398: The Mate menu follows HQ's selected Work and Needs you keeps the work and task asks across the upgrade", () => {
  const projectId = "fen";
  const appId = "shop";
  const change = {
    ...navigationStandingLiteral(7, "Save a search", standingLiterals.ready),
    mateProjectId: projectId,
  };
  const question = { appId, taskId: "restore", title: "Restore tags", askedAt: change.updatedAt };
  const key = changeWorkKey(change.repo, change.number);
  const asks = {
    "t:restore": { kind: "answer", since: question.askedAt },
    [key]: { kind: "accept", since: change.updatedAt },
  } satisfies Record<string, HqWorkAsk>;
  const work = { key, state: "making", standing: change.standing, title: change.title };
  const placement = matePlacement(appId, projectId, "Fen");
  const observe = (
    mateFields: Partial<typeof placement.mate>,
    appFields: NonNullable<Parameters<typeof projectApp>[2]>,
  ) => {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    try {
      const evidence = projectEvidence({
        apps: [projectApp(appId, "Shop", { changes: [change], ...appFields })],
        placements: [{ ...placement, mate: { ...placement.mate, ...mateFields } }],
      });
      for (const input of evidence.account!.commits) store.dispatch(input);
      const read = registry.get(store.data.project(hqNavigation, projectFixtureOrg));
      const app = read.structure?.apps[0];
      const placements = registry.get(store.data.project(inventoryPlacements, projectFixtureOrg));
      const standing = currentWorkLine(placements?.get(projectId)?.mate, [change], app?.asks);
      const review = mateReviewWait({
        groupId: appId,
        changes: [change],
        asks: app?.asks,
        standing,
        viewer: "studio-viewer",
      });
      const waits = registry.get(store.data.project(boardWaits, projectFixtureOrg));
      return {
        taskAsk: app?.asks?.["t:restore"],
        menu: standing && {
          number: standing.number,
          title: standing.title,
          dot: mateDot(standing, false),
        },
        review: review?.change.number,
        items: waits.items.map(({ key, kind }) => [key, kind]),
        askedAt: waits.asksYou[0]?.at,
      };
    } finally {
      store.close();
      registry.dispose();
    }
  };
  const old = observe({ work: { at: change.updatedAt, lines: [] } }, { asksYou: [question] });
  expect(old).toEqual({
    taskAsk: asks["t:restore"],
    menu: undefined,
    review: 7,
    items: [
      ["t:restore", "task"],
      [key, "change"],
    ],
    askedAt: question.askedAt,
  });
  expect(
    observe({ work }, { asks, asksYou: [{ ...question, askedAt: "2026-01-15T08:00:00.000Z" }] }),
  ).toEqual({ ...old, menu: { number: 7, title: change.title, dot: "attention" } });
  expect(observe({ work: null }, { asks: {}, asksYou: [question] })).toMatchObject({
    menu: undefined,
    review: undefined,
    items: [],
  });
});

// witness: apps/web/src/zerops/waiting.logic.ts | workingOnIt: workingOn === task.id, → workingOnIt: workingOn !== null,
it("MN391: Needs you names the viewer's answered task from HQ with Mark done, and leaves out work still with its Mate or crew, a linked change, an unknown start and another person's task; breaks: the Board waits for Mark done while the menu hides it", () => {
  const answered = {
    id: "rules",
    title: "Explain the refund rule",
    startedAt: "2026-11-27T08:00:00.000Z",
  };
  const inHand = { id: "copy", title: "Reword the footer", startedAt: "2026-11-27T09:00:00.000Z" };
  const queued = { id: "next", title: "List open orders" };
  const linked = { ...answered, id: "cart", changes: [{ repo: "web", number: 4 }] };
  const working: NeedsYouActivity = { ...asking, kind: "working", face: "working" };
  const at = (over: Partial<NeedsYouMate>) =>
    needsYou({
      mates: [
        mate({ taken: { appId: "shop", tasks: [answered, inHand, queued, linked] }, ...over }),
      ],
      order: [],
      releases: [],
      dayStart: DAY,
    }).items.filter((item) => item.kind === "answered");
  const rest = at({});
  expect(rest.map((item) => [item.task.title, waitLabel(item)])).toEqual([
    ["Explain the refund rule", "Mark done"],
    ["Reword the footer", "Mark done"],
  ]);
  expect(at({ activity: working }).map((item) => item.task.taskId)).toEqual(["rules"]);
  expect(at({ crew: { digest: crew({}), current: true, reviewable: () => false } })).toEqual([]);
  expect(at({ mine: false })).toEqual([]);
});
