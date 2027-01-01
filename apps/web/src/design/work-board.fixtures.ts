/**
 * The work sheet's task and Board steps as the app reads them: Dana's Board of the plant shop,
 * HQ's tasks of it and the Mates placed in it, which the Board's page and a conversation's side
 * panel draw. Fixtures only.
 */
import {
  changeSheetKit,
  KIT_MERGED_SHA,
  type ChangeSheetKitState,
} from "@t3tools/client-runtime/data/projections/work/__fixtures__/changeSheet";
import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import type { ChangeMetadataResponse, HqChange } from "@t3tools/shared/hqChanges";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { HqNavigationJob } from "@t3tools/shared/hqStream";
import type { ComponentProps } from "react";

import type { TaskReview } from "~/components/zerops/projectAutomation/TaskSheet";
import type { EvidenceFixture, FlowEvidence } from "./mount";
import type { ProjectBoardProps } from "./project-board.fixtures";
import {
  matePlacement,
  projectApp,
  projectDetail,
  projectEvidence,
  projectFixtureBaseline,
  projectFixtureEnvironment,
  projectFixtureOrg,
  projectWork,
  zeropsProject,
} from "./project-page.fixtures";
import { minutesAgo } from "./time.fixtures";
import {
  FOOTER_WORK,
  REVIEWS_WORK,
  SHEET_LIVE,
  SHEET_MERGED,
  SHEET_ON_STAGE,
  SHEET_READY,
  type SheetWork,
} from "./work-sheet-kit.fixtures";

type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
export type TaskBesideProps = ComponentProps<typeof TaskReview>;

const APP = "plant-shop";
const APP_NAME = "Plant shop";
const MATE_WEB = "https://mate.example.test";
const DANA = "u-dana";
/** Dana's Lark, and Sol, which Rhea works with. */
const MATES = [
  { projectId: "p-lark", name: "Lark", mine: true },
  { projectId: "p-sol", name: "Sol", mine: false },
] as const;

const SHEET_BRIEF =
  "Let a shopper add gift wrapping to any plant at checkout, for a flat fee of $4.\n\nDone when the cart offers it, the total shows the fee, and the packing slip marks wrapped plants.";

/** A task as HQ lists it, put on the Board by Rhea two days ago unless `patch` says otherwise. */
function sheetTask(
  patch: Partial<HqAppTask> & Pick<HqAppTask, "id" | "title" | "state">,
): HqAppTask {
  return {
    label: "the Board",
    url: null,
    mate: null,
    requestedBy: null,
    createdAt: minutesAgo(2 * 24 * 60),
    startedAt: null,
    endedAt: null,
    spentUsd: null,
    workedMs: null,
    detail: null,
    change: null,
    pullRequest: null,
    link: null,
    source: { kind: "board", putBy: "u-rhea", title: patch.title },
    taker: null,
    ...hqFiled(patch.id, patch.title, patch.state, patch.change ?? null, patch.work),
    ...patch,
  };
}

const LARK = {
  mate: { projectId: "p-lark", name: "Lark" },
  taker: { kind: "person", userId: DANA, mateProjectId: "p-lark" },
  link: `${MATE_WEB}/mate/p-lark`,
} satisfies Partial<HqAppTask>;

/** Sol's merged change #20 as its task: put on the Board, its link to Sol. */
export const MERGED_TASK = sheetTask({
  id: "74",
  state: "merged",
  ...SHEET_MERGED,
  link: `${MATE_WEB}/mate/p-sol`,
});

/** Dana took it into her Lark, which answered it without a change: HQ asks her to mark it done. */
export const REPLIED_TASK = sheetTask({
  id: "83",
  title: "Which plants are safe for cats?",
  state: "taken",
  work: {
    key: "t:83",
    title: "Which plants are safe for cats?",
    state: "making",
    stands: null,
    ask: { kind: "mark-done", since: minutesAgo(30) },
  },
  brief: "List the plants in the shop that are safe for cats, so we can tag them.",
  ...LARK,
  startedAt: minutesAgo(40),
  takenAt: minutesAgo(41),
  history: [
    { kind: "taken", at: minutesAgo(41), by: DANA, mateProjectId: "p-lark" },
    {
      kind: "asked",
      at: minutesAgo(38),
      question:
        "Should the list hold only plants in stock now, or the ones that come back in spring too?",
    },
    { kind: "answered", at: minutesAgo(36) },
  ],
  source: { kind: "board", putBy: DANA, title: "Which plants are safe for cats?" },
});

/** Dana took it into her Lark, whose Draft #11 waits for her Accept. */
export const READY_TASK = sheetTask({
  id: "73",
  title: FOOTER_WORK.title,
  state: "review",
  brief: "Tidy the footer: group its links and drop the ones that lead nowhere.",
  ...LARK,
  startedAt: minutesAgo(26),
  takenAt: minutesAgo(26),
  history: [{ kind: "taken", at: minutesAgo(26), by: DANA, mateProjectId: "p-lark" }],
  workedMs: 14 * 60_000,
  change: { repo: "shop", number: FOOTER_WORK.number },
});

/** Lark at work on it, no Draft yet. */
export const WORKING_TASK = sheetTask({
  id: "72",
  title: "Print the order number on the receipt",
  state: "working",
  brief: "Print the order number under the shop's name on every receipt.",
  ...LARK,
  startedAt: minutesAgo(3),
});

/** A Backlog task with its brief. */
export const BACKLOG_TASK = sheetTask({
  id: "70",
  title: "Show opening hours",
  state: "queued",
  brief:
    "Show the shop's opening hours on the home page and in the footer.\n\nDone when both show today's hours and the whole week's.",
});

/** A Backlog task with a longer brief. */
export const SKETCH_TASK = sheetTask({
  id: "71",
  title: "Offer gift wrapping at checkout",
  state: "queued",
  brief: SHEET_BRIEF,
});

/** The same task in Lark's hands, its crew waiting on Dana's answer, as its Mate told HQ. */
export const CREW_TASK = sheetTask({
  id: SKETCH_TASK.id,
  title: SKETCH_TASK.title,
  brief: SHEET_BRIEF,
  state: "working",
  ...LARK,
  link: null,
  startedAt: minutesAgo(40),
  progress: { state: "waiting", done: 0, total: 4, at: minutesAgo(9) },
});

/** Sol found nothing to change: its answer is what it did. */
export const ANSWERED_TASK = sheetTask({
  id: "75",
  title: "Check that the sitemap lists every plant",
  state: "done",
  brief: "Make sure the sitemap lists every plant page, the new ones included.",
  mate: { projectId: "p-sol", name: "Sol" },
  startedAt: minutesAgo(5 * 60),
  endedAt: minutesAgo(4 * 60),
  link: `${MATE_WEB}/mate/p-sol`,
  result:
    "The sitemap already lists all 214 plant pages; it is rebuilt on every deploy, so new plants appear without a change.",
});

/** Dana put it on the Board and took it into her Lark, whose change #20 merged. */
export const MERGED_BY_LARK = sheetTask({
  id: "76",
  state: "merged",
  ...SHEET_MERGED,
  ...LARK,
  mate: null,
  takenAt: SHEET_MERGED.startedAt,
  history: [{ kind: "taken", at: SHEET_MERGED.startedAt, by: DANA, mateProjectId: "p-lark" }],
  source: { kind: "board", putBy: DANA, title: SHEET_MERGED.title },
});

/**
 * Dana took it into her Lark and dropped its Draft #60 with the task: HQ reads it stopped, by her.
 * Its words go in line again as a new task with Put back in line.
 */
export const DROPPED_TASK = sheetTask({
  id: "79",
  title: "Show stock levels on each plant",
  state: "stopped",
  brief: "Show how many of each plant are in stock on its page, and Sold out when none are.",
  ...LARK,
  source: { kind: "board", putBy: DANA, title: "Show stock levels on each plant" },
  startedAt: minutesAgo(3 * 60),
  endedAt: minutesAgo(20),
  change: { repo: "shop", number: 60 },
  stoppedBy: DANA,
  // Ended, it opens by its own key, as a press on its row picks it.
  work: {
    key: "t:79",
    title: "Show stock levels on each plant",
    state: "ended",
    stands: null,
  },
});

/** A schedule's task whose Mate asks: HQ asks the schedule's maker, and Dana may answer it too. */
export const SCHEDULE_ASKS_TASK = sheetTask({
  id: "84",
  title: "Check the prices of the week's plants",
  label: "the Weekly prices schedule",
  state: "waiting",
  brief: "Compare every plant's price with the supplier's list and correct ours.",
  source: {
    kind: "schedule",
    name: "Weekly prices",
    title: "Check the prices of the week's plants",
  },
  mate: { projectId: "p-sol", name: "Sol" },
  taker: { kind: "pool", mateProjectId: "p-sol" },
  startedAt: minutesAgo(25),
  detail: "The supplier lists two prices for the olive tree. Which one do we follow?",
  response: { kind: "answer", askedOf: "schedule-maker", maker: "u-rhea", since: minutesAgo(12) },
  link: `${MATE_WEB}/mate/p-sol`,
});

/** A webhook's task that failed: the key its Mate works with was refused. */
export const WEBHOOK_FAILED_TASK = sheetTask({
  id: "85",
  title: "Checkout answers with an error",
  label: "the Shop alerts webhook",
  state: "failed",
  brief: "The checkout answered 500 four times in ten minutes.",
  source: {
    kind: "webhook",
    name: "Shop alerts",
    title: "Checkout answers with an error",
    url: null,
    author: null,
  },
  mate: { projectId: "p-sol", name: "Sol" },
  taker: { kind: "pool", mateProjectId: "p-sol" },
  startedAt: minutesAgo(50),
  endedAt: minutesAgo(18),
  detail: "The organization's API key was refused.",
  response: { kind: "retry", askedOf: "owners-admins", since: minutesAgo(18) },
  repair: "key",
  link: `${MATE_WEB}/mate/p-sol`,
});

/** The same task, failed on its own work: nothing is repaired before it is tried again. */
const { repair: _, ...FAILED_ITSELF } = WEBHOOK_FAILED_TASK;
export const WEBHOOK_RETRY_TASK: HqAppTask = {
  ...FAILED_ITSELF,
  id: "86",
  detail: "The order service didn't start, so nothing could be checked.",
};

/** Dana's Board of the plant shop: a task in every lane the Board draws. */
export const LANES_TASKS: ReadonlyArray<HqAppTask> = [
  sheetTask({ id: "70", title: "Show opening hours", state: "queued", position: 1 }),
  sheetTask({
    id: "77",
    title: "Add a gift message field to the cart",
    state: "queued",
    position: 2,
  }),
  sheetTask({
    id: "78",
    title: "Translate the checkout, its emails and the packing slip into German and Czech",
    state: "queued",
    position: 3,
  }),
  READY_TASK,
  WORKING_TASK,
  MERGED_TASK,
  sheetTask({
    id: "79",
    state: "merged",
    ...SHEET_MERGED,
    title: "Group plants by the light they need",
    endedAt: minutesAgo(30 * 60),
    change: { repo: "shop", number: 18 },
    pullRequest: null,
  }),
  sheetTask({
    id: "80",
    state: "merged",
    ...SHEET_MERGED,
    title: "Keep the cart when a shopper signs in",
    endedAt: minutesAgo(50 * 60),
    change: { repo: "shop", number: 17 },
    pullRequest: null,
  }),
  sheetTask({
    id: "81",
    title: "Show the delivery date before checkout",
    state: "stopped",
    endedAt: minutesAgo(5 * 60),
    detail: "Dropped: the carrier gives no dates yet.",
  }),
  sheetTask({
    id: "82",
    title: "Offer a plant care newsletter",
    state: "closed",
    endedAt: minutesAgo(8 * 60),
  }),
];

const boardScopeId = JSON.stringify([projectFixtureOrg, APP]);

/** HQ's record of a task's change at `state`, drawing `work`, as its sheet reads it. */
function changeRead(
  task: HqAppTask,
  state: ChangeSheetKitState,
  work: SheetWork,
  pullRequest?: { readonly number: number; readonly url: string },
): ChangeMetadataResponse {
  const { detail } = changeSheetKit(state, {
    work: { ...work, files: work.files.files },
    pullRequest,
  });
  return {
    ...detail,
    change: {
      ...detail.change,
      appId: APP,
      number: work.number,
      mateProjectId:
        task.mate?.projectId ?? task.taker?.mateProjectId ?? detail.change.mateProjectId,
      ...(detail.change.work == null
        ? {}
        : { work: { ...detail.change.work, key: task.work.key, title: task.title } }),
    },
  };
}

/** The read a sheet opens for task's change: Lark's ready Draft #11, else Sol's merged #20. */
function taskChangeRead(task: HqAppTask, live: boolean): ChangeMetadataResponse | null {
  if (task.change == null) return null;
  if (task.change.number === FOOTER_WORK.number) return changeRead(task, SHEET_READY, FOOTER_WORK);
  return changeRead(
    task,
    live ? SHEET_LIVE : SHEET_ON_STAGE,
    task.mate === null ? { ...REVIEWS_WORK, mateName: "Lark" } : REVIEWS_WORK,
    SHEET_MERGED.pullRequest,
  );
}

/** HQ's metadata read of a change, as its sheet demands it by its link. */
function changeMetadata(read: ChangeMetadataResponse): Commit {
  const owner = JSON.stringify({ link: { appId: read.change.appId, number: read.change.number } });
  return projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-change-metadata:${owner}`, [
    {
      family: "hqChangeMetadata",
      id: JSON.stringify([projectFixtureOrg, owner]),
      revision: { kind: "hq", incarnation: "fixture", revision: 1 },
      value: read,
    },
  ]);
}

/** The deploy to Stage that a merge of #20 started, live there two minutes ago. */
const STAGE_DEPLOY: HqNavigationJob = {
  id: "stage-deploy",
  kind: "deploy",
  service: "web",
  state: "live",
  sha: KIT_MERGED_SHA,
  ref: KIT_MERGED_SHA,
  cause: "merge",
  reason: null,
  appVersionId: null,
  processId: null,
  requestedBy: null,
  at: minutesAgo(2),
  endedAt: minutesAgo(2),
  supersededBy: null,
};

/** The studio's members, so a task's sheet names Rhea, who put it, and draws her face. */
const PEOPLE = projectFixtureBaseline(`zerops:${projectFixtureOrg}:members:${projectFixtureOrg}`, [
  {
    family: "organizationMembers",
    id: projectFixtureOrg,
    revision: { kind: "zerops", version: 1 },
    value: (
      [
        [DANA, "Dana Novak", "OWNER"],
        ["u-rhea", "Rhea Stone", "ADMIN"],
      ] as const
    ).map(([userId, fullName, roleCode]) => ({
      id: userId === DANA ? "studio-membership" : `cu-${userId}`,
      userId,
      status: "ACTIVE",
      roleCode,
      user: { id: userId, fullName },
    })),
  },
]);

/** HQ's reads of the plant shop as Dana reads them: its tasks (`tasks`) and its changes. */
function plantShop(
  tasks: ReadonlyArray<HqAppTask>,
  changes: ReadonlyArray<HqChange> = [],
  live = false,
): FlowEvidence {
  const reads = tasks.flatMap((task) => taskChangeRead(task, live) ?? []);
  const projects = MATES.map(({ projectId, name }) =>
    zeropsProject(projectId, `${APP_NAME} - ${name}`, ["mate"]),
  );
  const tasksRead: Commit = {
    kind: "rows",
    scope: `hq:${projectFixtureOrg}:app-tasks:${boardScopeId}`,
    generation: 0,
    method: "read",
    via: "hq-stream",
    rows: [
      {
        family: "hqAppTasks",
        id: boardScopeId,
        revision: { kind: "mate-link", sequence: 1 },
        value: { tasks },
      },
    ],
  };
  return projectEvidence({
    viewerId: DANA,
    apps: [
      projectApp(APP, APP_NAME, {
        projectIds: projects.map(({ id }) => id),
        // Its Stage, which main deploys to, where a merged change stands.
        environments:
          !live && reads.some(({ change }) => change.state === "merged")
            ? [projectFixtureEnvironment(`${APP}-stage`, "stage", "Stage", 1, [STAGE_DEPLOY])]
            : [],
      }),
    ],
    placements: MATES.map(({ projectId, name, mine }) =>
      matePlacement(APP, projectId, `${APP_NAME} - ${name}`, {
        mine,
        entry: mine ? "operates" : "read_only",
      }),
    ),
    projects,
    commits: [
      PEOPLE,
      projectDetail(APP, [{ kind: "changes", value: changes, unread: 0 }]),
      projectWork(APP),
      tasksRead,
      ...reads.map(changeMetadata),
    ],
  });
}

/** The Board's page with `tasks`, the one with `picked` open over it by its Work key. */
export function workBoard(
  tasks: ReadonlyArray<HqAppTask>,
  picked?: HqAppTask,
): EvidenceFixture<ProjectBoardProps> {
  return {
    kind: "evidence",
    props: {
      groupId: APP,
      work: picked?.work.key ?? null,
      onWork: () => {},
      sources: null,
      onSources: () => {},
      mates: [],
      onMates: () => {},
    },
    route: { path: "/group/$groupId/board", entry: `/group/${APP}/board` },
    evidence: plantShop(tasks),
  };
}

/** `task`'s sheet over the conversation of Dana's Lark that names it. */
export function workBeside(task: HqAppTask, live = false): EvidenceFixture<TaskBesideProps> {
  return {
    kind: "evidence",
    props: {
      target: { groupId: APP, taskId: task.id },
      onClose: () => undefined,
    },
    route: { path: "/group/$groupId/board", entry: `/group/${APP}/board` },
    evidence: plantShop([task], [], live),
  };
}
