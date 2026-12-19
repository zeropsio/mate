import type { FlowEvidence } from "./mount";

type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type Baseline = Extract<Commit, { kind: "baseline-commit" }>;
type Row = Baseline["rows"][number];
type AppRecord = Extract<Row, { family: "hqApp" }>["value"];
type StructureRecord = Extract<Row, { family: "hqStructure" }>["value"];
type ChangesRecord = Extract<Row, { family: "hqAppChanges" }>["value"];

/**
 * An application as HQ holds it: the fields of its `app:` record, its `structure:` record and its
 * `changes:` record.
 */
export type NavigationApp = AppRecord & StructureRecord & ChangesRecord & { readonly id: string };

// Every field of the `structure:` record, checked against it: a field it gains or loses fails here.
const structureRecordFields: Record<keyof StructureRecord, true> = {
  id: true,
  createdAt: true,
  contents: true,
  projectIds: true,
  births: true,
  mates: true,
  mergers: true,
  frontDoor: true,
  newWorkStart: true,
  dropDeletesBranch: true,
  hiddenEnvironments: true,
  operation: true,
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

/**
 * The application's three navigation records as HQ sends them, `app:<id>`, `structure:<id>` and
 * `changes:<id>`.
 */
export function navigationAppRows(
  app: NavigationApp,
  revision: Row["revision"],
): readonly [Row, Row, Row] {
  const own: Record<string, unknown> = { id: app.id };
  const structure: Record<string, unknown> = { id: app.id };
  const changes: Record<string, unknown> = { id: app.id };
  for (const [field, value] of Object.entries(app)) {
    if (field === "id") continue;
    (structureFields.has(field) ? structure : changesFields.has(field) ? changes : own)[field] =
      value;
  }
  return [
    { family: "hqApp", id: app.id, value: own as AppRecord, revision },
    { family: "hqStructure", id: app.id, value: structure as StructureRecord, revision },
    { family: "hqAppChanges", id: app.id, value: changes as ChangesRecord, revision },
  ];
}

/**
 * Navigation's application scopes, `hq-apps`, `hq-structures` and `hq-app-changes`, baselined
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
  ];
}
