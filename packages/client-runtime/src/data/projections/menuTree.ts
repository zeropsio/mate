/**
 * The menu's one tree: HQ's records of the organization, each member naming its project id, by
 * which the menu's rows join the person's own Zerops roster. HQ decides what the person sees: its
 * applications are the groups, its environments, Mates and open births their members; the Mates
 * it lists in no application (`ungroupedMates`) are the ungrouped ones, but the reader's own Chief
 * it marks there, which the menu's header alone draws, even where an application places it.
 * Every Mate is HQ's list's member, under the key HQ gives it, so the menu draws no Mate HQ does
 * not list. The roster never removes a
 * member: one whose project it does not list yet keeps its place. A roster project HQ names
 * nowhere is a Platform project. HQ listing nothing for the person that the tree draws or HQ still
 * makes or places is the account's first run (`contents`), so the menu and the first run are one
 * verdict moving at the same HQ frame, and a roster that lags HQ hides no member HQ lists. Every
 * order is HQ's own times; no clock
 * of this tab, no press of its own. Until every record HQ lists is read, the tree holds nothing and
 * says where HQ's first answer stands (`MenuTreeState`): the menu paints at that answer, never
 * before it and never later.
 *
 * What a surface does with it — Mine first, the person's own order, folds, Platform shown — is the
 * surface's.
 *
 * @module data/projections/menuTree
 */
import type { HqHiddenEnvironment, HqNavigationAppMate } from "@t3tools/shared/hqStream";

import { readBirthIntent, type BirthIntent } from "../../zerops/birthIntent.ts";
import { mateEntryVisibility, type MateVisibility } from "../../zerops/mateAccess.ts";
import {
  hqAppsScope,
  knownStructure,
  hqBirthsScope,
  placementsScope,
  type HqBirthValue,
  type PlacementValue,
} from "../families/hqNavigation.ts";
import { environmentsWithJobs, type EnvironmentsWithJobs } from "../families/hqAppDeliveries.ts";
import { projectsScope, type ProjectValue } from "../families/project.ts";
import { linkKeys, type FamilyValues } from "../model.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { hqFirstAnswerFailing } from "./hqLink.ts";
import { hqPersonFacts } from "./hqNavigation.ts";
import { listedMateName } from "./mate/mateName.ts";

/** A Mate HQ holds, or one it is making: its open birth, its placement from the hello on, or both. */
export interface MenuMate {
  readonly kind: "mate";
  /** Its birth's id while it has one (`mate.birthId`, else the birth's own), else its project's. */
  readonly key: string;
  /** Its Zerops project, once HQ names one; `null` while its birth has none. */
  readonly projectId: string | null;
  /** HQ's `bornAt` of its Mate, or its birth's `startedAt`: one value, its one clock. */
  readonly bornAt: string | undefined;
  /** Its open birth; `null` once it ended, or for a Mate HQ recorded without one. */
  readonly birth: HqBirthValue | null;
  /** What its birth was asked to make, as HQ keeps it; absent without an open birth or unreadable. */
  readonly intent: BirthIntent | undefined;
  /** HQ's placement of its project; `null` before the hello. */
  readonly placement: PlacementValue | null;
  /**
   * `mate.name` as HQ's tree names it (`listedMateName`): what a Mate still being made is called.
   * A placed Mate's screens read its row's (`mateRow.name`).
   */
  readonly name: string;
  /** `mate.automated`: HQ's mark, its Mate record's or while it has none its birth's plan. */
  readonly automated: boolean;
  /** Whether it opens for the person or is only listed, as HQ says; never a filter. */
  readonly visibility: MateVisibility | "unknown";
}

/** One of an application's environments, in HQ's order. */
export interface MenuEnvironment {
  readonly kind: "environment";
  /** Its environment id. */
  readonly key: string;
  readonly environment: NonNullable<EnvironmentsWithJobs["environments"]>[number];
  /** Its Zerops project; `null` for a Git or outside one. */
  readonly projectId: string | null;
  readonly placement: PlacementValue | null;
}

/**
 * A project HQ places in an application that is neither its environment nor a Mate any of HQ's
 * lists holds (the reader's own Chief placed there is listed in `ungroupedMates`, for the header).
 */
export interface MenuPlaced {
  readonly kind: "placed";
  /** Its project id. */
  readonly key: string;
  readonly projectId: string;
  readonly placement: PlacementValue;
}

export type MenuMember = MenuEnvironment | MenuPlaced | MenuMate;

export interface MenuGroup {
  /** HQ's application id. */
  readonly id: string;
  /** HQ's name; absent while unsaid. */
  readonly name: string | undefined;
  /** When HQ created it. */
  readonly createdAt: string | undefined;
  /** Its stages and productions the person's token does not reach: the ask-for-access line. */
  readonly hiddenEnvironments: ReadonlyArray<HqHiddenEnvironment>;
  /** Its environments (stage, then production, each in HQ's order), placed projects, then Mates. */
  readonly members: ReadonlyArray<MenuMember>;
}

/**
 * Where HQ's word on the organization stands for the menu: `known` from HQ's first navigation
 * answer on, and through HQ going away after it, since what it said stands. Before it: `loading`
 * while that answer is still coming, `refused` while HQ refuses it, and `unreachable` while HQ's
 * link or its navigation keeps failing past a first try's grace (`streamTrouble`).
 */
export type MenuTreeState = "loading" | "known" | "refused" | "unreachable";

declare const answered: unique symbol;
type Contents = ("empty" | "present" | "not-known") & { readonly [answered]: true };

export interface MenuTree {
  /** Until `known`, the tree holds no HQ members and names no Platform project. */
  readonly state: MenuTreeState;
  /** HQ's applications, newest first, each with its members. */
  readonly groups: ReadonlyArray<MenuGroup>;
  /** The Mates HQ lists in no application (`ungroupedMates`), in its order, its Chief held out. */
  readonly ungrouped: ReadonlyArray<MenuMate>;
  /** Roster projects HQ names nowhere, newest first. */
  readonly platform: ReadonlyArray<ProjectValue>;
  /** HQ's open or listed verdict by project it places; any other project is absent. */
  readonly projectVisibilities: Readonly<Record<string, MateVisibility>>;
  /**
   * Applications that HQ's complete list and membership records confirm have no group to draw.
   * A page that opens one can say why instead of waiting.
   */
  readonly undrawn: ReadonlyArray<string>;
  /**
   * Only HQ can confirm an empty menu. A refusal leaves earlier rows visible but cannot confirm emptiness.
   * A Chief, an open birth, and an environment or a Mate that this build cannot read all count.
   */
  readonly contents: Contents;
}

/** The tree before HQ answered, or with no organization in view: nothing drawn from it. */
export const MENU_LOADING: MenuTree = {
  state: "loading",
  groups: [],
  ungrouped: [],
  platform: [],
  projectVisibilities: {},
  undrawn: [],
  contents: "not-known" as Contents,
};
const MENU_REFUSED: MenuTree = { ...MENU_LOADING, state: "refused" };
const MENU_UNREACHABLE: MenuTree = { ...MENU_LOADING, state: "unreachable" };

/**
 * The records a scope of HQ's lists, each with its value; `undefined` while one is not read yet, so
 * the tree is never drawn from part of HQ's word. One HQ withdrew (`withheld`) or removed is gone.
 */
function listed<F extends "hqApp" | "placement" | "hqBirth">(
  read: ProjectionReads,
  family: F,
  scope: Parameters<ProjectionReads["members"]>[0],
): ReadonlyArray<{ readonly id: string; readonly value: FamilyValues[F] }> | undefined {
  const records: Array<{ readonly id: string; readonly value: FamilyValues[F] }> = [];
  for (const id of read.members(scope).ids) {
    const fact = read.fact(family, id);
    switch (fact.kind) {
      case "known":
        records.push({ id, value: fact.value });
        break;
      case "unknown":
        return undefined;
      case "withheld":
      case "deleted":
        break;
    }
  }
  return records;
}

const TIER_RANK = { stage: 0, production: 1 } as const;

/**
 * Mates as HQ lists them, an application's (`mates`) or the reader's in none (`ungroupedMates`):
 * its one list, each once, in its order. A member's birth and placement are HQ's records it names; a
 * placement that records no Mate is no Mate's, so an open birth on a plain project is drawn from its
 * birth.
 */
function matesListed(
  mates: ReadonlyArray<HqNavigationAppMate>,
  births: ReadonlyArray<HqBirthValue>,
  placements: ReadonlyArray<{ readonly id: string; readonly value: PlacementValue }>,
  visibilityOf: (projectId: string | null) => MenuMate["visibility"],
  appName: string | undefined,
): ReadonlyArray<MenuMate> {
  return mates.map((mate): MenuMate => {
    const birth =
      mate.birthId === undefined
        ? null
        : (births.find((candidate) => candidate.id === mate.birthId) ?? null);
    const placement =
      mate.projectId === null
        ? null
        : (placements.find(({ id, value }) => id === mate.projectId && value.mate != null)?.value ??
          null);
    const intent = birth === null ? undefined : readBirthIntent(birth.intent);
    return {
      kind: "mate",
      key: mate.key,
      projectId: mate.projectId,
      bornAt: mate.bornAt,
      birth,
      intent,
      placement,
      name: listedMateName(intent, placement, appName),
      automated: mate.automated,
      visibility: visibilityOf(mate.projectId),
    };
  });
}

/**
 * The Mates HQ lists that this build cannot read (`unreadMates`), listed from their placements, so
 * each keeps its row. One with no placement that holds a Mate, or the reader's own Chief, has none.
 */
function unreadMatesPlaced(
  unread: ReadonlyArray<string> | undefined,
  placements: ReadonlyArray<{ readonly id: string; readonly value: PlacementValue }>,
): ReadonlyArray<HqNavigationAppMate> {
  return (unread ?? []).flatMap((projectId) => {
    const placement = placements.find(({ id }) => id === projectId)?.value;
    if (placement?.mate == null || placement.person?.chief === "mine") return [];
    const { birthId, automated = false, bornAt = "" } = placement.mate;
    return [
      {
        key: birthId ?? projectId,
        projectId,
        automated,
        coming: false,
        bornAt,
        ...(birthId === undefined ? {} : { birthId }),
      },
    ];
  });
}

export const menuTree: Projection<string, MenuTree> = {
  name: "menuTree",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const people = read.derived(hqPersonFacts, orgId);
    const visibilityOf = (projectId: string | null): MenuMate["visibility"] =>
      projectId === null ? "unknown" : mateEntryVisibility(people[projectId]?.entry);
    const projectVisibilities = Object.fromEntries(
      Object.keys(people).flatMap((id) => {
        const visibility = visibilityOf(id);
        return visibility === "unknown" ? [] : [[id, visibility] as const];
      }),
    );
    const withVisibilities = (tree: Omit<MenuTree, "projectVisibilities">): MenuTree => ({
      ...tree,
      projectVisibilities,
    });
    const appsScope = hqAppsScope(orgId);
    const appsComplete = read.coverage(appsScope) === "complete";
    const refused =
      read.phase(linkKeys.hq(orgId)) === "refused" || read.phase(appsScope) === "refused";
    const unanswered = () =>
      withVisibilities(
        refused
          ? MENU_REFUSED
          : hqFirstAnswerFailing(read, orgId)
            ? MENU_UNREACHABLE
            : MENU_LOADING,
      );
    if (!appsComplete && read.members(appsScope).ids.length === 0) return unanswered();
    const placements = listed(read, "placement", placementsScope(orgId));
    const apps = listed(read, "hqApp", appsScope);
    const births = listed(read, "hqBirth", hqBirthsScope(orgId));
    const organization = read.fact("hqOrganization", orgId);
    if (
      placements === undefined ||
      apps === undefined ||
      births === undefined ||
      organization.kind !== "known" ||
      organization.value.ungroupedMates === undefined
    )
      return unanswered();
    const { ungroupedMates, unreadMates } = organization.value;
    const ungroupedBirths = births.map(({ value }) => value);
    // Every project HQ's navigation names, whatever it says of it.
    const named = new Set<string>([
      ...placements.map(({ id }) => id),
      ...ungroupedBirths.flatMap((birth) => (birth.projectId == null ? [] : [birth.projectId])),
    ]);
    // The projects of the Mates HQ lists in no application's list, its marked Chief among them
    // wherever it is placed: each is drawn there (or by the header), never as a plain member.
    const listedUngrouped = new Set([
      ...ungroupedMates.flatMap(({ projectId }) => projectId ?? []),
      ...(unreadMates ?? []),
    ]);
    type Membership =
      | { readonly word: "drawn"; readonly group: MenuGroup }
      | { readonly word: "empty" | "birth" | "not-known"; readonly id: string };
    const membership = apps.map(({ id, value: app }): Membership => {
      // Each environment's jobs in brief (navigation's), whole while a screen holds the application.
      const deploys = environmentsWithJobs(read, id);
      // Its structure from its own `structure:<appId>`, absent until that is read.
      const structure = knownStructure(read, id);
      const inApp = placements.filter(({ value }) => value.appId === id);
      for (const birth of structure?.births ?? [])
        if (birth.projectId != null) named.add(birth.projectId);
      const hiddenEnvironments = structure?.hiddenEnvironments ?? [];
      for (const hidden of hiddenEnvironments) named.add(hidden.id);
      const environments = (deploys?.environments ?? [])
        .map((environment, index) => ({ environment, index }))
        .sort(
          (left, right) =>
            TIER_RANK[left.environment.tier] - TIER_RANK[right.environment.tier] ||
            left.index - right.index,
        )
        .map(({ environment }): MenuEnvironment => {
          const projectId =
            environment.target.kind === "zerops" ? environment.target.projectId : null;
          if (projectId !== null) named.add(projectId);
          return {
            kind: "environment",
            key: environment.id,
            environment,
            projectId,
            placement: inApp.find((placed) => placed.id === projectId)?.value ?? null,
          };
        });
      const targets = new Set(environments.flatMap(({ projectId }) => projectId ?? []));
      const mates = matesListed(
        [...(structure?.mates ?? []), ...unreadMatesPlaced(structure?.unreadMates, inApp)],
        structure?.births ?? [],
        inApp,
        visibilityOf,
        app.name,
      );
      const held = new Set(mates.flatMap(({ projectId }) => projectId ?? []));
      const others = inApp
        .filter(
          ({ id: projectId }) =>
            !targets.has(projectId) && !held.has(projectId) && !listedUngrouped.has(projectId),
        )
        .sort((left, right) => left.id.localeCompare(right.id))
        .map(({ id: projectId, value }): MenuPlaced => ({
          kind: "placed",
          key: projectId,
          projectId,
          placement: value,
        }));
      const members: ReadonlyArray<MenuMember> = [...environments, ...others, ...mates];
      if (
        members.length > 0 ||
        deploys?.unreadEnvironments?.length ||
        structure?.unreadMates?.length ||
        hiddenEnvironments.length > 0 ||
        structure?.operation?.kind === "app_deletion"
      )
        return {
          word: "drawn",
          group: {
            id,
            name: app.name,
            createdAt: structure?.createdAt,
            hiddenEnvironments,
            members,
          },
        };
      if (
        deploys?.environments === undefined ||
        structure?.mates === undefined ||
        structure.births === undefined
      )
        return { word: "not-known", id };
      // The reader's own Chief can have an open birth without a row in the group.
      return { word: structure.births.length === 0 ? "empty" : "birth", id };
    });
    const groups = membership.flatMap((app) => (app.word === "drawn" ? [app.group] : []));
    groups.sort(
      (left, right) =>
        (right.createdAt ?? "").localeCompare(left.createdAt ?? "") ||
        left.id.localeCompare(right.id),
    );
    // The reader's own Chief is the menu's header, never a member.
    const ungrouped = matesListed(
      [
        ...ungroupedMates.filter((mate) => mate.chief !== true),
        ...unreadMatesPlaced(unreadMates, placements),
      ],
      ungroupedBirths,
      placements,
      visibilityOf,
      undefined,
    );
    const scope = projectsScope(orgId);
    const platform: ProjectValue[] = [];
    for (const projectId of read.members(scope).ids) {
      if (named.has(projectId)) continue;
      const project = read.fact("project", projectId);
      switch (project.kind) {
        case "known":
          platform.push(project.value);
          break;
        // Not read yet, or no longer the person's: nothing of it to offer.
        case "unknown":
        case "withheld":
        case "deleted":
          break;
      }
    }
    platform.sort(
      (left, right) =>
        (right.created ?? "").localeCompare(left.created ?? "") || left.id.localeCompare(right.id),
    );
    const complete =
      !refused && appsComplete && !membership.some((app) => app.word === "not-known");
    const contents = !complete
      ? "not-known"
      : unreadMates === undefined &&
          placements.length === 0 &&
          births.length === 0 &&
          membership.every((app) => app.word === "empty")
        ? "empty"
        : "present";
    return withVisibilities({
      state: "known",
      groups,
      ungrouped,
      platform,
      undrawn: appsComplete
        ? membership.flatMap((app) =>
            app.word === "empty" || app.word === "birth" ? [app.id] : [],
          )
        : [],
      contents: contents as Contents,
    });
  },
  equals: sameValue,
};

const membersOf = (tree: MenuTree): ReadonlyArray<MenuMember> => [
  ...tree.groups.flatMap((group) => group.members),
  ...tree.ungrouped,
];

/** Every project id the tree's members hold HQ's placement of: the rows HQ places. */
export function menuPlacedProjectIds(tree: MenuTree): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const member of membersOf(tree))
    if (member.placement !== null && member.projectId !== null) ids.add(member.projectId);
  return ids;
}

/** Each Mate member's key by its project: the key its row is drawn under, its birth's while it has one. */
export function menuMateKeys(tree: MenuTree): ReadonlyMap<string, string> {
  const keys = new Map<string, string>();
  for (const member of membersOf(tree))
    if (member.kind === "mate" && member.projectId !== null) keys.set(member.projectId, member.key);
  return keys;
}

/**
 * The application's hidden stages and productions its page asks read access to: all HQ names
 * while the person reaches none of its Zerops stages and productions, else none, since Who has
 * access already asks them in context. Mates, placed projects and outside productions reach none.
 */
export function accessAsksOf(group: MenuGroup): ReadonlyArray<HqHiddenEnvironment> {
  const reachesOne = group.members.some(
    (member) => member.kind === "environment" && member.environment.target.kind !== "outside",
  );
  return reachesOne ? NO_ASKS : group.hiddenEnvironments;
}

const NO_ASKS: ReadonlyArray<HqHiddenEnvironment> = [];

/** Open or listed by project HQ places, environments included; any other is absent. */
export function menuMateVisibilities(tree: MenuTree): ReadonlyMap<string, MateVisibility> {
  return new Map(Object.entries(tree.projectVisibilities));
}
