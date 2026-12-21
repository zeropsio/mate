/**
 * The Overview on whole days: several projects, each with its Mates, its open changes, what is
 * ready to release and what people use, and what waits on the viewer across them. Each situation
 * the Overview is designed for is one of these days (`overview.states`).
 */
import { EnvironmentId, ThreadId, TurnId, type MateAttention } from "@t3tools/contracts";
import type { HqChangeStanding } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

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
import { minutesAgo } from "./time.fixtures";

type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type StopServices = NonNullable<NonNullable<FlowEvidence["atomSeeds"]>["stopServices"]>;

/** A Mate of a day: whose it is, and what it asks of the viewer, if anything. */
interface DayMate {
  readonly id: string;
  readonly name: string;
  /** A colleague's Mate: the viewer sees it, and it asks them nothing. */
  readonly colleague?: true;
  /** It asks its person something in its conversation. */
  readonly asks?: "input" | "planReady";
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
  /** A task the viewer took that its Mate answered without a change: Mark done waits. */
  readonly replied?: { readonly mate: string; readonly title: string; readonly minutes: number };
}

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
    ...(entry.accepted === true
      ? { acceptedVersion: { number: 1, acceptedAt: at, heads: { app: head }, title: entry.title } }
      : {}),
  };
}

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
      working: 0,
      waiting: mate.asks === undefined ? 0 : 1,
      results: [{ threadId, turnId, completedAt: at }],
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
            identity: { environmentId: attention.source.environmentId, serverVersion: "0.16.400" },
            threads: { list: [], omitted: 0 },
            crew: { status: "off" as const },
            logins: {},
            main: {
              id: threadId,
              title: "The week's work",
              hasPendingApprovals: false,
              hasPendingUserInput: mate.asks === "input",
              hasActionableProposedPlan: mate.asks === "planReady",
              interactionMode: "default" as const,
              backgroundLiveness: null,
              session: null,
              latestTurn: {
                turnId,
                state: "completed" as const,
                requestedAt: at,
                startedAt: at,
                completedAt: at,
              },
              latestUserMessageAt: at,
              updatedAt: at,
              latestUserMessagePreview: { text: "The week's work" },
              latestMessagePreview: {
                role: "assistant" as const,
                text:
                  mate.asks === "input"
                    ? "Should the seasonal list replace the front page, or sit beside it?"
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

/** A day's evidence: its projects as HQ and Zerops answer them. */
export function overviewDay(
  projects: ReadonlyArray<DayProject>,
  search: "" | "?show=mine" = "",
): EvidenceFixture<OverviewProps> {
  const services = projects.flatMap((project) =>
    project.live === undefined
      ? []
      : [
          {
            ...projectFixtureWeb(`${project.id}-production`),
            activeAppVersion: { id: "b".repeat(40), name: project.live, source: "GIT" as const },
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
                { kind: entry.ask, since: minutesAgo(entry.minutes ?? 60), title: entry.title },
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
              },
            ] as const,
          ]),
    ]);
    return projectApp(project.id, project.name, {
      projectIds: [
        ...project.mates.map((mate) => mate.id),
        ...(project.live === undefined ? [] : [`${project.id}-production`]),
      ],
      environments:
        project.live === undefined
          ? []
          : [projectFixtureEnvironment(`${project.id}-production`, "production", "Production")],
      asks,
      changes: changes.map((entry) => change(entry, minutesAgo(entry.minutes ?? 60))),
      releaseOffer:
        project.ready === undefined
          ? null
          : {
              head: "c".repeat(40),
              suggestion: "v0.5.0",
              summary: { changeCount: project.ready, total: project.ready, atLeast: false },
              gate: { allow: true },
              releaser: { allow: true },
              inFlight: null,
            },
    });
  });
  const placements = projects.flatMap((project) =>
    project.mates.map((mate) => {
      const placed = matePlacement(project.id, mate.id, `${project.name} - ${mate.name}`, {
        mine: mate.colleague !== true,
        entry: mate.colleague === true ? "watches" : "operates",
        ...(mate.colleague === true ? {} : { waitsOnViewer: true }),
      });
      return project.replied?.mate === mate.id
        ? {
            ...placed,
            mate: {
              ...placed.mate,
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
        : placed;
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
    placements,
    projects: zerops,
    services,
    stopServices: live,
    commits: matesRow(projects.flatMap((project) => project.mates)),
  });
  // Each Mate's container and each Production's services, as the listing holds them.
  const candidates = projects.flatMap((project) => [
    ...project.mates.map((mate) =>
      overviewCandidate(mate.id, `${project.name} - ${mate.name}`, project.id, project.name),
    ),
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
    mates: [
      { id: "juno", name: "Juno" },
      { id: "pip", name: "Pip" },
      { id: "lark", name: "Lark", asks: "input" },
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
    mates: [{ id: "wren", name: "Wren" }],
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
    mates: [{ id: "amos", name: "Amos" }],
    replied: { mate: "amos", title: "Explain how the kettle's timer works", minutes: 1_400 },
  },
  {
    id: "station",
    name: "Weather Station",
    live: "v0.3.1",
    mates: [
      { id: "fen", name: "Fen" },
      { id: "quinn", name: "Quinn", asks: "planReady" },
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
    mates: [{ id: "finch", name: "Finch", colleague: true }],
    changes: [{ number: 7, title: "Group postcards by city", mate: "finch" }],
  },
  {
    id: "photos",
    name: "Photo Wall",
    mates: [{ id: "opal", name: "Opal" }],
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
  { id: "recipes", name: "Recipe Box", live: "v0.1.2", mates: [{ id: "rowan", name: "Rowan" }] },
  { id: "club", name: "Club Site", live: "v0.1.5", mates: [{ id: "sage", name: "Sage" }] },
  { id: "notes", name: "Field Notes", mates: [{ id: "ivy", name: "Ivy" }] },
  {
    id: "timetable",
    name: "Timetable",
    live: "v0.2.4",
    mates: [{ id: "basil", name: "Basil", colleague: true }],
  },
  { id: "archive", name: "Archive", mates: [{ id: "clover", name: "Clover" }] },
];

/** The same projects with nothing asked: work under way, nobody waiting on the viewer. */
export const CALM_DAY: ReadonlyArray<DayProject> = BUSY_DAY.map((project) => {
  const { replied: _replied, ...calm } = project;
  return {
    ...calm,
    mates: project.mates.map(({ asks: _asks, ...mate }) => mate),
    changes: (project.changes ?? []).map(({ ask: _ask, ...entry }) => entry),
  };
});

/** One project and one Draft to accept. */
export const ONE_PROJECT: ReadonlyArray<DayProject> = [
  {
    id: "bakery",
    name: "Bakery",
    live: "v0.1.3",
    mates: [{ id: "hazel", name: "Hazel" }],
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

/** Only colleagues' projects: nothing of the viewer's, nothing asked of them. */
export const COLLEAGUES_ONLY: ReadonlyArray<DayProject> = BUSY_DAY.filter((project) =>
  project.mates.some((mate) => mate.colleague === true),
);

/** GitHub's lost connection holds changes in three projects. */
export const GITHUB_OFF: ReadonlyArray<DayProject> = CALM_DAY.map((project, index) =>
  index > 2
    ? project
    : {
        ...project,
        changes: (project.changes ?? []).map((entry) => ({
          ...entry,
          ask: "reconnect" as const,
          minutes: 300,
        })),
      },
);

/** `count` asks in one project: a Draft to accept each, for the list's longest days. */
export function asksDay(count: number): ReadonlyArray<DayProject> {
  return [
    {
      id: "plants",
      name: "Plant Shop",
      live: "v0.4.2",
      mates: [
        { id: "juno", name: "Juno" },
        { id: "pip", name: "Pip" },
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
