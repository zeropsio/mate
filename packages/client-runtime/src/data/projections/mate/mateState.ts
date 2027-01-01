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
  containerFailed,
  serviceStands,
  type ProjectStatus,
  type RunWord,
  type ServiceStatus,
} from "../../../zerops/platformStatus.ts";
import { projectReach, type ZeropsOrgRole } from "@t3tools/shared/zeropsRoles";
import type { HqOfferState } from "@t3tools/shared/hqOffers";

import type { ZeropsCandidate } from "../../../zerops/candidates.ts";
import type { ContainerLevel, HqPresence } from "../../../zerops/environments/containerMachine.ts";
import type { MateContainerLevel } from "../../../zerops/environments/containerRows.ts";
import type { HqMateOfferStates } from "../../../zerops/hq/placement.ts";
import type { MateVisibility } from "../../../zerops/mateAccess.ts";
import { hasMate, PROJECT_GOING_STATUSES } from "../../../zerops/mateEnvironments.ts";
import { readZeropsMembership } from "../../../zerops/groups.ts";
import { projectPress, type ProjectPress } from "../../../zerops/hq/projectPress.ts";
import type { HqOperationStanding } from "../hqOperation.ts";
import { mateProjectChangeOf } from "../mateProjectChange.ts";
import { mateRestartOf } from "../mateRestart.ts";
import type { HqVerb, MateState, MateStopStanding, MateVerbs } from "./index.ts";

/** Who is looking, as much as their verbs need. */
export interface MateViewerFacts {
  /**
   * Their effective role on a project HQ holds no Mate for (`resolveMateProjectRole`). On a Mate
   * HQ places, `works` decides instead. One this build cannot read reaches nothing.
   */
  readonly role: ZeropsOrgRole | "unknown";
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
  readonly link: HqPresence | null;
  /** Its container machine's level; absent while no machine reads its target. */
  readonly level: MateContainerLevel | undefined;
  readonly coming: MateComingStep;
  /** HQ's deletion of it runs or waits for its maker (`mateGoing` over `mateDeletionOf`), on every device. */
  readonly deletionGoing: boolean;
  /** HQ's placement is current: a project it does not place is placed nowhere. */
  readonly placementKnown: boolean;
  /** The verbs HQ takes on its container now (`mateContainerVerbs`); empty while HQ has not said. */
  readonly taken: ReadonlyArray<string>;
  /** Why no HQ write can be sent now (`hqWritesAway`); `null` or absent while one can. */
  readonly hqAway?: string | null | undefined;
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

/** Its container starts, which one being created does not yet. */
const isStarting = (status: ServiceStatus | ProjectStatus): boolean =>
  bareStatus(status) === "STARTING";

/** A Mate container's status, and by its deploy whether it ran before. */
export interface MateContainerState {
  readonly status: ServiceStatus;
  readonly activeAppVersion?: unknown;
}

/** A container STARTING that ran before: it starts again, where one never deployed comes up. */
export const startsAgain = (service: MateContainerState | undefined): boolean =>
  service !== undefined && isStarting(service.status) && service.activeAppVersion != null;

declare const readPower: unique symbol;
type PowerWord = RunWord | "late stop";
type ComputerPower = {
  [W in PowerWord]: {
    readonly word: W;
    readonly [readPower]: W;
    readonly stop: MateStopStanding | undefined;
    readonly transition: "starting" | "stopping" | undefined;
  };
}[PowerWord];

/** Zerops can still report a stop after HQ hears the Mate again. */
export function computerPower(
  candidate: {
    readonly project?: { readonly status: ProjectStatus } | undefined;
    readonly service?: MateContainerState | undefined;
  },
  link: HqPresence | null,
): ComputerPower {
  const project = candidate.project?.status ?? "ACTIVE";
  const service = candidate.service?.status;
  const listed = serviceStands(project === "ACTIVE" ? service : project);
  const transition =
    isStarting(project) || (service !== undefined && isStarting(service))
      ? "starting"
      : serviceStands(project) === "stopping" || serviceStands(service) === "stopping"
        ? "stopping"
        : undefined;
  const word =
    link !== "live" || listed === "gone" ? listed : listed === "stopped" ? "late stop" : "running";
  const stop =
    word === "stopping" || word === "stopped"
      ? word
      : word === "starting" &&
          (isStarting(project) || (project === "ACTIVE" && startsAgain(candidate.service)))
        ? "starting"
        : undefined;
  return { word, stop, transition } as ComputerPower;
}

/** Whether a Mate is on its way off Zerops: HQ's deletion of it runs, or the platform says so. */
function mateDeleting(status: ProjectStatus, going: boolean): boolean {
  return going || PROJECT_GOING_STATUSES.has(status);
}

/** HQ starts its Mates. A stopped, standalone project still has Zerops' own Start. */
export function mateStartOwner(candidate: ZeropsCandidate): "hq" | "zerops" | null {
  const mate = candidate.project.hq?.mate;
  // An automated Mate has no hand-over, so a start is its only try at a key Zerops may take again.
  if (mate?.keyRefused === true && !mate.keyWithoutProject && !mate.automated) return null;
  if (hasMate(candidate)) return "hq";
  if (
    candidate.project.hq === undefined &&
    candidate.service === undefined &&
    candidate.project.status === "STOPPED"
  )
    return "zerops";
  return null;
}

const isOpen = (standing: HqOperationStanding | undefined): boolean =>
  standing?.kind === "going" || standing?.kind === "waiting";

/** What only HQ carries out waits while it cannot be asked; a Restart Zerops takes does not. */
function heldOf({ candidate, hqAway }: MateFacts): MateState["held"] {
  if (candidate.project.hq === undefined || hqAway == null) return undefined;
  return zeropsRestarts(candidate, true) ? { why: hqAway, restarts: true } : { why: hqAway };
}

/** Whether Zerops itself takes a Mate's Restart, as `mateRestartsAtZerops` sends it. */
function zeropsRestarts({ project, service }: ZeropsCandidate, away: boolean): boolean {
  if (service === undefined || containerFailed(service.status)) return false;
  if (
    isOpen(mateRestartOf(project)) ||
    isOpen(mateProjectChangeOf(project.hq?.operation)?.standing)
  )
    return false;
  return (
    away ||
    project.hq?.mate?.may?.some(
      ({ act, not }) => act === "mate_restart" && not === "mate_service_unknown",
    ) === true
  );
}

/**
 * The one answer about a press on a Mate: whoever holds the thing answers. HQ's right to it stands
 * through an outage; what Zerops carries out alone waits for no HQ.
 */
export function matePress(
  candidate: ZeropsCandidate,
  held: MateState["held"],
  act: Parameters<typeof projectPress>[1],
): ProjectPress {
  if (act === "mate_start" && mateStartOwner(candidate) === "zerops") return { kind: "offered" };
  const hq = candidate.project.hq;
  const answer = projectPress(act === "project_move" || act === "detach" ? hq : hq?.mate, act);
  if (answer.kind === "absent") return answer;
  if (act === "mate_restart" && (held?.restarts || zeropsRestarts(candidate, false)))
    return { kind: "offered" };
  return held === undefined ? answer : { kind: "held", why: held.why };
}

export function mateState(facts: MateFacts): MateState {
  const { candidate, viewer } = facts;
  const power = computerPower(candidate, facts.link);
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
  const held = heldOf(facts);
  const state = (menu: MateState["menu"], verbs: MateVerbs = NO_VERBS): MateState => ({
    power,
    deleting,
    outsideHq,
    operates,
    menu,
    verbs,
    ...(held === undefined ? {} : { held }),
  });
  if (deleting) return state("none");
  // A shared birth's own entries (Continue, Delete) are HQ's answer for the person.
  if (arrival === "birth") return state("birth");
  if (outsideHq) return state("outside");

  const record =
    viewer?.offers?.held === true && candidate.project.hq?.mate != null ? viewer.offers : undefined;
  const mate = hasMate(candidate);
  // Nobody here has a role on its project now: HQ takes its deletion from an owner or admin alone.
  if (candidate.project.hq?.mate?.elsewhereSince !== undefined)
    return {
      ...state("setup", { ...NO_VERBS, delete: viewer?.handsOver === true }),
      operates: false,
    };
  const edits = record !== undefined && mate ? hqVerb(record.edit) : "no";
  const remove = edits === "offered";
  if (arrival === "coming") return state("setup", { ...NO_VERBS, delete: remove });

  const level = facts.level;
  // Zerops reads the computer down in the middle of HQ's own verb: its menu keeps what it held at the press.
  const operation = candidate.project.hq?.operation;
  const restart = mateRestartOf(candidate.project);
  const turning =
    isOpen(restart) ||
    (operation?.kind === "mate_stop" &&
      isOpen(mateProjectChangeOf(operation)?.standing) &&
      power.word !== "stopped");
  return state("verbs", {
    start:
      operates &&
      !turning &&
      mateStartOwner(candidate) !== null &&
      candidate.group === "unavailable" &&
      candidate.creationFailed === undefined &&
      candidate.missingContainer !== true &&
      power.transition === undefined &&
      power.word === "stopped",
    stop: operates && mate && (turning || facts.taken.includes("stop")),
    // Never while the platform or our verb already brings it up: a restart would race it.
    restart:
      operates &&
      (turning ||
        (facts.taken.includes("restart") &&
          (level === undefined || !COMING_UP.has(level.level) || level.overdue))),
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
