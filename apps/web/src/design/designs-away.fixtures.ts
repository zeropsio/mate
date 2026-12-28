/**
 * The page a person opens with their Mate already down (a reload, a link): the route's gate stands
 * the Mate's stage (`MateLinkStage`), and the conversation's panel was left open on its Design tab.
 * The account's own stores are fed as at a cold load: HQ's placement names the Mate, its
 * application and the person's standing; Zerops lists the project; the Mate itself never answers
 * (no design of its own is read). HQ's Git browser answers what the project saved: Checkout on its
 * own branch, Pricing on main alone since its branch went in with a merge.
 */
import type { GitBrowseKey } from "@t3tools/client-runtime/data";
import type { GitBrowseRead, GitBrowseValue } from "@t3tools/client-runtime/zerops/gitBrowse/reads";
import { EnvironmentId, ThreadId, ZeropsUserId } from "@t3tools/contracts";
import type { DesignText } from "@t3tools/shared/design/model";
import type { ComponentProps } from "react";

import type { MateLinkStage } from "~/components/zerops/MateLinkStage";

import { CHECKOUT_PATH, PANEL_DESIGN_FILES } from "./designs.screens.fixtures";
import type { EvidenceFixture, FlowEvidence } from "./mount";

export type DesignColdProps = ComponentProps<typeof MateLinkStage>;

type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type Baseline = Extract<Commit, { kind: "baseline-commit" }>;
type Row = NonNullable<Baseline["rows"]>[number];

const orgId = "design-cold-org";
const projectId = "juno";
const appId = "fernwood-app";
const environmentId = EnvironmentId.make("design-cold-juno");
const user = { id: ZeropsUserId.make("viewer"), email: "viewer@example.test" };
const hqRevision = { kind: "hq", incarnation: "fixture", revision: 1 } as const;
const zeropsRevision = { kind: "zerops", version: 1 } as const;
const project = {
  id: projectId,
  name: "Juno",
  clientId: orgId,
  status: "ACTIVE",
  tagList: [],
} as const;

const baseline = (scope: Baseline["scope"], rows: ReadonlyArray<Row>): Baseline => ({
  kind: "baseline-commit",
  scope,
  generation: 0,
  via: scope.startsWith("hq:") ? "hq-stream" : "zerops-read",
  members: rows.map(({ id }) => id),
  rows,
});

/** One answer of HQ's Git browser on a project's setup repository, as its adapter commits it. */
export const browsedIn = <R extends GitBrowseRead>(
  orgId: string,
  appId: string,
  read: R,
  params: GitBrowseKey<R>["params"],
  value: GitBrowseValue<R>,
): Baseline => {
  const key: GitBrowseKey<R> = { orgId, appId, repo: "group", read, params };
  // As the family names a read (`gitBrowseId`, `gitBrowseScope`): its query in one order.
  const search = new URLSearchParams(
    Object.entries(key.params)
      .map(([name, value]) => [name, String(value)] as [string, string])
      .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  ).toString();
  const id = JSON.stringify([orgId, appId, "group", read, search]);
  return baseline(`hq:${orgId}:git-browse:${id}`, [
    { family: "hqGitBrowse", id, value, revision: hqRevision },
  ]);
};

const browsed = <R extends GitBrowseRead>(
  read: R,
  params: GitBrowseKey<R>["params"],
  value: GitBrowseValue<R>,
): Baseline => browsedIn(orgId, appId, read, params, value);

const sha = (digit: string) => digit.repeat(40);
const CHECKOUT_SHA = sha("c");
const MAIN_SHA = sha("a");
const savedAt = "2026-12-24T08:12:00Z";

/** A design's files as HQ's tree and blob reads of a project's setup repository answer them. */
export const designReadsIn = (
  orgId: string,
  appId: string,
  name: string,
  commit: string,
  files: ReadonlyMap<string, DesignText>,
): ReadonlyArray<Baseline> => {
  const browsed = <R extends GitBrowseRead>(
    read: R,
    params: GitBrowseKey<R>["params"],
    value: GitBrowseValue<R>,
  ): Baseline => browsedIn(orgId, appId, read, params, value);
  const folder = `design/${name}`;
  const entries = (under: string) =>
    [...files.keys()].flatMap((file) => {
      const at = file.lastIndexOf("/");
      const parent = at < 0 ? "" : file.slice(0, at);
      return parent === under
        ? [
            {
              name: file.slice(at + 1),
              path: `${folder}/${file}`,
              type: "file" as const,
              mode: "100644",
              sha: sha("b"),
              size: files.get(file)!.text.length,
            },
          ]
        : [];
    });
  const subfolders = [
    ...new Set(
      [...files.keys()].flatMap((file) => (file.includes("/") ? [file.split("/")[0]!] : [])),
    ),
  ];
  return [
    browsed(
      "tree",
      { sha: commit, path: folder },
      {
        entries: [
          ...subfolders.map((sub) => ({
            name: sub,
            path: `${folder}/${sub}`,
            type: "folder" as const,
            mode: "040000",
            sha: sha("d"),
          })),
          ...entries(""),
        ],
        truncated: false,
      },
    ),
    ...subfolders.map((sub) =>
      browsed(
        "tree",
        { sha: commit, path: `${folder}/${sub}` },
        { entries: entries(sub), truncated: false },
      ),
    ),
    ...[...files.values()].map(({ file, text }) =>
      browsed(
        "blob",
        { sha: commit, path: `${folder}/${file}` },
        {
          path: `${folder}/${file}`,
          blobSha: sha("e"),
          size: text.length,
          binary: false,
          content: text,
          truncated: false,
        },
      ),
    ),
  ];
};

const CHECKOUT_FILES = PANEL_DESIGN_FILES[CHECKOUT_PATH]!;
const PRICING_FILES = PANEL_DESIGN_FILES["app/design/pricing"]!;

const HQ_READS: ReadonlyArray<Baseline> = [
  browsed(
    "refs",
    { kind: "branch", q: "design/", limit: 100 },
    {
      items: [
        {
          name: "design/checkout",
          ref: "refs/heads/design/checkout",
          sha: CHECKOUT_SHA,
          kind: "branch",
          committedAt: savedAt,
          outsideMate: false,
        },
      ],
      next: null,
      total: 1,
    },
  ),
  browsed(
    "refs",
    { kind: "branch", q: "main", limit: 1 },
    {
      items: [
        { name: "main", ref: "refs/heads/main", sha: MAIN_SHA, kind: "branch", outsideMate: false },
      ],
      next: null,
      total: 1,
    },
  ),
  browsed(
    "tree",
    { sha: MAIN_SHA, path: "design" },
    {
      entries: [
        { name: "pricing", path: "design/pricing", type: "folder", mode: "040000", sha: sha("f") },
      ],
      truncated: false,
    },
  ),
  ...designReadsIn(orgId, appId, "checkout", CHECKOUT_SHA, CHECKOUT_FILES),
  ...designReadsIn(orgId, appId, "pricing", MAIN_SHA, PRICING_FILES),
];

const ACCOUNT_COMMITS: ReadonlyArray<Commit> = [
  baseline(`zerops:${orgId}:projects`, [
    { family: "project", id: projectId, value: project, revision: zeropsRevision },
  ]),
  baseline(`hq:${orgId}:hq-placements`, [
    {
      family: "placement",
      id: projectId,
      revision: hqRevision,
      value: {
        projectId,
        appId,
        name: "Juno",
        kind: "mate",
        mate: { face: "olive:pick", madeBy: user.id, standupRequestedBy: null },
        person: { mine: true, ownerUserId: user.id, entry: "operates" },
      },
    },
  ]),
  ...HQ_READS,
];

const SAVED_PATH = "app-designs/design/checkout";

/** Each state its own conversation, its panel left open on a design or on the designs' list. */
const threadKeyOf = (state: string) => `${environmentId}:design-cold-${state}`;
const panelOf = (path: string | null) =>
  path === null
    ? { isOpen: true, activeSurfaceId: "design", surfaces: [{ id: "design", kind: "design" }] }
    : {
        isOpen: true,
        activeSurfaceId: `design:${path}`,
        surfaces: [{ id: `design:${path}`, kind: "design", path }],
      };

type Voice = DesignColdProps["voice"];

const fixture = (
  state: string,
  voice: Voice,
  path: string | null = SAVED_PATH,
): EvidenceFixture<DesignColdProps> => ({
  kind: "evidence",
  props: {
    environmentId,
    voice,
    projectId,
    threadRef: { environmentId, threadId: ThreadId.make(`design-cold-${state}`) },
  },
  evidence: {
    rightPanels: { [threadKeyOf(state)]: panelOf(path) } as NonNullable<
      FlowEvidence["rightPanels"]
    >,
    viewer: {
      user,
      activeOrganization: {
        id: orgId,
        name: "Fernwood",
        membershipId: "viewer-member",
        roleCode: "OWNER",
        canCreateProjects: true,
      },
    },
    account: { orgId, commits: ACCOUNT_COMMITS },
    atomSeeds: {
      mates: new Map([
        [
          environmentId,
          {
            name: "Juno",
            projectId,
            serviceId: "juno-zcp",
            groupId: appId,
            project: "Fernwood",
            tint: "olive",
            shape: "pick",
            projectUrl: "https://app.example.test/project/juno",
            connected: false,
          },
        ],
      ]),
    },
  },
});

const STOPPED: Voice = {
  surface: "stage",
  text: "Juno is stopped.",
  headline: "Juno is stopped.",
  secondary: "Start it to pick up where it left off.",
  face: "sleep",
  actions: ["try-now", "start"],
  processes: false,
};

export const designColdFixtures = {
  stopped: fixture("stopped", STOPPED),
  starting: fixture("starting", {
    surface: "stage",
    text: "Juno is starting.",
    headline: "Juno is starting.",
    secondary: "Waiting for the container to answer.",
    face: "waking",
    actions: [],
    processes: false,
  }),
  updating: fixture("updating", {
    surface: "stage",
    text: "Juno is updating.",
    actions: [],
    processes: false,
  }),
  unreachable: fixture("unreachable", {
    surface: "stage",
    text: "Juno cannot be reached. Trying again.",
    actions: ["try-now"],
    processes: false,
  }),
  never: fixture("never", {
    surface: "stage",
    text: null,
    actions: [],
    processes: false,
    opening: true,
  }),
  unsaved: fixture("unsaved", STOPPED, "app-designs/design/notes"),
  list: fixture("list", STOPPED, null),
};
