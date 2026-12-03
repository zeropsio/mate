import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import type { PHASE_WORDS, ReleaseAnswer } from "@t3tools/client-runtime/zerops";
import {
  overviewStandingLiterals,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { Release } from "@t3tools/shared/hqRelease";

import type { FlowEvidence } from "../mount";
import { boardStageEvidence, boardTaskReads } from "../project-board.fixtures";
import {
  matePlacement,
  projectApp,
  projectDetail,
  projectEvidence,
  projectFixtureOrg,
  stopServices,
  zeropsProject,
} from "../project-page.fixtures";
import { minutesAgo } from "../time.fixtures";

export const workFixtureAppId = "delete-me";
const appId = workFixtureAppId;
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
const otherMates = mates.filter(({ owner }) => owner !== viewerId);
const stageId = `${appId}-stage`;
const productionId = `${appId}-production`;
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
interface WorkFixtureRows {
  readonly tasks: ReadonlyArray<HqAppTask>;
  readonly changes: ReadonlyArray<HqChange>;
}

interface MergedFixture {
  readonly picture: URL;
  readonly mineCount?: number;
  readonly building?: boolean;
  readonly offerCount?: number;
}

const releaseTag = "v0.1.3";
const releaseHead = "2".padStart(40, "0");
const productionHead = "1".repeat(40);
const importYaml = "services:\n  - hostname: web\n    type: nodejs@22\n";

function deployment(activatedAt: string, sha: string, tag?: string) {
  return {
    state: "known",
    asOf: { ordinal: 1, atMs: Date.parse(activatedAt) },
    coverage: "complete",
    freshness: { kind: "live" },
    value: {
      kind: "running",
      activatedAt,
      version: {
        name: tag,
        branch: "main",
        commit: sha.slice(0, 7),
        sha,
        taggedBy: undefined,
        label: tag ?? sha.slice(0, 7),
      },
    },
  } as const;
}

function pictureRoute(picture: URL, projectId: string, service: string) {
  return {
    id: `${projectId}-route`,
    value: {
      projectId,
      sslEnabled: picture.protocol === "https:",
      isEditable: true,
      domains: [{ domainName: picture.host, dnsCheckStatus: "OK", sslStatus: "ACTIVE" }],
      locations: [{ path: picture.pathname, port: 80, serviceStackId: service }],
    },
  };
}

function mergedPlaceEvidence(picture: URL, production: boolean) {
  const at = minutesAgo(180);
  const service = `${stageId}-web`;
  return {
    services: [
      {
        id: service,
        projectId: stageId,
        name: "web",
        status: "ACTIVE",
        base: "nodejs@22",
        activeAppVersion: { id: "delete-me-stage-version", source: "CLI", status: "ACTIVE" },
      },
    ],
    routings: [pictureRoute(picture, stageId, service)],
    stopServices: {
      [stageId]: stopServices(stageId, deployment(at, releaseHead)),
      ...(production
        ? { [productionId]: stopServices(productionId, deployment(at, productionHead, releaseTag)) }
        : {}),
    },
  } satisfies Pick<Parameters<typeof projectEvidence>[0], "services" | "routings" | "stopServices">;
}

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
/** Counts are for the Board's four phases. Queued tasks sit below Working on. */
export function workFixture(
  counts: Counts = {},
  {
    production = true,
    stage = true,
    shared = false,
    arriveAfterPaint = false,
    livePicture,
    merge,
    arrange,
    asksYou,
    members = mates,
  }: {
    readonly production?: boolean;
    readonly stage?: boolean;
    readonly shared?: boolean;
    readonly arriveAfterPaint?: boolean;
    readonly livePicture?: { readonly url: URL; readonly stopped?: boolean };
    readonly merge?: MergedFixture;
    readonly arrange?: (rows: WorkFixtureRows) => WorkFixtureRows;
    readonly asksYou?: NonNullable<Parameters<typeof projectApp>[2]>["asksYou"];
    readonly members?: ReadonlyArray<(typeof mates)[number]>;
  } = {},
) {
  const tasks: HqAppTask[] = [];
  const changes: HqChange[] = [];
  const positions: ReleaseAnswer["positions"][number][] = [];
  const released: Array<NonNullable<Release["history"]>["changes"][number]> = [];
  const offered: typeof released = [];
  const productionTag = merge === undefined ? "v1.2.0" : releaseTag;
  const releasedAt = minutesAgo(350);
  const environments = boardStageEvidence.environments
    .filter(({ tier }) => (tier === "stage" ? stage : production))
    .map(({ tier, jobs, ...environment }) => {
      const projectId = `${appId}-${tier}`;
      const build =
        merge?.building === true && tier === "stage"
          ? jobs.find(({ kind, state }) => kind === "deploy" && state === "building")
          : undefined;
      return {
        ...environment,
        tier,
        id: HqEnvironmentId.make(projectId),
        target: { kind: "zerops", projectId: ProjectId.make(projectId) } as const,
        jobs:
          build === undefined
            ? []
            : [
                {
                  ...build,
                  sha: "3".padStart(40, "0"),
                  ref: "3".padStart(40, "0"),
                },
              ],
        release:
          tier === "production" && (counts.production ?? 0) > 0
            ? {
                id: "delete-me-release",
                tag: productionTag,
                planned: true,
                ended: true,
                landed: true,
                endedAt: releasedAt,
                leftOut: [],
              }
            : null,
      };
    });

  for (const [phaseIndex, phase] of phases.entries()) {
    const count = counts[phase] ?? 0;
    for (let index = 0; index < count; index++) {
      const roster =
        phase === "stage" && merge?.mineCount !== undefined
          ? index < merge.mineCount
            ? ownMates
            : otherMates
          : count <= 3
            ? ownMates
            : mates;
      const mate = roster[index % roster.length]!;
      const number = index * phases.length + phaseIndex + 1;
      const id = `task-${number}`;
      const topic = topics[index % topics.length]!;
      const title =
        merge?.building === true && phase === "stage" && index === 0
          ? "Trash on mobile"
          : index < topics.length
            ? topic
            : `${topic} ${index + 1}`;
      const at = minutesAgo(phaseIndex * 120 + index);
      const putBy = shared ? (mate.owner ?? "theo") : viewerId;
      const source = { kind: "board", putBy, title } satisfies TaskSource;
      const inDraft = phase === "draft";
      const landed = phase === "stage" || phase === "production";
      const taskOnly = inDraft && index % 3 === 2;
      const template = landed ? merged : inDraft ? ready : accepted;
      const change: HqChange | null = taskOnly
        ? null
        : {
            ...template,
            ...(inDraft && putBy !== viewerId
              ? { may: [], asks: false, next: { who: [putBy], move: "accept" } }
              : {}),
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
                  ...(index % 3 === 0 && putBy === viewerId
                    ? standingLiterals.mergeableAuthor
                    : standingLiterals.mergeableReader),
                  next: null,
                  acceptedVersion: { ...accepted.acceptedVersion, title, acceptedAt: at },
                }
              : {}),
          };
      if (change !== null) changes.push(change);
      if (landed) {
        if (phase === "production") released.push({ repo: template.repo, number, title });
        else if (index < (merge?.offerCount ?? count))
          offered.push({ repo: template.repo, number, title });
        positions.push({
          repo: template.repo,
          number,
          stage: true,
          production: production
            ? [{ projectId: productionId, state: phase === "production" ? "live" : "not" }]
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
    ...members.map(({ projectId, name }) => zeropsProject(projectId, projectName(name), ["mate"])),
    ...environments.map(({ target, name }) => zeropsProject(target.projectId, projectName(name))),
  ];
  const app = projectApp(appId, appName, {
    projectIds: projects.map(({ id }) => id),
    environments,
    ...(asksYou === undefined ? {} : { asksYou }),
    ...(merge === undefined
      ? {}
      : {
          can: {
            add_stage: { allow: true },
            add_production: { allow: true },
            release: { allow: true },
          },
          ...(production
            ? {
                releaseOffer: {
                  head: releaseHead,
                  suggestion: "v0.2.0",
                  summary: {
                    subjects: topics,
                    changeCount: offered.length,
                    total: offered.length,
                    more: Math.max(0, offered.length - topics.length),
                    atLeast: false,
                  },
                  gate: { allow: true },
                  inFlight: null,
                },
              }
            : {}),
        }),
  });
  const rows = arrange?.({ tasks, changes }) ?? { tasks, changes };
  const release: Release | undefined =
    (shared || livePicture !== undefined) && production && released.length > 0
      ? {
          tag: productionTag,
          sha: productionHead,
          entries: [{ service: "web", sha: productionHead }],
          by: viewerId,
          at: releasedAt,
          state: "approved",
          reason: null,
          rollbackOf: null,
          history: {
            ranges: [],
            changes: released,
            commitCount: released.length,
            outsideCommitCount: 0,
          },
        }
      : undefined;
  const places =
    merge === undefined || !stage
      ? undefined
      : mergedPlaceEvidence(merge.picture, production && release === undefined);
  const placements = members.map(({ projectId, name, owner }) => {
    const mine = owner === viewerId;
    const placement = matePlacement(appId, projectId, projectName(name), {
      mine,
      waitsOnViewer: mine,
      entry: mine ? "operates" : "read_only",
      ...(owner === null ? {} : { ownerUserId: owner }),
    });
    return { ...placement, mate: { ...placement.mate, madeBy: owner, automated: owner === null } };
  });

  const evidence = projectEvidence({
    apps: [app],
    placements,
    projects,
    viewerId,
    ...places,
    ...(livePicture === undefined
      ? {}
      : {
          routings: [
            ...(places?.routings ?? []),
            pictureRoute(livePicture.url, productionId, `${productionId}-web`),
          ],
        }),
    commits: [
      memberNames,
      projectDetail(appId, [
        { kind: "changes", value: rows.changes },
        { kind: "releaseChanges", value: { state: "known", changes: offered } },
        ...(merge === undefined
          ? []
          : (["stage", "production"] as const).map((tier) => ({
              kind: "recipe" as const,
              tier,
              value: { state: "present" as const, mainHead: releaseHead, importYaml },
            }))),
        ...(release === undefined ? [] : [{ kind: "releases" as const, value: [release] }]),
      ]),
      ...boardTaskReads(appId, rows.tasks, releasePositions),
    ],
    ...(release === undefined
      ? {}
      : {
          // The release projection reads the active service to confirm that rollout landed.
          services: [
            ...(places?.services ?? []),
            {
              id: `${productionId}-web`,
              projectId: productionId,
              name: "web",
              status: livePicture?.stopped === true ? "STOPPED" : "ACTIVE",
              base: "nodejs@22",
              activeAppVersion: {
                id: `${productionId}-version`,
                name: `${release.tag} ${release.sha.slice(0, 7)}`,
                source: "CLI",
                status: "ACTIVE",
              },
            },
          ],
          stopServices: {
            ...places?.stopServices,
            [productionId]: stopServices(
              productionId,
              deployment(releasedAt, release.sha, release.tag),
            ),
          },
        }),
  });
  const { account } = evidence;
  return {
    app,
    mates: members,
    ...rows,
    offered,
    releasePositions,
    evidence:
      arriveAfterPaint && account !== undefined
        ? { ...evidence, account: { ...account, commits: [], arriving: account.commits } }
        : evidence,
  };
}

export const mineWorkFixture = workFixture(
  { draft: 8, preview: 6, stage: 6, production: 6 },
  { shared: true },
);
