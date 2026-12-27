/**
 * A work's door: the one module a surface imports for an answer about one application's changes
 * and tasks. Each export answers one question by its key and reads its own inputs; what it is made
 * of stays in this directory.
 *
 * @module data/projections/work
 */
import { mateDetailDemand, mateDetailOwner, mateRunsRead } from "../../families/hqMateDetail.ts";
import { hqAppDetailScope } from "../../families/hqAppDetail.ts";
import { appMateDetailOwners, hqNavigationStructure } from "../hqNavigation.ts";
import type { ProcessCrew, ProcessMate } from "../../../zerops/work/processSteps.ts";
import { applicationLadder } from "../../../zerops/applicationLadder.ts";
import { previewCheckUsualMs } from "../../../zerops/partLook.ts";
import {
  calledParts,
  changeCardLinks,
  copyFollow,
  mainPreviewBuilds,
  mainPreviewRuns,
  mergedCardLinks,
  openCopyAt,
  placeSites,
  releaseEffectParts,
  stageBehindRepos,
  stoppedMateParts,
  turnParts,
  type TurnPart,
  type ChangeCardLinks,
  type MergedCardMain,
  type CopyFollow,
  type ChangeSites,
  type ReleaseEffectParts,
  runsAtDoors,
  type AwaitsAddress,
  type StageHold,
  type TurnService,
} from "../../../zerops/changeSites.ts";
import {
  mainPreviewReport,
  mainPreviewBehindBy,
  mainPreviewStanding,
  mainPreviewUnrun,
  mergedMainStanding,
  type MergedMainStanding,
  type MainPreviewReport,
  type MainPreviewStanding,
} from "../../../zerops/mainPreview.ts";
import { changeStandingLine } from "../../../zerops/mateNextStep.ts";
import { nextReleaseStanding, type NextReleaseStanding } from "../../../zerops/nextReleaseLinks.ts";
import { serviceStands } from "../../../zerops/platformStatus.ts";
import type { ChangePlacement } from "../../../zerops/changeStatus.ts";
import type { ZeropsOrganization } from "../../../zerops/api/account.ts";
import type { MateMessageAbout } from "@t3tools/contracts";
import {
  changeLandings,
  mainLineOf,
  mainMergesOf,
  type HqChange,
  type HqRun,
} from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { changeWorkKey, workReference } from "@t3tools/shared/hqWork";
import type { ChangeReleaseHistory } from "../../../zerops/changeHistory.ts";
import {
  stepStanding,
  type WorkNextRelease,
  type WorkStanding,
} from "../../../zerops/work/workCard.ts";
import { hqMateOffers } from "../../../zerops/hq/placement.ts";
import { isMergedChange } from "../../../zerops/projectFlow.ts";
import { type SharedHold, workStep } from "../../../zerops/work/workStep.ts";
import { workTitleOf } from "../../../zerops/work/workTitle.ts";
import { draftAtWork, type DraftWork } from "../../../zerops/work/turnSubject.ts";
import type { WorkRungTone } from "../../../zerops/work/workLadder.ts";
import { type ChangeSituation, inMatesHands } from "../../../zerops/work/changeNow.ts";
import { releaseMeter, rolloutStepsOf } from "../../../zerops/work/releaseSteps.ts";
import {
  hqAppChangesScope,
  knownAppChanges,
  knownStructure,
  matePartsScope,
  placementsScope,
} from "../../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { appOpenChanges, openChangesListed } from "../appOpenChanges.ts";
import { appWork } from "../appWork.ts";
import { boardOffers } from "../boardOffers.ts";
import { inventoryPlacementStatus } from "../inventory.ts";
import { mateBoardPutOf } from "../mateBoardPut.ts";
import { gateOfMerged } from "../project/mergedGate.ts";
import { sameValue } from "../equal.ts";
import { hqAppDetail, mainHeadsOf, mateTierHosts } from "../hqAppDetail.ts";
import {
  mateRow,
  matesStopped,
  mateStageOf,
  projectMates,
  projectMatesInOrder,
  readerReach,
  type HqVerb,
} from "../mate/index.ts";
import { hqVerb } from "../mate/mateState.ts";
import { mateCardsOf, type MateCardFacts, type MateCardsRead } from "../mate/mateCard.ts";
import { hqProjectPerson } from "../hqProjectPeople.ts";
import { platformCapabilities, platformMembership } from "../platformCapabilities.ts";
// The place door draws the project's step, which reads Needs you, which reads this door's marks:
// these two read their own modules, so the doors form no cycle.
import { productionPlaceOf as productionPlace } from "../place/productionPlace.ts";
import { addressesOfPlace as placePage, placeDoors } from "../place/applicationPlaces.ts";
import type { PublicAddress } from "../../../zerops/placeAddresses.ts";
import { spendTotalsOfPlaces as placeSpendTotals } from "../place/placeSpend.ts";
import { projectServices } from "../services.ts";
import { releasesLanded } from "../releasesEnded.ts";
import { zeropsPeople, zeropsViewerId } from "../zeropsPeople.ts";
import { knownWorkState, type WorkStop } from "../../../zerops/phaseWords.ts";
import { mateCrewsAtWork, mateTurnsAtWork } from "./atWork.ts";
import type { DevWorkFacts, DevWorkKey } from "./devWork.ts";
import { draftMarkOf } from "./draftMark.ts";
import type { ChangeFold } from "../../../zerops/work/changeFold.ts";
import { noticeQuoteOf } from "./noticeQuote.ts";
import { siteBuildsDemand, sitesWithBuilds, turnPartsWithBuilds } from "./siteBuilds.ts";
import { setupChangeOf, workChangesOf, workFoldsOf, workUnreadOf } from "./workReading.ts";
import {
  changeSheetSourcesOf,
  type ChangeSheetKey,
  type ChangeSheetSources,
} from "./changeSheet.ts";

export type { ChangeSheetKey, ChangeSheetSources } from "./changeSheet.ts";
export type { NextReleaseStanding } from "../../../zerops/nextReleaseLinks.ts";
export type { ChangeFold } from "../../../zerops/work/changeFold.ts";

/** A change as its card draws it: a navigation row or, once navigation dropped it, its detail record. */
export type WorkChange = (HqNavigationChange | HqChange) & {
  /** HQ's Work verdict: its detail record's, which navigation never carries. */
  readonly work?: HqChange["work"] | undefined;
  readonly mergedAt?: HqChange["mergedAt"] | undefined;
  /** Its way through Production's releases (`changeReleaseHistory`). */
  readonly releases?: ChangeReleaseHistory | undefined;
  /** The application's next release and how far it is on its way: the tag a merged change goes out in. */
  readonly nextRelease?: WorkNextRelease | undefined;
  /** The Board task HQ links it to: its chapter, where its card stands. */
  readonly task?: HqChange["task"];
  /** The titles of the Drafts it holds, by number. */
  readonly named?: Readonly<Record<number, string>> | undefined;
  /**
   * Its Mate is at work on it (`draftAtWork`), as its conversations' rows and HQ's report of their
   * copies say: known to be changing it, or its copy's conversation goes on.
   */
  readonly atWork?: DraftWork | undefined;
  /** The crew whose run works in it now (`mateCrewsAtWork`): its next step is the crew's. */
  readonly crew?: ProcessCrew | undefined;
  /**
   * Navigation no longer lists it open while its detail record does not say it ended yet: its
   * merge goes through, and it stands merging until the record says how it ended.
   */
  readonly ending?: true | undefined;
  /** Its work went into another change (`appChangeFolds`): that change's card carries it. */
  readonly fold?: ChangeFold | undefined;
};

/** An application whose changes are placed. */
export interface ChangePlacementKey {
  readonly orgId: string;
  readonly appId: string;
}

/**
 * Where the application places a change: the ladder its environments make and the environments
 * themselves, as HQ's navigation delivers them.
 */
export const changePlacement: Projection<ChangePlacementKey, ChangePlacement> = {
  name: "changePlacement",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, { orgId, appId }) => {
    const environments = read.derived(appEnvironments, { orgId, appId });
    return {
      ladder: applicationLadder(environments),
      environments: environments.environments,
    };
  },
  equals: sameValue,
};

/**
 * The application's next release as its Work answer plans it, and how far it is on its way as its
 * steps stand in Production as HQ says them (`releaseMeter`): the tag a merged change goes out in. Holds the
 * application's Work while drawn.
 */
export const nextRelease: Projection<
  { readonly orgId: string; readonly appId: string },
  WorkNextRelease
> = {
  name: "nextRelease",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, key) => {
    const work = read.derived(appWork, key).answer?.release;
    // On its way as the Merged gate says it, the one answer the app bar's Release reads too.
    const gate = read.derived(gateOfMerged, key);
    const inFlight = gate.g === "releasing" ? gate.version : null;
    const release = work === undefined ? undefined : { ...work, inFlight };
    // HQ's steps of the next release in production while it is on its way: a merged change's line measures it.
    const steps =
      inFlight === null
        ? undefined
        : rolloutStepsOf(read.derived(productionPlace, key)?.release, inFlight);
    return { release, meter: releaseMeter(steps) };
  },
  equals: sameValue,
  demand: (_read, { appId }) => [{ family: "hqAppWork", ownerId: appId }],
};

/**
 * `work.state`, `work.holder`, `work.merger`, `work.release`, `work.reach`, `mate.face`,
 * `project.places` · HQ's detail of the application and its navigation,
 * its environments, the Work answer's next release and the releases that ended, the Mate's row and
 * conversations, and the organization's people · what a change's sheet reads beside the change's
 * own record: its Mate's name and face, who everyone is, where a merge delivers it, the release
 * that may carry it or carried it, whether its Mate is at work on it,
 * the repositories whose mirror is paused and the changes its notes may name. The sheet joins them
 * with its tab through `changeSheetOf`. Holds the application's Work while drawn.
 */
export const changeSheet: Projection<ChangeSheetKey, ChangeSheetSources> = {
  name: "changeSheet",
  keyOf: ({ orgId, appId, mateProjectId, number, viewer }) =>
    JSON.stringify([orgId, appId, mateProjectId, number, viewer]),
  derive: (read, key) => ({
    ...changeSheetSourcesOf(read, key),
    fold: read.derived(appChangeFolds, { orgId: key.orgId, appId: key.appId })[key.number],
    nextRelease: read.derived(nextRelease, { orgId: key.orgId, appId: key.appId }),
    links: read.derived(changeCardLinksOf, {
      orgId: key.orgId,
      appId: key.appId,
      mateProjectId: key.mateProjectId,
      number: key.number,
    }),
    copyAt: changeCopyAt(read, key),
  }),
  equals: sameValue,
  // What its card holds too, so the sheet and the card say the same of its parts.
  demand: (read, { orgId, appId, mateProjectId, number }) => [
    ...(nextRelease.demand?.(read, { orgId, appId }) ?? []),
    ...(changeCardLinksOf.demand?.(read, { orgId, appId, mateProjectId, number }) ?? []),
  ],
};

/** The parts the application's changes' Preview builds say another part calls (`calledParts`). */
const appCalledParts = (read: ProjectionReads, orgId: string, appId: string) =>
  calledParts(
    (read.derived(hqAppDetail, { orgId, appId }).changes ?? []).map(
      ({ previewBuild }) => previewBuild,
    ),
  );

/** Zerops lists the Mate stopped (`matesStopped`): its runs report says nothing runs now. */
const mateStopped = (read: ProjectionReads, orgId: string, projectId: string): boolean =>
  read.derived(matesStopped, orgId)[projectId] === true;

/** Where a change's open copy runs, by its runs' own slot (`openCopyAt`); unknown while unread. */
function changeCopyAt(
  read: ProjectionReads,
  { orgId, appId, mateProjectId, number }: ChangeSitesKey,
): "draft" | "preview" | undefined {
  const change = read
    .derived(hqAppDetail, { orgId, appId })
    .changes?.find((candidate) => candidate.number === number);
  const runs = mateRunsRead(read, mateProjectId, { orgId, appId });
  return change === undefined || !runs.known ? undefined : openCopyAt(change.open, runs.runs?.runs);
}

/**
 * Where each open change of an application runs its open copy, by number (`openCopyAt`), from
 * each change's own Mate's runs report: for the surfaces that list an application's changes (the
 * Board), as a change's sheet reads it for one. A change whose runs are unread is absent.
 */
export const appChangeCopies: Projection<
  { readonly orgId: string; readonly appId: string },
  Readonly<Record<number, "draft" | "preview">>
> = {
  name: "appChangeCopies",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, { orgId, appId }) => {
    const copies: Record<number, "draft" | "preview"> = {};
    for (const change of read.derived(hqAppDetail, { orgId, appId }).changes ?? []) {
      const at = changeCopyAt(read, {
        orgId,
        appId,
        mateProjectId: change.mateProjectId,
        number: change.number,
      });
      if (at !== undefined) copies[change.number] = at;
    }
    return copies;
  },
  equals: sameValue,
  demand: (read, { orgId, appId }) => appMateDetailDemands(read, orgId, appId),
};

/** One change of one application, and the Mate whose runs report says where it runs. */
export interface ChangeSitesKey {
  readonly orgId: string;
  readonly appId: string;
  readonly mateProjectId: string;
  readonly number: number;
}

/** What a Mate's project says of its services' public addresses, by hostname. */
interface MateDoors {
  /** A door there that serves nothing yet: its address is on its way. */
  readonly awaits: AwaitsAddress;
  /** Where a service answers now, its live door's address; none where it has none. */
  readonly doorOf: (host: string) => string | undefined;
}

const NO_DOORS: MateDoors = { awaits: () => false, doorOf: () => undefined };

/**
 * The doors of a Mate's project, one per service (`placeDoors` of `placePage`, the one address
 * rule): zcp reports only what it serves itself, so a server started by hand and an own domain are
 * told only here. Read only when a part asks; none while the project is unread.
 */
function mateDoors(read: ProjectionReads, orgId: string, projectId: string): MateDoors {
  let doors: ReadonlyMap<string, PublicAddress> | undefined;
  const doorAt = (host: string) =>
    (doors ??= new Map(
      placeDoors(read.derived(placePage, { orgId, projectId }).addresses).map((door) => [
        door.service,
        door,
      ]),
    )).get(host);
  return {
    awaits: (host) => doorAt(host)?.state === "pending",
    doorOf: (host) => {
      const door = doorAt(host);
      return door?.open === true ? door.url : undefined;
    },
  };
}

/** What a change's card shows of where it runs (`changeCardLinksOf`), its Mate's doors as given. */
function cardLinksAt(
  read: ProjectionReads,
  { orgId, appId, mateProjectId, number }: ChangeSitesKey,
  doors: MateDoors,
): ChangeCardLinks | undefined {
  const detail = read.derived(hqAppDetail, { orgId, appId });
  const change = detail.changes?.find((candidate) => candidate.number === number);
  const runs = mateRunsRead(read, mateProjectId, { orgId, appId });
  if (change === undefined || !runs.known) return undefined;
  const order = {
    frontDoor: knownStructure(read, appId)?.frontDoor,
    called: appCalledParts(read, orgId, appId),
  };
  if (isMergedChange(change)) {
    const main = mergedMainRead(read, { orgId, appId, mateProjectId, number });
    // A stopped Mate's main builds nothing and opens nothing.
    return main === undefined || mateStopped(read, orgId, mateProjectId)
      ? { kind: "none" }
      : mergedCardLinks(change, runs.runs?.runs, main, doors.awaits, order);
  }
  const links = changeCardLinks(
    change,
    runsAtDoors(runs.runs?.runs, doors.doorOf),
    doors.awaits,
    order,
  );
  return links.kind === "none" || !mateStopped(read, orgId, mateProjectId)
    ? links
    : { ...links, parts: stoppedMateParts(links.parts) };
}

/**
 * A part runs, or may, and its Mate's report gives it no address: its project's doors are worth
 * reading, also once they gave it one.
 */
function unaddressed(read: ProjectionReads, key: ChangeSitesKey): boolean {
  const links = cardLinksAt(read, key, NO_DOORS);
  return (
    links?.kind === "copy" &&
    links.parts.some(
      ({ mark, address }) => (mark === "running" || mark === "unknown") && address === undefined,
    )
  );
}

/**
 * What a change's card shows of where it runs (`changeCardLinks`): its record in the application's
 * detail says what it offers to open and how its build stands, its Mate's runs report which runs
 * those are; one the report gives no address opens at its service's own public address, and says it
 * has none yet only while that is on its way (`mateDoors`); its tiles in the order the application's front door and its
 * Preview builds' calls give (`PartOrder`). Merged, its Mate's main once that runs it, its own copies
 * until then (`mergedCardLinks`). None until both are read. Holds the application's detail; while
 * the report gives one of its parts no address, or main is on its way to it, what its Mate's
 * project's addresses are read from (`placePage`).
 */
export const changeCardLinksOf: Projection<ChangeSitesKey, ChangeCardLinks | undefined> = {
  name: "changeCardLinksOf",
  keyOf: ({ orgId, appId, mateProjectId, number }) =>
    JSON.stringify([orgId, appId, mateProjectId, number]),
  derive: (read, key) => cardLinksAt(read, key, mateDoors(read, key.orgId, key.mateProjectId)),
  equals: sameValue,
  demand: (read, key) => {
    const links = read.derived(changeCardLinksOf, key);
    return [
      { family: "hqAppDetail", ownerId: key.appId },
      mateDetailDemand(mateDetailOwner(key.mateProjectId, key.appId)),
      ...(links?.kind === "copy" &&
      links.place !== "main" &&
      (links.main === "building" || unaddressed(read, key))
        ? (placePage.demand?.(read, { orgId: key.orgId, projectId: key.mateProjectId }) ?? [])
        : []),
    ];
  },
};

/**
 * A merged change's Mate's main runs, each repository's main it merged into, and how its merge
 * stands on them. None before it merged or while its runs are unread.
 */
function mergedMainRead(
  read: ProjectionReads,
  { orgId, appId, mateProjectId, number }: ChangeSitesKey,
): MergedCardMain | undefined {
  const changes = read.derived(hqAppDetail, { orgId, appId }).changes;
  const change = changes?.find((candidate) => candidate.number === number);
  if (change === undefined) return undefined;
  // A landing in a repository is its merge there: none before it merged.
  const merges = new Map(changeLandings(change).map(({ repo, sha }) => [repo, sha]));
  if (merges.size === 0) return undefined;
  const main = mateMainRead(read, orgId, appId, mateProjectId);
  if (main.kind === "unread") return undefined;
  const lines = new Map(
    [...merges.keys()].map((repo) => [
      repo,
      mainLineOf(
        mainMergesOf(changes, repo).map(({ sha }) => sha),
        main.heads.get(repo),
      ),
    ]),
  );
  return {
    runs: main.runs,
    lines,
    standing: mergedMainStanding(merges, main.runs, lines, main.stage),
  };
}

/**
 * Where a merged change stands on its Mate's main preview (`mergedMainStanding`): from its merge in
 * each repository, its Mate's main runs, each repository's main as the application's changes and
 * heads tell it (`mainLineOf`) and its stage. None before it merged or while its runs are unread.
 */
export const mergedMainOf: Projection<ChangeSitesKey, MergedMainStanding | undefined> = {
  name: "mergedMainOf",
  keyOf: ({ orgId, appId, mateProjectId, number }) =>
    JSON.stringify([orgId, appId, mateProjectId, number]),
  derive: (read, key) => mergedMainRead(read, key)?.standing,
  equals: sameValue,
  demand: (_read, { appId, mateProjectId }) => [
    { family: "hqAppDetail", ownerId: appId },
    mateDetailDemand(mateDetailOwner(mateProjectId, appId)),
  ],
};

/** A change's Draft copy a browser was opened on: the change, and the part the copy served. */
export interface CopyFollowKey {
  readonly orgId: string;
  readonly appId: string;
  readonly number: number;
  readonly part: string | undefined;
}

/** The followed change's record and its card's key: its Mate is the one its record names. */
function followedChange(read: ProjectionReads, { orgId, appId, number }: CopyFollowKey) {
  const change = read
    .derived(hqAppDetail, { orgId, appId })
    .changes?.find((candidate) => candidate.number === number);
  if (change === undefined) return undefined;
  const sites: ChangeSitesKey = { orgId, appId, mateProjectId: change.mateProjectId, number };
  return { change, sites };
}

/**
 * Where a browser opened on a change's Draft copy goes once the copy no longer serves it
 * (`copyFollow`): what the change's card offers now (`changeCardLinksOf`) and, once merged, its
 * Mate's main previews while they run the merge (`mergedMainOf`). None until those are read.
 */
export const copyFollowOf: Projection<CopyFollowKey, CopyFollow | undefined> = {
  name: "copyFollowOf",
  keyOf: ({ orgId, appId, number, part }) => JSON.stringify([orgId, appId, number, part ?? null]),
  derive: (read, key) => {
    const followed = followedChange(read, key);
    if (followed === undefined) return undefined;
    const { change, sites } = followed;
    const links = read.derived(changeCardLinksOf, sites);
    const runs = mateRunsRead(read, sites.mateProjectId, { orgId: key.orgId, appId: key.appId });
    if (links === undefined || !runs.known) return undefined;
    const main = mateMainRead(read, key.orgId, key.appId, sites.mateProjectId);
    return copyFollow({
      change,
      runs: runsAtDoors(runs.runs?.runs, mateDoors(read, key.orgId, sites.mateProjectId).doorOf),
      links,
      part: key.part,
      mergedMain:
        main.kind === "read" && read.derived(mergedMainOf, sites) === "includes"
          ? main.runs
          : undefined,
      order: {
        frontDoor: knownStructure(read, key.appId)?.frontDoor,
        called: appCalledParts(read, key.orgId, key.appId),
      },
    });
  },
  equals: sameValue,
  demand: (read, key) => {
    const sites = followedChange(read, key)?.sites;
    return sites === undefined
      ? [{ family: "hqAppDetail", ownerId: key.appId }]
      : [
          ...(changeCardLinksOf.demand?.(read, sites) ?? []),
          ...(mergedMainOf.demand?.(read, sites) ?? []),
        ];
  },
};

/**
 * The services a turn left running, whose run it was (its Mate and application, where known), the
 * changes whose cards its conversation draws, by number, and those of them the turn itself left.
 */
export interface TurnPartsKey {
  readonly orgId: string | undefined;
  readonly projectId: string | undefined;
  readonly groupId: string | undefined;
  readonly services: ReadonlyArray<TurnService>;
  readonly changes: ReadonlyArray<number>;
  readonly own: ReadonlyArray<number>;
}

/** A turn's part tiles, and whether everything they are drawn from is read. */
export interface TurnPartsRead {
  readonly parts: ReadonlyArray<TurnPart>;
  /** The Mate's runs report has come, and the application's detail its cards' parts are read from. */
  readonly read: boolean;
}

const NOTHING_DRAWN: ReadonlySet<string> = new Set();

/** The runs report of the Mate a turn's parts are read from; none while it is unread. */
const turnRuns = (read: ProjectionReads, { orgId, projectId, groupId }: TurnPartsKey) => {
  if (projectId === undefined) return undefined;
  const report = mateRunsRead(
    read,
    projectId,
    orgId === undefined ? undefined : { orgId, appId: groupId },
  );
  return report.known ? report.runs?.runs : undefined;
};

/** Whether one of a turn's services runs main: its setup stood it up so, or the runs report says it. */
const turnRunsMain = (
  services: ReadonlyArray<TurnService>,
  runs: ReadonlyArray<HqRun> | undefined,
): boolean =>
  services.some(
    ({ main, hostname }) =>
      main === true ||
      runs?.some(({ slot, host }) => slot === "main" && host === hostname) === true,
  );

/**
 * `mate.parts` · the Mate's runs report, the application's detail and its project's builds · the
 * part tiles a turn's report draws (`turnParts`): the services it left running, without those a
 * change's card in the conversation draws (`changeCardLinksOf`), each in its run's state and, while it
 * builds, with its build, as those cards draw theirs. One that runs main is **Open app**'s own tile
 * (`mateMainRead`), and the one the turn's setup stood up on main stays under its answer whatever a
 * later change's card draws beside its Draft. While the runs report is unread, every service stands
 * as the turn saw it. Holds the application's detail while a card stands or a part runs main, and
 * the Mate's project's services while a part builds.
 */
export const turnPartsOf: Projection<TurnPartsKey, TurnPartsRead> = {
  name: "turnPartsOf",
  keyOf: ({ orgId, projectId, groupId, services, changes, own }) =>
    JSON.stringify([orgId ?? null, projectId ?? null, groupId ?? null, services, changes, own]),
  derive: (read, { orgId, projectId, groupId, services, changes, own }) => {
    // Whose run it is unknown, each service stands as the turn saw it, with nothing to open.
    if (projectId === undefined)
      return { parts: turnParts(services, undefined, undefined, NOTHING_DRAWN), read: true };
    const place = groupId === undefined ? undefined : { groupId, mateProjectId: projectId };
    const report = mateRunsRead(
      read,
      projectId,
      orgId === undefined ? undefined : { orgId, appId: groupId },
    );
    // Unread, its runs say nothing yet: each service stands as the turn saw it. A Mate HQ took
    // away or denies is read: nothing more comes.
    if (!report.known) {
      const told = read.fact("mateParts", projectId).kind;
      return {
        parts: turnParts(services, undefined, place, NOTHING_DRAWN),
        read: told !== "unknown" && told !== "known",
      };
    }
    const runs = report.runs?.runs;
    if (orgId === undefined || groupId === undefined)
      return { parts: turnParts(services, runs, place, NOTHING_DRAWN), read: true };
    const detail = read.derived(hqAppDetail, { orgId, appId: groupId });
    const stood = new Set(services.flatMap(({ main, hostname }) => (main ? [hostname] : [])));
    const drawn = new Set(
      changes.flatMap((number) => {
        const links = read.derived(changeCardLinksOf, {
          orgId,
          appId: groupId,
          mateProjectId: projectId,
          number,
        });
        return links === undefined || links.kind === "none"
          ? []
          : links.parts.flatMap(({ key }) =>
              stood.has(key) && !own.includes(number) ? [] : [key],
            );
      }),
    );
    const onMain = turnRunsMain(services, runs);
    const main = onMain ? mateMainRead(read, orgId, groupId, projectId) : undefined;
    const mains = main?.kind === "read" ? (main.part.sites?.changed ?? []) : undefined;
    const parts = turnPartsWithBuilds(read, turnParts(services, runs, place, drawn, mains), {
      orgId,
      mateProjectId: projectId,
      runs,
      changes: detail.changes,
    });
    // A card's parts and main's come with the detail: a tile a card takes would leave under the reader.
    const cardsRead =
      (changes.length === 0 && !onMain) || detail.read === "read" || detail.failure !== null;
    return {
      parts: mateStopped(read, orgId, projectId) ? stoppedMateParts(parts) : parts,
      read: cardsRead,
    };
  },
  equals: sameValue,
  demand: (read, key) => {
    const { orgId, projectId, groupId } = key;
    if (orgId === undefined || projectId === undefined || groupId === undefined) return [];
    return [
      ...(key.changes.length === 0 && !turnRunsMain(key.services, turnRuns(read, key))
        ? []
        : [{ family: "hqAppDetail" as const, ownerId: groupId }]),
      mateDetailDemand(mateDetailOwner(projectId, groupId)),
      ...siteBuildsDemand(read, read.derived(turnPartsOf, key).parts, {
        orgId,
        mateProjectId: projectId,
      }),
    ];
  },
};

/** One application's next release, as its project page and its release's sheet read it. */
export interface NextReleaseKey {
  readonly orgId: string;
  readonly appId: string;
  /** Who reads it: what production runs is theirs to see. */
  readonly viewer: ZeropsOrganization | undefined;
}

/** The next release: where it stands against Live, and where it runs. */
export interface NextReleaseLinks {
  /** Against Live (`nextReleaseStanding`); none while HQ's Work on the application is unread. */
  readonly standing: NextReleaseStanding | undefined;
  /**
   * Where it runs: the Stage that follows main, its tiles its doors; else nowhere (`none`),
   * `reading` while HQ has not told the application's places, so a Stage may yet stand.
   */
  readonly where:
    | {
        readonly kind: "stage";
        /** Its Zerops project; none for a Stage HQ pushes to by Git. */
        readonly projectId: string | undefined;
        readonly sites: ChangeSites | undefined;
      }
    | { readonly kind: "none"; readonly reading: boolean };
}

/**
 * `release.carries`, `release.live`, `project.stages` · HQ's Work on the application, its
 * environments and the Stage's addresses · the next release, everything merged and not live:
 * against Live, and the Stage that follows main where the application has one, which every surface
 * opens it by. The project page and the release's sheet read this one answer. Holds the
 * application's Work and detail.
 */
export const nextReleaseLinksOf: Projection<NextReleaseKey, NextReleaseLinks> = {
  name: "nextReleaseLinksOf",
  keyOf: ({ orgId, appId, viewer }) => JSON.stringify([orgId, appId, viewer]),
  derive: (read, { orgId, appId }) => {
    const standing = nextReleaseStanding(read.derived(appWork, { orgId, appId }).answer);
    const environments = read.derived(appEnvironments, { orgId, appId });
    const [stage] = applicationLadder(environments).mainStages;
    if (stage !== undefined) {
      const projectId = stage.target.kind === "zerops" ? stage.target.projectId : undefined;
      const open =
        projectId === undefined ? [] : read.derived(placePage, { orgId, projectId }).open;
      return {
        standing,
        where: {
          kind: "stage",
          projectId,
          sites: placeSites(
            "stage",
            placeDoors(open),
            { groupId: appId, mateProjectId: undefined },
            appCalledParts(read, orgId, appId),
            projectId === undefined ? undefined : { projectId, addresses: open },
          ),
        },
      };
    }
    return {
      standing,
      where: { kind: "none", reading: environments.environments === undefined },
    };
  },
  equals: sameValue,
  demand: (read, { orgId, appId }) => {
    const [stage] = applicationLadder(read.derived(appEnvironments, { orgId, appId })).mainStages;
    return [
      { family: "hqAppDetail", ownerId: appId },
      { family: "hqAppWork", ownerId: appId },
      // Its Stage's addresses, read from that project's own services and routings (`placePage`).
      ...(stage?.target.kind === "zerops"
        ? (placePage.demand?.(read, { orgId, projectId: stage.target.projectId }) ?? [])
        : []),
    ];
  },
};

/**
 * A Mate's main preview as its runs report says it, judged against main's heads and its stage:
 * `unread` while the report is not held, `reading` while it may still come, from its detail or
 * from navigation's list until that list is whole without it (a Mate it lists none for has no
 * main preview).
 */
function mateMainRead(
  read: ProjectionReads,
  orgId: string,
  appId: string,
  projectId: string,
):
  | { readonly kind: "unread"; readonly reading: boolean }
  | {
      readonly kind: "read";
      readonly part: MainPreviewReport;
      /** Its main runs the Mate tier on main declares (`mainPreviewRuns`). */
      readonly runs: ReadonlyArray<HqRun>;
      readonly heads: ReadonlyMap<string, string>;
      readonly stage: StageHold | undefined;
    } {
  const parts = mateRunsRead(read, projectId, { orgId, appId });
  if (!parts.known)
    return {
      kind: "unread",
      reading: !(
        read.fact("mateParts", projectId).kind === "unknown" &&
        read.coverage(matePartsScope(orgId)) === "complete"
      ),
    };
  const detail = read.derived(hqAppDetail, { orgId, appId });
  const heads = mainHeadsOf(detail);
  const all = parts.runs?.runs;
  const runs = mainPreviewRuns(all, mateTierHosts(detail));
  const stage = read.derived(mateStageOf, { projectId });
  const part = mainPreviewReport(
    runs,
    heads,
    { groupId: appId, mateProjectId: projectId },
    appCalledParts(read, orgId, appId),
    stage,
  );
  const sites = sitesWithBuilds(read, part.sites, {
    orgId,
    mateProjectId: projectId,
    runs: all,
    changes: detail.changes,
  });
  return {
    kind: "read",
    part: {
      ...part,
      sites:
        sites === undefined || !mateStopped(read, orgId, projectId)
          ? sites
          : {
              ...sites,
              changed: stoppedMateParts(sites.changed),
              unchanged: stoppedMateParts(sites.unchanged),
            },
    },
    runs,
    heads,
    stage,
  };
}

/** One Mate's main preview, in its application. */
export interface MateMainPreviewKey {
  readonly orgId: string;
  readonly appId: string;
  readonly mateProjectId: string;
}

/** A Mate's main preview as its card's pop and its page draw it. */
export interface MateMainPreviewRead {
  /** The Mate's name, as its project's Mates list it. */
  readonly name: string;
  /** How it stands (`mainPreviewStanding`). */
  readonly standing: MainPreviewStanding;
  /** Its tiles (`mateMainSites`); none where no part has an address or is on its way to one. */
  readonly sites: ChangeSites | undefined;
  /** Its Update, where its stage's state allows one (`stage.may`), as HQ offers the reader the Mate's record it writes. */
  readonly update: HqVerb;
  /** Behind main: the merged changes it lacks (`mainPreviewBehindBy`); none where not counted. */
  readonly behindBy?: number | undefined;
  /** Nothing runs, though main holds code, and why (`mainPreviewUnrun`). */
  readonly unrun?: "noPart" | "notYet" | undefined;
}

/**
 * `mate.runs`, `mate.stage` · the Mate's runs report, its placement's stage and its application's
 * main heads · one Mate's main preview, Stage or no Stage: how it stands, its tiles, and whether
 * the reader may update it. Its card's pop and its own page read this one answer.
 */
export const mateMainPreviewOf: Projection<MateMainPreviewKey, MateMainPreviewRead> = {
  name: "mateMainPreviewOf",
  keyOf: ({ orgId, appId, mateProjectId }) => JSON.stringify([orgId, appId, mateProjectId]),
  derive: (read, { orgId, appId, mateProjectId }) => {
    const name =
      read
        .derived(projectMates, { orgId, groupId: appId })
        ?.find(({ projectId }) => projectId === mateProjectId)?.name ?? "";
    const placement = read.fact("placement", mateProjectId);
    const structure = read.derived(hqNavigationStructure, orgId);
    const offers = structure === null ? undefined : hqMateOffers(structure, mateProjectId);
    const update =
      placement.kind === "known" &&
      placement.value.mate?.stage?.may.includes("update") === true &&
      offers?.held === true
        ? hqVerb(offers.edit)
        : "no";
    const main = mateMainRead(read, orgId, appId, mateProjectId);
    if (main.kind === "unread") {
      if (main.reading) return { name, standing: "reading", sites: undefined, update };
      const { repos, changes, recipes } = read.derived(hqAppDetail, { orgId, appId });
      const unrun = mainPreviewUnrun(repos, changes, recipes.mate);
      return {
        name,
        standing: "none",
        sites: undefined,
        update,
        ...(unrun === undefined ? {} : { unrun }),
      };
    }
    const behindRepos = stageBehindRepos(main.stage);
    const detail = read.derived(hqAppDetail, { orgId, appId });
    const standing = mainPreviewStanding({
      stopped: mateStopped(read, orgId, mateProjectId),
      reading: false,
      runs: main.part.runs,
      behind: behindRepos.length > 0,
      failure: main.part.failure,
      builds: mainPreviewBuilds(main.runs),
      told: main.runs.every(({ slot, state }) => slot !== "main" || state !== "unknown"),
    });
    const unrun =
      standing === "none"
        ? mainPreviewUnrun(detail.repos, detail.changes, detail.recipes.mate)
        : undefined;
    return {
      name,
      standing,
      sites: main.part.sites,
      update,
      behindBy:
        standing === "behind"
          ? mainPreviewBehindBy(behindRepos, main.runs, detail.changes)
          : undefined,
      ...(unrun === undefined ? {} : { unrun }),
    };
  },
  equals: sameValue,
  demand: (read, { orgId, appId, mateProjectId }) => [
    { family: "hqAppDetail", ownerId: appId },
    mateDetailDemand(mateDetailOwner(mateProjectId, appId)),
    // What names its parts' builds, while one builds (`sitesWithBuilds`).
    ...siteBuildsDemand(
      read,
      read.derived(mateMainPreviewOf, { orgId, appId, mateProjectId }).sites?.changed ?? [],
      {
        orgId,
        mateProjectId,
      },
    ),
  ],
};

/**
 * What users have (`placeSites`): Production's doors, as the platform serves them (`placePage`),
 * where every address opens (the live release's sheet); none without a Production on Zerops or
 * before its addresses are read.
 */
export const productionSitesOf: Projection<
  { readonly orgId: string; readonly appId: string },
  ChangeSites | undefined
> = {
  name: "productionSitesOf",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, { orgId, appId }) => {
    const production = read.derived(productionPlace, { orgId, appId });
    if (production?.target.kind !== "zerops") return undefined;
    const place = read.derived(placePage, { orgId, projectId: production.target.projectId });
    return placeSites(
      "production",
      placeDoors(place.open),
      { groupId: appId, mateProjectId: undefined },
      appCalledParts(read, orgId, appId),
      { projectId: production.target.projectId, addresses: place.open },
    );
  },
  equals: sameValue,
  // Its addresses, read from Production's own services and routings (`placePage`).
  demand: (read, { orgId, appId }) => {
    const production = read.derived(productionPlace, { orgId, appId });
    return production?.target.kind !== "zerops"
      ? []
      : (placePage.demand?.(read, { orgId, projectId: production.target.projectId }) ?? []);
  },
};

/** One of an application's places, by HQ's environment. */
export interface PlaceSitesKey {
  readonly orgId: string;
  readonly appId: string;
  readonly environmentId: string;
}

/** The Zerops project and tier of an application's environment; none on Git or while untold. */
function placeOf(read: ProjectionReads, { orgId, appId, environmentId }: PlaceSitesKey) {
  const environment = read
    .derived(appEnvironments, { orgId, appId })
    .environments?.find(({ id }) => id === environmentId);
  if (environment?.target.kind !== "zerops") return undefined;
  return {
    projectId: environment.target.projectId,
    place: environment.tier === "production" ? ("production" as const) : ("stage" as const),
  };
}

/**
 * A place's tiles (`placeSites`): Production's or a Stage's doors, as the platform serves them
 * (`placePage`), where every address opens; none before its addresses are read, where nothing of
 * it answers, or for a place on Git. Keyed by HQ's environment, which every surface naming a place
 * holds, resolved to its Zerops project here. The project page's place rows, Places, a place's own
 * page and the overview card's front door read it.
 */
export const placeSitesOf: Projection<PlaceSitesKey, ChangeSites | undefined> = {
  name: "placeSitesOf",
  keyOf: ({ orgId, appId, environmentId }) => JSON.stringify([orgId, appId, environmentId]),
  derive: (read, key) => {
    const at = placeOf(read, key);
    if (at === undefined) return undefined;
    const open = read.derived(placePage, { orgId: key.orgId, projectId: at.projectId }).open;
    return placeSites(
      at.place,
      placeDoors(open),
      { groupId: key.appId, mateProjectId: undefined },
      appCalledParts(read, key.orgId, key.appId),
      { projectId: at.projectId, addresses: open },
    );
  },
  equals: sameValue,
  // The application's environments, then its addresses, read from the place's own services and
  // routings (`placePage`).
  demand: (read, key) => {
    const at = placeOf(read, key);
    return [
      { family: "hqAppDetail", ownerId: key.appId },
      ...(at === undefined
        ? []
        : (placePage.demand?.(read, { orgId: key.orgId, projectId: at.projectId }) ?? [])),
    ];
  },
};

/** One release of an application, by its tag. */
export interface ReleaseEffectsKey {
  readonly orgId: string;
  readonly appId: string;
  readonly tag: string;
}

/**
 * What one release does to Production besides its deploys, as parts (`releaseEffectParts`): the
 * services its record names it creates or changes (`Release.effects`), each creation standing as HQ
 * says it went, and else as Production's platform answers for the service. Every surface that says
 * where a release went live reads it beside Production's doors (`withEffectParts`): the release's
 * sheet, and a released change's card and sheet (`changeEffectParts`). None where HQ's record says
 * none or is not read.
 */
export const releaseEffectPartsOf: Projection<ReleaseEffectsKey, ReleaseEffectParts | undefined> = {
  name: "releaseEffectPartsOf",
  keyOf: ({ orgId, appId, tag }) => JSON.stringify([orgId, appId, tag]),
  derive: (read, { orgId, appId, tag }) => {
    const effects = read
      .derived(hqAppDetail, { orgId, appId })
      .releases?.find((release) => release.tag === tag)?.effects;
    if (effects === undefined || effects.length === 0) return undefined;
    const production = read.derived(productionPlace, { orgId, appId });
    const services =
      production?.target.kind === "zerops"
        ? read.derived(projectServices, { orgId, projectId: production.target.projectId }).services
        : undefined;
    return releaseEffectParts({
      effects,
      active: new Map(
        (services ?? []).map(
          (service) => [service.name, serviceStands(service.status) === "running"] as const,
        ),
      ),
    });
  },
  equals: sameValue,
  // The application's releases, with Production's services (`placePage`).
  demand: (read, { orgId, appId }) => {
    const production = read.derived(productionPlace, { orgId, appId });
    return [
      { family: "hqAppDetail", ownerId: appId },
      ...(production?.target.kind !== "zerops"
        ? []
        : (placePage.demand?.(read, { orgId, projectId: production.target.projectId }) ?? [])),
    ];
  },
};

/** One Mate's changes in its application, as a reader asks for them. */
export interface WorkKey {
  readonly orgId: string;
  readonly appId: string;
  /** The Mate whose changes they are: its Zerops project. */
  readonly mateProjectId: string;
  /** The changes asked for, by number. */
  readonly changes: ReadonlyArray<number>;
  /** The reader: their Zerops user id, and the organization as they see it. */
  readonly userId: string | undefined;
  readonly viewer: ZeropsOrganization | undefined;
}

/** A Mate's changes as HQ reads them for the reader, and who they are read for. */
export interface WorkReading {
  /** Each asked change HQ lists, in the order asked; a change HQ lists nowhere is absent. */
  readonly changes: ReadonlyArray<WorkChange>;
  /** The asked changes whose Work verdict HQ's detail has not read yet (`workUnreadOf`). */
  readonly unread: ReadonlyArray<number>;
  /** The application's open setup change, the first by number: what a stopped stand-up waits on. */
  readonly setup: HqNavigationChange | undefined;
  readonly placement: ChangePlacement;
  /** The Mate whose changes they are: its project, HQ's name and face. */
  readonly mate: ProcessMate;
  /** The reader's Zerops user id. */
  readonly userId: string | undefined;
  /** Everyone the organization's member list names, by Zerops user id, as every surface calls them. */
  readonly people: Readonly<Record<string, string>>;
  /** The platform's picture of each of them who has one, by Zerops user id. */
  readonly pictures: Readonly<Record<string, string>>;
}

/**
 * `work.state`, `work.holder`, `work.merger`, `work.mergeRoute`, `work.acceptedBy`, `work.check`,
 * `work.stage`, `work.release`, `work.reach`, `work.title` · HQ's navigation of the application
 * and its detail, its Work answer and the release on its way while a change is asked, the
 * releases' ends for a change that went live, the Mate's row, its conversations' rows and the
 * organization's people · each asked change of a Mate joined once from
 * its open row (`appOpenChanges`, its offers) and its detail record (its Work verdict, its task,
 * who set it, how it ended), with the release that carries it and whether its Mate is at work on it
 * (`draftAtWork`), for the reader; none until HQ lists the application's changes.
 */
export const workReading: Projection<WorkKey, WorkReading | undefined> = {
  name: "workReading",
  keyOf: ({ orgId, appId, mateProjectId, changes, userId, viewer }) =>
    JSON.stringify([orgId, appId, mateProjectId, changes, userId, viewer]),
  derive: (read, key) => {
    const { orgId, appId, mateProjectId } = key;
    const rows = read.derived(appOpenChanges, { orgId, appId });
    if (rows === undefined) return undefined;
    const placement = read.derived(changePlacement, { orgId, appId });
    // Read off the detail, ahead of navigation: its card waits for the places it draws its way through.
    if (placement.environments === undefined && !openChangesListed(read, orgId)) return undefined;
    const turns = mateTurnsAtWork(read, { orgId, appId, mateProjectId });
    const crews = mateCrewsAtWork(read, { orgId, mateProjectId });
    const detail = read.derived(hqAppDetail, { orgId, appId });
    const ended = detail.changes;
    const changes =
      key.changes.length === 0
        ? []
        : workChangesOf(key.changes, {
            rows,
            ended,
            nextRelease: read.derived(nextRelease, { orgId, appId }),
            releasesLanded: () =>
              read.derived(releasesLanded, { orgId, appId, viewer: key.viewer }),
          }).map((change) => {
            const crew = crews.get(change.number);
            const atWork = draftAtWork({ appId, number: change.number }, turns);
            if (atWork === null && crew === undefined) return change;
            return {
              ...change,
              ...(atWork === null ? {} : { atWork }),
              ...(crew === undefined ? {} : { crew }),
            };
          });
    const row = read.derived(mateRow, { orgId, projectId: mateProjectId });
    const people: Record<string, string> = {};
    const pictures: Record<string, string> = {};
    for (const [id, { called, avatarUrl }] of zeropsPeople(read, orgId)) {
      people[id] = called;
      if (avatarUrl !== null) pictures[id] = avatarUrl;
    }
    return {
      changes,
      unread: workUnreadOf(key.changes, { rows, ended, undecoded: detail.unreadChanges }),
      setup: setupChangeOf(rows),
      placement,
      mate: {
        id: mateProjectId,
        name: row.name,
        tint: row.face.tint,
        shape: row.face.shape,
        ...(read.derived(matesStopped, orgId)[mateProjectId] === true
          ? { stopped: true as const }
          : {}),
      },
      userId: key.userId,
      people,
      pictures,
    };
  },
  equals: sameValue,
  // The Work answer is held only while a change is asked: its next release is read for a change.
  demand: (read, { orgId, appId, changes }) =>
    changes.length === 0 ? [] : (nextRelease.demand?.(read, { orgId, appId }) ?? []),
};

/** An open Draft of the application, as its work card names and stands it. */
export interface DraftStanding {
  /** The Mate whose Draft it is: its Zerops project. */
  readonly mateProjectId: string;
  readonly number: number;
  /** Its Work title, else its number (`workTitleOf`). */
  readonly title: string;
  /** Where its work card stands it (`stepStanding` of `workStep`); none where HQ has not stood it. */
  readonly standing: WorkStanding | undefined;
}

/**
 * `work.state`, `work.ask`, `work.holder`, `work.title` · HQ's detail of the application (its open
 * changes) and its Work rows, the Mate's row and the organization's people · each open change HQ
 * lists, in HQ's order, with its Work title and where its work card stands it for the reader;
 * none while HQ's detail has not listed the application's changes.
 */
export const openDrafts: Projection<
  { readonly orgId: string; readonly appId: string },
  ReadonlyArray<DraftStanding> | undefined
> = {
  name: "openDrafts",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, key) => {
    const open = read.derived(hqAppDetail, key).openChanges;
    if (open === undefined) return undefined;
    const rows = [...read.derived(appWork, key).rows.values()];
    const people = zeropsPeople(read, key.orgId);
    const userId = zeropsViewerId(read, key.orgId);
    return open.map(({ number, mateProjectId }): DraftStanding => {
      const work = rows.find(({ change }) => change === number);
      const step = workStep(work ?? { change: number }, {
        mateName: read.derived(mateRow, { orgId: key.orgId, projectId: mateProjectId }).name,
        userId,
        person: (id) => people.get(id)?.called,
      });
      const { state } = step;
      return {
        mateProjectId,
        number,
        title: workTitleOf(number, work),
        standing:
          state === "making" || state === "checked" || state === "merged" || state === "live"
            ? stepStanding({ ...step, state })
            : undefined,
      };
    });
  },
  equals: sameValue,
  // Held while drawn: HQ's detail lists the open changes, its Work rows stand them.
  demand: (_read, { appId }) => [
    { family: "hqAppDetail", ownerId: appId },
    { family: "hqAppWork", ownerId: appId },
  ],
};

/**
 * `dev.work` (its store half) · HQ's Mates of the application in their list order
 * (`projectMatesInOrder`), whether the reader's Zerops role reads each one's project, and the
 * application's open Drafts as their work cards stand them (`openDrafts`) · what `devWorkOf` joins
 * the application's addresses to; unread while HQ's Mates are.
 */
export const devWork: Projection<DevWorkKey, DevWorkFacts | undefined> = {
  name: "devWork",
  keyOf: ({ orgId, groupId }) => JSON.stringify([orgId, groupId]),
  derive: (read, { orgId, groupId }) => {
    const members = read.derived(projectMatesInOrder, { orgId, groupId });
    if (members === undefined) return undefined;
    // Unread membership reads as no reach: a Mate's addresses are then never said absent.
    const { viewer } = read.derived(platformMembership, orgId);
    return {
      mates: members.flatMap(({ projectId }) => {
        if (projectId === null) return [];
        return [
          {
            projectId,
            readable: read.derived(platformCapabilities, { orgId, projectId, viewer }).read,
          },
        ];
      }),
      drafts: read.derived(openDrafts, { orgId, appId: groupId }),
    };
  },
  equals: sameValue,
  demand: (read, { orgId, groupId }) => openDrafts.demand?.(read, { orgId, appId: groupId }) ?? [],
};

/** The Mates of one application as cards, with what each cost where cost is the topic. */
export interface MateCardsKey {
  readonly orgId: string;
  /** HQ's application. */
  readonly groupId: string;
  /** Read billing for each Mate's Zerops project: on the Mates tab and Dev, not on Overview. */
  readonly cost: boolean;
}

/**
 * `mate.card` · HQ's Mates of the application in their list order (`projectMatesInOrder`), each
 * one's person facts and reach, the application's open Drafts and, with `cost`, billing's read of
 * each Mate's project · each Mate as its card says it (`mateCardsOf`). It lives on the work door
 * because a card reads both a Mate and its Drafts, and the Mate door is read by this one.
 */
export const mateCards: Projection<MateCardsKey, MateCardsRead> = {
  name: "mateCards",
  keyOf: ({ orgId, groupId, cost }) => JSON.stringify([orgId, groupId, cost]),
  demand: (read, { orgId, groupId, cost }) =>
    cost
      ? (read.derived(projectMatesInOrder, { orgId, groupId }) ?? []).flatMap(({ projectId }) =>
          projectId === null ? [] : [{ family: "projectSpend" as const, ownerId: projectId }],
        )
      : [],
  derive: (read, { orgId, groupId, cost }) => {
    const members = read.derived(projectMatesInOrder, { orgId, groupId });
    if (members === undefined) return mateCardsOf(undefined);
    const drafts = read.derived(openDrafts, { orgId, appId: groupId });
    const projectIds = members.flatMap(({ projectId }) => (projectId === null ? [] : [projectId]));
    const totals = cost ? read.derived(placeSpendTotals, { orgId, projectIds }) : {};
    return mateCardsOf(
      members.map((member): MateCardFacts => {
        const { projectId } = member;
        const key = projectId === null ? undefined : { orgId, projectId };
        const reach = key === undefined ? undefined : read.derived(readerReach, key);
        return {
          key: member.key,
          projectId,
          name: key === undefined ? member.name : read.derived(mateRow, key).name,
          automated: member.automated,
          listed: member.visibility === "listed",
          person: key === undefined ? undefined : read.derived(hqProjectPerson, key),
          reach:
            reach === undefined || !reach.said
              ? undefined
              : { work: reach.doors.work, operate: reach.doors.operate },
          drafts: drafts
            ?.filter(({ mateProjectId }) => mateProjectId === projectId)
            .map(({ number, title }) => ({ number, title })),
          costCents: projectId === null ? undefined : totals[projectId],
        };
      }),
    );
  },
  equals: sameValue,
};

const NO_FOLDS: Readonly<Record<number, ChangeFold>> = {};

/**
 * The application's changes whose work went into another, by number, each with the change that
 * holds or carried it (`changeFolds`), from navigation's records of its open changes and the
 * detail's of its settled ones: what every surface reads before it draws a change as dropped or as
 * work of its own.
 */
export const appChangeFolds: Projection<
  { readonly orgId: string; readonly appId: string },
  Readonly<Record<number, ChangeFold>>
> = {
  name: "appChangeFolds",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, { orgId, appId }) => {
    const listed = read.derived(appOpenChanges, { orgId, appId });
    // No change is known folded until HQ lists the application's open ones.
    if (listed === undefined) return NO_FOLDS;
    const folds = workFoldsOf(listed, read.derived(hqAppDetail, { orgId, appId }).changes);
    return Object.keys(folds).length === 0 ? NO_FOLDS : folds;
  },
  equals: sameValue,
};

/** A Draft, by its application and its number there. */
export interface DraftKey {
  readonly orgId: string;
  readonly appId: string;
  readonly number: number;
}

/** Where a Draft's card stands, in what a chip or a row beside its number draws. */
export interface DraftMark {
  readonly title: string;
  /** Its card's stop: 1 Draft, 2 Pull request, 3 main, 4 Production. */
  readonly stop: WorkStop;
  /** What goes on with it, as its card reads it (`changeNow`): its Mate's, on its way, or somebody's step. */
  readonly now: ChangeSituation;
  /** Its phase's ink, failed included: the one answer to whether it failed, wherever it is drawn. */
  readonly tone: WorkStanding["tone"];
  /** Its row's ink on a ladder of rows (the Board): failed, the reader's turn, busy or quiet. */
  readonly rung: WorkRungTone;
  /** Its step is the reader's: the one answer to whether it waits on them. */
  readonly waits: boolean;
  /**
   * Its card's short word while it is open (Drafts, Pull requests); none once it is merged, and
   * none where its step is the reader's and its card says it with a press alone.
   */
  readonly word?: string;
  /**
   * What holds it where the reader's one press frees every Draft the same hold holds
   * (`SharedHold`): a list of several says it once, and their rows keep their mark alone.
   */
  readonly hold?: SharedHold;
  /**
   * Its work went into this change (`appChangeFolds`): folded into it, or carried by its landing,
   * so it wears that change's mark and leads there.
   */
  readonly fold?: ChangeFold;
}

/**
 * `work.state`, `work.title` and the Work fields its card reads · HQ's navigation of the application
 * and its detail, and its Mate's reading of its changes (`workReading`) · a Draft's own Mate's
 * reading of it alone, for the reader: what its mark is read from;
 * none until HQ lists the application's changes, or where it lists it nowhere.
 */
export const draftReading: Projection<DraftKey, WorkReading | undefined> = {
  name: "draftReading",
  keyOf: ({ orgId, appId, number }) => JSON.stringify([orgId, appId, number]),
  derive: (read, { orgId, appId, number }) => {
    const rows = read.derived(appOpenChanges, { orgId, appId });
    // Its Mate's reading is none until HQ lists the application's changes.
    if (rows === undefined) return undefined;
    const same = (change: { readonly number: number }) => change.number === number;
    const listed =
      rows.find(same) ?? read.derived(hqAppDetail, { orgId, appId }).changes?.find(same);
    if (listed === undefined) return undefined;
    return read.derived(workReading, {
      orgId,
      appId,
      mateProjectId: listed.mateProjectId,
      changes: [number],
      userId: zeropsViewerId(read, orgId),
      // The organization as the reader sees it names a live Draft's release, which no mark says.
      viewer: undefined,
    });
  },
  equals: sameValue,
  demand: (read, { orgId, appId }) => nextRelease.demand?.(read, { orgId, appId }) ?? [],
};

function ownDraftMark(read: ProjectionReads, key: DraftKey): DraftMark | undefined {
  const reading = read.derived(draftReading, key);
  return reading === undefined ? undefined : draftMarkOf(reading, key.number);
}

/**
 * Navigation's and the detail's record of a Draft, its Mate's reading of it for the reader and its
 * Work verdict · where its card stands for the reader: its title, stop, ink, whether its step is
 * the reader's and, while open, its card's word · the release on its way, as `workReading` holds.
 */
export const draftMark: Projection<DraftKey, DraftMark | undefined> = {
  name: "draftMark",
  keyOf: ({ orgId, appId, number }) => JSON.stringify([orgId, appId, number]),
  derive: (read, key) => {
    const fold = read.derived(appChangeFolds, key)[key.number];
    if (fold === undefined) return ownDraftMark(read, key);
    // Its work went into another: it wears that change's mark, under its own title.
    const holder = ownDraftMark(read, { ...key, number: fold.into });
    if (holder === undefined) return undefined;
    const own = ownDraftMark(read, key);
    return { ...holder, title: own?.title ?? holder.title, fold };
  },
  equals: sameValue,
  demand: (read, { orgId, appId }) => nextRelease.demand?.(read, { orgId, appId }) ?? [],
};

/**
 * HQ's navigation of the application and its detail, its Mates' overviews and reports of their
 * work, the rows of their conversations and the organization's people · each
 * open change navigation lists in the application, by Work key, with its card's mark
 * (`draftMark`): what the pill's rows and the Board's rows read of whether it failed, waits on the
 * reader or is at its Mate's hands, as its card does. Holds the application's detail and Work while
 * drawn: a change's Work verdict, its ask included, is its detail record's.
 */
export const draftMarks: Projection<
  { readonly orgId: string; readonly appId: string },
  Readonly<Record<string, DraftMark>>
> = {
  name: "draftMarks",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, { orgId, appId }) => {
    const marks: Record<string, DraftMark> = {};
    const rows = read.derived(appOpenChanges, { orgId, appId });
    if (rows === undefined) return marks;
    // One reading per Mate, of all its changes the application lists.
    const byMate = new Map<string, Array<number>>();
    for (const { number, mateProjectId } of rows) {
      const changes = byMate.get(mateProjectId) ?? [];
      changes.push(number);
      byMate.set(mateProjectId, changes);
    }
    const userId = zeropsViewerId(read, orgId);
    for (const [mateProjectId, changes] of byMate) {
      const reading = read.derived(workReading, {
        orgId,
        appId,
        mateProjectId,
        changes,
        userId,
        viewer: undefined,
      });
      if (reading === undefined) continue;
      for (const change of changes) {
        const mark = draftMarkOf(reading, change);
        if (mark !== undefined) marks[changeWorkKey(change)] = mark;
      }
    }
    return marks;
  },
  equals: sameValue,
  demand: (read, { orgId, appId }) => [
    { family: "hqAppDetail", ownerId: appId },
    ...(nextRelease.demand?.(read, { orgId, appId }) ?? []),
  ],
};

/**
 * The application's changes HQ sent that this build could not read (`hqAppDetail.unreadChanges`),
 * as far as a detail surface holds the application: every surface that counts or lists its changes
 * says so in one sentence (`unreadChangesWords`); a surface that read none of them says nothing.
 * Holds nothing.
 */
export const unreadChanges: Projection<{ readonly orgId: string; readonly appId: string }, number> =
  {
    name: "unreadChanges",
    keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
    derive: (read, key) => read.derived(hqAppDetail, key).unreadChanges,
    equals: (before, after) => before === after,
  };

/** A repository of one application, as its Preview check is timed. */
export interface PreviewRepoKey {
  readonly orgId: string;
  readonly appId: string;
  readonly repo: string;
}

/**
 * How long a repository's Preview check usually takes (`previewCheckUsualMs`), so a running
 * check's bar is paced by it; none before one has passed. Holds the application's detail.
 */
export const previewCheckUsual: Projection<PreviewRepoKey, number | undefined> = {
  name: "previewCheckUsual",
  keyOf: ({ orgId, appId, repo }) => JSON.stringify([orgId, appId, repo]),
  derive: (read, { orgId, appId, repo }) =>
    previewCheckUsualMs(read.derived(hqAppDetail, { orgId, appId }).changes, repo),
  equals: (before, after) => before === after,
  demand: (_read, { appId }) => [{ family: "hqAppDetail", ownerId: appId }],
};

/** Whether a Mate's current Work (HQ's selection) failed, as every surface of the Mate says it. */
export interface MateWorkMark {
  /** It failed: where its card stands failed (`draftMark`), the one verdict its card reads. */
  readonly failed: boolean;
}

/** A step's ink names nobody: whether a work failed reads no name. */
const STEP_READER = { mateName: "", userId: undefined, person: () => undefined };

/**
 * HQ's navigation of every application, each placed Mate's current Work (HQ's selection), its
 * application's held detail and the Mate's conversations · each placed Mate whose current Work HQ
 * names, by its project, with whether that Work failed: where a change's card stands failed
 * (`draftMark`) once its Work verdict is read, else where its step over HQ's selection and
 * navigation's record of the change stands failed, as the card's step reads them. The menu's row
 * of the Mate and its page read it. Holds nothing: the menu holds no application's Work, and a
 * detail let go says nothing here.
 */
export const mateWorkMarks: Projection<string, Readonly<Record<string, MateWorkMark>>> = {
  name: "mateWorkMarks",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const marks: Record<string, MateWorkMark> = {};
    const apps = read.members(hqAppChangesScope(orgId)).ids;
    for (const projectId of read.members(placementsScope(orgId)).ids) {
      const placement = read.fact("placement", projectId);
      if (placement.kind !== "known") continue;
      const { appId, mate } = placement.value;
      const work = mate?.work;
      if (appId == null || work == null) continue;
      const change = workReference(work.key).change;
      // A detail nobody holds any more stands as it was let go: navigation alone goes on saying
      // where the change is.
      const letGo = read.phase(hqAppDetailScope(orgId, appId)) === "paused";
      const card =
        change === null || letGo
          ? undefined
          : read.derived(draftMark, { orgId, appId, number: change });
      if (card !== undefined) {
        const { stop, rung, now, word } = card;
        const open = stop === 1 || stop === 2;
        const moves = rung === "busy" && !inMatesHands(now);
        marks[projectId] = {
          failed: card.tone === "failed",
          ...(open ? { motion: moves ? (word ?? null) : null } : {}),
        };
        continue;
      }
      const told =
        change === null || !apps.includes(appId)
          ? undefined
          : knownAppChanges(read, appId)?.changes?.find(({ number }) => number === change);
      const step = workStep(
        {
          ...work,
          ...workReference(work.key),
          state: knownWorkState(work.state) ?? "unknown",
          liveTag: work.liveTag ?? undefined,
          changeEvidence: told,
        },
        STEP_READER,
      );
      marks[projectId] = { failed: step.tone === "failed" };
    }
    return marks;
  },
  equals: sameValue,
};

/** An open change as a list that finds it names it. */
export interface NamedChange {
  readonly number: number;
  /** Its Work title, as every surface names it, where any record held says it; else its own. */
  readonly title: string;
  /** The change's own title, where its Work goes by another (its Board task's). */
  readonly ownTitle: string | undefined;
  readonly mateProjectId: string | null;
  /** Its Mate is gone: HQ says so of the change. */
  readonly mateGone: boolean;
}

/**
 * Facts: each application's open changes (`appOpenChanges`), the asks for them and each Mate's
 * current Work, with the held detail's Work verdicts. Question: what the open changes and Drafts of
 * these applications are called and whose they are, by application; an application HQ has said none
 * of is absent. Demand: navigation, whose change carries no Work title: one that nobody is asked
 * about and no Mate works on now goes by its own.
 */
export const appsChangesNamed: Projection<
  { readonly orgId: string; readonly appIds: ReadonlyArray<string> },
  Readonly<Record<string, ReadonlyArray<NamedChange>>>
> = {
  name: "appsChangesNamed",
  keyOf: ({ orgId, appIds }) => JSON.stringify([orgId, appIds]),
  derive: (read, { orgId, appIds }) => {
    const worked = new Map(
      read.members(placementsScope(orgId)).ids.flatMap((projectId) => {
        const placement = read.fact("placement", projectId);
        if (placement.kind !== "known") return [];
        const { appId, mate } = placement.value;
        return appId == null || mate?.work == null
          ? []
          : [[`${appId}/${mate.work.key}`, mate.work.title] as const];
      }),
    );
    return Object.fromEntries(
      appIds.flatMap((appId) => {
        const open = read.derived(appOpenChanges, { orgId, appId });
        if (open === undefined) return [];
        const asks = knownAppChanges(read, appId)?.asks;
        const detail = read.derived(hqAppDetail, { orgId, appId }).changes;
        // One whose standing offers this reader no press leads nowhere from a list.
        const opens = open.filter((change) => changeStandingLine(change)?.button !== undefined);
        const named = opens.map((change): NamedChange => {
          const key = changeWorkKey(change.number);
          const work = detail?.find(({ number }) => number === change.number)?.work;
          const title =
            asks?.[key]?.title ??
            worked.get(`${appId}/${key}`) ??
            (work === undefined || work.state === "unknown" ? change.title : work.title);
          return {
            number: change.number,
            title,
            ownTitle: title === change.title ? undefined : change.title,
            mateProjectId: change.mateProjectId ?? null,
            mateGone: change.mateGone === true,
          };
        });
        return [[appId, named] as const];
      }),
    );
  },
  equals: sameValue,
};

/** A notice HQ sent a Mate about one of its Drafts, in the organization it was sent in. */
export interface NoticeKey {
  readonly orgId: string;
  /** The notice's change and what HQ asks the Mate to fix, as the notice carries it. */
  readonly about: typeof MateMessageAbout.Type;
}

/**
 * The words a turn quotes under the Draft's number for the HQ notice that woke it · the notice and
 * the Draft's Preview build on navigation's row, else on its detail record · it conflicts with
 * main, its check failed (with the reason of the build the notice names), GitHub's checks failed. A
 * notice about a service says its name itself.
 */
export const noticeQuote: Projection<NoticeKey, string> = {
  name: "noticeQuote",
  keyOf: ({ orgId, about }) =>
    "service" in about
      ? JSON.stringify([orgId, "service", about.service.name, about.service.code ?? null])
      : JSON.stringify([
          orgId,
          about.appId,
          about.number,
          "commentId" in about
            ? about.commentId
            : "conflict" in about
              ? "conflict"
              : "refused" in about
                ? about.refused
                : "mergedChecks" in about
                  ? // One notice per repository merged: each its own words.
                    [about.repo, about.branch, about.mergedChecks, about.checks?.[0]?.name ?? null]
                  : about.failed,
          "buildId" in about ? about.buildId : null,
        ]),
  derive: (read, { orgId, about }) => {
    if ("service" in about) return noticeQuoteOf(about, undefined);
    const { appId, number } = about;
    const named = (change: { readonly number: number }) => change.number === number;
    const change =
      read.derived(appOpenChanges, { orgId, appId })?.find(named) ??
      read.derived(hqAppDetail, { orgId, appId }).changes?.find(named);
    return noticeQuoteOf(about, change?.previewBuild);
  },
  equals: sameValue,
};

/** The `mate-detail` demands of each Mate placed in an application: what runs for them is read there. */
function appMateDetailDemands(read: ProjectionReads, orgId: string, appId: string) {
  return read.derived(appMateDetailOwners, { orgId, appIds: [appId] }).map(mateDetailDemand);
}

/**
 * Whether the reader may put a task on a Mate's Board for it: `ready`, with the application; `reading` while HQ's placements or the application's offers are
 * not read; `gone` where HQ holds it as no Mate or it is on its way off; `unplaced` where it is in
 * no application; `notDeveloper` where the reader does not develop in its application (HQ's
 * `put_task`).
 */
export type MateBoardPut =
  | { readonly kind: "ready"; readonly appId: string; readonly appName: string | undefined }
  | { readonly kind: "reading" }
  | { readonly kind: "gone" }
  | { readonly kind: "unplaced" }
  | { readonly kind: "notDeveloper"; readonly appName: string | undefined };

/**
 * Facts: `mateRow`, the organization's placements' freshness and its application's `boardOffers`.
 * Question: may the reader put a task on this Mate's Board, for it (a direct put naming it,
 * `forMate`), as `mateBoardPutOf` decides? Demand: navigation.
 */
export const mateBoardPut: Projection<
  { readonly orgId: string; readonly projectId: string },
  MateBoardPut
> = {
  name: "mateBoardPut",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    const row = read.derived(mateRow, key);
    return mateBoardPutOf({
      placementsRead: read.derived(inventoryPlacementStatus, key.orgId).complete,
      mate: row.mate,
      deleting: row.deleting,
      application: row.application,
      mayPut: (appId) => read.derived(boardOffers, { orgId: key.orgId, appId })?.put,
    });
  },
  equals: sameValue,
};
