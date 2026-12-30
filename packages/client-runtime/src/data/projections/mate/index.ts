/**
 * A Mate's door: the one module a surface imports for an answer about one Mate or an
 * application's Mates. Each export answers one question by its key and reads its own inputs; what
 * it is made of stays in this directory.
 *
 * @module data/projections/mate
 */
import { mateDetailDemand, mateDetailOwner, mateRunsRead } from "../../families/hqMateDetail.ts";
import type { MessageAbout, PersonAttachment, ZeropsAgentId } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { ZeropsMateFace } from "@t3tools/shared/mateFaces";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import type { MateReach } from "@t3tools/shared/mateReach";
import type { MateAsks } from "../../../zerops/hq/client.ts";

import { mateConversationOffers, mateDoors } from "../../../zerops/mateAccess.ts";
import {
  digestCrewPulses,
  digestCrewWorks,
  type CrewPulseLine,
} from "../../../zerops/crew/crewPulse.ts";
import { recordedMateFace } from "../../../zerops/mateTints.ts";
import { MATE_WORD } from "../../../zerops/mateWord.ts";
import {
  mainPreviewBuilds,
  previewHosts,
  mainPreviewRuns,
  type PreviewHost,
  type StageHold,
} from "../../../zerops/changeSites.ts";
import { hqMatesScope } from "../../families/hqMate.ts";
import {
  knownStructure,
  placementsScope,
  type MatePartsValue,
} from "../../families/hqNavigation.ts";
import { MATE_PROJECT_LINKS } from "../../families/mateLink.ts";
import { projectsScope } from "../../families/project.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import type { HqMateFailedService } from "@t3tools/shared/hqStream";
import { servicesNotBuilt } from "../../../zerops/serviceNotBuilt.ts";
import type { Instant } from "../../../zerops/environments/exchange.ts";
import { sameValue } from "../equal.ts";
import { hqAppDetail, mateTierHosts } from "../hqAppDetail.ts";
import { hqMateLink, hqMateOverview, hqMatePresence } from "../hqMates.ts";
import { mateAttention, navigationLive, type MateProjectKey } from "../mateAttention.ts";
import { mateLink, mateOfEnvironment } from "../mateLinks.ts";
import { mateBackBeforeHq } from "../mateRestart.ts";
import { mateSignersOf } from "./mateSignIn.ts";
import { hqMateIdentities } from "../hqMateIdentity.ts";
import { hqProjectPeople, hqProjectPerson } from "../hqProjectPeople.ts";
import { inventoryPlacementStatus } from "../inventory.ts";
import { menuTree, type MenuMate } from "../menuTree.ts";
import { mateDeletionOf, mateGoing } from "../mateDeletion.ts";
import { mateSignIn } from "./mateSignIn.ts";
import { mateSignInNeeded, mateSignInWaitsOnViewer } from "../../../zerops/mateSignIn.ts";
import { usualAgentOf } from "../../../zerops/agentSignIn.ts";
import { BirthAgent } from "../../../zerops/birthIntent.ts";
import { placedInApplication } from "../hqNavigation.ts";
import { sharedBirths, mateBirthReadOf } from "../birthProgress.ts";
import { operationOpen } from "../placeOperations.ts";
import { zeropsPeople, zeropsViewerId } from "../zeropsPeople.ts";
import { mateHasNoContainer } from "../../../zerops/candidates.ts";
import { mateConversation, type MateActivityInput } from "./mateActivity.ts";
import { mateStands, olderHq, type MateStandsInput } from "./mateStands.ts";
import { mateMomentOf } from "./mateMoment.ts";
import { projectServices } from "../services.ts";
import { PROJECT_SERVICES } from "../../families/service.ts";
import { placedMateName } from "./mateName.ts";
import { computerPower } from "./mateState.ts";
import { mateStoppedBy, type MateStoppedBy } from "./mateStoppedBy.ts";
import { mateComputerOf, placedComputers, verbsTaken } from "./mateComputer.ts";
import { mateAwake, zeropsContainerOf } from "./mateUp.ts";
import { projectMatesOf } from "./projectMates.ts";
import { engineConversationId, type EngineConversationKey } from "../../families/mateEngine.ts";
import {
  engineCompactingSince,
  engineSendStandingOf,
  engineSendWaits,
  wordsBackOf,
} from "../mateEngine.ts";

/** What a Mates row says of one placed Mate besides its line. */
export interface MateRowFacts {
  /** `mate.is`: HQ holds its Mate record, so the project is a Mate. */
  readonly mate: boolean;
  /**
   * `mate.name`: HQ's name for it under its application, else its Zerops project's name, else the
   * one word "Mate".
   */
  readonly name: string;
  /**
   * `mate.connection`: it is up — its container runs as Zerops lists it, or HQ holds one of its
   * links open — so a reload or an HQ outage never draws a running Mate asleep on one screen and
   * awake on another.
   */
  readonly up: boolean;
  /** `mate.serverVersion` on a row: the server version HQ last heard from it. */
  readonly version: string | undefined;
  /** `mate.state` is `update_failed`: the last automatic update named a version it failed to start. */
  readonly updateFailed: boolean;
  /**
   * `mate.state` is `no_container`: HQ reads its computer gone (its zcp service deleted, or never
   * made) and offers Set up Mate, seconds after the deletion. A surface that holds the listing's
   * row adds its read (`mateHasNoContainer`), which never counts services still unread.
   */
  readonly noContainer: boolean;
  /**
   * `mate.elsewhereSince`: when HQ first heard another organization has its project. While it
   * stands the Mate is neither up nor stopped here.
   */
  readonly elsewhereSince?: string | undefined;
  /**
   * `mate.state` is `being_born` on a placed Mate: Set up Mate makes it a computer again, and its
   * screens say it comes up, not Not answering, until the birth ends. Absent on an unplaced row.
   */
  readonly settingUp?: boolean;
  /** `mate.automated`: HQ marks it automated, a member of its project the organization's key runs. */
  readonly automated: boolean;
  /**
   * `mate.activityAt` with its crews, wall ms: when it or any of its crews last did something
   * (`mateMomentOf`), the one moment its lists order it by; none where nothing ever happened.
   */
  readonly moment: number | undefined;
  /** `mate.activityAt`, wall ms: when the Mate itself last did something, its own line's age. */
  readonly ownMoment: number | undefined;
  /** `mate.face`: the tint and shape of the face HQ records for it. */
  readonly face: ZeropsMateFace;
  /** `mate.application`: the application HQ places it in; none where HQ holds it in none. */
  readonly application: MateApplication | undefined;
  /**
   * `mate.state`'s stop: where its computer stands in a stop and a start, as Zerops lists its
   * project and container (`computerPower`); absent while it runs, comes up the first time, or
   * Zerops lists no such project to the reader.
   */
  readonly stop: MateStopStanding | undefined;
  /** Who stopped it, for its owner while `stop` is `stopped` (`mateStoppedBy`). */
  readonly stoppedBy?: MateStoppedBy | undefined;
  /**
   * `mate.operation`'s deletion: it is on its way off Zerops, HQ's deletion of it runs or waits for
   * its maker, or Zerops says its project goes (`mateGoing`).
   */
  readonly deleting: boolean;
  /**
   * `mate.operation`'s restart or start is over for its people: this tab heard it come back while
   * HQ still runs it (`mateBackBeforeHq`). Absent on an unplaced row.
   */
  readonly backBeforeHq?: boolean;
  /**
   * `mate.mine`: HQ names the reader its owner; `false` for another's or nobody's; `undefined` while
   * HQ's person facts are unread, where no surface guesses either way.
   */
  readonly mine: boolean | undefined;
  /**
   * `mate.actsForViewer` (HQ's `waitsOnViewer`): what this Mate waits for waits on the reader — its
   * question, its change's review. Another's waits on its owner; nobody's before HQ says.
   */
  readonly actsForViewer: boolean;
  /**
   * One of its crews moves now by its pulse (`digestCrewWorks`), as HQ's word of it says while that
   * word is of now: a sleeping Mate's last-known pulse says nothing.
   */
  readonly crewWorks: boolean;
}

/** Where a Mate's computer stands in a stop and a start, as the platform says it. */
export type MateStopStanding = "stopping" | "stopped" | "starting";

/** A verb of HQ's: offered, held while HQ has not said or does not answer (drawn, not pressable), or not drawn. */
export type HqVerb = "offered" | "held" | "no";

export interface MateVerbs {
  readonly start: boolean;
  /** Stopping its whole project, its computer and every service beside it, until Start. */
  readonly stop: boolean;
  readonly restart: boolean;
  /** Renaming the Mate and its Zerops project through HQ. */
  readonly rename: boolean;
  readonly face: HqVerb;
  /**
   * Holding, following and updating its merged app: HQ writes them for whoever may edit its record.
   * Which of them the merged app's state allows is `HqNavigationMateStage.may`.
   */
  readonly stage: HqVerb;
  /** Handing a personal Mate over: an organization owner's or admin's. */
  readonly assign: boolean;
  /** Who reaches its project: anyone may look. */
  readonly access: boolean;
  readonly move: HqVerb;
  readonly leave: HqVerb;
  /** Taking it off Zerops: where HQ offers the viewer its record (`edit_mate_record`). */
  readonly delete: boolean;
}

export interface MateState {
  readonly power: ReturnType<typeof computerPower>;
  /** On its way off Zerops: HQ's deletion of it runs, or the platform says so. */
  readonly deleting: boolean;
  /** HQ's current placement holds no record of it, and nothing is bringing it up. */
  readonly outsideHq: boolean;
  /**
   * Whether the viewer may run its Zerops verbs (Enable, Start, Stop, Restart): their role works
   * there and, on a project HQ places, HQ's entry opens it. Before HQ's first answer, nobody.
   */
  readonly operates: boolean;
  /**
   * What its menu holds: nothing (`none`), its shared birth's own entries (`birth`), the way to its
   * project in Zerops alone where HQ holds no record of it (`outside`), Delete alone while it comes
   * up (`setup`), or its verbs (`verbs`).
   */
  readonly menu: "none" | "birth" | "outside" | "setup" | "verbs";
  readonly verbs: MateVerbs;
}

/** The application whose placement holds a Mate, as HQ holds it. */
export interface MateApplication {
  /** HQ's application id. */
  readonly id: string;
  /** Its name as HQ holds it; none while HQ's record of it is unread or names nothing. */
  readonly name: string | undefined;
}

/** A Mate HQ places nowhere for the reader, or not yet read: up only by Zerops' word. */
const unplaced = (
  up: boolean,
  zeropsName: string,
  zerops: Pick<MateRowFacts, "stop" | "deleting">,
): MateRowFacts => ({
  mate: false,
  name: zeropsName || MATE_WORD,
  up,
  version: undefined,
  updateFailed: false,
  noContainer: false,
  automated: false,
  moment: undefined,
  ownMoment: undefined,
  face: recordedMateFace(undefined),
  application: undefined,
  ...zerops,
  mine: undefined,
  actsForViewer: false,
  crewWorks: false,
});

/**
 * Facts: `mate.is`, `mate.name`, `mate.connection`, `mate.serverVersion`, `mate.state`'s failed
 * update, `mate.automated`, `mate.activityAt`, `mate.face`, `mate.application`, `mate.mine`,
 * `mate.actsForViewer`. Question: is this project a Mate, what is it called, is it up, which version
 * did HQ last hear, did its automatic update fail, is it automated, when did it last do something,
 * which face does it wear, which application holds it, is it the reader's, does what it waits for
 * wait on the reader? Demand: navigation and the organization's Zerops listing.
 */

/**
 * `Mate.servicesRead` · whether its project's whole service listing has answered; reading it asks
 * for that listing, which the organization's (containers alone) never holds.
 */
export const mateServicesRead: Projection<MateProjectKey, boolean> = {
  name: "mateServicesRead",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => read.derived(projectServices, key).services !== undefined,
  equals: Object.is,
  demand: (_read, { projectId }) => [
    { family: "service", listing: PROJECT_SERVICES, ownerId: projectId },
  ],
};

/** When HQ's word on the Mate's link last turned live as this tab heard it, while it is live. */
const backAtOf = (read: ProjectionReads, projectId: string): Instant | null =>
  [...read.index(MATE_PROJECT_LINKS, projectId)]
    .map((target) => read.derived(mateLink, target)?.container.hqBackAt ?? null)
    .find((at) => at !== null) ?? null;

export const mateRow: Projection<MateProjectKey, MateRowFacts> = {
  name: "mateRow",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    const container = mateComputerOf(read, key);
    const project = read.fact("project", key.projectId);
    const zeropsName = project.kind === "known" ? (project.value.name?.trim() ?? "") : "";
    const { stop } = computerPower(container ?? {}, read.derived(hqMateLink, key));
    // On its way off Zerops: HQ's deletion of it where HQ places it, or Zerops' word on its project.
    const deleting = (operation?: Parameters<typeof mateDeletionOf>[0]["operation"]) =>
      mateGoing(mateDeletionOf({ operation, status: container?.project.status }));
    if (!read.members(placementsScope(key.orgId)).ids.includes(key.projectId))
      return unplaced(mateAwake(container, false), zeropsName, { stop, deleting: deleting() });
    const placement = read.fact("placement", key.projectId);
    if (placement.kind !== "known")
      return unplaced(mateAwake(container, false), zeropsName, { stop, deleting: deleting() });
    const named = placedMateName(read, key.projectId, zeropsName);
    const appId = placement.value.appId;
    const crew = liveCrewOf(read.derived(hqMateOverview, key));
    const parts = read.fact("mateParts", key.projectId);
    const state = parts.kind === "known" && parts.value.state;
    const elsewhereSince = placement.value.mate?.elsewhereSince;
    const here = elsewhereSince === undefined;
    const hereStop = here ? stop : undefined;
    return {
      mate: placement.value.mate != null,
      name: named?.name || MATE_WORD,
      up: here && mateAwake(container, read.derived(hqMatePresence, key)?.online === true),
      version: read.derived(hqMateOverview, key)?.identity?.serverVersion,
      updateFailed: here && state === "update_failed",
      noContainer: here && state === "no_container",
      ...(here ? {} : { elsewhereSince }),
      settingUp: here && state === "being_born",
      automated: placement.value.mate?.automated === true,
      ...(placement.value.mate == null
        ? { moment: undefined, ownMoment: undefined }
        : mateMomentOf(read, key, placement.value.mate)),
      face: recordedMateFace(placement.value.mate?.face),
      application: appId == null ? undefined : { id: appId, name: named?.app },
      stop: hereStop,
      ...(hereStop === "stopped" ? { stoppedBy: mateStoppedBy(read, key) } : {}),
      deleting: deleting(placement.value.operation ?? undefined),
      backBeforeHq: mateBackBeforeHq(placement.value.operation ?? undefined, () =>
        backAtOf(read, key.projectId),
      ),
      mine: placement.value.person?.mine,
      actsForViewer: here && parts.kind === "known" && parts.value.waitsOnViewer === true,
      crewWorks: here && crew !== null && digestCrewWorks(crew),
    };
  },
  equals: sameValue,
};

/** The current reader's standing, with the presses offered by the existing controls. */
export function mateStandingOf(
  read: ProjectionReads,
  key: MateProjectKey,
  view: Omit<MateActivityInput, "attention" | "overview" | "previous" | "visitedAt"> & {
    readonly allowed: MateStandsInput["allowed"];
    readonly upcoming: (iso: string) => string;
    readonly past: (iso: string) => string;
    readonly elapsed: (iso: string) => string;
  },
) {
  const { orgId, projectId } = key;
  if (!read.members(placementsScope(orgId)).ids.includes(projectId)) return undefined;
  const placement = read.fact("placement", projectId);
  if (placement.kind !== "known") return undefined;
  const { mate, appId } = placement.value;
  const viewer = zeropsViewerId(read, orgId);
  const setup = mateBirthReadOf(
    read.derived(sharedBirths, { orgId, personId: viewer ?? "" }),
    projectId,
  );
  const birth = setup.kind === "open" ? setup.birth : undefined;
  if (!mate && !birth) return undefined;
  const app = appId == null ? undefined : knownStructure(read, appId)?.operation;
  const deleting =
    app?.kind === "app_deletion" &&
    operationOpen(app) &&
    app.steps?.some((step) => step.projectId === projectId && step.state !== "gone");
  const operation = deleting ? app : (birth?.deletion ?? placement.value.operation ?? undefined);
  const fact = read.fact("mateParts", projectId);
  const parts = fact.kind === "known" ? fact.value : undefined;
  const overview = read.derived(hqMateOverview, key);
  const presence = overview?.presence;
  const hq =
    parts?.act !== undefined && parts.link !== undefined
      ? { act: parts.act, link: parts.link }
      : olderHq({ state: parts?.state, presence, birth, operation, keyRefused: mate?.keyRefused });
  const project = read.fact("project", projectId);
  const listed = zeropsContainerOf(read, key);
  const services = read.derived(projectServices, key);
  const fresh =
    listed !== undefined &&
    (listed.service !== undefined || listed.missingContainer
      ? services.live
      : project.kind === "known" && read.phase(project.scope) === "live");
  const computer =
    fresh && listed && mateHasNoContainer(listed)
      ? "missing"
      : computerPower((fresh ? listed : mateComputerOf(read, key)) ?? {}, null).word;
  const stopped = computer === "stopped" ? mateStoppedBy(read, key) : undefined;
  const signIn = read.derived(mateSignIn, { ...key, viewer });
  const reach = read.derived(readerReach, key);
  const allowed = view.allowed.filter((action) => {
    switch (action) {
      case "open":
        return reach.conversation.read;
      case "answer":
      case "try-again":
      case "another-agent":
        return reach.conversation.write;
      case "start":
      case "stop":
      case "restart":
        return reach.doors.work;
      default:
        return true;
    }
  });
  const conversation = mateConversation(
    {
      ...view,
      visitedAt: undefined,
      attention: read.derived(mateAttention, key),
      overview,
    },
    signIn,
    parts?.waits ?? [],
    view.upcoming,
  );
  return mateStands({
    ...hq,
    operation,
    birth,
    conversation,
    allowed,
    name:
      placedMateName(read, projectId, project.kind === "known" ? (project.value.name ?? "") : "")
        ?.name || MATE_WORD,
    computer: computer === "late stop" ? "stopped" : computer,
    current: read.derived(navigationLive, orgId),
    fresh,
    version: overview?.identity?.serverVersion,
    failedUpdate: parts?.failedUpdate ?? (parts?.state === "update_failed" ? true : undefined),
    workFailures: mate?.work?.failed,
    keyRefused: mate?.keyRefused,
    stoppedBy: stopped && { ...stopped, at: view.past(stopped.at) },
    elapsed: presence && !presence.online ? view.elapsed(presence.since) : undefined,
    actor: operation?.madeBy ? zeropsPeople(read, orgId).get(operation.madeBy)?.called : undefined,
  });
}

/** A service a Mate's project came with that Zerops never built. */
export type MateServiceNotBuilt = HqMateFailedService;

/** What HQ says of the services a placed Mate's project came with that Zerops did not build. */
const failedServicesOf = (read: ProjectionReads, projectId: string) => {
  const placement = read.fact("placement", projectId);
  // Unread, nothing is claimed: the mark says a known fault, and its absence says nothing.
  if (placement.kind !== "known") return undefined;
  return placement.value.mate?.failedServices;
};

/**
 * Facts: `placement.mate.failedServices` and the project's own services. Question: which services of
 * this Mate's project never built, so its name wears the mark that says so? None for a Mate still
 * coming up, on its way off Zerops or with no computer, whose own state is said first, nor to a
 * reader who may not open it. Demand: navigation, and the project's service listing only where HQ names one.
 */
export const mateServicesNotBuilt: Projection<
  MateProjectKey,
  ReadonlyArray<MateServiceNotBuilt>
> = {
  name: "mateServicesNotBuilt",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    const failed = failedServicesOf(read, key.projectId);
    if (failed === undefined) return [];
    const row = read.derived(mateRow, key);
    if (!row.mate || row.deleting || row.noContainer || row.settingUp === true) return [];
    if (row.elsewhereSince !== undefined) return [];
    const entry = read.derived(hqProjectPerson, key)?.entry;
    if (entry === "none" || entry === "read_only") return [];
    return servicesNotBuilt(failed, read.derived(projectServices, key).services);
  },
  equals: sameValue,
  demand: (read, { projectId }) =>
    failedServicesOf(read, projectId) === undefined
      ? []
      : [{ family: "service", listing: PROJECT_SERVICES, ownerId: projectId }],
};

/** Who may ask a Mate, and whether the reader may change it. */
export interface MateAsksFacts {
  readonly asks: MateAsks;
  /** The reader owns it: only its owner changes who may ask it. */
  readonly mine: boolean;
}

/**
 * Facts: `placement.mate.asks` and `placement.person.mine`. Question: who may ask this Mate, and may
 * the reader change it? `owner` where HQ says nothing. None until HQ
 * places it as a Mate. Demand: navigation.
 */
export const mateAsksSetting: Projection<MateProjectKey, MateAsksFacts | undefined> = {
  name: "mateAsksSetting",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    if (!read.members(placementsScope(key.orgId)).ids.includes(key.projectId)) return undefined;
    const placement = read.fact("placement", key.projectId);
    if (placement.kind !== "known" || placement.value.mate == null) return undefined;
    // HQ lets no Mate ask an automated one, which takes its tasks from outside: no choice.
    if (placement.value.mate.automated === true) return undefined;
    // A person's Chief is asked by its owner's own Mates only (HQ lists it to no one else): no choice.
    if (placement.value.person?.chief !== undefined) return undefined;
    return {
      asks: placement.value.mate.asks === "people" ? "people" : "owner",
      mine: placement.value.person?.mine === true,
    };
  },
  equals: sameValue,
};

/**
 * Facts: HQ's summaries of the organization's Mates. Question: has HQ answered them, or refused?
 * What draws a Mate's crews with its first fill (an overview card) waits for this. Demand:
 * navigation.
 */
export const hqMatesAnswered: Projection<string, boolean> = {
  name: "hqMatesAnswered",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    read.coverage(hqMatesScope(orgId)) !== "unknown" ||
    read.phase(hqMatesScope(orgId)) === "refused",
  equals: Object.is,
};

/** A Mate's applied crews as HQ's word of it says them, while that word is of now. */
function liveCrewOf(overview: MateLiveView | null) {
  return overview?.presence.overview === "live" && overview.crew?.status === "applied"
    ? overview.crew
    : null;
}

const NO_CREW_LINES: ReadonlyArray<CrewPulseLine> = [];

/**
 * Facts: `mate.crews`' pulses. Question: what does each of its crews say of itself now, one line
 * each (`digestCrewPulses`), as HQ's word of it says while that word is of now? None from a Mate
 * that sends no pulse. What of a crew waits on its person is the reader's ask only where the Mate
 * waits on the reader; another's names its owner. Demand: navigation.
 */
export const mateCrewLines: Projection<MateProjectKey, ReadonlyArray<CrewPulseLine>> = {
  name: "mateCrewLines",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    const crew = liveCrewOf(read.derived(hqMateOverview, key));
    if (crew === null) return NO_CREW_LINES;
    const row = read.derived(mateRow, key);
    return digestCrewPulses({
      digest: crew,
      mateName: row.name,
      owner: row.actsForViewer
        ? null
        : (read.derived(hqProjectPerson, key)?.owner?.called ?? CREW_OWNER_UNNAMED),
    });
  },
  equals: sameValue,
};

/** Whose a colleague's crew is where HQ names no owner of its Mate. */
const CREW_OWNER_UNNAMED = "its owner";

/**
 * Facts: `mateRow` for every project the reader's menu can list as a Mate: those HQ places and
 * those the organization's Zerops listing holds. Question: is each of them up, which version did
 * HQ last hear, by project id? Demand: navigation and the organization's Zerops listing.
 */
export const orgMateRows: Projection<string, Readonly<Record<string, MateRowFacts>>> = {
  name: "orgMateRows",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const ids = new Set([
      ...read.members(placementsScope(orgId)).ids,
      ...read.members(projectsScope(orgId)).ids,
    ]);
    return Object.fromEntries(
      [...ids].map((projectId) => [projectId, read.derived(mateRow, { orgId, projectId })]),
    );
  },
  equals: sameValue,
};

/**
 * Facts: `hqProjectPeople`, `mateRow` and the placements' coverage. Question: whose is each project's
 * Mate, by project id: its owner's user id, `null` for a Mate without one and for a project that is
 * no Mate, `undefined` until HQ said. Demand: navigation.
 */
export const orgMateOwners: Projection<
  string,
  Readonly<Record<string, string | null | undefined>>
> = {
  name: "orgMateOwners",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const people = read.derived(hqProjectPeople, orgId);
    const { complete } = read.derived(inventoryPlacementStatus, orgId);
    return Object.fromEntries(
      Object.entries(read.derived(orgMateRows, orgId)).map(([projectId, { mate }]) => [
        projectId,
        mate || !complete ? people[projectId]?.ownerUserId : null,
      ]),
    );
  },
  equals: sameValue,
};

/** How the viewer's bell stands to one Mate. */
export interface MateBell {
  /** It rings the viewer, on every device of theirs. */
  readonly rings: boolean;
  /** It waits for the viewer, who told it not to ring. */
  readonly silenced: boolean;
}

/**
 * Facts: `mateRow` and `hqBell`. Question: does each Mate ring the viewer, by project id: as they
 * said, or as it waits for them where they said nothing; `null` until HQ said their words. Demand:
 * navigation.
 */
export const mateBells: Projection<string, Readonly<Record<string, MateBell>> | null> = {
  name: "mateBells",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const words = read.fact("hqBell", orgId);
    if (words.kind !== "known") return null;
    return Object.fromEntries(
      Object.entries(read.derived(orgMateRows, orgId)).map(([projectId, { actsForViewer }]) => {
        const said = words.value.mates[projectId];
        return [
          projectId,
          { rings: said ?? actsForViewer, silenced: actsForViewer && said === false },
        ];
      }),
    );
  },
  equals: sameValue,
};

/**
 * Facts: `mateLink` and `mateRow`. Question: which Mate serves each of these environments, as its
 * row draws it (its name, face and application), by environment id; an environment no Mate link
 * an organization lists names is left out? Demand: navigation and the organization's Zerops listing.
 */
export const environmentMates: Projection<
  ReadonlyArray<string>,
  Readonly<Record<string, MateRowFacts>>
> = {
  name: "environmentMates",
  keyOf: (environmentIds) => environmentIds.join(" "),
  derive: (read, environmentIds) =>
    Object.fromEntries(
      environmentIds.flatMap((environmentId) => {
        const link = read.derived(mateOfEnvironment, environmentId);
        return link === null || link.orgId === null
          ? []
          : [
              [
                environmentId,
                read.derived(mateRow, { orgId: link.orgId, projectId: link.projectId }),
              ] as const,
            ];
      }),
    ),
  equals: sameValue,
};

/**
 * Facts: `mate.state`'s stop (`mateRow.stop`). Question: which of the organization's Mates are
 * stopped, by project id: Zerops lists their project or container stopped, so nothing of theirs
 * runs, answers or takes work until they start, whatever HQ last kept of them (their runs, their
 * work, their tasks)? Every surface that reads those records reads this. Demand: navigation and the
 * organization's Zerops listing.
 */
export const matesStopped: Projection<string, Readonly<Record<string, true>>> = {
  name: "matesStopped",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const stopped: Record<string, true> = {};
    for (const [projectId, row] of Object.entries(read.derived(orgMateRows, orgId)))
      if (row.stop === "stopped") stopped[projectId] = true;
    return stopped;
  },
  equals: sameValue,
};

/** What the open Mate's own page says of it besides its row. */
export interface MatePageFacts {
  /**
   * `mate.serverVersion` on its page: the version its own server answers while this tab reads it,
   * else the one HQ last heard, else the last answer it gave here. No clock decides between them.
   */
  readonly version: string | undefined;
}

/**
 * Facts: `mate.serverVersion` on the open Mate's page. Question: which version does this Mate run?
 * Demand: navigation and the Mate's own link.
 */
export const matePage: Projection<MateProjectKey, MatePageFacts> = {
  name: "matePage",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    let own: string | undefined;
    for (const target of [...read.index(MATE_PROJECT_LINKS, key.projectId)].sort()) {
      const link = read.derived(mateLink, target);
      const reading = link?.container.reading?.reading;
      if (reading?.kind !== "ready") continue;
      if (link?.watched === true) return { version: reading.descriptor.serverVersion };
      own ??= reading.descriptor.serverVersion;
    }
    return { version: read.derived(mateRow, key).version ?? own };
  },
  equals: sameValue,
};

/** One of a project's Mates as HQ lists it, a Mate still being made included. */
export type ProjectMate = MenuMate;

export interface ProjectMatesKey {
  readonly orgId: string;
  /** HQ's application id. */
  readonly groupId: string;
}

/**
 * Facts: `project.mates`, `mate.automated`. Question: which Mates does this application have, in
 * HQ's order, and which are automated? None while HQ's list is unread, and an empty list for an
 * application HQ lists but draws no group for. Demand: navigation.
 */
export const projectMates: Projection<ProjectMatesKey, ReadonlyArray<ProjectMate> | undefined> = {
  name: "projectMates",
  keyOf: ({ orgId, groupId }) => `${orgId}/${groupId}`,
  derive: (read, { orgId, groupId }) => projectMatesOf(read.derived(menuTree, orgId), groupId),
  equals: sameValue,
};

/**
 * Facts: `project.mates`' drawn order, `mate.activityAt`. Question: in which order do the
 * application's lists (the menu's group, its Mates tab) draw its Mates? The latest moment its row
 * shows first (`mateRow.moment`); those that never did anything after them, then those not yet a
 * project, each in HQ's order. None while HQ's list is unread. Demand: navigation and the Mates'
 * attention and overview.
 */
export const projectMatesInOrder: Projection<
  ProjectMatesKey,
  ReadonlyArray<ProjectMate> | undefined
> = {
  name: "projectMatesInOrder",
  keyOf: ({ orgId, groupId }) => `${orgId}/${groupId}`,
  derive: (read, key) => {
    const mates = read.derived(projectMates, key);
    if (mates === undefined) return undefined;
    const rank = (member: ProjectMate) =>
      member.projectId === null
        ? Number.NEGATIVE_INFINITY
        : (read.derived(mateRow, { orgId: key.orgId, projectId: member.projectId }).moment ??
          Number.MIN_SAFE_INTEGER);
    const ranks = new Map(mates.map((member) => [member.key, rank(member)]));
    // A stable sort: equal ranks keep HQ's order.
    return [...mates].sort((left, right) => {
      const [a, b] = [ranks.get(left.key)!, ranks.get(right.key)!];
      return a === b ? 0 : a > b ? -1 : 1;
    });
  },
  equals: sameValue,
};

/**
 * Facts: `project.mates` for every application HQ lists. Question: which Mates does each
 * application have, by its id? An application HQ lists but draws no group for has none; unread
 * (undefined) while HQ's list is. Demand: navigation.
 */
export const orgProjectMates: Projection<
  string,
  Readonly<Record<string, ReadonlyArray<ProjectMate>>> | undefined
> = {
  name: "orgProjectMates",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const tree = read.derived(menuTree, orgId);
    if (tree.state !== "known") return undefined;
    return Object.fromEntries([
      ...tree.groups.map((group) => [group.id, projectMatesOf(tree, group.id) ?? []] as const),
      ...tree.undrawn.map((groupId) => [groupId, []] as const),
    ]);
  },
  equals: sameValue,
};

/**
 * Facts: `project.mates`' drawn order for every application HQ lists. Question: in which order do
 * each application's lists draw its Mates' projects (`projectMatesInOrder`), by its id? Unread
 * (undefined) while HQ's list is. Demand: navigation and the Mates' attention and overview.
 */
export const orgMateOrder: Projection<
  string,
  Readonly<Record<string, ReadonlyArray<string>>> | undefined
> = {
  name: "orgMateOrder",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const apps = read.derived(orgProjectMates, orgId);
    if (apps === undefined) return undefined;
    return Object.fromEntries(
      Object.keys(apps).map((groupId) => [
        groupId,
        (read.derived(projectMatesInOrder, { orgId, groupId }) ?? []).flatMap(({ projectId }) =>
          projectId === null ? [] : [projectId],
        ),
      ]),
    );
  },
  equals: sameValue,
};

/** One Mate column of an application's access view. */
export interface AccessMate {
  readonly projectId: string;
  /** `mate.name`, its row's. */
  readonly name: string;
}

/**
 * Facts: `project.mates`' access view. Question: which of the application's Mates has a column in
 * who has access, and what is it called? Each listed Mate with a project, whatever kind HQ places it
 * as, but one another organization has; none while HQ's list is unread. Demand: navigation.
 */
export const accessMates: Projection<ProjectMatesKey, ReadonlyArray<AccessMate>> = {
  name: "accessMates",
  keyOf: ({ orgId, groupId }) => `${orgId}/${groupId}`,
  derive: (read, key) =>
    (read.derived(projectMates, key) ?? []).flatMap(({ projectId }): ReadonlyArray<AccessMate> => {
      if (projectId === null) return [];
      const { name, elsewhereSince } = read.derived(mateRow, { orgId: key.orgId, projectId });
      return elsewhereSince === undefined ? [{ projectId, name }] : [];
    }),
  equals: sameValue,
};

/**
 * Facts: `mate.mine`. Question: which projects HQ places for the reader are theirs, by HQ's person
 * facts? Unread (undefined) while HQ's person facts are: no surface guesses either way meanwhile.
 * Demand: navigation.
 */
export const mineMates: Projection<string, ReadonlyArray<string> | undefined> = {
  name: "mineMates",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const placed = read.members(placementsScope(orgId));
    if (placed.coverage === "unknown") return undefined;
    return placed.ids.filter((projectId) => {
      const placement = read.fact("placement", projectId);
      return placement.kind === "known" && placement.value.person?.mine === true;
    });
  },
  equals: sameValue,
};

/** A Mate a person may name with `@`: who it is and how it looks. */
export interface MentionableMate {
  readonly projectId: string;
  /** A colleague's Mate: whose it is (HQ's name for its owner, "" when HQ does not know it). */
  readonly owner?: string | undefined;
  /**
   * Why an ask of it does not go straight (HQ's `/api/mate/peers`): `send`, it waits for one
   * person's Send; `owner_only`, its owner lets only their own Mates ask it. `words`: HQ's sentence.
   */
  readonly waits?: { readonly reason: "send" | "owner_only"; readonly words: string } | undefined;
  /** `mate.name` as HQ names it. */
  readonly name: string;
  /** The project it belongs to, as HQ names it. */
  readonly project: string | undefined;
  /** HQ's id of the application it works on; none where HQ places it in none. */
  readonly appId: string | undefined;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
}

/**
 * Facts: `project.mates`' mentionable view. Question: whom may the reader address with `@`? Their
 * own Mates (`mineMates`) HQ names, never an automated one, which takes its tasks from outside, nor
 * one another organization has; by name. None while HQ's person facts are unread. Demand: navigation.
 */
export const mentionableMates: Projection<string, ReadonlyArray<MentionableMate>> = {
  name: "mentionableMates",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const mine = read.derived(mineMates, orgId);
    if (mine === undefined) return [];
    const identities = read.derived(hqMateIdentities, orgId);
    const mates = mine.flatMap((projectId): ReadonlyArray<MentionableMate> => {
      const identity = identities[projectId];
      if (identity === undefined || identity.name.trim() === "") return [];
      const row = read.derived(mateRow, { orgId, projectId });
      if (row.automated) return [];
      if (row.elsewhereSince !== undefined) return [];
      const { name, project, tint, shape } = identity;
      return [{ projectId, name, project, appId: row.application?.id, tint, shape }];
    });
    return mates.sort(
      (a, b) => a.name.localeCompare(b.name) || a.projectId.localeCompare(b.projectId),
    );
  },
  equals: sameValue,
};

/** A Mate's face as navigation draws it. */
export interface MateDrawnFace {
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
}

/**
 * Facts: `hqMateIdentities`. Question: how is each Mate HQ places for the reader drawn, by project
 * id, the person's own or a colleague's? Read by the `@` menu for a colleague's Mate HQ names by
 * project only. Demand: navigation.
 */
export const mateFaces: Projection<string, Readonly<Record<string, MateDrawnFace>>> = {
  name: "mateFaces",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    Object.fromEntries(
      Object.entries(read.derived(hqMateIdentities, orgId)).map(([projectId, identity]) => [
        projectId,
        { tint: identity.tint, shape: identity.shape },
      ]),
    ),
  equals: sameValue,
};

/** A Mate that can be offered an application's task. */
export interface MateTaker {
  readonly projectId: string;
  /** `mate.owner`: the Zerops user HQ names its owner. */
  readonly ownerUserId: string | undefined;
  /** `mate.automated`, its row's mark. */
  readonly automated: boolean;
  /**
   * The Board protocol its server speaks (HQ relays it in the Mate's summary): from 1 it draws a
   * board ask's card, from 2 also a task put on the Board directly; 0 until known.
   */
  readonly boardProtocol: number;
}

export interface MateTakersKey {
  readonly orgId: string;
  /** HQ's application id. */
  readonly appId: string;
}

/**
 * Facts: `project.mates`' takers view. Question: which of the application's Mates can be offered a
 * task? Every Mate HQ places in it, automated or not, as HQ places them, but one another
 * organization has. Demand: navigation.
 */
export const mateTakers: Projection<MateTakersKey, ReadonlyArray<MateTaker>> = {
  name: "mateTakers",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) =>
    read.members(placementsScope(orgId)).ids.flatMap((projectId): ReadonlyArray<MateTaker> => {
      const placement = read.fact("placement", projectId);
      if (placement.kind !== "known" || placement.value.appId !== appId) return [];
      if (placement.value.mate == null) return [];
      const mate = read.fact("hqMate", projectId);
      const { automated, elsewhereSince } = read.derived(mateRow, { orgId, projectId });
      if (elsewhereSince !== undefined) return [];
      return [
        {
          projectId,
          ownerUserId: placement.value.person?.ownerUserId ?? undefined,
          automated,
          boardProtocol:
            mate.kind === "known" ? (mate.value.overview.identity?.board?.protocol ?? 0) : 0,
        },
      ];
    }),
  equals: sameValue,
};

/**
 * Facts: `mate.signIn`'s signers. Question: who signs each of this Mate's logins in now, as HQ
 * says it (`signedInNow`)? None while unread. Demand: navigation.
 */
export const mateSigners: Projection<MateProjectKey, MatePartsValue["signedInNow"] | undefined> = {
  name: "mateSigners",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  equals: sameValue,
  derive: mateSignersOf,
};

/** The agents an application's Mates are signed in with. */
export interface ApplicationAgents {
  /** Each Mate's own by project id; a Mate HQ has not told of yet has none here. */
  readonly byMate: Readonly<Record<string, ReadonlyArray<BirthAgent>>>;
  /** HQ has told of every one of its Mates. */
  readonly read: boolean;
}

/**
 * Facts: `mate.signIn`'s signers. Question: which agents is each Mate of this application signed in
 * with by a person, as HQ says it (`signedInNow`; an API key is nobody's sign-in)? Demand: navigation.
 */
export const applicationAgents: Projection<MateTakersKey, ApplicationAgents> = {
  name: "applicationAgents",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) => {
    const byMate: Record<string, ReadonlyArray<BirthAgent>> = {};
    let told = read.coverage(placementsScope(orgId)) === "complete";
    for (const { projectId, placement } of placedInApplication(read, orgId, appId)) {
      if (placement.mate == null) continue;
      const parts = read.fact("mateParts", projectId);
      if (parts.kind !== "known") {
        told = false;
        continue;
      }
      const signers = parts.value.signedInNow ?? {};
      byMate[projectId] = BirthAgent.literals.filter((agent) => signers[agent] !== undefined);
    }
    return { byMate, read: told };
  },
  equals: sameValue,
};

/**
 * Facts: `applicationAgents`. Question: which agent do the other Mates of this Mate's application
 * use most, and is that settled? A project HQ places in no application has none. Demand: navigation.
 */
export const usualAgent: Projection<
  MateProjectKey,
  { readonly usual: ZeropsAgentId | null; readonly settled: boolean }
> = {
  name: "usualAgent",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, { orgId, projectId }) => {
    const placement = read.fact("placement", projectId);
    if (placement.kind !== "known")
      return { usual: null, settled: read.coverage(placementsScope(orgId)) === "complete" };
    const { appId } = placement.value;
    if (appId == null) return { usual: null, settled: true };
    const { byMate, read: settled } = read.derived(applicationAgents, { orgId, appId });
    const others = Object.entries(byMate).flatMap(([id, agents]) =>
      id === projectId ? [] : [agents],
    );
    return { usual: usualAgentOf(others), settled };
  },
  equals: sameValue,
};

/** What the reader may do on a Mate. */
export interface MateReachReading {
  /** HQ has said the reader's entry on the Mate; until then nothing is judged. */
  readonly said: boolean;
  /** Its doors (`mateReach`): read, work, administer, operate. */
  readonly doors: MateReach;
  /** Its conversation: whether the reader reads it, writes in it, and sees it live. */
  readonly conversation: {
    readonly read: boolean;
    readonly write: boolean;
    readonly live: boolean;
  };
}

/**
 * Facts: `mate.reach`. Question: what may the reader do on this Mate? Decided from HQ's entry and
 * the reader's role in HQ's person facts alone (`mateDoors`), the standing the Mate's own gate
 * reads; the reader's Zerops roster plays no part. Demand: navigation.
 */
export const readerReach: Projection<MateProjectKey, MateReachReading> = {
  name: "readerReach",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    const person = read.derived(hqProjectPerson, key);
    return {
      said: person?.entry !== undefined,
      doors: mateDoors(person?.entry, person?.role),
      conversation: mateConversationOffers(person?.entry),
    };
  },
  equals: sameValue,
};

/**
 * Facts: `project.people`'s owner. Question: does HQ say this Mate has no owner, so the reader's
 * press that signs in its agent claims it first (`claim-mate`)? `false` while unread or owned.
 * Demand: navigation.
 */
export const mateOwnerless: Projection<MateProjectKey, boolean> = {
  name: "mateOwnerless",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => read.derived(hqProjectPerson, key)?.owned === false,
  equals: sameValue,
};

/** Which links does HQ hold for the reader's placed Mates? Demand: navigation. */
export const hqMateLinks: Projection<
  string,
  Readonly<Record<string, ReturnType<typeof hqMateLink.derive>>>
> = {
  name: "hqMateLinks",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    Object.fromEntries(
      read
        .members(placementsScope(orgId))
        .ids.map((projectId) => [projectId, read.derived(hqMateLink, { orgId, projectId })]),
    ),
  equals: sameValue,
};

/** The verbs HQ takes on each placed Mate's container (`restart`, `stop`), by project. */
export const mateContainerVerbs: Projection<
  string,
  Readonly<Record<string, ReadonlyArray<string>>>
> = {
  name: "mateContainerVerbs",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    Object.fromEntries(
      placedComputers(read, orgId).map((computer) => [computer.id, verbsTaken(read, computer)]),
    ),
  equals: sameValue,
};

/**
 * Facts: `mate.reach` for every Mate HQ places for the reader. Question: what may the reader do on
 * each of them, by project id? Demand: navigation.
 */
export const readerReaches: Projection<string, Readonly<Record<string, MateReachReading>>> = {
  name: "readerReaches",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    Object.fromEntries(
      read
        .members(placementsScope(orgId))
        .ids.map((projectId) => [projectId, read.derived(readerReach, { orgId, projectId })]),
    ),
  equals: sameValue,
};

export interface MateSignInAsksKey {
  readonly orgId: string;
  /** The signed-in Zerops user. */
  readonly viewer: string;
}

/**
 * Facts: `mate.asksViewerToSignIn` for every Mate HQ places for the reader that the organization's
 * Zerops listing holds and that is not on its way off Zerops. Question: which of them hold the
 * reader on their sign-in, by project id? Demand: navigation and the organization's Zerops listing.
 */
export const mateSignInAsks: Projection<MateSignInAsksKey, Readonly<Record<string, true>>> = {
  name: "mateSignInAsks",
  keyOf: ({ orgId, viewer }) => `${orgId}/${viewer}`,
  derive: (read, { orgId, viewer }) => {
    const asks: Record<string, true> = {};
    for (const projectId of read.members(placementsScope(orgId)).ids) {
      const placement = read.fact("placement", projectId);
      const project = read.fact("project", projectId);
      if (placement.kind !== "known" || placement.value.mate == null || project.kind !== "known")
        continue;
      const deletion = mateDeletionOf({
        operation: placement.value.operation ?? undefined,
        status: project.value.status,
      });
      if (mateGoing(deletion)) continue;
      if (read.derived(mateSignIn, { orgId, projectId, viewer }).asksViewer === true)
        asks[projectId] = true;
    }
    return asks;
  },
  equals: sameValue,
};

/**
 * Facts: each placed Mate's sign-in standing (`mateSignIn`). Question: which Mates need a sign-in
 * that waits on the reader (`mateSignInWaitsOnViewer`), by project id, whatever their container
 * does, so none of them is asked anything until then? Demand: navigation.
 */
export const matesWaitingForSignIn: Projection<
  MateSignInAsksKey,
  Readonly<Record<string, true>>
> = {
  name: "matesWaitingForSignIn",
  keyOf: ({ orgId, viewer }) => `${orgId}/${viewer}`,
  derive: (read, { orgId, viewer }) => {
    const waiting: Record<string, true> = {};
    for (const projectId of read.members(placementsScope(orgId)).ids)
      if (mateSignInWaitsOnViewer(read.derived(mateSignIn, { orgId, projectId, viewer })))
        waiting[projectId] = true;
    return waiting;
  },
  equals: sameValue,
};

/**
 * Facts: each placed Mate's sign-in standing (`mateSignIn`). Question: which agents each Mate runs
 * on as HQ records them, those a person signed in first and then those on an API key, by project
 * id, none where it names none (a Mate that waits for a sign-in, or not read yet)? Demand:
 * navigation.
 */
export const matesRecordedAgents: Projection<
  MateSignInAsksKey,
  Readonly<Record<string, ReadonlyArray<ZeropsAgentId>>>
> = {
  name: "matesRecordedAgents",
  keyOf: ({ orgId, viewer }) => `${orgId}/${viewer}`,
  derive: (read, { orgId, viewer }) => {
    const agents: Record<string, ReadonlyArray<ZeropsAgentId>> = {};
    for (const projectId of read.members(placementsScope(orgId)).ids) {
      const standing = read.derived(mateSignIn, { orgId, projectId, viewer });
      if (mateSignInNeeded(standing)) continue;
      const named = [...(standing.signedInAgents ?? []), ...(standing.keyAgents ?? [])];
      if (named.length > 0) agents[projectId] = named;
    }
    return agents;
  },
  equals: sameValue,
};

/**
 * `mate.previewHosts`, keyed by its project: the services its previews run in, its main's and
 * each change's own, with how each run stands (`previewHosts`), which its services list names. None
 * while its runs report is unread. Demand: its `mate-detail`, while the list is drawn.
 */
export const matePreviewHosts: Projection<string, ReadonlyArray<PreviewHost> | undefined> = {
  name: "matePreviewHosts",
  keyOf: (projectId) => projectId,
  derive: (read, projectId) => {
    const parts = mateRunsRead(read, projectId);
    return parts.known ? previewHosts(parts.runs?.runs) : undefined;
  },
  equals: sameValue,
  demand: (read, projectId) => {
    // HQ answers a Mate's detail under the application it is placed in.
    const placement = read.fact("placement", projectId);
    const appId = placement.kind === "known" ? (placement.value.appId ?? undefined) : undefined;
    return [mateDetailDemand(mateDetailOwner(projectId, appId))];
  },
};

/**
 * A Mate's stage (`HqMateStage`) as its `mate-detail` carries it; none while that is unread or
 * for a Mate in no application.
 */
export const mateStageOf: Projection<{ readonly projectId: string }, StageHold | undefined> = {
  name: "mateStageOf",
  keyOf: ({ projectId }) => projectId,
  derive: (read, { projectId }) => {
    const detail = read.fact("hqMateDetail", projectId);
    if (detail.kind !== "known" || detail.value.stage === null) return undefined;
    const { follows, repos } = detail.value.stage;
    return { follows, repos };
  },
  equals: sameValue,
};

/**
 * `mate.mainPreviewBuilding`, keyed by its project in its application: whether one of its main's
 * previews builds now, by its run's own state (`mainPreviewBuilds`); an unread placement says
 * none does.
 */
export const mainPreviewBuilding: Projection<
  { readonly orgId: string; readonly appId: string; readonly mateProjectId: string },
  boolean
> = {
  name: "mainPreviewBuilding",
  keyOf: ({ orgId, appId, mateProjectId }) => `${orgId}/${appId}/${mateProjectId}`,
  derive: (read, { orgId, appId, mateProjectId }) => {
    const parts = mateRunsRead(read, mateProjectId, { orgId, appId });
    const detail = read.derived(hqAppDetail, { orgId, appId });
    return (
      parts.known && mainPreviewBuilds(mainPreviewRuns(parts.runs?.runs, mateTierHosts(detail)))
    );
  },
  equals: sameValue,
  demand: (_read, { appId, mateProjectId }) => [
    mateDetailDemand(mateDetailOwner(mateProjectId, appId)),
  ],
};

/**
 * A person's message whose words go back to the composer they were sent from: refused before
 * anything of its run ran (admission), or taken back while it waited.
 */
export interface EngineWordsBack {
  readonly messageId: string;
  readonly text: string;
  /** Taken back while it waited; else admission refused it. */
  readonly withdrawn: boolean;
  /** Someone other than its sender withdrew it while it waited: the words are its sender's still. */
  readonly byAnother?: true;
  /** The id it was sent under, where the agent moved it behind its turn since (`movedTo`). */
  readonly sentId?: string;
  /** A Try again says it: it goes back no more, and leaves the composer it went back to. */
  readonly saidAgain?: true;
  /** A composer took them already: they go in no other. */
  readonly taken?: true;
  /** Taken back where a Stop left it unread: only the page that pressed gets it (`composerTakeBack`). */
  readonly pressed?: true;
  /** Its run and item, where the Mate keeps whose words came back (`back`): a TakeBack names them. */
  readonly runId?: string;
  readonly itemId?: string;
  /**
   * Where its Mate keeps it for its author (`back`): whose it is, the subject of the person whose
   * Stop ended it, and why it was refused, where that is known.
   */
  readonly kept?: { readonly author: string; readonly stoppedBy?: string; readonly why?: string };
  /** The Draft it was aimed at from a card or a fix: taken back, the composer is aimed there again. */
  readonly about?: MessageAbout;
  /** The pictures and files it carried, as it carried them: they come back with its words. */
  readonly attachments: ReadonlyArray<PersonAttachment>;
  /** Sent to be put on the Board (`/board`): back alone in an empty draft, it goes so again. */
  readonly forBoard?: true;
}

/**
 * A Mate's conversation's messages whose words go back to the composer they were sent from:
 * refused before anything of their run ran, or taken back while they waited (Take it back, or the
 * person's Stop that takes back the words still waiting).
 */
export const engineWordsBack: Projection<EngineConversationKey, ReadonlyArray<EngineWordsBack>> = {
  name: "engineWordsBack",
  keyOf: engineConversationId,
  derive: wordsBackOf,
  equals: sameValue,
};

/** Whether a message sent into a Mate's conversation now waits behind the run at work. */
export interface EngineSendWaiting {
  /** Words alone, sent to go into the run at work. */
  readonly plain: boolean;
  /** With pictures or files. */
  readonly withFiles: boolean;
  /** Sent to wait for its own run (the composer's queue). */
  readonly queued: boolean;
}

/**
 * Facts: the conversation's run at work and whether its session takes a message
 * (`engineSendStandingOf`). Question: does a message sent now wait in the queue behind it, its own
 * run next (`engineSendWaits`)? Demand: the open conversation's engine records.
 */
export const engineSendWaiting: Projection<EngineConversationKey, EngineSendWaiting> = {
  name: "engineSendWaiting",
  keyOf: engineConversationId,
  derive: (read, key) => {
    const standing = engineSendStandingOf(read, key);
    return {
      plain: engineSendWaits(standing, { attachments: false, own: false }),
      withFiles: engineSendWaits(standing, { attachments: true, own: false }),
      queued: engineSendWaits(standing, { attachments: false, own: true }),
    };
  },
  equals: sameValue,
};

/**
 * Facts: the conversation's run at work. Question: since when does the engine compact its context
 * on its own (`engineCompactingSince`), a wait that is no turn of the Mate's; null while it does
 * not? Demand: the open conversation's engine records.
 */
export const engineCompacting: Projection<EngineConversationKey, number | null> = {
  name: "engineCompacting",
  keyOf: engineConversationId,
  derive: engineCompactingSince,
  equals: sameValue,
};
