/**
 * The Overview on whole days: several projects, each with its Mates, its open changes, what is
 * ready to release and what people use, and what waits on the viewer across them. Each situation
 * the Overview is designed for is one of these days (`overview.states`).
 */
import {
  EnvironmentId,
  ThreadId,
  TurnId,
  type CrewPulse,
  type MateAttention,
} from "@t3tools/contracts";
import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { CrewDigest, MateThreadKind } from "@t3tools/shared/mateLink";
import type { HqChangeStanding } from "@t3tools/shared/hqChanges";
import type { HqProblem } from "@t3tools/shared/hqProblems";
import type {
  HqMateServiceAsk,
  HqNavigationChange,
  HqWait,
  HqWaitRule,
} from "@t3tools/shared/hqStream";

import type { EvidenceFixture, FlowEvidence } from "./mount";
import type { OverviewProps } from "./overview.fixtures";
import {
  knownProjectFixture,
  matePlacement,
  projectApp,
  projectEvidence,
  projectFixtureBaseline,
  projectFixtureEnvironment,
  projectFixtureOrg,
  projectFixtureWeb,
  stopServices,
  zeropsProject,
} from "./project-page.fixtures";
import { overviewCandidate, overviewStop } from "./project-home.fixtures";
import { appSuspended, appWaits } from "./navigation-apps.fixtures";
import { minutesAgo } from "./time.fixtures";

type ReleaseRequests = NonNullable<
  NonNullable<Parameters<typeof projectApp>[2]>["releaseOffer"]
>["requests"];
/** `by` asked the viewer, `minutes` ago, to release `changes`. */
export const askOfOwner = (by: string, minutes: number, changes: ReadonlyArray<number>) => {
  const at = minutesAgo(minutes);
  return { by, at, changes, asked: [{ id: "studio-viewer", at }] };
};
/** Merged work whose release `requests` ask of the owner; `title`: the one change's. */
export const wantedLive = (requests: NonNullable<ReleaseRequests>, title?: string) => {
  const changeCount = new Set(requests.flatMap(({ changes }) => changes)).size;
  return {
    releaseOffer: {
      head: "a".repeat(40),
      suggestion: "v0.4.2",
      summary: { total: changeCount, changeCount, atLeast: false },
      gate: { allow: true },
      releaser: { allow: true as const },
      inFlight: null,
      fromRoot: false,
      repos: [],
      requests,
    },
    releaseAsks: {
      release: {
        kind: "release",
        since: minutesAgo(25),
        ...(title === undefined ? {} : { title }),
      },
    },
  } as const;
};
type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type StopServices = NonNullable<NonNullable<FlowEvidence["atomSeeds"]>["stopServices"]>;

/** A project's Board as HQ answered its tasks: what its card's In progress and Backlog draw. */
export function boardTasks(appId: string, tasks: ReadonlyArray<HqAppTask>): Commit {
  const id = JSON.stringify([projectFixtureOrg, appId]);
  return {
    kind: "rows",
    scope: `hq:${projectFixtureOrg}:app-tasks:${id}`,
    generation: 0,
    via: "hq-stream",
    method: "read",
    rows: [
      { family: "hqAppTasks", id, revision: { kind: "mate-link", sequence: 1 }, value: { tasks } },
    ],
  };
}

/** A task of a project's Board, put on it `minutes` ago, nobody's yet. */
function boardTask(id: string, title: string, minutes: number): HqAppTask {
  return {
    id,
    title,
    label: "Board",
    url: null,
    state: "queued",
    mate: null,
    requestedBy: null,
    createdAt: minutesAgo(minutes),
    startedAt: null,
    endedAt: null,
    spentUsd: null,
    workedMs: null,
    detail: null,
    change: null,
    pullRequest: null,
    link: null,
    ...hqFiled(id, title, "queued", null, undefined),
  };
}

/** A crewmate as HQ's digest names it, at work or at rest. */
export function crewmate(
  handle: string,
  tint: string,
  kind: MateThreadKind = "idle",
  lead = false,
) {
  return {
    handle,
    displayName: handle[0]!.toUpperCase() + handle.slice(1),
    tint,
    lead,
    threadId: ThreadId.make(`${handle}-crew`),
    threadKind: kind,
    loginKey: null,
  };
}

export const pulse = (
  kind: CrewPulse["kind"],
  minutes: number,
  fields: Partial<CrewPulse> = {},
) => ({
  kind,
  since: minutesAgo(minutes),
  who: [],
  ...fields,
});

/** A digest with nothing waiting on its person, unless `attention` says what a crewmate asks. */
export function crewDigest(
  fields: Pick<CrewDigest, "crewmates" | "crews" | "others"> &
    Partial<Pick<CrewDigest, "attention">>,
): CrewDigest {
  return { attention: [], readyTasks: [], personLands: true, ...fields };
}

/** The organization's members as Zerops lists them: who asks the viewer by name. */
const MEMBERS = [
  ["studio-viewer", "Robin Vale"],
  ["studio-kim", "Kim Lane"],
  ["studio-ada", "Ada Park"],
] as const;

const members = projectFixtureBaseline(`zerops:${projectFixtureOrg}:members:${projectFixtureOrg}`, [
  {
    family: "organizationMembers",
    id: projectFixtureOrg,
    revision: { kind: "zerops", version: 1 },
    value: MEMBERS.map(([userId, fullName]) => ({
      id: userId === "studio-viewer" ? "studio-membership" : `cu-${userId}`,
      userId,
      status: "ACTIVE",
      roleCode: userId === "studio-viewer" ? "OWNER" : "ADMIN",
      user: { id: userId, fullName },
    })),
  },
]);

/** A member who asks by name (`MEMBERS`). */
type Asker = (typeof MEMBERS)[number][0];

/** A Mate of a day: whose it is, and what it asks of the viewer, if anything. */
interface DayMate {
  readonly id: string;
  readonly name: string;
  /** Its face as HQ records it: a tint, or `tint:shape`. */
  readonly face: string;
  /** Its own conversation's turn runs now. */
  readonly working?: true;
  /** Its crews, as HQ's digest of it says them. */
  readonly crew?: CrewDigest;
  /** A colleague's Mate: the viewer sees it, and it asks them nothing. */
  readonly colleague?: true;
  /** It asks its person something in its conversation. */
  readonly asks?: "input" | "planReady" | "failed";
  /** Its coding agent waits for its person's sign-in. */
  readonly signIn?: true;
  /** What its person last asked it: the task its question or plan is about. */
  readonly asked?: string;
  /** Its computer is stopped. */
  readonly stopped?: true;
  /** A schedule it proposes in its conversation: its name and when it would run. */
  readonly schedule?: { readonly name: string; readonly rule: HqWaitRule };
  /** A change it proposes on a card in its conversation, in HQ's words. */
  readonly proposal?: string;
  readonly serviceAsks?: ReadonlyArray<HqMateServiceAsk>;
  /** Zerops refuses its key. */
  readonly keyRefused?: true;
  /** The repository it asks where to keep. */
  readonly originAsk?: string;
}

/** An open change of a day's project. */
interface DayChange {
  readonly number: number;
  readonly title: string;
  readonly mate: string;
  /** A pull request (its Draft accepted), else a Draft. */
  readonly accepted?: true;
  /** What HQ asks the viewer of it. */
  readonly ask?: "accept" | "merge" | "reconnect";
  /** The member who asks it of the viewer by name. */
  readonly by?: Asker;
  readonly minutes?: number;
}

interface DayProject {
  readonly id: string;
  readonly name: string;
  readonly mates: ReadonlyArray<DayMate>;
  /** The version Production runs; none where it is not live yet. */
  readonly live?: string;
  readonly changes?: ReadonlyArray<DayChange>;
  /** Changes merged and not live, which the viewer may release. */
  readonly ready?: number;
  /** Commits pushed to `main` outside changes, which the viewer may release. */
  readonly readyCommits?: number;
  /** Its Board's tasks, as HQ answered them. */
  readonly tasks?: ReadonlyArray<HqAppTask>;
  /** A task the viewer took that its Mate answered without a change: Mark done waits. */
  readonly replied?: { readonly mate: string; readonly title: string; readonly minutes: number };
  /** A task a member put on the Board for the viewer's Mate: Take waits. */
  readonly given?: {
    readonly mate: string;
    readonly title: string;
    readonly by: Asker;
    readonly minutes: number;
  };
  /** Merged work members ask the viewer to release. */
  readonly releaseAsked?: ReadonlyArray<{
    readonly number: number;
    readonly title: string;
    readonly by: Asker;
    readonly minutes: number;
  }>;
  /** The version the viewer released that failed in Production. */
  readonly releaseFailed?: string;
  /** A handed-over Mate whose old key is still valid in Zerops. */
  readonly oldKeyOf?: string;
}

/** HQ's finding on a Mate whose replaced key is still valid in Zerops. */
const oldKeyOwed = ({ id, name, oldKeyOf }: DayProject): HqProblem => ({
  code: "replaced_key_owed",
  what: `${name}'s Mate has a new key, and the key it replaced is still valid in Zerops.`,
  where: { appId: id, projectId: oldKeyOf ?? "", operationId: `${id}-old-key` },
  rule: { source: "hq", code: "replaced_key_owed" },
  next: { actor: "owner", action: "Delete the old key." },
});

const DRAFT: HqChangeStanding = { draft: { kind: "ready" }, change: null };
const PULL: HqChangeStanding = { draft: null, change: { kind: "mergeable" } };
const HELD: HqChangeStanding = {
  draft: null,
  change: { kind: "blocked", reason: "GitHub disconnected" },
};

function change(entry: DayChange, at: string): HqNavigationChange {
  const head = "a".repeat(40);
  const standing = entry.ask === "reconnect" ? HELD : entry.accepted === true ? PULL : DRAFT;
  return {
    repos: [{ repo: "app", hasHead: true }],
    number: entry.number,
    mateProjectId: entry.mate,
    title: entry.title,
    state: "open",
    updatedAt: at,
    standing,
    may: entry.ask === "merge" ? ["review", "merge"] : ["review"],
    asks: entry.ask !== undefined,
    open: null,
    ...(entry.accepted === true
      ? { acceptedVersion: { number: 1, acceptedAt: at, heads: { app: head }, title: entry.title } }
      : {}),
  };
}

/** What waits for the viewer through a Mate itself, as its `mate:` record says: its and its crew's. */
const mateWaits = (mate: DayMate): ReadonlyArray<HqWait> =>
  mate.colleague === true
    ? []
    : [
        ...(mate.asks === undefined
          ? []
          : [{ kind: "mate", key: `${mate.id}-main`, need: mate.asks, mate: mate.id }]),
        ...(mate.crew?.attention ?? []).map(({ id }) => ({
          kind: "crew",
          key: id,
          need: "attention",
          mate: mate.id,
        })),
        ...(mate.crew?.readyTasks ?? []).map(({ id }) => ({
          kind: "crew",
          key: id,
          need: "ready",
          mate: mate.id,
        })),
        ...(mate.proposal === undefined
          ? []
          : [
              {
                kind: "proposal",
                key: `${mate.id}-proposal`,
                need: "review" as const,
                since: minutesAgo(18),
                mate: mate.id,
                conversation: `${mate.id}-main`,
                name: mate.proposal,
              },
            ]),
        ...(mate.schedule === undefined
          ? []
          : [
              {
                kind: "schedule",
                key: `${mate.id}-schedule`,
                need: "review",
                since: minutesAgo(40),
                mate: mate.id,
                conversation: `${mate.id}-main`,
                ...mate.schedule,
              },
            ]),
        ...(mate.serviceAsks
          ? [{ kind: "services", key: mate.id, need: "answer", since: minutesAgo(5) }]
          : []),
        ...(mate.originAsk === undefined
          ? []
          : [
              {
                kind: "repo",
                key: `${mate.id}-origin`,
                need: "origin",
                mate: mate.id,
                ...(mate.stopped === true ? { stopped: true as const } : {}),
              },
            ]),
        ...(mate.keyRefused === true
          ? [{ kind: "mate-key", key: mate.id, need: "hand-over", mate: mate.id }]
          : []),
      ];

/**
 * What waits for the viewer in a project, as its `waits:` record says: what its asks say, its Mates'
 * sign-ins, an old key, and the viewer's own failed release in place of the requests for one.
 */
const projectWaits = (
  project: DayProject,
  app: ReturnType<typeof projectApp>,
): ReadonlyArray<HqWait> => [
  ...appWaits(app).filter(
    ({ kind }) => kind !== "release-asked" || project.releaseFailed === undefined,
  ),
  ...project.mates.flatMap((mate) =>
    mate.signIn === true && mate.colleague !== true
      ? [{ kind: "sign-in", key: mate.id, need: "first-sign-in", mate: mate.id }]
      : [],
  ),
  ...(project.oldKeyOf === undefined
    ? []
    : [{ kind: "old-key", key: `${project.id}-old-key`, mate: project.oldKeyOf }]),
  ...(project.releaseFailed === undefined
    ? []
    : [{ kind: "release-failed", key: `release:${project.releaseFailed}` }]),
];

/** HQ's word on each Mate: online, its last turn done, and what it asks its person. */
function matesRow(mates: ReadonlyArray<DayMate>): ReadonlyArray<Commit> {
  const rows = mates.map((mate) => {
    const at = minutesAgo(30);
    const threadId = ThreadId.make(`${mate.id}-main`);
    const turnId = TurnId.make(`${mate.id}-turn`);
    const attention: MateAttention = {
      source: {
        environmentId: EnvironmentId.make(mate.id),
        epoch: 1,
        incarnation: "fixture",
        revision: 1,
      },
      mainThreadId: threadId,
      lastThreadId: threadId,
      working: mate.working === true ? 1 : 0,
      waiting: mate.asks === undefined ? 0 : 1,
      results: mate.working === true ? [] : [{ threadId, turnId, completedAt: at }],
      questions: mate.asks === undefined ? [] : [{ threadId, kind: mate.asks, turnId }],
      truncated: false,
    };
    return { mate, attention, threadId, turnId, at };
  });
  return [
    projectFixtureBaseline(
      `hq:${projectFixtureOrg}:hq-mates`,
      rows.map(({ mate, attention, threadId, turnId, at }) => ({
        family: "hqMate" as const,
        id: mate.id,
        revision: { kind: "hq" as const, incarnation: "fixture", revision: 1 },
        value: {
          presence: { online: true, since: at, overview: "live" as const },
          overview: {
            identity: {
              environmentId: attention.source.environmentId,
              serverVersion: "0.16.400",
              ...(mate.signIn === true
                ? { signIn: "needed" as const, runsWithoutSignIn: false }
                : {}),
            },
            threads: { list: [], omitted: 0 },
            crew:
              mate.crew === undefined
                ? { status: "off" as const }
                : { status: "applied" as const, ...mate.crew },
            logins: {},
            ...(mate.originAsk === undefined
              ? {}
              : {
                  asks: {
                    [`origin:${mate.id}-origin`]: {
                      kind: "origin",
                      conversation: threadId,
                      since: minutesAgo(20),
                      title: mate.originAsk,
                    },
                  },
                }),
            main: {
              id: threadId,
              title: mate.asked ?? "The week's work",
              hasPendingApprovals: false,
              hasPendingUserInput: mate.asks === "input",
              hasActionableProposedPlan: mate.asks === "planReady",
              interactionMode: "default" as const,
              backgroundLiveness: null,
              session: null,
              latestTurn: {
                turnId,
                state: mate.working === true ? ("running" as const) : ("completed" as const),
                requestedAt: at,
                startedAt: at,
                completedAt: mate.working === true ? null : at,
              },
              latestUserMessageAt: at,
              updatedAt: at,
              latestUserMessagePreview: { text: mate.asked ?? "The week's work" },
              latestMessagePreview: {
                role: "assistant" as const,
                text:
                  mate.asks === "input"
                    ? "Should the seasonal list replace the front page, or sit beside it?"
                    : mate.asks === "planReady"
                      ? "Plan: read three stations each hour, average them, and warn below 2 °C."
                      : "Done: the list stands under the menu, and each item keeps its own page.",
              },
              planProgress: null,
              pendingQuestion: null,
              usagePause: null,
              liveStep: null,
            },
          },
          attention,
          attentionState: "live" as const,
          unread: [],
        },
      })),
    ),
    projectFixtureBaseline(
      `hq:${projectFixtureOrg}:mate-attention`,
      rows.map(({ mate, attention }) => ({
        family: "mateAttention" as const,
        id: mate.id,
        revision: { kind: "hq" as const, incarnation: "fixture", revision: 1 },
        value: attention,
      })),
    ),
  ];
}

/** One row for the app that holds changes, however many projects they are in. */
const connectionWaits = (projects: ReadonlyArray<DayProject>): ReadonlyArray<HqWait> => {
  const held = projects.filter(({ changes }) => changes?.some(({ ask }) => ask === "reconnect"));
  return held.length === 0 ? [] : [appSuspended(held.length)];
};

/** A day's evidence: its projects as HQ and Zerops answer them. */
export function overviewDay(
  projects: ReadonlyArray<DayProject>,
  search: "" | "?show=mine" | "?show=waiting" = "",
  orgWaits: ReadonlyArray<HqWait> = [],
): EvidenceFixture<OverviewProps> {
  const services = projects.flatMap((project) =>
    project.live === undefined
      ? []
      : [
          {
            ...projectFixtureWeb(`${project.id}-production`),
            activeAppVersion: {
              id: `${project.id}-version`,
              name: project.live,
              source: "GIT" as const,
            },
          },
        ],
  );
  const live: StopServices = Object.fromEntries(
    projects.flatMap((project) =>
      project.live === undefined
        ? []
        : [
            [
              `${project.id}-production`,
              stopServices(`${project.id}-production`, {
                state: "known",
                asOf: { ordinal: 1, atMs: Date.parse(minutesAgo(3_000)) },
                coverage: "complete",
                freshness: { kind: "live" },
                value: {
                  kind: "running",
                  activatedAt: minutesAgo(3_000),
                  version: {
                    name: project.live,
                    label: project.live,
                    branch: "main",
                    sha: "b".repeat(40),
                    commit: "bbbbbbb",
                    taggedBy: undefined,
                  },
                },
              }),
            ] as const,
          ],
    ),
  );
  const apps = projects.map((project) => {
    const changes = project.changes ?? [];
    const asks = Object.fromEntries([
      ...changes.flatMap((entry) =>
        entry.ask === undefined
          ? []
          : [
              [
                `c:${String(entry.number)}`,
                {
                  kind: entry.ask,
                  since: minutesAgo(entry.minutes ?? 60),
                  title: entry.title,
                  ...(entry.by === undefined ? {} : { by: entry.by }),
                },
              ] as const,
            ],
      ),
      ...(project.replied === undefined
        ? []
        : [
            [
              `t:${project.id}-reply`,
              {
                kind: "mark-done" as const,
                since: minutesAgo(project.replied.minutes),
                title: project.replied.title,
                mate: project.replied.mate,
              },
            ] as const,
          ]),
      ...(project.given === undefined
        ? []
        : [
            [
              `t:${project.id}-given`,
              {
                kind: "take" as const,
                since: minutesAgo(project.given.minutes),
                title: project.given.title,
                mate: project.given.mate,
                by: project.given.by,
              },
            ] as const,
          ]),
    ]);
    const app = projectApp(project.id, project.name, {
      projectIds: [
        ...project.mates.map((mate) => mate.id),
        ...(project.live === undefined ? [] : [`${project.id}-production`]),
      ],
      environments:
        project.live === undefined
          ? []
          : [
              {
                ...projectFixtureEnvironment(
                  `${project.id}-production`,
                  "production",
                  "Production",
                  1,
                  [
                    // HQ's deploy of the release Production runs: what its line names.
                    {
                      id: `${project.id}-release-web`,
                      kind: "deploy",
                      service: "web",
                      state: "live",
                      sha: "b".repeat(40),
                      ref: project.live,
                      cause: "release",
                      reason: null,
                      appVersionId: null,
                      processId: null,
                      requestedBy: null,
                      at: minutesAgo(3_000),
                      endedAt: minutesAgo(3_000),
                      supersededBy: null,
                    },
                  ],
                ),
                // Where its newest release stands there, as HQ says it: live, or the viewer's
                // release that failed while the last one still runs.
                release:
                  project.releaseFailed === undefined
                    ? {
                        id: `${project.id}-rollout`,
                        tag: project.live,
                        state: "live" as const,
                        endedAt: minutesAgo(3_000),
                        leftOut: [],
                        requestedBy: "user-1",
                        failed: [],
                        steps: [],
                        jobs: [],
                      }
                    : {
                        id: `${project.id}-rollout`,
                        tag: project.releaseFailed,
                        requestedBy: "studio-viewer",
                        state: "failed" as const,
                        endedAt: minutesAgo(5),
                        leftOut: [],
                        failed: [],
                        steps: [],
                        jobs: [],
                      },
              },
            ],
      asks,
      changes: changes.map((entry) => change(entry, minutesAgo(entry.minutes ?? 60))),
      releaseOffer:
        project.ready === undefined
          ? null
          : {
              head: "c".repeat(40),
              suggestion: "v0.5.0",
              summary: {
                changeCount: project.ready,
                total: project.ready + (project.readyCommits ?? 0),
                atLeast: false,
              },
              gate: { allow: true },
              releaser: { allow: true },
              inFlight: null,
              fromRoot: false,
              repos: [],
            },
      ...(project.oldKeyOf === undefined ? {} : { problems: [oldKeyOwed(project)] }),
      ...(project.releaseAsked === undefined
        ? {}
        : wantedLive(
            project.releaseAsked.map(({ number, by, minutes }) =>
              askOfOwner(by, minutes, [number]),
            ),
            project.releaseAsked[0]?.title,
          )),
    });
    return { ...app, waits: projectWaits(project, app) };
  });
  const placements = projects.flatMap((project) =>
    project.mates.map((mate) => {
      const placed = matePlacement(project.id, mate.id, `${project.name} - ${mate.name}`, {
        mine: mate.colleague !== true,
        entry: mate.colleague === true ? "watches" : "operates",
      });
      const faced = {
        ...placed,
        mate: {
          ...placed.mate,
          face: mate.face,
          ...(mate.serviceAsks
            ? { serviceAsks: mate.serviceAsks, answersServices: true as const }
            : {}),
        },
      };
      return project.replied?.mate === mate.id
        ? {
            ...faced,
            mate: {
              ...faced.mate,
              work: {
                key: `t:${project.id}-reply`,
                state: "making" as const,
                title: project.replied.title,
                standing: null,
                liveTag: null,
                busy: [],
                failed: [],
              },
            },
          }
        : faced;
    }),
  );
  const zerops = projects.flatMap((project) => [
    ...project.mates.map((mate) =>
      zeropsProject(mate.id, `${project.name} - ${mate.name}`, ["mate"]),
    ),
    ...(project.live === undefined
      ? []
      : [zeropsProject(`${project.id}-production`, `${project.name} Production`)]),
  ]);
  const evidence = projectEvidence({
    apps,
    placements: [
      ...placements,
      ...projects.flatMap(({ id }) => {
        const projectId = `${id}-production`;
        return orgWaits.some((wait) => wait.kind === "read-access" && wait.project === projectId)
          ? [{ projectId, appId: id, kind: "production" as const }]
          : [];
      }),
    ],
    projects: zerops,
    services: [
      ...services,
      // A stopped Mate's computer, as Zerops lists its container.
      ...projects.flatMap((project) =>
        project.mates.flatMap((mate) =>
          mate.stopped === true
            ? [
                {
                  id: `${mate.id}-zcp`,
                  projectId: mate.id,
                  name: "zcp",
                  base: "zcp@1",
                  status: "STOPPED" as const,
                },
              ]
            : [],
        ),
      ),
    ],
    stopServices: live,
    commits: [
      members,
      projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-org-waits`, [
        {
          family: "hqOrgWaits",
          id: projectFixtureOrg,
          revision: { kind: "hq", incarnation: "fixture", revision: 1 },
          value: { rows: [...connectionWaits(projects), ...orgWaits] },
        },
      ]),
      ...matesRow(projects.flatMap((project) => project.mates)),
      projectFixtureBaseline(
        `hq:${projectFixtureOrg}:hq-mate-parts`,
        projects
          .flatMap((project) => project.mates)
          .map((mate) => ({
            family: "mateParts" as const,
            id: mate.id,
            revision: { kind: "hq" as const, incarnation: "fixture", revision: 1 },
            value: { waitsOnViewer: mate.colleague !== true, waits: mateWaits(mate) },
          })),
      ),
      // Each project's Board as HQ answered it: the tasks a card's line counts.
      ...projects.map((project) => boardTasks(project.id, project.tasks ?? [])),
    ],
  });
  // Each Mate's container and each Production's services, as the listing holds them.
  const candidates = projects.flatMap((project) => [
    ...project.mates.map((mate) => {
      const candidate = overviewCandidate(
        mate.id,
        `${project.name} - ${mate.name}`,
        project.id,
        project.name,
      );
      const hq = candidate.project.hq;
      return hq?.kind === "mate"
        ? {
            ...candidate,
            project: { ...candidate.project, hq: { ...hq, mate: { face: mate.face } } },
          }
        : candidate;
    }),
    ...(project.live === undefined
      ? []
      : [
          overviewStop(
            `${project.id}-production`,
            `${project.name} Production`,
            "production",
            [`${project.id}.example.test`],
            "ACTIVE",
            project.id,
            project.name,
          ),
        ]),
  ]);
  return {
    kind: "evidence",
    props: {},
    route: { path: "/zerops", entry: `/zerops${search}` },
    evidence: {
      ...evidence,
      atomSeeds: { ...evidence.atomSeeds, candidates: knownProjectFixture(candidates) },
    },
  };
}

/** A busy day: twelve asks across six projects of the viewer's, two of colleagues, many quiet. */
export const BUSY_DAY: ReadonlyArray<DayProject> = [
  {
    id: "plants",
    name: "Plant Shop",
    live: "v0.4.2",
    ready: 2,
    tasks: [
      boardTask("care-guide", "Write a care guide for each plant family", 2_880),
      boardTask("pots", "Suggest a pot size beside each plant", 1_440),
    ],
    mates: [
      { id: "juno", name: "Juno", face: "amber:hexagon" },
      { id: "pip", name: "Pip", face: "slate" },
      {
        id: "lark",
        name: "Lark",
        face: "violet:gem",
        asks: "input",
        asked: "Add a seasonal plant list to the front page",
        crew: crewDigest({
          crewmates: [
            crewmate("moss", "olive", "idle", true),
            crewmate("reed", "sky", "working"),
            crewmate("tansy", "coral", "working"),
          ],
          crews: [
            {
              crew: "main",
              name: "Garden crew",
              pulse: pulse("works", 34, { who: ["reed", "tansy"] }),
              progress: { done: 7, total: 13 },
            },
          ],
        }),
      },
    ],
    changes: [
      {
        number: 31,
        title: "Keep the basket when a visitor signs in",
        mate: "juno",
        accepted: true,
        ask: "merge",
        minutes: 7,
      },
      {
        number: 30,
        title: "Show watering reminders on each plant's page",
        mate: "pip",
        ask: "accept",
        minutes: 40,
      },
      { number: 28, title: "Sort plants by how much light they need", mate: "lark" },
    ],
  },
  {
    id: "tea",
    name: "Tea",
    live: "v0.1.9",
    mates: [{ id: "wren", name: "Wren", face: "sky" }],
    changes: [
      {
        number: 14,
        title: "Note each tea's steeping time beside its name",
        mate: "wren",
        ask: "reconnect",
        minutes: 600,
      },
      {
        number: 13,
        title: "List teas by the region they come from",
        mate: "wren",
        ask: "reconnect",
        minutes: 600,
      },
      {
        number: 12,
        title: "Let a visitor rate a tea after tasting it",
        mate: "wren",
        ask: "reconnect",
        minutes: 600,
      },
    ],
  },
  {
    id: "kettle",
    name: "Kettle",
    mates: [{ id: "amos", name: "Amos", face: "coral" }],
    replied: { mate: "amos", title: "Explain how the kettle's timer works", minutes: 1_400 },
  },
  {
    id: "station",
    name: "Weather Station",
    live: "v0.3.1",
    mates: [
      { id: "fen", name: "Fen", face: "rose" },
      {
        id: "quinn",
        name: "Quinn",
        face: "sand",
        asks: "planReady",
        asked: "Warn visitors before frost reaches their valley",
      },
    ],
    changes: [
      {
        number: 61,
        title:
          "Read the forecast from three stations, average it by the hour, and warn a visitor before frost reaches their part of the valley",
        mate: "fen",
        accepted: true,
        ask: "merge",
        minutes: 120,
      },
    ],
  },
  {
    id: "postcards",
    name: "Postcards",
    live: "v0.2.0",
    mates: [{ id: "finch", name: "Finch", face: "olive", colleague: true }],
    changes: [{ number: 7, title: "Group postcards by city", mate: "finch" }],
  },
  {
    id: "photos",
    name: "Photo Wall",
    mates: [{ id: "opal", name: "Opal", face: "rose:flower", working: true }],
    changes: [
      {
        number: 1,
        title: "Arrange the photos by the month they were taken",
        mate: "opal",
        ask: "accept",
        minutes: 4_000,
      },
    ],
  },
  {
    id: "recipes",
    name: "Recipe Box",
    live: "v0.1.2",
    mates: [{ id: "rowan", name: "Rowan", face: "coral:pentagon", signIn: true }],
  },
  {
    id: "club",
    name: "Club Site",
    live: "v0.1.5",
    mates: [{ id: "sage", name: "Sage", face: "olive:clover" }],
  },
  {
    id: "notes",
    name: "Field Notes",
    mates: [
      {
        id: "ivy",
        name: "Ivy",
        face: "sky:pick",
        asks: "failed",
        asked: "Index the field notes by place",
      },
    ],
  },
  {
    id: "timetable",
    name: "Timetable",
    live: "v0.2.4",
    mates: [{ id: "basil", name: "Basil", face: "violet", colleague: true }],
  },
  {
    id: "archive",
    name: "Archive",
    mates: [
      {
        id: "clover",
        name: "Clover",
        face: "sand:seal",
        crew: crewDigest({
          crewmates: [crewmate("bram", "slate", "idle", true), crewmate("wynn", "rose", "working")],
          crews: [
            {
              crew: "main",
              name: "Scan crew",
              pulse: pulse("works", 12, { who: ["wynn"] }),
              progress: { done: 3, total: 8 },
            },
          ],
        }),
      },
    ],
  },
];

/** The same projects with nothing asked: work under way, nobody waiting on the viewer. */
export const CALM_DAY: ReadonlyArray<DayProject> = BUSY_DAY.map((project) => {
  const { replied: _replied, ...calm } = project;
  return {
    ...calm,
    mates: project.mates.map(({ asks: _asks, signIn: _signIn, ...mate }) => mate),
    changes: (project.changes ?? []).map(({ ask: _ask, ...entry }) => entry),
  };
});

/** One project whose Mate Kim took over, its old key still valid in Zerops. */
export const OLD_KEY: ReadonlyArray<DayProject> = [
  {
    id: "bakery",
    name: "Bakery",
    live: "v0.1.3",
    oldKeyOf: "hazel",
    mates: [
      { id: "hazel", name: "Hazel", face: "amber", colleague: true },
      { id: "wren", name: "Wren", face: "violet" },
    ],
  },
];

/**
 * One project whose Mate replied to a task the viewer took and pressed Mark done on: HQ refused it
 * in `refusal`'s words, or never answered (`null`).
 */
export function replyDay(refusal: string | null): EvidenceFixture<OverviewProps> {
  const title = "Explain how the kettle's timer works";
  const taken: HqAppTask = {
    ...boardTask("kettle-reply", title, 1_400),
    state: "taken",
    taker: { kind: "person", userId: "studio-viewer", mateProjectId: "amos" },
    ...hqFiled("kettle-reply", title, "taken"),
  };
  const day = overviewDay([
    {
      id: "kettle",
      name: "Kettle",
      mates: [{ id: "amos", name: "Amos", face: "coral" }],
      tasks: [taken],
      replied: { mate: "amos", title, minutes: 1_400 },
    },
  ]);
  const owner = { orgId: projectFixtureOrg, appId: "kettle" };
  const requestId = "kettle-done";
  const record = JSON.stringify([
    "hqAppTasks",
    JSON.stringify([owner.orgId, owner.appId]),
    "task",
    taken.id,
  ]);
  const account = day.evidence.account;
  if (account === undefined) return day;
  return {
    ...day,
    evidence: {
      ...day.evidence,
      boardPresses: true,
      account: {
        ...account,
        commits: [
          ...account.commits,
          {
            kind: "rows",
            scope: `hq:${owner.orgId}:task-source-request:${record}`,
            generation: 0,
            method: "read",
            via: "hq-stream",
            rows: [
              {
                family: "hqTaskSourceRequest",
                id: record,
                revision: { kind: "mate-link", sequence: 1 },
                value: { requestId, refreshed: false },
              },
            ],
          },
          {
            kind: "operation-recorded",
            requestId,
            intent: {
              kind: "task-source",
              ...owner,
              write: { kind: "task-done", taskId: taken.id },
            },
          },
          refusal === null
            ? { kind: "operation-uncertain", requestId }
            : {
                kind: "operation-receipt",
                receipt: {
                  requestId,
                  operationId: requestId,
                  executor: "hq",
                  affected: [],
                  handles: [],
                  acceptance: { kind: "refused", reason: refusal },
                  outcome: { kind: "pending" },
                },
              },
        ],
      },
    },
  };
}

export const READ_ASK: HqWait = {
  kind: "read-access",
  need: "answer",
  key: "bakery-read",
  project: "bakery-production",
  person: "studio-kim",
  since: minutesAgo(5),
};

export const ORGANIZATION_WAITS: ReadonlyArray<HqWait> = [
  appSuspended(10),
  { kind: "installation", key: "481516", need: "accept", since: minutesAgo(60), name: "leaf-labs" },
  { kind: "model-key", key: "nebius", need: "replace", since: minutesAgo(90) },
];

/** What the media keys ask: Kim wants voice and pictures, Ada pictures, and both keys broke. */
export const mediaWaits = (need: "replace" | "raise-limit"): ReadonlyArray<HqWait> => [
  { kind: "media-ask", key: "calls:studio-kim", need: "add-key", since: minutesAgo(50) },
  { kind: "media-ask", key: "pictures:studio-kim", need: "add-key", since: minutesAgo(40) },
  { kind: "media-ask", key: "pictures:studio-ada", need: "add-key", since: minutesAgo(30) },
  { kind: "media-key", key: "openai", need, since: minutesAgo(20) },
  { kind: "media-key", key: "openrouter", need, since: minutesAgo(10) },
];

/** The reader's own operations that stopped: two removals, one with its project, and a rename. */
export const OPERATION_WAITS: ReadonlyArray<HqWait> = [
  {
    kind: "operation",
    key: "op-rename",
    need: "token_expired",
    since: minutesAgo(60),
    name: "Renaming a Mate",
    project: "juno",
  },
  {
    kind: "operation",
    key: "op-removal",
    need: "zerops_not_answering",
    since: minutesAgo(90),
    name: "Removing Production and its Zerops project",
    project: "plants-production",
  },
  {
    kind: "operation",
    key: "op-removal-kept",
    need: "token_expired",
    since: minutesAgo(100),
    name: "Removing Production",
    project: "station-production",
  },
];

/** One project whose Mate proposes a schedule and has its key refused, beside a release asked for. */
export const LEFT_BEHIND: ReadonlyArray<DayProject> = [
  {
    id: "tea",
    name: "Tea",
    live: "v0.1.9",
    ready: 1,
    releaseAsked: [{ number: 41, title: "Gift cards at checkout", by: "studio-kim", minutes: 12 }],
    mates: [
      {
        id: "wren",
        name: "Wren",
        face: "sky",
        schedule: { name: "Check the orders", rule: { every: "week", day: 1, at: "09:00" } },
        proposal: "Restart checkout-api",
        keyRefused: true,
      },
    ],
  },
];

/** One project whose stopped Mate asks where to keep its first repository. */
export const REPO_ASK_STOPPED: ReadonlyArray<DayProject> = [
  {
    id: "bakery",
    name: "Bakery",
    mates: [{ id: "hazel", name: "Hazel", face: "amber", stopped: true, originAsk: "acme/shop" }],
  },
];

/** One project and one Draft to accept. */
export const ONE_PROJECT: ReadonlyArray<DayProject> = [
  {
    id: "bakery",
    name: "Bakery",
    live: "v0.1.3",
    mates: [{ id: "hazel", name: "Hazel", face: "amber" }],
    changes: [
      {
        number: 20,
        title: "Bake the opening hours into the page footer",
        mate: "hazel",
        ask: "accept",
        minutes: 12,
      },
    ],
  },
];

/** One project whose next release carries a commit and no change. */
export const RELEASE_OF_COMMITS: ReadonlyArray<DayProject> = [
  {
    id: "bakery",
    name: "Bakery",
    live: "v0.1.3",
    ready: 0,
    readyCommits: 1,
    mates: [{ id: "hazel", name: "Hazel", face: "amber" }],
  },
];

/** Only colleagues' projects: nothing of the viewer's, nothing asked of them. */
export const COLLEAGUES_ONLY: ReadonlyArray<DayProject> = BUSY_DAY.filter((project) =>
  project.mates.some((mate) => mate.colleague === true),
);

/** GitHub's suspended app holds the changes of two projects. */
export const GITHUB_OFF: ReadonlyArray<DayProject> = CALM_DAY.slice(0, 2).map((project) => ({
  ...project,
  changes: (project.changes ?? []).map((entry) => ({
    ...entry,
    ask: "reconnect" as const,
    minutes: 300,
  })),
}));

/** `count` asks in one project: a Draft to accept each, for the list's longest days. */
export function asksDay(count: number): ReadonlyArray<DayProject> {
  return [
    {
      id: "plants",
      name: "Plant Shop",
      live: "v0.4.2",
      mates: [
        { id: "juno", name: "Juno", face: "amber:hexagon" },
        { id: "pip", name: "Pip", face: "slate" },
      ],
      changes: Array.from({ length: count }, (_, index) => ({
        number: 100 + index,
        title: TITLES[index % TITLES.length]!,
        mate: index % 2 === 0 ? "juno" : "pip",
        ask: index % 3 === 0 ? ("merge" as const) : ("accept" as const),
        ...(index % 3 === 0 ? { accepted: true as const } : {}),
        minutes: 10 + index * 37,
      })),
    },
    ...CALM_DAY.slice(1, 4),
  ];
}

const TITLES = [
  "Add a seasonal plant list",
  "Show watering reminders on each plant's page",
  "Let a visitor save plants to a wish list and come back to it from any device they sign in on",
  "Offer gift cards at checkout",
  "Group plants by the room they suit",
  "Send a monthly newsletter",
];

/**
 * A day on which one ask is answered `atMs` after the page opens, as HQ's next answer of the
 * applications' changes says it: its row leaves, the count falls and the focus on it moves on.
 */
export function answeredLater(
  before: ReadonlyArray<DayProject>,
  after: ReadonlyArray<DayProject>,
  atMs: number,
): EvidenceFixture<OverviewProps> {
  const first = overviewDay(before);
  const next = overviewDay(after).evidence.account?.commits ?? [];
  const scope = `hq:${projectFixtureOrg}:hq-app-changes` as const;
  const changes = next.flatMap((commit) =>
    commit.kind === "baseline-commit" && commit.scope === scope
      ? [
          {
            kind: "rows" as const,
            scope,
            generation: 0,
            via: "hq-stream" as const,
            method: "read" as const,
            rows: commit.rows.map((row) => ({
              ...row,
              revision: { kind: "hq" as const, incarnation: "fixture", revision: 2 },
            })),
          },
        ]
      : [],
  );
  return {
    ...first,
    evidence: { ...first.evidence, arrivals: [{ atMs, commits: changes }] },
  };
}

/** The busy day with Juno's change to merge answered: merged by someone, HQ asks no more. */
export const BUSY_MERGED: ReadonlyArray<DayProject> = BUSY_DAY.map((project) =>
  project.id === "plants"
    ? {
        ...project,
        changes: (project.changes ?? []).map(({ ask, ...entry }) =>
          entry.number === 31 ? entry : { ...entry, ...(ask === undefined ? {} : { ask }) },
        ),
      }
    : project,
);

/**
 * The busy day with everything people and Mates may want of the viewer: Tea's release of theirs
 * that failed, a crewmate's question, a task Kim put for their stopped Wren, a release Kim asks
 * for, Ada's merge asked by name, and work to check.
 */
export const ASKED_DAY: ReadonlyArray<DayProject> = BUSY_DAY.map((project) => {
  switch (project.id) {
    case "tea":
      return {
        ...project,
        releaseFailed: "v0.2.0",
        mates: project.mates.map((mate) => ({ ...mate, stopped: true as const })),
        given: { mate: "wren", title: "Fix the docs header", by: "studio-kim", minutes: 12 },
      };
    case "plants":
      return {
        ...project,
        releaseAsked: [
          { number: 9, title: "Gift cards for plants", by: "studio-kim", minutes: 25 },
        ],
        mates: project.mates.map((mate) =>
          mate.crew === undefined
            ? mate
            : {
                ...mate,
                crew: {
                  ...mate.crew,
                  attention: [
                    {
                      id: "reed-question",
                      kind: "question",
                      handle: "reed",
                      title: "Suggest a pot size beside each plant",
                      crew: "main",
                    },
                  ],
                },
              },
        ),
        changes: (project.changes ?? []).map((entry) =>
          entry.number === 31 ? { ...entry, by: "studio-ada" as const } : entry,
        ),
      };
    default:
      return project;
  }
});
