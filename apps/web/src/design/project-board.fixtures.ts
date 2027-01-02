import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { acceptingPreviewBuild } from "@t3tools/client-runtime/zerops/__fixtures__/acceptingPreviewBuild";
import {
  navigationStandingLiteral,
  overviewStandingLiterals,
  standingLiterals,
  taskStandingLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqAppTask, HqScheduleView } from "@t3tools/shared/hqIntake";
import type {
  HqNavigationEnvironment,
  HqNavigationIntake,
  HqNavigationJob,
} from "@t3tools/shared/hqStream";
import type { ComponentProps } from "react";

import type { BoardPage } from "~/components/zerops/projectAutomation/BoardPage";
import type { BoardView } from "~/components/zerops/projectAutomation/boardView";
import type { SourceRow } from "~/components/zerops/projectAutomation/projectAutomation.logic";
import type { BoardRow } from "~/components/zerops/projectAutomation/taskBoard.logic";
import type { EvidenceFixture, FlowEvidence } from "./mount";
import type states from "./project-board.states";
import { neverHeard, sourceHooks } from "./taskSources.fixtures";
import {
  matePlacement,
  openWorkOf,
  projectApp,
  projectDetail,
  projectWork,
  projectEvidence,
  projectFixtureOrg,
  zeropsProject,
} from "./project-page.fixtures";

export type ProjectBoardProps = ComponentProps<typeof BoardPage>;
export type ReaderBoardProps = {
  readonly board: BoardView;
  readonly sources: ReadonlyArray<SourceRow>;
};
type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];

const appId = "postcards";
const appName = "Postcards";
const detailScope = `hq:${projectFixtureOrg}:hq-app-detail:${appId}`;
const automation = { projectId: "pax", name: "Pax", owner: null };
const boardScopeId = JSON.stringify([projectFixtureOrg, appId]);

/** HQ's answer for an application's Board tasks: a Board without it stays on its loading rows. */
export function appTasksRead(tasks: ReadonlyArray<HqAppTask>, app: string = appId): Commit {
  const scopeId = JSON.stringify([projectFixtureOrg, app]);
  return {
    generation: 0,
    method: "read",
    via: "hq-stream",
    kind: "rows",
    scope: `hq:${projectFixtureOrg}:app-tasks:${scopeId}`,
    rows: [
      {
        family: "hqAppTasks",
        id: scopeId,
        revision: { kind: "mate-link", sequence: 1 },
        value: { tasks },
      },
    ],
  };
}

/** HQ's change as its Work answers it: an open one stands where its Work verdict says. */
const withWork = (change: HqChange): HqChange =>
  change.state === "open" && change.work === undefined
    ? { ...change, work: navigationStandingLiteral(change.number, change.title, change).work! }
    : change;

const readsTasks = (commit: Commit): boolean =>
  commit.kind === "rows" && commit.rows.some(({ family }) => family === "hqAppTasks");
const { author, colleague, readers, mates, merger, stuck, empty, legend } =
  overviewStandingLiterals;
const [, visibleToColleague] = colleague;
function board(
  viewerId: string,
  changes: ReadonlyArray<HqChange> | undefined,
  {
    automated = false,
    commits = [],
    environments = [],
    intake,
    roleCode = "BASIC_USER",
    sources = null,
    picked = [],
    backlog = [],
  }: {
    readonly automated?: boolean;
    readonly commits?: ReadonlyArray<Commit>;
    readonly environments?: ReadonlyArray<HqNavigationEnvironment>;
    readonly intake?: HqNavigationIntake | null;
    readonly roleCode?: "BASIC_USER" | "OWNER";
    /** The Board's Task sources page, where the state opens it. */
    readonly sources?: ProjectBoardProps["sources"];
    /** The Mate whose work alone the Board shows, by its project. */
    readonly picked?: ReadonlyArray<string>;
    /** The tasks its Backlog holds, which HQ's Work lists as not started. */
    readonly backlog?: ReadonlyArray<HqAppTask>;
  } = {},
): EvidenceFixture<ProjectBoardProps> {
  const members = automated ? [...mates, automation] : mates;
  const projects = [
    ...members.map(({ projectId, name }) =>
      zeropsProject(projectId, `${appName} - ${name}`, ["mate"]),
    ),
    ...environments.flatMap(({ target, name }) =>
      target.kind === "zerops" ? [zeropsProject(target.projectId, name)] : [],
    ),
  ];
  return {
    kind: "evidence",
    props: {
      groupId: appId,
      work: null,
      onWork: () => {},
      sources,
      onSources: () => {},
      mates: picked,
      onMates: () => {},
    },
    route: { path: "/group/$groupId/board", entry: "/group/postcards/board" },
    evidence: projectEvidence({
      viewerId,
      roleCode,
      apps: [
        projectApp(appId, appName, {
          projectIds: projects.map(({ id }) => id),
          environments,
          ...(intake === undefined ? {} : { intake }),
        }),
      ],
      placements: members.map(({ projectId, name, owner }) => {
        const placement = matePlacement(appId, projectId, `${appName} - ${name}`, {
          mine: owner === viewerId,
          entry: owner === viewerId ? "operates" : "read_only",
        });
        return owner === null
          ? { ...placement, mate: { ...placement.mate, automated: true } }
          : placement;
      }),
      projects,
      commits: [
        ...(changes === undefined
          ? []
          : [
              projectDetail(appId, [{ kind: "changes", value: changes.map(withWork), unread: 0 }]),
              projectWork(appId, openWorkOf(changes.map(withWork), backlog)),
            ]),
        // A state that names no tasks has HQ answer none, so only what the state is about loads.
        ...(commits.some(readsTasks) ? [] : [appTasksRead(backlog)]),
        ...commits,
      ],
    }),
  };
}

const detailRefused: Commit = {
  kind: "stream",
  key: detailScope,
  now: 0,
  event: {
    kind: "fault",
    jitter: 0,
    fault: { outcome: "authoritative-denial", message: "HQ refused the changes read." },
  },
};
const detailDenied: Commit = {
  kind: "stream",
  key: detailScope,
  now: 0,
  event: {
    kind: "fault",
    jitter: 0,
    fault: { outcome: "definitive-refusal", message: "no-access", code: "forbidden" },
  },
};
const detailReading: Commit = {
  kind: "stream",
  key: detailScope,
  now: 0,
  event: { kind: "demand", demanded: true },
};

const mergedChange = empty[0]!;
const stageBuilds = [
  { number: 31, title: "Queue postcard export", sha: "1".repeat(40), state: "queued" },
  { number: 32, title: "Add postcard search", sha: "2".repeat(40), state: "building" },
  { number: 33, title: "Polish postcard layout", sha: "3".repeat(40), state: "live" },
  { number: 34, title: "Show delivery estimates", sha: "4".repeat(40), state: "failed" },
] as const;
const stageChanges: ReadonlyArray<HqChange> = stageBuilds.map(({ number, title, sha }) => ({
  ...mergedChange,
  number,
  title,
  repos: mergedChange.repos.map((entry) => ({ ...entry, mergedSha: sha })),
}));

const stageJobs: ReadonlyArray<HqNavigationJob> = stageBuilds.toReversed().map((build) => ({
  id: `stage-${build.number}`,
  kind: "deploy",
  service: "web",
  sha: build.sha,
  ref: build.sha,
  state: build.state,
  cause: "merge",
  reason: build.state === "failed" ? "The build command exited with code 1." : null,
  appVersionId: null,
  processId: null,
  requestedBy: null,
  at: mergedChange.updatedAt,
  endedAt: build.state === "live" || build.state === "failed" ? mergedChange.updatedAt : null,
  supersededBy: null,
}));

const stageTask = {
  id: "task-postcard-search",
  title: stageBuilds[1].title,
  label: "Board",
  url: null,
  state: "merged",
  mate: null,
  requestedBy: null,
  createdAt: mergedChange.openedAt,
  startedAt: null,
  endedAt: mergedChange.mergedAt,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: { repo: "web", number: stageBuilds[1].number },
  pullRequest: null,
  link: null,
  ...hqFiled("task-postcard-search", stageBuilds[1].title, "merged", {
    repo: mergedChange.repos[0]!.repo,
    number: stageBuilds[1].number,
  }),
} satisfies HqAppTask;

const stageEnvironments: ReadonlyArray<HqNavigationEnvironment> = (
  ["stage", "production"] as const
).map((tier) => {
  const id = `${appId}-${tier}`;
  return {
    id: HqEnvironmentId.make(id),
    target: { kind: "zerops", projectId: ProjectId.make(id) },
    tier,
    name: tier === "stage" ? "Stage" : "Production",
    order: 1,
    sources: [tier === "stage" ? "main" : "release"],
    keyHeld: true,
    keyInvalid: false,
    jobs: tier === "stage" ? stageJobs : [],
    release: null,
    birth: null,
  };
});

const stageCommits: ReadonlyArray<Commit> = [appTasksRead([stageTask])];

export const boardStageEvidence = {
  changes: stageChanges,
  environments: stageEnvironments,
  stageTask,
};

const [draft, accepted] = overviewStandingLiterals.author;
export const boardPreviewChanges: ReadonlyArray<HqChange> = [
  {
    ...draft,
    ...standingLiterals.acceptingThenMerges,
    number: 41,
    title: "Add a postcard map",
    next: standingLiterals.acceptingBuilding.next,
    previewBuild: { ...acceptingPreviewBuild, number: 41 },
  },
  {
    ...accepted,
    ...standingLiterals.rebuilding,
    number: 42,
    title: "Refresh the gallery",
    next: null,
    previewBuild: {
      ...acceptingPreviewBuild,
      number: 42,
      repos: accepted.acceptedVersion.repos.map(({ repo, head }) => ({ repo, head })),
      version: accepted.acceptedVersion.number,
      origin: "rebuild",
    },
  },
  { ...draft, ...standingLiterals.failed, number: 43, title: "Group postcards by city" },
  {
    ...accepted,
    ...standingLiterals.rebuildFailedReader,
    number: 44,
    title: "Add gallery filters",
    next: null,
  },
];

const intake = {
  repo: "studio/postcards",
  label: "mate",
  waiting: 1,
  health: null,
  stands: neverHeard,
  approval: "outside",
} satisfies HqNavigationIntake;
const schedule = {
  id: "weekly-summary",
  name: "Review incoming reports",
  brief: "Summarize the reports that came in this week.",
  rule: { every: "week", day: 1, at: "09:00", timeZone: "Europe/Prague" },
  nextAt: "2026-11-30T08:00:00.000Z",
} satisfies HqScheduleView;

const queuedTask = {
  ...stageTask,
  id: "deliveries",
  title: "Show delivery estimates",
  label: "GitHub issue",
  url: "https://github.com/studio/postcards/issues/42",
  state: "queued",
  position: 1,
  endedAt: null,
  change: null,
  ...hqFiled("deliveries", "Show delivery estimates", "queued"),
  source: {
    kind: "github-issue",
    repo: intake.repo,
    number: 42,
    url: `https://github.com/${intake.repo}/issues/42`,
    title: "Show delivery estimates",
    author: null,
  },
} satisfies HqAppTask;
/** More of the Backlog: issues waiting beside the first one. */
const backlogTask = (number: number, title: string) =>
  ({
    ...queuedTask,
    id: `issue-${String(number)}`,
    title,
    url: `https://github.com/${intake.repo}/issues/${String(number)}`,
    position: number,
    ...hqFiled(`issue-${String(number)}`, title, "queued"),
    source: {
      ...queuedTask.source,
      number,
      title,
      url: `https://github.com/${intake.repo}/issues/${String(number)}`,
    },
  }) satisfies HqAppTask;
const backlogTasks = [
  queuedTask,
  backlogTask(43, "Let buyers write a message on the back"),
  backlogTask(44, "Offer a gift box at checkout"),
  backlogTask(45, "Translate the shop into German"),
  backlogTask(46, "Send a reminder before a birthday"),
];
const doneTask = {
  ...stageTask,
  id: "weekly-report",
  title: schedule.name,
  label: "Schedule",
  state: "done",
  change: null,
  ...hqFiled("weekly-report", schedule.name, "done"),
  source: { kind: "schedule", name: schedule.name, title: schedule.name },
} satisfies HqAppTask;

function sourceCommits(configured: boolean): ReadonlyArray<Commit> {
  const reads = [
    {
      suffix: "app-tasks",
      family: "hqAppTasks",
      value: { tasks: configured ? [queuedTask, doneTask] : [] },
    },
    { suffix: "app-slack", family: "hqAppSlack", value: { channel: null } },
    { suffix: "app-discord", family: "hqAppDiscord", value: { channel: null } },
    { suffix: "app-webhooks", family: "hqAppWebhooks", value: configured ? sourceHooks : [] },
    { suffix: "app-schedules", family: "hqAppSchedules", value: configured ? [schedule] : [] },
  ] as const;
  return reads.map(({ suffix, ...row }) => ({
    kind: "rows",
    scope: `hq:${projectFixtureOrg}:${suffix}:${boardScopeId}`,
    generation: 0,
    via: "hq-stream",
    method: "read",
    rows: [{ ...row, id: boardScopeId, revision: { kind: "mate-link", sequence: 1 } }],
  }));
}

const queuedRow = {
  id: queuedTask.id,
  title: queuedTask.title,
  lane: "queued",
  work: "notStarted",
  status: "queued",
  origin: {
    kind: queuedTask.source.kind,
    words: queuedTask.label,
    full: queuedTask.label,
    url: queuedTask.url,
    putBy: null,
    putter: null,
    chat: null,
    conversation: null,
  },
  holder: null,
  position: queuedTask.position,
  asks: null,
  who: "5m",
  time: "5m",
  age: "5m",
  worked: null,
  cost: "",
  route: null,
  briefQueued: false,
  atWork: false,
  answered: false,
  change: null,
  pullRequest: null,
  why: null,
  question: null,
  needs: [],
  broken: [],
  waiters: [],
  brief: null,
  result: null,
  history: [],
  crew: null,
} satisfies BoardRow;

const doneRow = {
  ...queuedRow,
  id: doneTask.id,
  title: doneTask.title,
  lane: "done",
  work: "ended",
  status: "done",
  origin: {
    ...queuedRow.origin,
    kind: "schedule",
    words: doneTask.label,
    full: doneTask.label,
    url: null,
  },
  position: null,
  who: "2h ago",
  time: "2h ago",
  age: "2h",
} satisfies BoardRow;

const ignore = () => {};

// HQ restricts schedule reads to admins. Supply the two already-read rows to the same Board
// view to show how it renders each source without edit controls.
const readerBoard = {
  board: {
    read: {
      state: "known",
      board: {
        lanes: {
          queued: [queuedRow],
          progress: [],
          review: [],
          merged: [],
          live: [],
          done: [doneRow],
          stopped: [],
        },
        shown: { merged: 0, live: 0, done: 1, stopped: 0 },
      },
    },
    spend: null,
    onReadAgain: ignore,
    onOpen: ignore,
  },
  sources: [
    {
      kind: "github",
      key: "github",
      title: "GitHub issues labelled",
      label: intake.label,
      detail: intake.repo,
      meta: `${String(intake.waiting)} waiting`,
      reading: { ...neverHeard, policy: null, nextAt: null },
    },
  ],
} satisfies ReaderBoardProps;

export const projectBoardFixtures = {
  "O-author": board("dana", author),
  "O-colleague": board("lee", [visibleToColleague]),
  "O-mateweb": board("dana", readers.author),
  "O-mateweb-bex": board("sam", readers.conflictAuthor),
  "O-mateweb-other": board("lee", readers.colleague),
  "O-merger": board("ada", merger),
  "O-automated": board("ada", [taskStandingLiterals.mergeableMerger], { automated: true }),
  "O-stuck": board("lee", stuck),
  "O-empty": board("lee", empty),
  "O-none": board("dana", []),
  "O-legend": board("dana", legend),
  "O-legend-wren": board("dana", legend, { picked: ["wren"] }),
  "O-legend-two": board("dana", legend, { picked: ["wren", "lark"] }),
  "O-backlog": board("dana", legend, { backlog: backlogTasks }),
  "O-stage": board("dana", stageChanges, {
    commits: stageCommits,
    environments: stageEnvironments,
  }),
  "O-preview-builds": board("dana", boardPreviewChanges),
  "tea-asked": board("ada", merger),
  "tea-reading": board("ada", undefined, { commits: [detailReading] }),
  "changes-unread": board("lee", undefined),
  "changes-refused": board("lee", [visibleToColleague], { commits: [detailRefused] }),
  "changes-not-whole": board("lee", undefined, {
    commits: [projectDetail(appId, [{ kind: "changes", value: [], unread: 2 }])],
  }),
  "board-denied": board("lee", undefined, { commits: [detailDenied] }),
  "sources-admin": board("dana", [], {
    roleCode: "OWNER",
    intake,
    commits: sourceCommits(true),
    sources: { kind: null },
  }),
  "sources-reader": readerBoard,
  "sources-none-admin": board("dana", [], {
    roleCode: "OWNER",
    intake: null,
    commits: sourceCommits(false),
    sources: { kind: null },
  }),
} satisfies Record<
  (typeof states.states)[number]["id"],
  EvidenceFixture<ProjectBoardProps> | ReaderBoardProps
>;
