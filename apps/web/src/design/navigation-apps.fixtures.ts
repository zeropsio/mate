import type { FlowEvidence } from "./mount";

type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type Baseline = Extract<Commit, { kind: "baseline-commit" }>;
type Row = Baseline["rows"][number];
type AppRecord = Extract<Row, { family: "hqApp" }>["value"];
type StructureRecord = Extract<Row, { family: "hqStructure" }>["value"];

/** An application as HQ holds it: the fields of its `app:` record and of its `structure:` record. */
export type NavigationApp = AppRecord & StructureRecord & { readonly id: string };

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

/** The application's two navigation records as HQ sends them, `app:<id>` and `structure:<id>`. */
export function navigationAppRows(
  app: NavigationApp,
  revision: Row["revision"],
): readonly [Row, Row] {
  const own: Record<string, unknown> = { id: app.id };
  const structure: Record<string, unknown> = { id: app.id };
  for (const [field, value] of Object.entries(app)) {
    if (field !== "id") (structureFields.has(field) ? structure : own)[field] = value;
  }
  return [
    { family: "hqApp", id: app.id, value: own as AppRecord, revision },
    { family: "hqStructure", id: app.id, value: structure as StructureRecord, revision },
  ];
}

/** Navigation's application scopes, `hq-apps` and `hq-structures`, baselined with these applications. */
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
  ];
}
