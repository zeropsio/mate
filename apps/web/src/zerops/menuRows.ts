/**
 * The menu's rows: the projects HQ's records place (`menuTree`), as HQ places them, then the
 * Platform projects — the roster's projects HQ names nowhere. HQ decides
 * what the person sees: no row is made here, and none is filtered. A Mate HQ is still making has no
 * row: the tree draws it from its birth (`comingMember`). Where HQ refuses, the organization's
 * Mates as Zerops lists them, ungrouped. Each project is the store's; inventory and admission
 * enrich rows, never enumerate them. The rows paint at HQ's first answer, in HQ's order, and never
 * before it (`menuRows`): the roster and each Mate's last words fill them as they come, and HQ
 * going away later takes none back.
 */
import {
  accountReadsAtom,
  MENU_LOADING,
  menuPlacedProjectIds,
  menuTree,
  shownHqListNavigationAtom,
  shownHqMateDirectoryAtom,
  isListedMateProject,
  listedProjectAtom,
  projectGoneAtom,
  shownProjectName,
  shownProjectsAtom,
  type MenuMate,
  type MenuTree,
  type MenuTreeState,
} from "@t3tools/client-runtime/data";
import {
  mateEnvironmentsEmptyReason,
  readMateFace,
  type ZeropsGroupPendingMember,
} from "@t3tools/client-runtime/zerops";
import { placedMenuRows, placedNames } from "@t3tools/client-runtime/zerops/hq";
import type { CandidateRow, CandidatesNotice } from "@t3tools/client-runtime/zerops/projections";
import { Atom } from "effect/reactivity";

import { hqPlacementsAtom } from "../state/zerops";
import { isPlatformProject } from "./platformProjects";
import { menuRows } from "./zeropsMenu.logic";

export interface MenuRows<Row extends CandidateRow = CandidateRow> {
  /** Where HQ's word on the organization in view stands; `loading`: no row yet. */
  readonly state: MenuTreeState;
  readonly tree: MenuTree;
  readonly rows: ReadonlyArray<Row | CandidateRow>;
}

const NO_ROWS: ReadonlyArray<CandidateRow> = [];
const LOADING: MenuRows<never> = { state: "loading", tree: MENU_LOADING, rows: NO_ROWS };

/** The menu's tree of the organization in view (`menuTree`); loading with no account mounted. */
export const menuTreeAtom = Atom.make((get): MenuTree => {
  const account = get(accountReadsAtom);
  return account?.orgId == null ? MENU_LOADING : get(account.data.project(menuTree, account.orgId));
}).pipe(Atom.withLabel("zerops:menu-tree"));

/** Where HQ's word on the organization in view stands, alone: it changes far less than the tree. */
export const menuTreeStateAtom = Atom.make((get): MenuTreeState => get(menuTreeAtom).state).pipe(
  Atom.withLabel("zerops:menu-tree-state"),
);

declare const drawn: unique symbol;
type Word = "rows" | "loading" | "not-known" | "no-projects" | "no-mate";

export type MenuDraw<T extends CandidateRow> = {
  [W in Word]: {
    readonly word: W;
    readonly [drawn]: W;
    readonly menu: MenuTree;
    readonly candidates: ReadonlyArray<T>;
    readonly complete: boolean;
    readonly notice: CandidatesNotice | null;
    readonly platformOnly: (candidate: T) => boolean;
    readonly showPlatformProjects: boolean;
  };
}[Word];

/**
 * What the menu draws now. `rows`: HQ's groups and Mates (one still being made too) stand from HQ's
 * answer, whatever Zerops has listed; `loading`: loading rows from the boot frame's until rows
 * replace them, so a reload never empties the menu; `not-known`: nothing to draw and the listing may
 * not say "none", so its notice or nothing; `no-projects` and `no-mate`: a whole list that holds none.
 */
export function menuDraw<T extends CandidateRow>(
  menu: MenuTree,
  input: {
    readonly candidates: ReadonlyArray<T>;
    readonly complete: boolean;
    readonly reading?: boolean;
    readonly notice?: CandidatesNotice | null;
    readonly activeProjectId?: string | null;
    readonly showPlatformProjects?: boolean;
  },
): MenuDraw<T> {
  const { candidates, reading, notice = null, showPlatformProjects = false } = input;
  const known = menu.contents !== "not-known";
  const complete = input.complete && known;
  // HQ's refusal of a later read leaves the rows it kept whole: only "none" needs its word.
  const whole = input.complete && (menu.state === "known" || menu.state === "refused");
  const platform = new Set(menu.platform.map((project) => project.id));
  const platformOnly = (candidate: T) =>
    platform.has(candidate.project.id) &&
    isPlatformProject(candidate.project, {
      placementKnown: menu.state === "known",
      active: candidate.project.id === input.activeProjectId,
    });
  const draw = (word: Word) =>
    ({
      word,
      menu,
      candidates,
      complete: word === "rows" ? whole : complete,
      notice,
      platformOnly,
      showPlatformProjects,
    }) as MenuDraw<T>;
  if (menu.groups.length > 0 || menu.ungrouped.length > 0) return draw("rows");
  if (showPlatformProjects && candidates.some(platformOnly)) return draw("rows");
  const reason = mateEnvironmentsEmptyReason(candidates, platformOnly);
  if (reason === undefined) return draw("rows");
  if (complete) return draw(reason);
  if (!known && menu.state !== "loading") return draw("not-known");
  return draw(reading && notice === null ? "loading" : "not-known");
}

/**
 * A Mate of the tree that no row draws, as its group draws it: its birth's id is its key from the
 * first frame, its project's once HQ names one, its clock HQ's, failed once HQ says its birth failed.
 */
export function comingMember(member: MenuMate): ZeropsGroupPendingMember {
  const face = readMateFace(member.birth?.face ?? member.placement?.mate?.face ?? "");
  const startedAt = member.bornAt === undefined ? Number.NaN : Date.parse(member.bornAt);
  const role = member.intent?.placement.role;
  return {
    projectId: member.projectId ?? member.key,
    ...(member.birth === null ? {} : { intent: member.birth.id }),
    kind: role === "stage" || role === "devstage" ? "devstage" : "mate",
    name: member.name,
    ...(Number.isNaN(startedAt) ? {} : { startedAt }),
    ...(member.birth?.state === "failed" ? { failed: true } : {}),
    ...(face?.tint === undefined || face.shape === undefined
      ? {}
      : { face: { tint: face.tint, shape: face.shape } }),
  };
}

/** A drawn Mate's key: its birth's, else its project's — one key from its birth on. */
export const memberKeyOf = (member: Pick<ZeropsGroupPendingMember, "intent" | "projectId">) =>
  member.intent ?? member.projectId;

/** The menu's rows for the organization in view, as `menuRows` draws them for HQ's state. */
export function menuRowsAtom<Row extends CandidateRow>(
  organizationId: string | undefined,
  candidates: ReadonlyArray<Row>,
): Atom.Atom<MenuRows<Row>> {
  return Atom.make((get): MenuRows<Row> => {
    if (organizationId === undefined) return LOADING;
    const navigation = get(shownHqListNavigationAtom);
    const listing = get(shownProjectsAtom);
    if (navigation.orgId !== organizationId || listing.orgId !== organizationId) return LOADING;
    const tree = get(menuTreeAtom);
    const { state } = tree;
    if (state === "loading") return LOADING;
    const gone = new Set(
      candidates.flatMap(({ project }) => (get(projectGoneAtom(project.id)) ? [project.id] : [])),
    );
    const draw = (placed: ReadonlyArray<Row | CandidateRow>): MenuRows<Row> => {
      const directory = state === "refused" ? get(shownHqMateDirectoryAtom) : null;
      const rows = menuRows({
        state,
        placed,
        candidates,
        platform: new Set(tree.platform.map((project) => project.id)),
        listedMate: (row) => directory !== null && isListedMateProject(directory, row.project),
        gone,
      });
      return rows === null ? LOADING : { state, tree, rows };
    };
    if (state !== "known") return draw(NO_ROWS);
    const allPlacements = get(hqPlacementsAtom);
    const { structure } = navigation;
    // Read from the same delivery as the tree: known with it.
    if (structure === null || allPlacements === null) return LOADING;
    // The projects HQ's records place, each joined to its row.
    const placedIds = menuPlacedProjectIds(tree);
    const placements = new Map([...allPlacements].filter(([id]) => placedIds.has(id)));
    const projects = [...placements.keys()].flatMap((id) => {
      if (get(projectGoneAtom(id))) gone.add(id);
      const project = get(listedProjectAtom(id));
      return project === null ? [] : [project];
    });
    const placed = placedMenuRows({
      organizationId,
      placements,
      names: new Map([...placedNames(structure)].map(([id, name]) => [id, shownProjectName(name)])),
      projects,
      candidates,
      gone,
    });
    return draw(placed);
  });
}
