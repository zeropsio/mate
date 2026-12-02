import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import type { ReleaseAnswer } from "@t3tools/client-runtime/zerops";
import { acceptingPreviewBuild } from "@t3tools/client-runtime/zerops/__fixtures__/acceptingPreviewBuild";
import {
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

export type ProjectBoardProps = ComponentProps<typeof BoardPage>;
type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];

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
  }: {
    readonly automated?: boolean;
    readonly commits?: ReadonlyArray<Commit>;
    readonly environments?: ReadonlyArray<HqNavigationEnvironment>;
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
    props: { groupId: appId, task: null, onTask: () => {} },
    route: { path: "/group/$groupId/board", entry: "/group/postcards/board" },
    evidence: projectEvidence({
      viewerId,
      roleCode: "BASIC_USER",
      apps: [
        projectApp(appId, appName, {
          projectIds: projects.map(({ id }) => id),
          environments,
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
          : [projectDetail(appId, [{ kind: "changes", value: changes }])]),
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

const releasePositions = {
  asked: stageChanges.map(({ repo, number }) => `${repo}:${number}`),
  positions: stageChanges.map(({ repo, number }) => ({
    repo,
    number,
    stage: false,
    production: [{ projectId: `${appId}-production`, state: "not" as const }],
  })),
};
export function boardTaskReads(
  appId: string,
  tasks: ReadonlyArray<HqAppTask>,
  releasePositions: ReleaseAnswer,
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
    {
      ...read,
      scope: `hq:${projectFixtureOrg}:app-release-positions:${id}`,
      rows: [{ family: "hqAppReleasePositions", id, revision, value: releasePositions }],
    },
  ];
}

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
  "O-legend": board("dana", legend),
  "O-stage": board("dana", stageChanges, {
    commits: boardTaskReads(appId, [stageTask], releasePositions),
    environments: stageEnvironments,
  }),
  "O-preview-builds": board("dana", boardPreviewChanges),
  "tea-asked": board("ada", merger),
  "tea-reading": board("ada", undefined, { commits: [detailReading] }),
  "changes-unread": board("lee", undefined),
  "changes-refused": board("lee", [visibleToColleague], { commits: [detailRefused] }),
} satisfies Record<(typeof states.states)[number]["id"], EvidenceFixture<ProjectBoardProps>>;
