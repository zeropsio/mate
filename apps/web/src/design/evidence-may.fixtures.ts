import type { AccountStore } from "@t3tools/client-runtime/data";
import type { HqProjectMay } from "@t3tools/shared/hqStream";

type Baseline = Extract<
  Parameters<AccountStore["dispatch"]>[0],
  { readonly kind: "baseline-commit" }
>;
type Row = NonNullable<Baseline["rows"]>[number];

const allowed = (...acts: ReadonlyArray<string>): HqProjectMay => acts.map((act) => ({ act }));
const APP = allowed(
  "add_mate",
  "app_rename",
  "app_deletion",
  "add_stage",
  "create_production",
  "put_live",
);
const PLACED = allowed("project_move", "detach");
const MATE = allowed(
  "mate_rename",
  "mate_restart",
  "mate_stop",
  "mate_start",
  "mate_handover",
  "mate_deletion",
);

const CREATE = allowed("create_app");
const NO_CREATE: HqProjectMay = [
  {
    act: "create_app",
    not: "cannot_create_projects",
    line: "Your Zerops membership does not allow adding Mates or creating projects.",
  },
];

/**
 * HQ's word on each press for a fixture that says none: its viewer may do all of it, and creates
 * projects as their membership says. A fixture about a held or refused press carries its own
 * `may`.
 */
function rowMay(row: Row, createsProjects: boolean): Row {
  switch (row.family) {
    case "hqOrganization":
      return { ...row, value: { may: createsProjects ? CREATE : NO_CREATE, ...row.value } };
    case "hqStructure":
      return { ...row, value: { may: APP, ...row.value } };
    case "hqAppDeploys":
      return row.value.environments === undefined
        ? row
        : {
            ...row,
            value: {
              ...row.value,
              environments: row.value.environments.map((environment) =>
                "tier" in environment
                  ? {
                      may: allowed("deploy_key", `${environment.tier}_removal`),
                      ...environment,
                    }
                  : environment,
              ),
            },
          };
    case "placement":
      return {
        ...row,
        value: {
          may: PLACED,
          ...row.value,
          ...(row.value.mate ? { mate: { may: MATE, ...row.value.mate } } : {}),
        },
      };
    default:
      return row;
  }
}

export const withMay = <Commit extends { readonly kind: string }>(
  commit: Commit,
  createsProjects = true,
): Commit =>
  commit.kind === "baseline-commit" && "rows" in commit
    ? {
        ...commit,
        rows: (commit.rows as ReadonlyArray<Row>).map((row) => rowMay(row, createsProjects)),
      }
    : commit;
