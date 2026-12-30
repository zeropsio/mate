import { navigationEnvironmentsOf } from "@t3tools/client-runtime/zerops/__fixtures__/navigationDeploys";
import type { HqWait } from "@t3tools/shared/hqStream";

import type { FlowEvidence } from "./mount";

type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type Baseline = Extract<Commit, { kind: "baseline-commit" }>;
type Row = Baseline["rows"][number];
type AppRecord = Extract<Row, { family: "hqApp" }>["value"];
type StructureRecord = Extract<Row, { family: "hqStructure" }>["value"];
type ChangesRecord = Extract<Row, { family: "hqAppChanges" }>["value"];
type ReleasesRecord = Extract<Row, { family: "hqAppReleases" }>["value"];
type NavigationDeploys = Extract<Row, { family: "hqAppDeploys" }>["value"];
// An application's deploys whole, as its `app-deploys` carries them: navigation keeps their brief.
type DeploysRecord = Extract<Row, { family: "hqAppDeliveries" }>["value"];
type BoardRecord = Extract<Row, { family: "hqAppBoard" }>["value"];

/**
 * An application as HQ holds it: the fields of its `app:` record, its `structure:` record, its
 * `changes:` record, its `releases:` record, its `deploys:` record and its `tasks:` record.
 */
export type NavigationApp = AppRecord &
  StructureRecord &
  ChangesRecord &
  Omit<ReleasesRecord, "asks"> &
  DeploysRecord &
  BoardRecord & {
    readonly id: string;
    /** The `releases:` record's own asks, beside the `changes:` record's `asks`. */
    readonly releaseAsks?: ReleasesRecord["asks"];
    /** What waits for the reader in it, as its `waits:` record says; else what its asks say. */
    readonly waits?: ReadonlyArray<HqWait>;
  };

// Every field of the `structure:` record, checked against it: a field it gains or loses fails here.
const structureRecordFields: Record<keyof StructureRecord, true> = {
  may: true,
  id: true,
  createdAt: true,
  contents: true,
  projectIds: true,
  births: true,
  mates: true,
  unreadMates: true,
  mergers: true,
  frontDoor: true,
  newWorkStart: true,
  dropDeletesBranch: true,
  hiddenEnvironments: true,
  operation: true,
  places: true,
};
const structureFields: ReadonlySet<string> = new Set(Object.keys(structureRecordFields));
// Every field of the `changes:` record, checked against it the same way.
const changesRecordFields: Record<keyof ChangesRecord, true> = {
  id: true,
  changes: true,
  unreadChanges: true,
  asks: true,
};
const changesFields: ReadonlySet<string> = new Set(Object.keys(changesRecordFields));
// Every field of the `releases:` record, checked against it the same way.
const releasesRecordFields: Record<Exclude<keyof ReleasesRecord, "asks">, true> = {
  id: true,
  releaseOffer: true,
  putLive: true,
  next: true,
  problems: true,
};
const releasesFields: ReadonlySet<string> = new Set(Object.keys(releasesRecordFields));
// Every field of the `deploys:` and `tasks:` records, checked against them the same way.
const deploysRecordFields: Record<keyof DeploysRecord, true> = {
  id: true,
  environments: true,
  unreadEnvironments: true,
  rollouts: true,
};
const deploysFields: ReadonlySet<string> = new Set(Object.keys(deploysRecordFields));
const boardRecordFields: Record<keyof BoardRecord, true> = {
  id: true,
  boardRevision: true,
  intake: true,
  card: true,
};
const boardFields: ReadonlySet<string> = new Set(Object.keys(boardRecordFields));

/** GitHub's app is suspended: HQ's one row in the organization for the `count` repositories it holds. */
export const appSuspended = (count: number): HqWait => ({
  kind: "connection",
  key: "installation/31/124",
  need: "resume-installation",
  connection: { appId: "tea", repo: "app", count, word: "suspended" },
});

/** What waits for the reader in the application, as HQ reads its asks. */
export function appWaits({ asks, releaseAsks, waits }: NavigationApp): ReadonlyArray<HqWait> {
  return (
    waits ?? [
      // A GitHub connection's repair waits once in the organization, not at each change it holds.
      ...Object.entries(asks ?? {})
        .filter(([, { kind }]) => kind !== "reconnect")
        .map(([key, { kind, since, mate }]) => ({
          kind: "work",
          key,
          need: kind,
          since,
          ...(mate === undefined ? {} : { mate }),
        })),
      ...Object.entries(releaseAsks ?? {}).map(([key, { since }]) => ({
        kind: "release-asked",
        key,
        since,
      })),
    ]
  );
}

/**
 * The application's seven navigation records as HQ sends them, `app:<id>`, `structure:<id>`,
 * `changes:<id>`, `releases:<id>`, `deploys:<id>` (its environments' brief), `tasks:<id>` and
 * `waits:<id>`; then its `app-deploys` scope's `deploys:<id>` whole, as a screen that holds it
 * reads it.
 */
export function navigationAppRows(
  app: NavigationApp,
  revision: Row["revision"],
): readonly [Row, Row, Row, Row, Row, Row, Row, Row] {
  const own: Record<string, unknown> = { id: app.id };
  const structure: Record<string, unknown> = { id: app.id };
  const changes: Record<string, unknown> = { id: app.id };
  const releases: Record<string, unknown> = { id: app.id, problems: [] };
  const deploys: Record<string, unknown> = { id: app.id };
  const board: Record<string, unknown> = { id: app.id };
  for (const [field, value] of Object.entries(app)) {
    if (field === "id" || field === "waits") continue;
    if (field === "releaseAsks") {
      releases.asks = value;
      continue;
    }
    const record = structureFields.has(field)
      ? structure
      : changesFields.has(field)
        ? changes
        : releasesFields.has(field)
          ? releases
          : deploysFields.has(field)
            ? deploys
            : boardFields.has(field)
              ? board
              : own;
    record[field] = value;
  }
  return [
    { family: "hqApp", id: app.id, value: own as AppRecord, revision },
    { family: "hqStructure", id: app.id, value: structure as StructureRecord, revision },
    { family: "hqAppChanges", id: app.id, value: changes as ChangesRecord, revision },
    { family: "hqAppReleases", id: app.id, value: releases as ReleasesRecord, revision },
    { family: "hqAppDeploys", id: app.id, value: briefOf(deploys as DeploysRecord), revision },
    { family: "hqAppBoard", id: app.id, value: board as BoardRecord, revision },
    { family: "hqAppDeliveries", id: app.id, value: deploys as DeploysRecord, revision },
    { family: "hqAppWaits", id: app.id, value: { id: app.id, rows: appWaits(app) }, revision },
  ];
}

/** Navigation's `deploys:<id>` of a whole one: each environment's jobs in brief, no rollouts. */
function briefOf({
  rollouts: _rollouts,
  environments,
  ...deploys
}: DeploysRecord): NavigationDeploys {
  if (environments === undefined) return deploys;
  return { ...deploys, environments: navigationEnvironmentsOf(environments) };
}

/**
 * Navigation's application scopes, `hq-apps`, `hq-structures`, `hq-app-changes`,
 * `hq-app-releases`, `hq-app-deploys`, `hq-app-board` and `hq-app-waits`, baselined
 * with these applications.
 */
export function navigationApps(
  orgId: string,
  apps: ReadonlyArray<NavigationApp>,
  revision: Row["revision"],
): ReadonlyArray<Baseline> {
  const rows = apps.map((app) => navigationAppRows(app, revision));
  const baseline = (scope: Baseline["scope"], scoped: ReadonlyArray<Row>): Baseline => ({
    kind: "baseline-commit",
    scope,
    generation: 0,
    via: "hq-stream",
    members: scoped.map(({ id }) => id),
    rows: scoped,
  });
  return [
    baseline(
      `hq:${orgId}:hq-apps`,
      rows.map(([app]) => app),
    ),
    baseline(
      `hq:${orgId}:hq-structures`,
      rows.map(([, structure]) => structure),
    ),
    baseline(
      `hq:${orgId}:hq-app-changes`,
      rows.map(([, , changes]) => changes),
    ),
    baseline(
      `hq:${orgId}:hq-app-releases`,
      rows.map(([, , , releases]) => releases),
    ),
    baseline(
      `hq:${orgId}:hq-app-deploys`,
      rows.map(([, , , , deploys]) => deploys),
    ),
    baseline(
      `hq:${orgId}:hq-app-board`,
      rows.map(([, , , , , board]) => board),
    ),
    baseline(
      `hq:${orgId}:hq-app-waits`,
      rows.map(([, , , , , , , waits]) => waits),
    ),
    ...rows.map(([, , , , , , deliveries]) =>
      baseline(`hq:${orgId}:hq-app-deliveries:${deliveries.id}`, [deliveries]),
    ),
  ];
}
