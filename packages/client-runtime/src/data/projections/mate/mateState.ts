/**
 * A Mate's state and the verbs a person is offered on it: one pure answer that the menu (the
 * projects screen's and the left menu's), the left menu's row and the Mate's page render. None of
 * them decides it again.
 *
 * One rule for the whole screen (guide 0.8): **a verb a person cannot finish is not offered**. A
 * platform write the platform refuses from the person's role, or an HQ write HQ refuses, is never
 * drawn: an offer that fails afterwards turns a permission into an error message.
 */
import {
  bareStatus,
  serviceStands,
  type ProjectStatus,
  type ServiceStatus,
} from "../../../zerops/platformStatus.ts";
import { projectReach, type ZeropsOrgRole } from "@t3tools/shared/zeropsRoles";
import type { HqOfferState } from "@t3tools/shared/hqOffers";

import type { ZeropsCandidate } from "../../../zerops/candidates.ts";
import type { ContainerLevel } from "../../../zerops/environments/containerMachine.ts";
import type { MateContainerLevel } from "../../../zerops/environments/containerRows.ts";
import type { HqMateOfferStates } from "../../../zerops/hq/placement.ts";
import type { MateVisibility } from "../../../zerops/mateAccess.ts";
import { hasMate, PROJECT_GOING_STATUSES } from "../../../zerops/mateEnvironments.ts";
import { readZeropsMembership } from "../../../zerops/groups.ts";
import type { HqVerb, MateState, MateStopStanding, MateVerbs } from "./index.ts";

/** Who is looking, as much as their verbs need. */
export interface MateViewerFacts {
  /**
   * Their effective role on a project HQ holds no Mate for (`resolveMateProjectRole`). On a Mate
   * HQ places, `works` decides instead.
   */
  readonly role: ZeropsOrgRole;
  /** On a Mate HQ places: whether its work door opens for them (`mateReach`, HQ's entry and role). */
  readonly works?: boolean | undefined;
  /** Whether it opens for them, as HQ says (`person.entry`); absent while it is not judged. */
  readonly visibility: MateVisibility | undefined;
  /** HQ's offers of its record and its place (`hqMateOffers`); absent while HQ has not said. */
  readonly offers: HqMateOfferStates | undefined;
  /** An owner or admin of the organization, who hands Mates over (`handsOverMates`). */
  readonly handsOver: boolean;
}

/** How a Mate comes up, as `mateComing` says it (a shared birth's carries its birth); absent once it has come. */
type MateComingStep =
  | { readonly kind: "coming"; readonly birth?: unknown }
  | { readonly kind: "failed" }
  | undefined;

/**
 * How far a Mate has come into being: a shared birth HQ holds open for its project (`birth`),
 * coming up (`coming`), stopped (`failed`), or come (`none`).
 */
type MateArrival = "none" | "birth" | "coming" | "failed";

function mateArrivalOf(coming: MateComingStep): MateArrival {
  if (coming === undefined) return "none";
  if (coming.kind === "coming") return coming.birth === undefined ? "coming" : "birth";
  return "failed";
}

export interface MateFacts {
  /** Its row in the listing: group, platform statuses, its project's placement and tags. */
  readonly candidate: ZeropsCandidate;
  /** Its container machine's level; absent while no machine reads its target. */
  readonly level: MateContainerLevel | undefined;
  readonly coming: MateComingStep;
  /** HQ's deletion of it runs or waits for its maker (`mateGoing` over `mateDeletionOf`), on every device. */
  readonly deletionGoing: boolean;
  /** HQ's placement is current: a project it does not place is placed nowhere. */
  readonly placementKnown: boolean;
  /** Who is looking; `null` where the surface does not read them, and then no verb is offered. */
  readonly viewer: MateViewerFacts | null;
}

const NO_VERBS: MateVerbs = {
  start: false,
  stop: false,
  restart: false,
  rename: false,
  face: "no",
  stage: "no",
  assign: false,
  access: false,
  move: "no",
  leave: "no",
  delete: false,
};

/** Levels at which the platform or our own verb is already bringing the container up. */
const COMING_UP: ReadonlySet<ContainerLevel["level"]> = new Set([
  "creating",
  "provisioning",
  "restarting",
  "updating",
]);

/** An offer of HQ's as a surface draws it: pressable, drawn while HQ has not said, or not drawn. */
export const hqVerb = (state: HqOfferState): HqVerb =>
  state.kind === "allowed" ? "offered" : state.kind === "refused" ? "no" : "held";

/** The project, or its container while the project is ACTIVE, is STOPPED. */
const isStopped = (candidate: ZeropsCandidate): boolean =>
  serviceStands(candidate.project.status) === "stopped" ||
  serviceStands(candidate.service?.status) === "stopped";

/** Its container starts, which one being created does not yet. */
const isStarting = (status: ServiceStatus | ProjectStatus): boolean =>
  bareStatus(status) === "STARTING";

/** The project or its container is on its way to or from STOPPED: the platform is at work. */
const inTransition = (candidate: ZeropsCandidate): boolean =>
  [candidate.project.status, candidate.service?.status].some(
    (status) =>
      status !== undefined && (isStarting(status) || serviceStands(status) === "stopping"),
  );

/** A Mate container's status, and whether it ran before: by its deploy, or by HQ's word. */
export interface MateContainerState {
  readonly status: ServiceStatus;
  readonly activeAppVersion?: unknown;
  readonly startedBefore?: true;
}

/** A container STARTING that ran before: it starts again, where one never deployed comes up. */
export const startsAgain = (service: MateContainerState | undefined): boolean =>
  service !== undefined &&
  isStarting(service.status) &&
  (service.activeAppVersion != null || service.startedBefore === true);

/**
 * Its project on its way to STOPPED, at it or on its way back — or, in a running project or one not
 * read, its container: undefined while it runs, or comes up the first time (`startsAgain`).
 */
export function mateStopStanding(candidate: {
  readonly project?: { readonly status: ProjectStatus } | undefined;
  readonly service?: MateContainerState | undefined;
}): MateStopStanding | undefined {
  const project = candidate.project?.status ?? "ACTIVE";
  const stands = serviceStands(project === "ACTIVE" ? candidate.service?.status : project);
  if (stands === "stopping" || stands === "stopped") return stands;
  return isStarting(project) || (project === "ACTIVE" && startsAgain(candidate.service))
    ? "starting"
    : undefined;
}

/** Whether a Mate is on its way off Zerops: HQ's deletion of it runs, or the platform says so. */
function mateDeleting(status: ProjectStatus, going: boolean): boolean {
  return going || PROJECT_GOING_STATUSES.has(status);
}

/** HQ starts its Mates. A stopped, standalone project still has Zerops' own Start. */
export function mateStartOwner(candidate: ZeropsCandidate): "hq" | "zerops" | null {
  if (hasMate(candidate)) return "hq";
  if (
    candidate.project.hq === undefined &&
    candidate.service === undefined &&
    candidate.project.status === "STOPPED"
  )
    return "zerops";
  return null;
}

export function mateState(facts: MateFacts): MateState {
  const { candidate, viewer } = facts;
  const arrival = mateArrivalOf(facts.coming);
  const deleting = mateDeleting(candidate.project.status, facts.deletionGoing);
  // A project HQ holds no record of is no Mate by HQ's word (`hasMate`); its Mate container standing
  // there is what makes it a Mate outside HQ.
  const outsideHq =
    facts.placementKnown &&
    candidate.project.hq === undefined &&
    candidate.service !== undefined &&
    arrival === "none";
  const reach = viewer === null ? null : projectReach(viewer.role);
  const mayWork =
    candidate.project.hq !== undefined && viewer?.works !== undefined
      ? viewer.works
      : reach === "work" || reach === "administer";
  const operates =
    viewer !== null &&
    (candidate.project.hq === undefined
      ? facts.placementKnown && mayWork
      : mayWork && viewer.visibility === "open");
  const state = (menu: MateState["menu"], verbs: MateVerbs = NO_VERBS): MateState => ({
    deleting,
    outsideHq,
    operates,
    menu,
    verbs,
  });
  if (deleting) return state("none");
  // A shared birth's own entries (Continue, Delete) are HQ's answer for the person.
  if (arrival === "birth") return state("birth");
  if (outsideHq) return state("outside");

  const record =
    viewer?.offers?.held === true && candidate.project.hq?.mate != null ? viewer.offers : undefined;
  const mate = hasMate(candidate);
  const edits = record !== undefined && mate ? hqVerb(record.edit) : "no";
  const remove = edits === "offered";
  if (arrival === "coming") return state("setup", { ...NO_VERBS, delete: remove });

  const level = facts.level;
  return state("verbs", {
    start:
      operates &&
      mateStartOwner(candidate) !== null &&
      candidate.group === "unavailable" &&
      candidate.creationFailed === undefined &&
      candidate.missingContainer !== true &&
      !inTransition(candidate) &&
      isStopped(candidate),
    // From a running project only: never beside Start, nor while the platform is moving it.
    stop:
      operates &&
      mate &&
      candidate.project.status === "ACTIVE" &&
      candidate.service !== undefined &&
      !isStopped(candidate) &&
      !inTransition(candidate),
    // One that runs, or failed (`restartWay` picks how). Never while the platform or our verb already
    // brings it up: a restart would race it.
    restart:
      operates &&
      candidate.project.status === "ACTIVE" &&
      ["running", "failed"].includes(serviceStands(candidate.service?.status)) &&
      (level === undefined || !COMING_UP.has(level.level) || level.overdue),
    rename: operates && mate && reach === "administer",
    face: edits,
    stage: edits,
    assign: viewer?.handsOver === true && candidate.project.hq?.mate?.automated !== true,
    access: viewer !== null,
    move: record === undefined ? "no" : hqVerb(record.edit),
    leave:
      record === undefined || readZeropsMembership(candidate.project).groupId === undefined
        ? "no"
        : hqVerb(record.detach),
    delete: remove,
  });
}
