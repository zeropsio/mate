import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import type { PHASE_WORDS, ReleaseAnswer } from "@t3tools/client-runtime/zerops";
import {
  overviewStandingLiterals,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqAppTask } from "@t3tools/shared/hqIntake";

import type { FlowEvidence } from "../mount";
import { boardStageEvidence, boardTaskReads } from "../project-board.fixtures";
import {
  matePlacement,
  projectApp,
  projectDetail,
  projectEvidence,
  projectFixtureOrg,
  zeropsProject,
} from "../project-page.fixtures";
import { minutesAgo } from "../time.fixtures";

const appId = "delete-me";
const appName = "Delete me";
const viewerId = "work-reader";
const people = [
  { id: viewerId, name: "Reader" },
  { id: "theo", name: "Theo" },
  { id: "rhea", name: "Rhea" },
];
const mates = [
  { projectId: "anya", name: "Anya", owner: viewerId },
  { projectId: "lark", name: "Lark", owner: viewerId },
  { projectId: "vira", name: "Vira", owner: "theo" },
  { projectId: "moss", name: "Moss", owner: "rhea" },
  { projectId: "sol", name: "Sol", owner: null },
  { projectId: "pim", name: "Pim", owner: null },
];
const ownMates = mates.filter(({ owner }) => owner === viewerId);
const topics = [
  "Undo for deleted items",
  "Bulk restore",
  "Deleted items in search",
  "Sort deleted items by date",
  "Restore to another list",
  "Fix the flaky restore test",
];
const [ready, accepted] = overviewStandingLiterals.author;
const merged = overviewStandingLiterals.empty[0]!;
const phases = ["draft", "preview", "stage", "production"] as const satisfies ReadonlyArray<
  keyof typeof PHASE_WORDS
>;
type Counts = Partial<Record<(typeof phases)[number] | "queued", number>>;
type TaskSource = Extract<NonNullable<HqAppTask["source"]>, { kind: "board" }>;
type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];

const memberNames = {
  kind: "baseline-commit",
  scope: `zerops:${projectFixtureOrg}:members:${projectFixtureOrg}`,
  generation: 0,
  via: "zerops-read",
  members: [projectFixtureOrg],
  rows: [
    {
      family: "organizationMembers",
      id: projectFixtureOrg,
      revision: { kind: "zerops", version: 1 },
      value: people.map(({ id, name }) => ({
        id: `member-${id}`,
        userId: id,
        status: "ACTIVE",
        user: { id, fullName: name, firstName: name, avatar: null },
      })),
    },
  ],
} satisfies Commit;

const projectName = (name: string) => `${appName} - ${name}`;
const placements = mates.map(({ projectId, name, owner }) => {
  const mine = owner === viewerId;
  const placement = matePlacement(appId, projectId, projectName(name), {
    mine,
    entry: mine ? "operates" : "read_only",
  });
  return { ...placement, mate: { ...placement.mate, madeBy: owner, automated: owner === null } };
});

/** Counts are for the Board's four phases. Queued tasks sit below Working on. */
export function workFixture(counts: Counts = {}, { production = true } = {}) {
  const tasks: HqAppTask[] = [];
  const changes: HqChange[] = [];
  const positions: ReleaseAnswer["positions"][number][] = [];
  const environments = boardStageEvidence.environments
    .filter(({ tier }) => tier === "stage" || production)
    .map(({ tier, ...environment }) => {
      const projectId = `${appId}-${tier}`;
      return {
        ...environment,
        tier,
        id: HqEnvironmentId.make(projectId),
        target: { kind: "zerops", projectId: ProjectId.make(projectId) } as const,
        jobs: [],
        release:
          tier === "production" && (counts.production ?? 0) > 0
            ? {
                id: "delete-me-release",
                tag: "v1.2.0",
                planned: true,
                ended: true,
                landed: true,
                endedAt: minutesAgo(350),
                leftOut: [],
              }
            : null,
      };
    });

  for (const [phaseIndex, phase] of phases.entries()) {
    const count = counts[phase] ?? 0;
    const roster = count <= 3 ? ownMates : mates;
    for (let index = 0; index < count; index++) {
      const mate = roster[index % roster.length]!;
      const number = index * phases.length + phaseIndex + 1;
      const id = `task-${number}`;
      const topic = topics[index % topics.length]!;
      const title = index < topics.length ? topic : `${topic} ${index + 1}`;
      const at = minutesAgo(phaseIndex * 120 + index);
      const source = { kind: "board", putBy: viewerId, title } satisfies TaskSource;
      const inDraft = phase === "draft";
      const landed = phase === "stage" || phase === "production";
      const taskOnly = inDraft && index % 3 === 2;
      const template = landed ? merged : inDraft ? ready : accepted;
      const change: HqChange | null = taskOnly
        ? null
        : {
            ...template,
            ...(inDraft && index % 3 !== 0 ? standingLiterals.working : {}),
            appId,
            number,
            title,
            mateProjectId: mate.projectId,
            authorUserId: mate.owner,
            openedAt: minutesAgo(phaseIndex * 120 + index + 10),
            updatedAt: at,
            mergedAt: landed ? at : null,
            ...(landed
              ? { mergedSha: number.toString(16).padStart(40, "0") }
              : { task: { id, title, source } }),
            ...(phase === "preview"
              ? {
                  ...(index % 3 === 0
                    ? standingLiterals.mergeableAuthor
                    : standingLiterals.mergeableReader),
                  next: null,
                  acceptedVersion: { ...accepted.acceptedVersion, title, acceptedAt: at },
                }
              : {}),
          };
      if (change !== null) changes.push(change);
      if (landed) {
        positions.push({
          repo: template.repo,
          number,
          stage: true,
          production: production
            ? [{ projectId: `${appId}-production`, state: phase === "production" ? "live" : "not" }]
            : [],
        });
      } else {
        tasks.push({
          ...boardStageEvidence.stageTask,
          id,
          title,
          source,
          brief: `Update Delete me's restore flow. ${title}.`,
          state: taskOnly ? "waiting" : "review",
          mate: mate.owner === null ? { projectId: mate.projectId, name: mate.name } : null,
          taker:
            mate.owner === null
              ? { kind: "pool", mateProjectId: mate.projectId }
              : { kind: "person", userId: mate.owner, mateProjectId: mate.projectId },
          createdAt: minutesAgo(phaseIndex * 120 + index + 20),
          takenAt: minutesAgo(phaseIndex * 120 + index + 10),
          startedAt: minutesAgo(phaseIndex * 120 + index + 10),
          endedAt: null,
          detail: taskOnly ? "Should this work for items deleted from a shared list?" : null,
          change: change === null ? null : { repo: change.repo, number: change.number },
        });
      }
    }
  }
  for (let index = 0; index < (counts.queued ?? 0); index++) {
    const title = `Restore from a saved list ${index + 1}`;
    tasks.push({
      ...boardStageEvidence.stageTask,
      id: `task-queued-${index + 1}`,
      title,
      source: { kind: "board", putBy: viewerId, title },
      brief: "Let the reader restore selected items to a saved list.",
      createdAt: minutesAgo(20 + index),
      state: "queued",
      position: index + 1,
      endedAt: null,
      change: null,
    });
  }

  const releasePositions = {
    asked: positions.map(({ repo, number }) => `${repo}:${number}`),
    positions,
  } satisfies ReleaseAnswer;
  const projects = [
    ...mates.map(({ projectId, name }) => zeropsProject(projectId, projectName(name), ["mate"])),
    ...environments.map(({ target, name }) => zeropsProject(target.projectId, projectName(name))),
  ];
  const app = projectApp(appId, appName, {
    projectIds: projects.map(({ id }) => id),
    environments,
  });
  const evidence = projectEvidence({
    apps: [app],
    placements,
    projects,
    viewerId,
    commits: [
      memberNames,
      projectDetail(appId, [{ kind: "changes", value: changes }]),
      ...boardTaskReads(appId, tasks, releasePositions),
    ],
  });
  return { app, mates, tasks, changes, releasePositions, evidence };
}
