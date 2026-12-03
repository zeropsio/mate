import {
  boardWaits,
  hqNavigation,
  inventoryPlacements,
  makeAccountStore,
} from "@t3tools/client-runtime/data";
import { currentWorkLine, mateDot } from "@t3tools/client-runtime/zerops";
import {
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { ConversationRow, EnvironmentId, ThreadId, TurnId } from "@t3tools/contracts";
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
  mateReviewWait,
  needsYou,
  type NeedsYouActivity,
  type NeedsYouMate,
  type WaitingItem,
} from "../../zerops/waiting.logic.ts";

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

/** One draft of a Mate's waiting for the viewer's review. */
const REVIEW = {
  line: "Save a search",
  work: "draft",
  change: { groupId: "shop", repository: "web", number: 7, title: "Save a search" },
} as const;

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
it("MN122: Running counts the working chats of the viewer's own Mates while their word is of now, and their working crewmates; done today counts the turns they finished since the day began; breaks: yesterday's work or a colleague's is counted as the person's today", () => {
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
} as const;

// witness: apps/web/src/zerops/waiting.logic.ts | (mate.mine || answer !== undefined); → mate.mine;
it("MN127: A task the viewer put on the Board that a colleague's automated Mate holds waits on the viewer while it asks, and on nobody else who did not put it; breaks: the person who put the task never hears its question", () => {
  const pool = mate({ projectId: "pool-1", name: "Pool", mine: false, task: POOL_TASK });
  const keysFor = (viewer: string) =>
    needsYou({
      mates: [pool],
      order: [],
      releases: [],
      dayStart: DAY,
      asked: viewer === "ana" ? [ASKED(POOL_TASK.id, POOL_TASK.askedAt)] : [],
    }).items.map((item) => item.key);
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
      asked: [ASKED(POOL_TASK.id, askedAt)],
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
it("MN143: A task the viewer put whose automated Mate asks them, as HQ says it, stands in Needs you though no Mate row of theirs carries it, and one a Mate row carries is said once, by that row; breaks: the person never hears a question from a Mate outside their list, or hears one question twice", () => {
  const pool = mate({ projectId: "pool-1", name: "Pool", mine: false, task: POOL_TASK });
  expect(
    needsYou({
      mates: [pool],
      order: [],
      releases: [{ groupId: "shop", name: "Shop", ahead: 2 }],
      dayStart: DAY,
      asked: [ASKED("task-9", "2026-11-27T09:00:00Z"), ASKED("task-7", "2026-11-27T08:00:00Z")],
    }).items.map((item) => item.key),
  ).toEqual(["t:pool-1:task-9", "a:shop:task-7", "r:shop"]);
});

// witness: apps/web/src/zerops/waiting.logic.ts | return { item: `task:${item.board.taskId}`, revision: item.board.at }; → return { item: `asked:${item.board.taskId}`, revision: item.board.at };
it("MN144: A task asking the viewer that only HQ says is set aside under the task's own key, so a snooze made where its Mate's row said it holds it too, until the Mate asks again; breaks: a question the person set aside comes back the moment its Mate leaves their list", () => {
  const keysWhen = (at: string) =>
    needsYou({
      mates: [],
      order: [],
      releases: [],
      dayStart: DAY,
      asked: [ASKED("task-9", at)],
      snoozes: [{ item: "task:task-9", revision: "2026-11-27T09:00:00Z" }],
    }).items.map((item) => item.key);
  expect({
    same: keysWhen("2026-11-27T09:00:00Z"),
    askedAgain: keysWhen("2026-11-27T11:30:00Z"),
  }).toEqual({ same: [], askedAgain: ["a:shop:task-9"] });
});

// witness: apps/web/src/zerops/waiting.logic.ts | return { item: `held:${item.board.taskId}`, revision: item.board.at }; → return null;
it("MN145: A held task the viewer put whose need broke stands in Needs you, set aside it stays out while its need's break is the one set aside, and comes back when a need breaks again; breaks: a broken task can never be set aside, or a new break stays hidden", () => {
  const keysWhen = (at: string) =>
    needsYou({
      mates: [],
      order: [],
      releases: [],
      dayStart: DAY,
      broken: [ASKED("task-4", at)],
      snoozes: [{ item: "held:task-4", revision: "2026-11-27T09:00:00Z" }],
    }).items.map((item) => item.key);
  expect({
    same: keysWhen("2026-11-27T09:00:00Z"),
    brokeAgain: keysWhen("2026-11-27T12:00:00Z"),
  }).toEqual({ same: [], brokeAgain: ["b:shop:task-4"] });
});

// witness: apps/web/src/zerops/waiting.logic.ts | return { kind: "door", label: "Sign in" }; → return { kind: "press", label: "Sign in" };
it("MN377: Nothing that waits for me is without a press or a field that ends the wait", () => {
  const at = "2026-11-27T09:00:00Z";
  const table = [
    { kind: "change", act: "press", mates: [mate({ review: REVIEW })] },
    { kind: "question", act: "conversation", mates: [mate({ activity: asking })] },
    {
      kind: "plan",
      act: "conversation",
      mates: [mate({ activity: { ...asking, kind: "planReady" } })],
    },
    {
      kind: "failed",
      act: "conversation",
      mates: [mate({ activity: { ...asking, kind: "failed" } })],
    },
    { kind: "sign-in", act: "door", mates: [mate({ signIn: "Sign in to Codex" })] },
    {
      kind: "crew",
      act: "door",
      mates: [
        mate({
          crew: {
            digest: crew({ attention: [{ id: "a1", kind: "question", handle: "fable" }] }),
            current: true,
            reviewable: () => true,
          },
        }),
      ],
    },
    {
      kind: "task",
      act: "answer",
      mates: [mate({ mine: false, task: POOL_TASK })],
      asked: [ASKED(POOL_TASK.id, at)],
    },
    { kind: "task", act: "conversation", mates: [mate({ task: POOL_TASK })] },
    { kind: "asked", act: "answer", asked: [ASKED("task-1", at)] },
    { kind: "held", act: "press", broken: [ASKED("task-2", at)] },
    {
      kind: "answered",
      act: "press",
      mates: [mate({ appId: "shop", taken: [{ id: "task-3", title: "Explain", startedAt: at }] })],
    },
    { kind: "release", act: "press", releases: [{ groupId: "shop", name: "Shop", ahead: 2 }] },
  ] as const satisfies ReadonlyArray<
    Partial<Parameters<typeof needsYou>[0]> & {
      readonly kind: WaitingItem["kind"];
      readonly act: WaitingItem["act"]["kind"];
    }
  >;
  for (const { kind, act, ...evidence } of table) {
    for (const role of ["addressed", "merger", "reader"] as const) {
      const asked = role === "addressed";
      const items = needsYou({
        order: [],
        dayStart: DAY,
        releases: [],
        ...(asked
          ? { mates: [], ...evidence }
          : {
              mates:
                "mates" in evidence
                  ? evidence.mates.map((candidate) =>
                      mate({
                        ...candidate,
                        mine: false,
                        review: undefined,
                        signIn: undefined,
                      }),
                    )
                  : [],
            }),
      }).items;
      expect(
        items.map((item) => [item.kind, item.act.kind]),
        `${kind} for ${role}`,
      ).toEqual(asked ? [[kind, act]] : []);
    }
  }
});

// witness: apps/web/src/zerops/waiting.logic.ts | standing !== undefined && standingBroke(standing) ? undefined : readerMove(named, input.viewer); → readerMove(named, input.viewer);
it("MN390: A Mate's changes waiting for the viewer are said in Needs you and on its project's card as its menu line names them, with that change's own press in one or two words and HQ's full words as its tooltip: a failed Draft by its failure and its title, opened by Review, never Accept nor a count among Drafts to review, and a conflict by its reason with Update; breaks: a failure hides in a count, the press accepts a Draft the row does not say failed, or a long press cuts the row's reason", () => {
  // Two Drafts of one Mate wait for the viewer: #3 is ready, #4 did not pass on the Preview.
  const ready = navigationStandingLiteral(3, "Print the daily menu", standingLiterals.ready);
  const failed = navigationStandingLiteral(
    4,
    "Take orders for whole cakes",
    standingLiterals.failed,
  );
  const review = mateReviewWait({
    changes: [ready, failed],
    mate: { work: { key: "c:web:4", state: "making", standing: failed.standing ?? null } },
    asks: {
      "c:web:3": { kind: "accept", since: ready.updatedAt },
      "c:web:4": { kind: "review", since: failed.updatedAt },
    },
    groupId: "bakery",
    viewer: "dana",
    mateName: "Lark",
  });
  expect(review).toMatchObject({
    work: "draft",
    change: { repository: "web", number: 4, title: "Take orders for whole cakes" },
  });
  expect(review?.line).toContain("Take orders for whole cakes");
  expect(review?.change.press).toBeUndefined();
  expect(review?.change.queue).toHaveLength(2);
  // A conflict whose next move is HQ's long ask of the Mate: a short button, the words kept.
  const update = navigationStandingLiteral(
    5,
    "Fix the checkout total",
    standingLiterals.conflictAuthor,
  );
  const conflict = mateReviewWait({
    changes: [update],
    mate: { work: { key: "c:web:5", state: "making", standing: update.standing ?? null } },
    asks: { "c:web:5": { kind: "ask-mate", since: update.updatedAt } },
    groupId: "harbor",
    viewer: "dana",
    mateName: "Dove",
  })?.change;
  expect(conflict?.press?.split(" ").length).toBeLessThanOrEqual(2);
  expect(conflict?.pressWords).toContain("Dove");
});

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | const legacyWork = app.asks === undefined ? legacyNavigationWork(app) : undefined; → const legacyWork = app.asks === undefined ? undefined : legacyNavigationWork(app);
it("MN398: Upgrading HQ preserves the Mate's Work line and the work and task asks in Needs you", () => {
  const projectId = "fen";
  const appId = "shop";
  const change = {
    ...navigationStandingLiteral(7, "Save a search", standingLiterals.ready),
    mateProjectId: projectId,
  };
  const inventory = { at: change.updatedAt, lines: [] };
  const question = { appId, taskId: "restore", title: "Restore tags", askedAt: change.updatedAt };
  const asks = {
    "c:web:7": { kind: "accept", since: change.updatedAt },
    "t:restore": { kind: "answer", since: question.askedAt },
  };
  const work = { key: "c:web:7", state: "making", standing: change.standing };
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
      const placed = registry.get(store.data.project(inventoryPlacements, projectFixtureOrg));
      const mateRecord = placed?.get(projectId)?.mate;
      const menu = currentWorkLine(mateRecord, [change], app?.asks);
      const review = mateReviewWait({
        changes: [change],
        asks: app?.asks,
        mate: mateRecord,
        groupId: appId,
        viewer: "studio-viewer",
        mateName: "Fen",
      });
      const waits = registry.get(store.data.project(boardWaits, projectFixtureOrg));
      const { items } = needsYou({
        mates: [mate({ projectId, review })],
        order: [],
        releases: [],
        asked: waits.asksYou,
        dayStart: DAY,
      });
      return {
        work: mateRecord?.work,
        taskAsk: app?.asks?.["t:restore"],
        menu:
          menu === undefined
            ? undefined
            : { key: menu.key, number: menu.number, title: menu.title, dot: mateDot(menu, false) },
        review,
        items: items.map(({ key, act }) => [key, act.kind]),
        askedAt: waits.asksYou[0]?.at,
      };
    } finally {
      store.close();
      registry.dispose();
    }
  };
  const old = observe({ work: inventory }, { asksYou: [question] });
  expect(old).toMatchObject({
    work: undefined,
    taskAsk: asks["t:restore"],
    menu: { key: "ready", number: 7, title: change.title, dot: "attention" },
    review: { change: { groupId: appId, repository: "web", number: 7 } },
    items: [
      ["m:fen", "press"],
      ["a:shop:restore", "answer"],
    ],
    askedAt: question.askedAt,
  });
  expect(
    observe(
      { work, inventoryWork: inventory },
      { asks, asksYou: [{ ...question, askedAt: "2026-01-15T08:00:00.000Z" }] },
    ),
  ).toEqual({ ...old, work });
  expect(
    observe({ work: null, inventoryWork: inventory }, { asks: {}, asksYou: [question] }),
  ).toMatchObject({ work: null, menu: undefined, review: undefined, items: [] });
});

// witness: apps/web/src/zerops/waiting.logic.ts | workingOnIt: crewAtIt || (working && inHand === task.id), → workingOnIt: crewAtIt || working,
it("MN391: Needs you holds each task the viewer took into their own Mate that it answered, as the Board and Work file it: its brief reached the Mate, no change is linked to it, and the Mate is neither at work on it as its task in hand nor has its crew at it; the row names the task by its title with Mark done, and an HQ that does not say a taken task's start adds none; breaks: the menu says nothing waits while the Board and Work ask the person for Mark done", () => {
  const answered = {
    id: "rules",
    title: "Explain the refund rule",
    startedAt: "2026-11-27T08:00:00.000Z",
  };
  const inHand = { id: "copy", title: "Reword the footer", startedAt: "2026-11-27T09:00:00.000Z" };
  const queued = { id: "next", title: "List the open orders", startedAt: null };
  const linked = {
    id: "fix",
    title: "Fix the cart total",
    startedAt: "2026-11-27T07:00:00.000Z",
    changes: [{ repo: "web", number: 4 }],
  };
  const working: NeedsYouActivity = {
    ...asking,
    kind: "working",
    face: "working",
    question: undefined,
  };
  const fen = (over: Partial<NeedsYouMate>) =>
    mate({ appId: "shop", taken: [answered, inHand, queued, linked], ...over });
  const at = (mates: ReadonlyArray<NeedsYouMate>) =>
    needsYou({ mates, order: [], releases: [], dayStart: DAY }).items.filter(
      (item) => item.kind === "answered",
    );
  // Fen at rest: both started tasks with no change wait on their taker's Mark done.
  const rest = at([fen({})]);
  expect(rest.map((item) => item.key)).toEqual(["d:fen:rules", "d:fen:copy"]);
  expect(rest[0]).toMatchObject({
    task: { appId: "shop", taskId: "rules", title: "Explain the refund rule" },
    act: { kind: "press", label: "Mark done" },
  });
  // Fen at work: on its task in hand, the newest start, and on no other it holds.
  expect(at([fen({ activity: working })]).map((item) => item.key)).toEqual(["d:fen:rules"]);
  // Its crew at it, on whichever task: nothing answered yet.
  const crewAtIt = { digest: crew({}), current: true, reviewable: () => false };
  expect(at([fen({ crew: crewAtIt })])).toEqual([]);
  // An HQ that does not say starts, and another person's Mate: none.
  const unsaid = [answered, inHand].map(({ id, title }) => ({ id, title }));
  expect(at([fen({ taken: unsaid })])).toEqual([]);
  expect(at([fen({ mine: false })])).toEqual([]);
});
