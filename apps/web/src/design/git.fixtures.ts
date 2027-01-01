import { ZeropsUserId } from "@t3tools/contracts";
import type { HqChange, RepoListEntry } from "@t3tools/shared/hqChanges";

import type { ZeropsSessionValue } from "~/zerops/ZeropsSessionProvider";

import type states from "./git.states";
import type { EvidenceFixture, FlowEvidence } from "./mount";
import { navigationApps, type NavigationApp } from "./navigation-apps.fixtures";

export type GitProps = Record<string, never>;
type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type Baseline = Extract<Commit, { kind: "baseline-commit" }>;
type Row = Baseline["rows"][number];
type HqApp = NavigationApp;
type HqDetail = Extract<Row, { family: "hqAppDetail" }>["value"];
type GitChange = HqChange & Required<Pick<HqChange, "standing" | "may" | "asks">>;
type Project = Extract<Row, { family: "project" }>["value"];
type KeptQuestion = Extract<Row, { family: "hqKeptGit" }>["value"];
type Session = Pick<ZeropsSessionValue, "status" | "user" | "activeOrganization">;

const orgId = "git-fixture";
const listScope = `hq:${orgId}:hq-repositories:${orgId}` as const;
const at = "2026-11-25T12:00:00Z";
const user = { id: ZeropsUserId.make("git-viewer"), email: "reviewer@example.test" };
const hqRevision = { kind: "hq", incarnation: "git-fixture", revision: 1 } as const;
const zeropsRevision = { kind: "zerops", version: 1 } as const;

function baseline(scope: Baseline["scope"], rows: ReadonlyArray<Row>): Baseline {
  return {
    kind: "baseline-commit",
    scope,
    generation: 0,
    via: scope.startsWith("hq:") ? "hq-stream" : "zerops-read",
    members: rows.map(({ id }) => id),
    rows,
  };
}

function app(
  id: string,
  name: string,
  projectIds: ReadonlyArray<string> = [],
  changes: ReadonlyArray<GitChange> = [],
): HqApp & { readonly name: string } {
  return {
    id,
    name,
    createdAt: at,
    contents: { empty: projectIds.length === 0, deletingProjectIds: [] },
    environments: [],
    births: [],
    ...(projectIds.length === 0 ? { mates: [] } : {}),
    changes: changes.map((row) => ({
      repos: row.repos.map(({ repo, head }) => ({ repo, hasHead: head !== null })),
      number: row.number,
      mateProjectId: row.mateProjectId,
      title: row.title,
      state: "open",
      updatedAt: row.updatedAt,
      standing: row.standing,
      may: row.may,
      asks: row.asks,
      open: null,
    })),
    releaseOffer: null,
    projectIds,
  };
}

function project(id: string, name: string): Project {
  return { id, name, clientId: orgId, status: "ACTIVE", tagList: ["mate"] };
}

function repo(name: string, usedBytes: number, follows?: string): RepoListEntry {
  return {
    role: "project",
    name,
    mainHead: null,
    main: { branch: "main", head: null, movedAt: null, movedBy: null },
    updatedAt: at,
    usedBytes,
    ...(follows ? { follows } : {}),
  };
}

function change(
  appId: string,
  repo: string,
  mateProjectId: string,
  number: number,
  conflicting = false,
): GitChange {
  return {
    appId,
    number,
    repos: [
      {
        repo,
        head: "0123456789abcdef0123456789abcdef01234567",
        mergedSha: null,
        landedHead: null,
        mergeability: conflicting ? "conflict" : "clean",
        behind: false,
      },
    ],
    mateProjectId,
    branch: `checkout/${number}`,
    title: "Improve checkout",
    body: "",
    state: "open",
    openedAt: at,
    mergedAt: null,
    closedAt: null,
    updatedAt: at,
    comments: 0,
    standing: { draft: null, change: { kind: conflicting ? "conflict" : "mergeable" } },
    may: conflicting ? ["review", "drop"] : ["review", "merge", "drop"],
    asks: true,
    open: null,
  };
}

function readerChange({ branch: _draftBranch, ...row }: GitChange): GitChange {
  return { ...row, may: ["review"], asks: false };
}

function detail(
  appId: string,
  repos: ReadonlyArray<RepoListEntry>,
  changes: ReadonlyArray<HqChange> = [],
): Baseline {
  const rows = {
    repos: { kind: "repos", value: repos },
    changes: { kind: "changes", value: changes, unread: 0 },
  } satisfies Record<string, HqDetail>;
  return baseline(
    `hq:${orgId}:hq-app-detail:${appId}`,
    Object.entries(rows).map(([key, value]) => ({
      family: "hqAppDetail",
      id: `${appId}/${key}`,
      value,
      revision: hqRevision,
    })),
  );
}

/** HQ's one list of every project's repositories, as the projects' own details name them. */
function listed(details: ReadonlyArray<Baseline>): Baseline {
  const rows = details.flatMap(({ rows }) =>
    rows.flatMap((row): ReadonlyArray<Row> => {
      if (row.family !== "hqAppDetail" || row.value.kind !== "repos") return [];
      const id = row.id.split("/")[0]!;
      const repos = row.value.value.map(({ name, updatedAt, follows, usedBytes }) => ({
        name,
        updatedAt,
        remote: null,
        ...(follows === undefined ? {} : { follows }),
        ...(usedBytes === undefined ? {} : { usedBytes }),
      }));
      return [{ family: "hqRepositories", id, value: { id, repos }, revision: hqRevision }];
    }),
  );
  return baseline(listScope, rows);
}

function readFailure(scope: Baseline["scope"]): Commit {
  return {
    kind: "stream",
    key: scope,
    now: 0,
    event: {
      kind: "fault",
      fault: { outcome: "transient", message: "Couldn't read the latest changes from HQ." },
      jitter: 0,
    },
  };
}

function keptQuestion(value: KeptQuestion): Baseline {
  return baseline(`hq:${orgId}:kept-git`, [
    { family: "hqKeptGit", id: value.appId, value, revision: hqRevision },
  ]);
}

function fixture(
  entry: `/git${string}`,
  apps: ReadonlyArray<HqApp> | undefined,
  projects: ReadonlyArray<Project> = [],
  commits: ReadonlyArray<Commit> = [],
  roleCode = "OWNER",
): EvidenceFixture<GitProps> {
  const organization = {
    id: orgId,
    name: "Northwind",
    membershipId: "git-member",
    roleCode,
    canCreateProjects: roleCode === "OWNER",
  };
  const viewer: Session = { status: "signed-in", user, activeOrganization: organization };
  const membership = baseline(`zerops:${orgId}:organization-user:${orgId}`, [
    {
      family: "organizationUser",
      id: orgId,
      value: {
        ...user,
        clientUserList: [
          {
            id: organization.membershipId,
            clientId: orgId,
            status: "ACTIVE",
            roleCode,
            canCreateProjects: organization.canCreateProjects,
          },
        ],
      },
      revision: zeropsRevision,
    },
  ]);
  const roster = baseline(
    `zerops:${orgId}:projects`,
    projects.map((value) => ({ family: "project", id: value.id, value, revision: zeropsRevision })),
  );
  const navigation =
    apps === undefined
      ? []
      : [
          baseline(`hq:${orgId}:hq-organization`, [
            {
              family: "hqOrganization",
              id: orgId,
              value: {
                build: "dev",
                viewer: { firstSignedInAt: null, founder: false },
                ungroupedMates: [],
              },
              revision: hqRevision,
            },
          ]),
          ...navigationApps(orgId, apps, hqRevision),
          baseline(
            `hq:${orgId}:hq-placements`,
            apps.flatMap((application) =>
              (application.projectIds ?? []).map((projectId): Row => ({
                family: "placement",
                id: projectId,
                value: {
                  projectId,
                  appId: application.id,
                  kind: "mate",
                  mate: { face: "Fern", madeBy: null, standupRequestedBy: null },
                },
                revision: hqRevision,
              })),
            ),
          ),
        ];
  return {
    kind: "evidence",
    props: {},
    route: { path: "/git", entry },
    evidence: {
      viewer,
      account: { orgId, commits: [membership, roster, ...navigation, ...commits] },
    },
  };
}

const storeChanges = [
  change("store", "storefront", "store-mate", 1),
  change("store", "storefront", "store-mate", 2, true),
];
const store = app("store", "Plant shop", ["store-mate"], storeChanges);
const storeMate = project("store-mate", "Plant shop Mate");
const storeRepos = [
  repo("group", 512),
  repo("storefront", 12_400_000, "https://github.com/northwind/storefront.git"),
  repo("api", 3_500_000),
  repo("admin", 942_000),
];
const storeDetail = detail(store.id, storeRepos, storeChanges);

const harborChanges = [change("harbor", "stream", "harbor-mate", 3)];
const harbor = app("harbor", "Ferry times", ["harbor-mate"], harborChanges);
const harborRepos = [
  repo("group", 512),
  repo("stream", 50_500_000, "https://github.com/northwind/stream.git"),
  repo("site", 2_200_000),
];
const harborDetail = detail(harbor.id, harborRepos, harborChanges);

const docs = app("docs", "Documentation", ["docs-mate"]);
const docsDetail = detail("docs", [repo("group", 512), repo("docs", 655_360)]);
const docsMate = project("docs-mate", "Documentation Mate");
const chief = app("chief", "Chief · Ada", ["chief-project"]);
const chiefDetail = detail("chief", [repo("group", 512), repo("chief", 184_320)]);
const archive = {
  ...app("archive", "Archive"),
  contents: { empty: false, deletingProjectIds: [] },
} satisfies HqApp;
const archiveDetail = detail("archive", [
  repo("group", 512),
  repo("archive", 25_800_000, "https://github.com/northwind/archive.git"),
  repo("legacy-api", 8_700_000),
]);
const setup = app("dmx", "DMX");
const setupDetail = detail("dmx", [repo("group", 24_576)]);
const apps = [store, harbor, docs, chief, archive, setup];
const projects = [
  storeMate,
  project("harbor-mate", "Ferry times Mate"),
  docsMate,
  { ...project("chief-project", "Chief · Ada"), tagList: ["mate", "chief"] },
];
const details = [storeDetail, harborDetail, docsDetail, chiefDetail, archiveDetail, setupDetail];
const list = listed(details);
const readerStoreChanges = storeChanges.map(readerChange);
const readerHarborChanges = harborChanges.map(readerChange);

const old = {
  ...app("old", "Old site"),
  contents: { empty: false, deletingProjectIds: [] },
} satisfies HqApp;
const oldDetail = detail("old", [repo("group", 512), repo("site", 3_355_443)]);
const question = {
  appId: old.id,
  appName: "Old site",
  projectId: "removed",
  projectName: "Old site",
  askedAt: at,
  repos: ["site"],
  setup: false,
  environments: [],
} satisfies KeptQuestion;
export const unlistedQuestion = {
  ...question,
  appId: "missing",
  appName: "Lost project",
  projectName: null,
  repos: ["admin", "api", "docs", "mailer", "search", "web", "worker"],
  setup: true,
  environments: [
    { id: "1", name: "preview", tier: "stage", target: "git" },
    { id: "2", name: "production", tier: "production", target: "outside" },
    { id: "3", name: "sandbox", tier: "stage", target: "zerops" },
  ],
} satisfies KeptQuestion;
const asked = keptQuestion({
  ...question,
  setup: true,
  environments: unlistedQuestion.environments,
});
const requestId = "kept-git/git-fixture/old/2026-11-25T12%3A00%3A00Z/1";
const pending: Commit = {
  kind: "operation-recorded",
  requestId,
  intent: {
    kind: "answer-kept-git",
    orgId,
    appId: old.id,
    answer: "keep",
    seen: at,
    deletes: { repos: ["site"], setup: true, environments: [] },
  },
};
const refused: Commit = {
  kind: "operation-receipt",
  receipt: {
    requestId,
    operationId: requestId,
    executor: "hq",
    affected: [],
    handles: [],
    acceptance: { kind: "refused", reason: "HQ refused this answer.", synchronousRefusal: true },
    outcome: { kind: "pending" },
  },
};
const unconfirmed: Commit = { kind: "operation-uncertain", requestId };
/** Old site's Delete, pressed and never answered: it is told where the project stands. */
const lost = {
  kind: "held-press",
  requestId: "deletion-lost",
  press: { kind: "start-app-deletion", at: { orgId, appId: old.id } },
} satisfies Commit;
const askedApps = [...apps, old];
const askedDetails = [listed([...details, oldDetail]), asked];

const deletion = { kind: "app_deletion", phase: "accepted", at, acceptedAt: at };
const deleting = { ...app("deleting", "Pilot"), operation: { ...deletion, id: "deletion-1" } };
const failed = {
  ...app("failed", "Experiments"),
  operation: {
    ...deletion,
    id: "deletion-2",
    phase: "failed",
    failure: { step: "remove_code", code: "token_delete_refused", at, origin: "hq" },
    offers: ["again"],
  },
};
const waiting = {
  ...app("waiting", "Workbench"),
  operation: {
    ...deletion,
    id: "deletion-3",
    phase: "waiting",
    failure: { step: "delete_project", code: "token_expired", at, origin: "hq" },
    continueBy: user.id,
    offers: ["continue"],
  },
};
const deletingDetail = detail("deleting", [repo("group", 512), repo("pilot", 5_800_000)]);
const failedDetail = detail("failed", [
  repo("group", 512),
  repo("lab", 12_600_000, "https://github.com/northwind/lab.git"),
]);
const waitingDetail = detail("waiting", [repo("group", 512), repo("workbench", 7_340_032)]);

const paymentsMateId = "payments-mate";
const payments = app("private", "Payments", [paymentsMateId]);
const paymentsDetail = detail("private", [repo("group", 512), repo("payments", 1_900_000)]);

const longName = app(
  "long",
  "The Long Now Research Cooperative of Greater Bohemia",
  ["long-mate"],
  [change("long", "a-repository-whose-name-runs-past-any-column-it-is-given", "long-mate", 9)],
);
const longDetail = detail(
  "long",
  [
    repo("group", 512),
    repo(
      "a-repository-whose-name-runs-past-any-column-it-is-given",
      987_654_321,
      "https://github.com/northwind/a-repository-whose-name-runs-past-any-column-it-is-given.git",
    ),
    ...Array.from({ length: 6 }, (_, at) =>
      repo(`service-${String(at + 1)}`, 1_200_000 * (at + 1)),
    ),
  ],
  [change("long", "a-repository-whose-name-runs-past-any-column-it-is-given", "long-mate", 9)],
);
const longMate = project("long-mate", "Long Mate");
const one = app("one", "Ferry times", ["one-mate"]);
const oneDetail = detail("one", [
  repo("group", 512),
  repo("timetable", 21_000_000, "https://github.com/northwind/timetable.git"),
]);

export const gitFixtures = {
  default: fixture("/git", apps, projects, [list]),
  one: fixture("/git", [one], [project("one-mate", "Ferry times Mate")], [listed([oneDetail])]),
  "long-names": fixture(
    "/git",
    [...apps, longName],
    [...projects, longMate],
    [listed([...details, longDetail])],
  ),
  "open-changes": fixture("/git?tab=open", apps, projects, [list]),
  "open-changes-empty": fixture("/git?tab=open", [docs], [docsMate], [listed([docsDetail])]),
  "no-access-left-out": fixture(
    "/git?tab=open",
    [docs, payments],
    [docsMate],
    [listed([docsDetail])],
  ),
  "offer-unstated": fixture("/git", [store, harbor, payments], projects, [
    listed([storeDetail, harborDetail, paymentsDetail]),
    // The project list changed before the new project's row arrived, so its offer is unstated.
    {
      kind: "membership",
      scope: `zerops:${orgId}:projects`,
      generation: 0,
      delta: { add: [paymentsMateId], remove: [] },
    },
  ]),
  "failed-empty": fixture(
    "/git?tab=open",
    [docs, payments],
    [docsMate],
    [listed([docsDetail]), readFailure(listScope)],
  ),
  "kept-tab": fixture("/git?tab=kept", apps, projects, [list]),
  "kept-tab-empty": fixture("/git?tab=kept", [store], [storeMate], [listed([storeDetail])]),
  asked: fixture("/git", askedApps, projects, askedDetails),
  "asked-setup": fixture(
    "/git?appId=dmx",
    [setup],
    [],
    [
      setupDetail,
      keptQuestion({
        ...question,
        appId: setup.id,
        appName: setup.name,
        projectName: null,
        repos: [],
        setup: true,
        environments: [],
      }),
    ],
  ),
  "asked-empty": fixture(
    "/git?appId=old",
    [old],
    [],
    [detail("old", []), keptQuestion({ ...question, repos: [], setup: false, environments: [] })],
  ),
  "asked-pending": fixture("/git", askedApps, projects, [...askedDetails, pending]),
  "asked-refused": fixture("/git", askedApps, projects, [...askedDetails, pending, refused]),
  "asked-unconfirmed": fixture("/git", askedApps, projects, [
    ...askedDetails,
    pending,
    unconfirmed,
  ]),
  "deletion-lost": fixture("/git?appId=old", [old], [], [oldDetail, asked, lost]),
  "deletion-lost-refused": fixture(
    "/git?appId=old",
    [old],
    [],
    [
      oldDetail,
      asked,
      { ...lost, press: { ...lost.press, refused: "Pushing to main is under way." } },
    ],
  ),
  "deletion-lost-taken": fixture(
    "/git?appId=old",
    [{ ...old, operation: { ...deletion, id: "deletion-lost" } }],
    [],
    [oldDetail, asked],
  ),
  "kept-deletion-lost": fixture("/git?appId=old", [old], [], [oldDetail, lost]),
  "asked-unlisted": fixture("/git", apps, projects, [list, keptQuestion(unlistedQuestion)]),
  deleting: fixture("/git", [...apps, deleting, failed], projects, [
    listed([...details, deletingDetail, failedDetail]),
  ]),
  "deleting-waits": fixture("/git", [...apps, waiting], projects, [
    listed([...details, waitingDetail]),
  ]),
  reader: fixture(
    "/git",
    [
      app(store.id, store.name, store.projectIds, readerStoreChanges),
      app(harbor.id, harbor.name, harbor.projectIds, readerHarborChanges),
      docs,
      chief,
      archive,
      setup,
    ],
    projects,
    [list],
    "READ_ONLY",
  ),
  search: fixture("/git?filter=plant", apps, projects, [list]),
  "search-none": fixture("/git?filter=zzz", apps, projects, [list]),
  unread: fixture("/git", undefined),
  "unread-failure": fixture("/git", [store], [storeMate], [readFailure(listScope)]),
  "read-failure": fixture("/git", apps, projects, [list, readFailure(listScope)]),
  unreadable: fixture(
    "/git",
    [store, payments],
    [{ ...storeMate, viewerRoleCode: "READ_ONLY" }],
    [listed([storeDetail, paymentsDetail])],
    "NO_ACCESS",
  ),
  refused: fixture("/git", [payments], [], [listed([paymentsDetail])], "NO_ACCESS"),
  empty: fixture("/git", []),
  project: fixture("/git?appId=store", apps, projects, details),
  "project-kept": fixture("/git?appId=archive", [archive], [], [archiveDetail]),
  "project-reader": fixture("/git?appId=archive", [archive], [], [archiveDetail], "READ_ONLY"),
  "project-asked": fixture("/git?appId=old", [old], [], [oldDetail, asked]),
  "project-deleting": fixture("/git?appId=failed", [failed], [], [failedDetail]),
  "project-setup": fixture("/git?appId=dmx", [setup], [], [setupDetail]),
  "project-unread": fixture("/git?appId=unknown", undefined),
  "project-read-failure": fixture(
    "/git?appId=store",
    [store],
    [storeMate],
    [storeDetail, readFailure(storeDetail.scope)],
  ),
  "project-refused": fixture("/git?appId=private", [payments], [], [], "NO_ACCESS"),
  "project-gone": fixture("/git?appId=unknown", apps, projects, details),
} satisfies Record<(typeof states.states)[number]["id"], EvidenceFixture<GitProps>>;
