import type { AccountStore } from "@t3tools/client-runtime/data";
import type { HqProjectMay } from "@t3tools/shared/hqStream";

type Baseline = Extract<
  Parameters<AccountStore["dispatch"]>[0],
  { readonly kind: "baseline-commit" }
>;
type Row = NonNullable<Baseline["rows"]>[number];

/** The fixture's viewer as HQ would judge them: their organization role and who they are. */
interface EvidenceViewer {
  readonly roleCode?: string | undefined;
  readonly userId?: string | undefined;
  readonly canCreateProjects?: boolean | undefined;
}

const allowed = (...acts: ReadonlyArray<string>): HqProjectMay => acts.map((act) => ({ act }));
const refused = (not: string, ...acts: ReadonlyArray<string>): HqProjectMay =>
  acts.map((act) => ({ act, not }));
const answered = (yes: boolean, not: string, ...acts: ReadonlyArray<string>): HqProjectMay =>
  yes ? allowed(...acts) : refused(not, ...acts);

const administers = ({ roleCode }: EvidenceViewer) =>
  roleCode === undefined || roleCode === "OWNER" || roleCode === "ADMIN";
const works = ({ roleCode }: EvidenceViewer) => roleCode !== "READ_ONLY";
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
/** HQ's sentence for a reader who may not make projects: who can let them. */
export const MAY_NOT_CREATE = "Ask an Owner or Admin to let you add Mates and create projects.";
const NO_CREATE: HqProjectMay = [
  {
    act: "create_app",
    not: "cannot_create_projects",
    line: MAY_NOT_CREATE,
  },
];

const orgMay = (viewer: EvidenceViewer): HqProjectMay => [
  ...(viewer.canCreateProjects === false ? NO_CREATE : CREATE),
  ...answered(administers(viewer), "not_structure_writer", "structure", "hand_over"),
  ...answered(administers(viewer), "admin_required", "access", "any_task"),
];

/** An environment's own rights; the same list on its placement and on its deploys. */
const environmentMay = (viewer: EvidenceViewer, tier: string): HqProjectMay => [
  ...answered(works(viewer), "not_app_developer", "keep_deploy_token", "redeploy"),
  ...answered(works(viewer), "not_project_admin", "delete_project"),
  ...(tier === "production"
    ? answered(viewer.canCreateProjects !== false, "cannot_create_projects", "remove_production")
    : []),
];

const placedMay = (viewer: EvidenceViewer, kind: string): HqProjectMay => [
  ...PLACED.filter(({ act }) => act !== "detach"),
  ...answered(works(viewer), "not_project_admin", "detach", "edit_mate_record"),
  ...answered(works(viewer), "not_mate_operator", "observe_mate"),
  ...(kind === "plain" ? answered(works(viewer), "not_project_admin", "delete_project") : []),
  ...(kind === "stage" || kind === "production" ? environmentMay(viewer, kind) : []),
];

const mergesWithin = (viewer: EvidenceViewer, people: ReadonlyArray<string> | undefined) =>
  people === undefined ||
  administers(viewer) ||
  (viewer.userId !== undefined && people.includes(viewer.userId));

const appMay = (
  viewer: EvidenceViewer,
  people: ReadonlyArray<string> | undefined,
): HqProjectMay => [
  ...APP,
  ...answered(works(viewer), "not_app_developer", "push_repo"),
  ...answered(
    works(viewer) && mergesWithin(viewer, people),
    works(viewer) ? "not_app_merger" : "not_app_developer",
    "merge_change",
  ),
];

/**
 * HQ's word on each press for a fixture that says none, by its viewer's organization role. A
 * fixture about a held or refused press carries its own `may`.
 */
function rowMay(row: Row, viewer: EvidenceViewer): Row {
  switch (row.family) {
    case "hqOrganization":
      return { ...row, value: { may: orgMay(viewer), ...row.value } };
    case "hqStructure":
      return { ...row, value: { may: appMay(viewer, row.value.mergers?.people), ...row.value } };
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
                      may: [
                        ...allowed("deploy_key", `${environment.tier}_removal`),
                        ...environmentMay(viewer, environment.tier ?? ""),
                      ],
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
          may: placedMay(viewer, row.value.kind ?? ""),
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
  viewer: EvidenceViewer = {},
): Commit =>
  commit.kind === "baseline-commit" && "rows" in commit
    ? {
        ...commit,
        rows: (commit.rows as ReadonlyArray<Row>).map((row) => rowMay(row, viewer)),
      }
    : commit;
