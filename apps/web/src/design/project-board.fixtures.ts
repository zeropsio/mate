import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import type { HqWork, HqWorkRow } from "@t3tools/shared/hqWork";
import { acceptingPreviewBuild } from "@t3tools/client-runtime/zerops/__fixtures__/acceptingPreviewBuild";
import {
  changeWorkKey,
  fixtureWorkAsk,
  overviewStandingLiterals,
  standingLiterals,
  taskStandingLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { HqNavigationEnvironment, HqNavigationJob } from "@t3tools/shared/hqStream";
import type { ComponentProps } from "react";

import type { BoardPage } from "~/components/zerops/projectAutomation/BoardPage";
import type { EvidenceFixture, FlowEvidence } from "./mount";
import type states from "./project-board.states";
import {
  matePlacement,
  projectApp,
  projectDetail,
  projectEvidence,
  projectFixtureOrg,
  zeropsProject,
} from "./project-page.fixtures";
import { workDeliveryFixtures } from "./work-delivery.fixtures";

export type ProjectBoardProps = ComponentProps<typeof BoardPage>;
type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type PlatformEvidence = Pick<
  Parameters<typeof projectEvidence>[0],
  "roleCode" | "services" | "routings"
>;
type BoardDelivery = {
  readonly release: Partial<HqWork["release"]>;
  readonly live?: HqWork["live"];
  readonly history?: HqWork["phases"]["live"];
};

const appId = "postcards";
const appName = "Postcards";
const detailScope = `hq:${projectFixtureOrg}:hq-app-detail:${appId}`;
const automation = { projectId: "pax", name: "Pax", owner: null };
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
    withoutMates = false,
    delivery,
    platform,
  }: {
    readonly automated?: boolean;
    readonly commits?: ReadonlyArray<Commit>;
    readonly environments?: ReadonlyArray<HqNavigationEnvironment>;
    readonly withoutMates?: boolean;
    readonly delivery?: BoardDelivery;
    readonly platform?: PlatformEvidence;
  } = {},
): EvidenceFixture<ProjectBoardProps> {
  const members = withoutMates ? [] : automated ? [...mates, automation] : mates;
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
      domainOpen: false,
      groupId: appId,
      onDomain: () => {},
      selection: null,
      onSelect: () => {},
    },
    route: { path: "/group/$groupId/board", entry: "/group/postcards/board" },
    evidence: projectEvidence({
      viewerId,
      roleCode: "BASIC_USER",
      apps: [
        projectApp(appId, appName, {
          projectIds: projects.map(({ id }) => id),
          environments,
          asks: Object.fromEntries(
            (changes ?? []).flatMap((change) => {
              const ask = fixtureWorkAsk(change);
              return ask === null ? [] : [[changeWorkKey(change.repo, change.number), ask]];
            }),
          ),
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
      ...platform,
      commits: [
        ...(changes === undefined
          ? []
          : [
              projectDetail(appId, [{ kind: "changes", value: changes }]),
              boardWorkRead(appId, changes, viewerId, delivery),
            ]),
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
  mergedSha: sha,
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
  change: { repo: mergedChange.repo, number: stageBuilds[1].number },
  pullRequest: null,
  link: null,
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

export function boardWorkRead(
  id: string,
  changes: ReadonlyArray<HqChange>,
  viewerId: string,
  delivery?: BoardDelivery,
): Commit {
  const phaseOf = (change: HqChange) =>
    (change.work?.state === "unknown" ? undefined : change.work?.state) ??
    (change.mergedSha != null
      ? "merged"
      : change.closedAt !== null
        ? "ended"
        : change.acceptedVersion !== undefined && change.standing?.change !== null
          ? "checked"
          : "making");
  const rows = changes.map((change) => {
    const state = phaseOf(change);
    return {
      family: "hqAppWork" as const,
      id: `${id}/work:${changeWorkKey(change.repo, change.number)}`,
      revision: { kind: "hq", incarnation: "board-design", revision: 1 } as const,
      value: {
        kind: "row" as const,
        value: {
          task: change.task?.id ?? null,
          change: { repo: change.repo, number: change.number },
          title: change.task?.title ?? change.acceptedVersion?.title ?? change.title,
          state,
          ask: fixtureWorkAsk(change),
          mine: change.authorUserId === viewerId,
          mate: change.mateProjectId,
          holder: { kind: "mate", id: change.mateProjectId },
          busy: [],
          failed: [],
          stands:
            change.work?.stands ??
            (state === "merged"
              ? { stage: true, release: "pending", reason: null, liveIn: null }
              : null),
        } satisfies HqWorkRow,
      },
    };
  });
  const keys = (state: string) =>
    changes
      .filter((change) => phaseOf(change) === state)
      .map(({ repo, number }) => changeWorkKey(repo, number));
  const live = delivery?.live ?? null;
  const summary: HqWork = {
    phases: {
      making: keys("making"),
      checked: keys("checked"),
      merged: keys("merged"),
      live: delivery?.history ?? (live === null ? [] : [{ ...live, keys: keys("live") }]),
    },
    notStarted: [],
    release: {
      candidate: null,
      carries: keys("merged"),
      gate: "closed",
      reason: null,
      tag: null,
      inFlight: null,
      outside: null,
      ...delivery?.release,
    },
    live,
  };
  return {
    kind: "baseline-commit",
    scope: `hq:${projectFixtureOrg}:hq-app-work:${id}`,
    via: "hq-stream",
    generation: 0,
    members: [`${id}/work`, ...rows.map(({ id }) => id)],
    rows: [
      {
        family: "hqAppWork",
        id: `${id}/work`,
        revision: { kind: "hq", incarnation: "board-design", revision: 1 },
        value: { kind: "summary", value: summary },
      },
      ...rows,
    ],
  };
}

const tasksInEveryPhase: ReadonlyArray<HqAppTask> = [
  {
    ...stageTask,
    id: "postcard-index",
    title: "Index the postcards",
    state: "queued",
    change: null,
    endedAt: null,
    position: 1,
    work: { key: "t:postcard-index", state: "notStarted", stands: null },
  },
  {
    ...stageTask,
    id: "postcard-replies",
    title: "Group postcard replies",
    state: "working",
    change: null,
    endedAt: null,
    work: { key: "t:postcard-replies", state: "making", stands: null },
  },
  {
    ...stageTask,
    work: {
      key: changeWorkKey(stageTask.change.repo, stageTask.change.number),
      state: "merged",
      stands: { stage: true, release: "pending", reason: null, liveIn: null },
    },
  },
  {
    ...stageTask,
    id: "postcard-export",
    title: "Export the postcards",
    change: { repo: mergedChange.repo, number: 31 },
    work: {
      key: changeWorkKey(mergedChange.repo, 31),
      state: "live",
      stands: { stage: true, release: null, reason: null, liveIn: "v1.2.0" },
    },
  },
  {
    ...stageTask,
    id: "postcard-report",
    title: "Write the delivery report",
    state: "done",
    change: null,
    work: { key: "t:postcard-report", state: "ended", stands: null },
  },
];

const deliveredChanges = stageChanges.flatMap((change) => {
  const task = tasksInEveryPhase.find(
    ({ work }) => work?.key === changeWorkKey(change.repo, change.number),
  );
  return task?.work === undefined ? [] : [{ ...change, work: task.work }];
});

const liveReleases = ["v1.2.0", "v1.1.0", "v1.0.0"].map((tag) => ({
  tag,
  at: stageTask.endedAt,
}));
const liveChanges = stageChanges.slice(0, 2).map((change, index) => {
  const { tag } = liveReleases[index]!;
  return {
    ...change,
    work: {
      key: changeWorkKey(change.repo, change.number),
      state: "live" as const,
      stands: { stage: true, release: null, reason: null, liveIn: tag },
    },
  };
});

export function boardTaskReads(
  appId: string,
  tasks: ReadonlyArray<HqAppTask>,
): ReadonlyArray<Commit> {
  const id = JSON.stringify([projectFixtureOrg, appId]);
  const read = {
    generation: 0,
    method: "read",
    via: "hq-stream",
    kind: "rows",
  } as const;
  const revision = { kind: "mate-link", sequence: 1 } as const;
  return [
    {
      ...read,
      scope: `hq:${projectFixtureOrg}:app-tasks:${id}`,
      rows: [{ family: "hqAppTasks", id, revision, value: tasks }],
    },
  ];
}

export const boardStageEvidence = {
  changes: stageChanges,
  environments: stageEnvironments,
  stageTask,
};

const [draft, accepted] = overviewStandingLiterals.author;
const readyBatchChanges: ReadonlyArray<HqChange> = [
  "Add undo for deleted items",
  "Keep recent searches in the sidebar",
  "Fix the order of guestbook entries",
].map((title, index) => ({
  ...draft,
  number: 51 + index,
  title,
  next: { who: ["dana"], move: "accept" },
  revision: { head: draft.head, text: title, state: "ready" },
}));

const disconnectedChanges = (canReconnect: boolean): ReadonlyArray<HqChange> =>
  [
    { repo: "web", title: "Keep unsent postcard drafts" },
    { repo: "web", title: "Search the postcard archive" },
    { repo: "guide", title: "Explain postcard sizes" },
  ].map(({ repo, title }, index) => ({
    ...accepted,
    repo,
    number: 61 + index,
    title,
    acceptedVersion: { ...accepted.acceptedVersion, title },
    standing: { draft: null, change: { kind: "blocked", reason: "GitHub disconnected" } },
    next: { who: "structure-writers", move: "reconnect" },
    asks: canReconnect,
  }));

export const boardPreviewChanges: ReadonlyArray<HqChange> = [
  {
    ...draft,
    ...standingLiterals.acceptingThenMerges,
    number: 41,
    title: "Add a postcard map",
    next: standingLiterals.acceptingBuilding.next,
    previewBuild: { ...acceptingPreviewBuild, repo: draft.repo, number: 41 },
  },
  {
    ...accepted,
    ...standingLiterals.rebuilding,
    number: 42,
    title: "Refresh the gallery",
    next: null,
    previewBuild: {
      ...acceptingPreviewBuild,
      repo: accepted.repo,
      number: 42,
      head: accepted.acceptedVersion.head,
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

const productionId = `${appId}-production`;
const productionService = {
  id: `${productionId}-web`,
  projectId: productionId,
  name: "web",
  status: "ACTIVE",
  base: "nodejs@22",
  subdomainAccess: true,
  ports: [{ port: 3000, scheme: "http" }],
};
const live = liveReleases[0]!;
const productionDomain = board("dana", liveChanges, {
  delivery: { live, release: {} },
  environments: stageEnvironments,
  platform: { roleCode: "OWNER", services: [productionService] },
});
const productionDomainPending = board("dana", liveChanges, {
  delivery: { live, release: {} },
  environments: stageEnvironments,
  platform: {
    roleCode: "BASIC_USER",
    services: [productionService],
    routings: [
      {
        id: "postcards-domain",
        value: {
          projectId: productionId,
          isEditable: true,
          sslEnabled: true,
          domains: [{ domainName: "postcards.example", dnsCheckStatus: "PENDING" }],
          locations: [{ path: "/", port: 3000, serviceStackId: productionService.id }],
        },
      },
    ],
  },
});

function deliveryBoard(key: keyof typeof workDeliveryFixtures) {
  const { change, alongside, release } = workDeliveryFixtures[key];
  const task =
    key === "history-unknown"
      ? {
          ...stageTask,
          id: "task-regional-postage",
          title: change.title,
          change: { repo: change.repo, number: change.number },
          endedAt: change.mergedAt,
          work: change.work,
          source: { kind: "board", putBy: "dana", title: change.title } as const,
        }
      : undefined;
  const subject =
    task === undefined
      ? change
      : { ...change, task: { id: task.id, title: task.title, source: task.source } };
  return board("dana", [...alongside, subject], {
    environments: stageEnvironments,
    delivery: { release },
    commits: boardTaskReads(appId, task === undefined ? [] : [task]),
  });
}

const ownAsk = {
  ...author[0]!,
  asks: true,
  mateProjectId: mates[0]!.projectId,
  authorUserId: "dana",
};
const otherAsk = {
  ...visibleToColleague,
  asks: true,
  mateProjectId: mates[1]!.projectId,
};
const production = stageEnvironments.find(({ tier }) => tier === "production")!;
const releaseWaitBoard = board("dana", [ownAsk, otherAsk], {
  environments: [
    {
      ...production,
      release: {
        id: "postcards-release",
        tag: "v1.2.0",
        requestedBy: "dana",
        planned: true,
        ended: true,
        landed: false,
        endedAt: ownAsk.updatedAt,
        leftOut: [],
      },
    },
  ],
  commits: boardTaskReads(appId, []),
});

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
  "no-mates": board("dana", [], { withoutMates: true }),
  "O-legend": board("dana", legend),
  "all-phases": board("dana", [...author, ...deliveredChanges], {
    commits: boardTaskReads(appId, tasksInEveryPhase),
    environments: stageEnvironments,
    delivery: {
      release: { carries: [changeWorkKey(stageTask.change.repo, stageTask.change.number)] },
      live: { tag: "v1.2.0", at: stageTask.endedAt },
    },
  }),
  "release-offered": board("dana", [], {
    commits: boardTaskReads(appId, []),
    environments: stageEnvironments,
    delivery: {
      release: { candidate: "release-candidate", gate: "open", tag: "v1.2.1", outside: 1 },
    },
  }),
  "release-failed": releaseWaitBoard,
  "live-history": board("dana", liveChanges, {
    environments: stageEnvironments,
    delivery: {
      release: { carries: [] },
      live: liveReleases[0]!,
      history: liveReleases.map((release, index) => ({
        ...release,
        keys: index < liveChanges.length ? [liveChanges[index]!.work.key] : null,
      })),
    },
  }),
  "production-domain": productionDomain,
  "production-domain-pending": productionDomainPending,
  "outside-candidate": deliveryBoard("outside-candidate"),
  "not-production": deliveryBoard("not-production"),
  "history-unknown": deliveryBoard("history-unknown"),
  "live-untagged": deliveryBoard("live-untagged"),
  "O-stage": board("dana", stageChanges, {
    commits: boardTaskReads(appId, [stageTask]),
    environments: stageEnvironments,
  }),
  "O-preview-builds": board("dana", boardPreviewChanges),
  "ready-batch": board("dana", readyBatchChanges),
  "github-disconnected": board("dana", disconnectedChanges(true), {
    platform: { roleCode: "OWNER" },
  }),
  "github-disconnected-reader": board("lee", disconnectedChanges(false)),
  "in-main": board("dana", stageChanges, {
    delivery: { release: { reason: "outside-production" } },
  }),
  "not-tracked": board(
    "dana",
    workDeliveryFixtures["outside-candidate"].alongside.concat(
      workDeliveryFixtures["outside-candidate"].change,
    ),
    { delivery: { release: { reason: "nothing-new", carries: [] } } },
  ),
  "tea-asked": board("ada", merger),
  "tea-reading": board("ada", undefined, { commits: [detailReading] }),
  "changes-unread": board("lee", undefined),
  "changes-refused": board("lee", [visibleToColleague], { commits: [detailRefused] }),
} satisfies Record<(typeof states.states)[number]["id"], EvidenceFixture<ProjectBoardProps>>;

export const boardSwitchFixture = {
  groupId: appId,
  mateProjectId: ownAsk.mateProjectId,
  inChat: board("dana", [ownAsk]).evidence,
  onBoard: releaseWaitBoard.evidence,
};
