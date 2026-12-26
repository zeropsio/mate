import {
  platformTone,
  serviceStatusIn,
  type BareServiceWord,
  type ServiceStatus,
} from "../../zerops/platformStatus.ts";
import type { EnvironmentId, MateHqKey } from "@t3tools/contracts";
import {
  applyProjectCreationVerdict,
  FIRST_BUILD_GRACE_MS,
  type ZeropsCandidateGroup,
  type ZeropsCandidate,
  type ZeropsCandidateService,
} from "../../zerops/candidates.ts";
import {
  isTerminalReachability,
  opensQuietly,
  type Reachability,
  reachabilityPhrase,
} from "../../zerops/environments/reachability.ts";
import type { MateLink } from "../../zerops/environments/mateLink.ts";
import type { MateRecovery } from "./mateRecovery.ts";
import { mateStoppedByWords, mateStoppedWords } from "../../zerops/mateWord.ts";
import { startsAgain } from "./mate/mateState.ts";
import type { ActivityProcess } from "../../zerops/activity/dto.ts";
import type { ReachabilityAction } from "../../zerops/environments/index.ts";
import type { ZeropsProjectCreation } from "../../zerops/projectCreation.ts";
import type { ProjectProcesses } from "../../zerops/projectProcesses.ts";
import {
  birthPresentation,
  type ArrivalStep,
  type MateBirthRead,
  type SharedBirth,
} from "./birthProgress.ts";
import { firstBuildState, type FirstBuildState } from "./firstBuild.ts";
import { failedSetupProcess } from "./setupFailure.ts";

/**
 * The two lines under a Mate that is on its way. Expectations, not status
 * verbs: the face is asleep for the whole boot and these only say how long
 * — the container being made takes minutes, Mate answering takes seconds.
 */
export const COMING_UP_LINE = "Coming up. A few minutes.";
export const ALMOST_THERE_LINE = "Almost there.";
/** A birth's step outlasted its cap: words, never a stop (B-2). */
export const TAKING_LONGER_LINE = "Taking longer than usual.";
/** A creation this tab made stopped on a step, and says no more of why. */
export const NOT_SET_UP_LINE = "Could not be set up.";
/** Service statuses the inventory files under provisioning that restart a container it has. */
const STOPPED: ReadonlySet<BareServiceWord> = new Set(["STOPPED"]);
export const RESTARTING_SERVICE_STATUSES: ReadonlySet<BareServiceWord> = new Set([
  "RESTARTING",
  "UPGRADING",
]);

/** What the person can do about it, from the projects page's verbs. */
type MateComingVerb =
  /** It never became a Mate: its project is taken off the account. */
  | "remove"
  /** A press stopped at a step safe to ask again: it resumes there, on the same project. */
  | "try-again"
  /** The platform may have taken it anyway: the projects page lists it if it did. */
  | "go-to-projects"
  /** Zerops refused its project for want of credit: credit added in HQ, then *Try again*. */
  | "add-credit";

export type MateComing =
  | {
      readonly kind: "coming";
      /** How far it has got, as the projects page says it. */
      readonly line: string;
      /** The step it is on, where its evidence names one. */
      readonly step?: ArrivalStep | undefined;
      /** A shared HQ birth carries its proven phase and does not use the local arrival clock. */
      readonly birth?: {
        readonly attention: boolean;
        /** HQ holds it for its maker's Continue and does not offer it to the person reading. */
        readonly waitsOnMaker?: true;
      };
      /** When its setup began, wall ms, where this browser pressed it: its first press, its clock. */
      readonly since?: number | undefined;
    }
  | {
      readonly kind: "failed";
      /** Why it did not come, as its row says it. */
      readonly line: string;
      /** The way on it offers; null where nothing here can be pressed for it. */
      readonly verb: MateComingVerb | null;
      readonly details?: string | undefined;
    };

export interface MateComingTab {
  readonly press?: { readonly startedAt?: number | undefined } | undefined;
  readonly made?:
    | {
        readonly startedAt?: number | undefined;
        readonly setUpFailed?: string | undefined;
      }
    | undefined;
}

export interface MateComingInput {
  readonly birth: MateBirthRead;
  readonly link?: MateLink | undefined;
  readonly setupFailure?: ActivityProcess | undefined;
  /** Its project as the listing reads it, once it holds it. */
  readonly candidate:
    | {
        readonly group: ZeropsCandidateGroup;
        readonly environmentId?: EnvironmentId | undefined;
        readonly creationFailed?: { readonly message: string | undefined } | undefined;
        readonly service?:
          | {
              readonly id?: string;
              readonly status: ServiceStatus;
              readonly created?: string | undefined;
              readonly activeAppVersion?: ZeropsCandidateService["activeAppVersion"];
            }
          | undefined;
        /** Its project lists no container. */
        readonly missingContainer?: true | undefined;
        /** Its address landed where its reader watched it wait for it (`ZeropsCandidate.arriving`). */
        readonly arriving?: { readonly until: number } | undefined;
      }
    | undefined;
  /** Now, wall ms: how long its first build has taken, and whether its arrival still shows. */
  readonly nowMs?: number | undefined;
  /** HQ reads it `no_container` (`mateRow.noContainer`): its computer is gone. */
  readonly noContainer?: boolean | undefined;
  readonly firstBuild: FirstBuildState;
  readonly tab?: MateComingTab | undefined;
}

type MateComingReads = Pick<MateComingInput, "birth" | "link" | "nowMs"> & {
  readonly creation?: ZeropsProjectCreation | undefined;
  readonly processRead?: Pick<ProjectProcesses, "retained" | "history" | "processes"> | undefined;
};

/** Join the account's arrival evidence before any surface makes its presentation. */
export function mateComingInputOf(
  reads: MateComingReads,
  candidate: ZeropsCandidate | undefined,
  tab?: MateComingTab,
): MateComingInput {
  const { creation, processRead, ...input } = reads;
  const service = candidate?.service;
  const history = processRead?.history === "read" ? (processRead.retained ?? []) : undefined;
  return {
    ...input,
    candidate:
      candidate === undefined ? undefined : applyProjectCreationVerdict(candidate, creation),
    firstBuild: firstBuildState(history, service?.id),
    setupFailure:
      service?.status === "READY_TO_DEPLOY" || tab?.press !== undefined || tab?.made !== undefined
        ? failedSetupProcess(history ?? processRead?.processes, service?.id)
        : undefined,
    tab,
  };
}

/**
 * The moments at which what `mateComing` says of a listed Mate changes by time alone, wall ms: its
 * arrival's window closing and its first build's grace running out. A surface that draws it
 * redraws at the earliest of them still ahead (`useComingClock`), not on whatever else happens to
 * redraw it.
 */
export function mateComingDeadlines(
  candidate: MateComingInput["candidate"],
): ReadonlyArray<number> {
  const deadlines: number[] = [];
  if (candidate?.arriving !== undefined) deadlines.push(candidate.arriving.until);
  if (candidate?.service?.status === "READY_TO_DEPLOY") {
    const created = Date.parse(candidate.service.created ?? "");
    if (!Number.isNaN(created)) deadlines.push(created + FIRST_BUILD_GRACE_MS);
  }
  return deadlines;
}

/** Whether `at` is within `graceMs` of now; an unknown time or now counts as young. */
function youngAt(at: string | undefined, nowMs: number | undefined, graceMs: number): boolean {
  const ms = Date.parse(at ?? "");
  return nowMs === undefined || Number.isNaN(ms) || nowMs - ms < graceMs;
}

/**
 * How long after this tab pressed a Mate its listing may still lack the container its press went
 * through with.
 */
const CONTAINER_CATCH_UP_MS = 3 * 60_000;

/**
 * How long after this tab pressed a Mate the address its press asked for may still be unknown: its
 * setup's two to four minutes, and as long again.
 */
const ADDRESS_CATCH_UP_MS = 6 * 60_000;

/** This tab made it within the listing's catch-up: a container not listed yet is on its way. */
const containerCatchingUp = (madeAt: number | undefined, nowMs: number | undefined): boolean =>
  madeAt !== undefined && nowMs !== undefined && nowMs - madeAt < CONTAINER_CATCH_UP_MS;

/** A reason, as a sentence: capitalised, and ended; empty where it says nothing. */
export function asSentence(reason: string): string {
  const said = reason.trim();
  if (said.length === 0) return "";
  const capital = said.charAt(0).toUpperCase() + said.slice(1);
  return /[.!?]$/u.test(capital) ? capital : `${capital}.`;
}

/** A container that failed, stopped, or is restarting: its own state, never "Coming up". */
function containerDown(status: ServiceStatus | undefined): boolean {
  if (status === undefined) return false;
  return (
    platformTone(status) === "failed" ||
    serviceStatusIn(status, STOPPED) ||
    serviceStatusIn(status, RESTARTING_SERVICE_STATUSES)
  );
}

/**
 * Where a Mate is in its first minutes, or `undefined` once it is up — or where nothing says it is
 * being made at all: a Mate that is only asleep, stopped or restarting is not coming.
 */
export function mateComing(input: MateComingInput): MateComing | undefined {
  if (input.birth.kind === "open") return comingOfBirth(input.birth.birth);
  const coming = comingWords(input);
  // The Mate this tab made counts on one clock, from its Create or Add, whatever step it is on —
  // its row's "Coming up · 0:05" never drops its clock as the press's own record goes.
  const madeAt = input.tab?.made?.startedAt;
  return coming?.kind === "coming" && madeAt !== undefined ? { ...coming, since: madeAt } : coming;
}

/** A birth uses HQ's line, clock and attention on every device. */
export function comingOfBirth(birth: SharedBirth): MateComing {
  const shown = birthPresentation(birth);
  return {
    kind: "coming",
    line: shown.row,
    ...(shown.step === undefined ? {} : { step: shown.step }),
    birth: {
      attention: shown.attention,
      ...(shown.waitsOnMaker ? { waitsOnMaker: true } : {}),
    },
    since: birth.startedAt,
  };
}

function comingWords(input: MateComingInput): MateComing | undefined {
  const { candidate, firstBuild, link, tab } = input;
  const reachability = link?.reachability;
  if (candidate?.group === "connected" || reachability?.kind === "ready") return undefined;
  if (reachability != null && isTerminalReachability(reachability)) return undefined;
  const press = tab?.press;
  const made = tab?.made;
  const service = candidate?.service;
  const firstBuilding = service?.status === "READY_TO_DEPLOY";
  const overdue = firstBuilding && !youngAt(service.created, input.nowMs, FIRST_BUILD_GRACE_MS);
  const noBirth = input.birth.kind === "none";
  if (noBirth && candidate?.creationFailed !== undefined) {
    return {
      kind: "failed",
      line: NOT_SET_UP_LINE,
      details: candidate.creationFailed.message,
      verb: "remove",
    };
  }
  if (noBirth && firstBuilding && firstBuild.kind === "failed") {
    return {
      kind: "failed",
      line: NOT_SET_UP_LINE,
      details: asSentence(firstBuild.why),
      verb: "remove",
    };
  }
  // Import leaves the service READY_TO_DEPLOY before the first build appears in history.
  if (
    noBirth &&
    firstBuild.kind === "none" &&
    overdue &&
    service.activeAppVersion === null &&
    press === undefined
  ) {
    return { kind: "failed", line: "Nothing is deployed yet.", verb: "remove" };
  }
  if (noBirth && (!firstBuilding || firstBuild.kind === "none")) {
    if (input.setupFailure !== undefined)
      return { kind: "failed", line: "Setup stopped.", verb: "try-again" };
    if (made?.setUpFailed !== undefined) {
      return {
        kind: "failed",
        line: NOT_SET_UP_LINE,
        details: asSentence(made.setUpFailed),
        verb: "remove",
      };
    }
  }
  // The machine ends the arrival wait when its container or link needs attention, whatever this
  // tab pressed. Until a machine names it, the platform can still say its container is down.
  const waitingForBuild =
    firstBuilding &&
    reachability?.kind === "container" &&
    reachability.container.level === "provisioning";
  if (link !== undefined && !waitingForBuild && !arrivalHoldsThrough(link.reachability, link)) {
    return undefined;
  }
  if (reachability == null && containerDown(service?.status)) return undefined;
  if (press !== undefined) {
    return {
      kind: "coming",
      line: COMING_UP_LINE,
      ...(press.startedAt === undefined ? {} : { since: press.startedAt }),
    };
  }
  if (press === undefined && candidate?.missingContainer === true) {
    return containerCatchingUp(made?.startedAt, input.nowMs)
      ? { kind: "coming", line: COMING_UP_LINE }
      : undefined;
  }
  if (firstBuilding)
    return overdue
      ? { kind: "coming", line: TAKING_LONGER_LINE, step: "late" }
      : { kind: "coming", line: COMING_UP_LINE };
  // Made here and not answered since: its press is over and its container on its way — while
  // nothing is listed for it yet, or its link waits on nothing but time. A link that wants
  // somebody, or a project gone, says so in its own words. A Mate that answered once is never
  // coming up again, whatever its link waits for now.
  const answered = link?.answered === true;
  if (
    made !== undefined &&
    !answered &&
    (candidate === undefined || candidate.group === "provisioning" || link !== undefined)
  ) {
    return { kind: "coming", line: COMING_UP_LINE };
  }
  // Its address landed where this window watched it come up, and its Mate does not answer yet:
  // still on its way, in every other window, until its listing's clock ends — past it a Mate that
  // never answered reads as any other. The window that made it reads its creation above: past an
  // arrival's held failures its link's words speak there, with *Try now*.
  if (
    made === undefined &&
    candidate?.group === "ready" &&
    candidate.arriving !== undefined &&
    (input.nowMs === undefined || input.nowMs < candidate.arriving.until) &&
    link !== undefined &&
    arrivalAwaitsAnswer(link)
  ) {
    return { kind: "coming", line: COMING_UP_LINE };
  }
  // A container starting again after a stop is starting, not coming up.
  if (
    press === undefined &&
    !answered &&
    candidate?.group === "provisioning" &&
    !(
      candidate.service !== undefined &&
      serviceStatusIn(candidate.service.status, RESTARTING_SERVICE_STATUSES)
    ) &&
    !startsAgain(candidate.service)
  ) {
    return { kind: "coming", line: COMING_UP_LINE };
  }
  return undefined;
}

/** What a Mate's own view shows (`ZeropsMateComingPage`). */
export type MateComingPage =
  | { readonly kind: "coming"; readonly coming: MateComing }
  /** Its conversation can be opened: the view hands over to it. */
  | { readonly kind: "up" }
  /** Its project holds no container and nothing is bringing one: no wait, and no link to make. */
  | { readonly kind: "no-container" }
  /**
   * On its way to its conversation: what it waits for, as its machine says it (null while no
   * machine names it yet); the view connects it where the person's session allows.
   */
  | { readonly kind: "reaching"; readonly reachability: Reachability | null }
  /**
   * Not to be opened — gone, replaced, refused, or not on the account (null): the view says why
   * where it stands, and never hands the person to another screen on its own.
   */
  | { readonly kind: "unreachable"; readonly reachability: Reachability | null };

/**
 * What a Mate's own view shows — where every door opens a Mate whose conversation cannot be
 * opened yet: how far a new one has got while it comes up (`mateComing`), its conversation once
 * that can be opened — its environment registered and worth a link (`mateLink`), or its row
 * connected — and until then what its machine waits for. Only a terminal verdict, or a whole
 * listing that lacks it, is `unreachable`. `undefined` while the listing, still being read, may
 * yet name it and no machine speaks for it.
 */
export function mateComingPage(input: {
  readonly coming: MateComing | undefined;
  readonly candidate:
    | { readonly group: ZeropsCandidateGroup; readonly missingContainer?: true | undefined }
    | undefined;
  /** The listing is whole: a project it lacks is not on the account. */
  readonly complete: boolean;
  /** Its conversation's environment is registered and worth a link (`mateLink`). */
  readonly linked: boolean;
  /** HQ reads it `no_container`: its computer is gone, whatever link this browser still holds. */
  readonly noContainer?: boolean | undefined;
  /** What its machine says of it (`mateLink`); null while no machine names it. */
  readonly reachability: Reachability | null;
}): MateComingPage | undefined {
  const { candidate, reachability } = input;
  // A Mate whose conversation can be opened is up, whatever this browser still holds of its
  // coming — a birth left behind never keeps it from its conversation.
  if (reachability !== null && isTerminalReachability(reachability)) {
    return { kind: "unreachable", reachability };
  }
  // HQ reading its computer gone outranks a link this browser still holds to it; a new one coming
  // up outranks both.
  if (input.noContainer !== true && (input.linked || candidate?.group === "connected"))
    return { kind: "up" };
  if (input.coming !== undefined) return { kind: "coming", coming: input.coming };
  if (input.noContainer === true) return { kind: "no-container" };
  if (candidate?.missingContainer === true) return { kind: "no-container" };
  if (candidate === undefined) {
    if (input.complete) return { kind: "unreachable", reachability: null };
    return reachability === null ? undefined : { kind: "reaching", reachability };
  }
  return { kind: "reaching", reachability };
}

/**
 * How many failures of its link since it last connected an arrival holds its board through: its
 * first three back-off steps (2, 4 and 8 s) — a fresh server warming up, its access propagating;
 * past them, its link's words say it is not answering, with *Try now*, and keep saying so through
 * the attempts between the retries until it connects.
 */
const ARRIVAL_FAILURES_HELD = 3;

/** Up, its conversation and its sign-in being read: the last of its coming words. */
const ARRIVAL_OPENING: MateComing = { kind: "coming", line: ALMOST_THERE_LINE, step: "opening" };

/** A container level on its way up, whose own words would only interrupt the arrival. */
const ON_ITS_WAY_LEVELS: ReadonlySet<string> = new Set([
  "creating",
  "provisioning",
  "booting",
  "restarting",
  "updating",
]);

/**
 * Whether a link's wait is one the arrival holds through: anything on its way that needs nobody —
 * never one past its cap, one that wants a restart, or a container down or not to be reached.
 */
export function arrivalHoldsThrough(
  reachability: Reachability | null,
  context: {
    /** Its link's failures since it last connected (`MateLink.failuresSinceConnect`). */
    readonly failuresSinceConnect: number;
  },
): boolean {
  if (reachability === null) return true;
  const failing = context.failuresSinceConnect > ARRIVAL_FAILURES_HELD;
  switch (reachability.kind) {
    case "resolving":
    case "ready":
    case "waiting-for-zerops":
      return true;
    case "connecting":
      // A wait on its access or its presence is a wait on Zerops, never its link not answering.
      return (
        reachability.waitingOn === "access" || reachability.waitingOn === "presence" || !failing
      );
    case "reconnecting":
      return !failing;
    case "retrying":
      return !reachability.restart && !failing;
    // Nothing but failed probes says it is coming up: as a boot on its way until its cap runs out.
    case "not-answering":
      return !reachability.overdue;
    case "container":
      return (
        ON_ITS_WAY_LEVELS.has(reachability.container.level) &&
        !("overdue" in reachability.container && reachability.container.overdue)
      );
    default:
      return false;
  }
}

/**
 * Whether a Mate's link still waits for its first answer, on what an arrival holds through: it has
 * not answered on this page (`MateLink.answered`), and nothing it waits for is a verdict — a Mate
 * gone or refused, a restart asked for, its container down. A server still starting fails its
 * probes until it answers, so failures that say nothing answered do not count — its listing's
 * clock (`ZeropsCandidate.arriving`) bounds the wait instead; the errors a server answered with
 * are held through an arrival's first failures only, as the window that made it holds them,
 * whatever its link is doing between them.
 */
export const arrivalAwaitsAnswer = (
  link: Pick<MateLink, "reachability" | "answered" | "errorsSinceConnect">,
): boolean =>
  !link.answered &&
  arrivalHoldsThrough(link.reachability, { failuresSinceConnect: link.errorsSinceConnect });

/**
 * What a Mate's own view says as its arrival, if anything: its coming words while it comes up,
 * and — once the view has shown it coming (`cameUp`) — the board still, through every wait on its
 * way to its conversation, until the sign-in takes the board's place and the conversation the
 * route. A container down, a wait past its cap or one that asks for a restart says so in its link's
 * words instead; a Mate never shown coming here says its link's words from the start.
 */
export function mateArrivalShown(input: {
  readonly page: MateComingPage | undefined;
  readonly cameUp: boolean;
  /** Its link's failures since it last connected (`MateLink.failuresSinceConnect`). */
  readonly failuresSinceConnect: number;
  /**
   * This tab made it, within {@link ADDRESS_CATCH_UP_MS} of its press: the address its press asked
   * for is on its way.
   */
  readonly addressDue?: boolean | undefined;
}): MateComing | undefined {
  const { page } = input;
  if (page?.kind === "coming") return page.coming;
  if (!input.cameUp) return undefined;
  if (page?.kind === "up") return ARRIVAL_OPENING;
  if (page?.kind === "reaching" && arrivalHoldsThrough(page.reachability, input)) {
    return ARRIVAL_OPENING;
  }
  // The new address can be listed before it routes to the Mate. Give an unanswered Mate the
  // same catch-up window whether the address is absent or its first probe could not reach it.
  if (
    page?.kind === "reaching" &&
    input.addressDue === true &&
    (page.reachability?.kind === "address-unreachable" ||
      (page.reachability?.kind === "no-address" && page.reachability.reason === "no-subdomain"))
  ) {
    return ARRIVAL_OPENING;
  }
  return undefined;
}

/**
 * What a Mate's own view connects: its machine's target where a machine names it; else, once its
 * container answers, its listed row's. Always a target its machine holds,
 * so a connect that fails is the machine's to try again on its own ladder — never an origin that
 * a listing not caught up yet turns away once, with nothing asking again while the view stays.
 * Null while there is nothing to connect yet.
 */
export function mateConnectKey(input: {
  readonly reachingKey: string | undefined;
  readonly answering: boolean;
  readonly candidateKey: string | undefined;
}): string | null {
  if (input.reachingKey !== undefined) return input.reachingKey;
  if (!input.answering) return null;
  return input.candidateKey ?? null;
}

export interface RecoveryNotice {
  readonly text: string;
  readonly headline: string;
  readonly secondary: string;
  readonly details?: string;
  readonly actions: ReadonlyArray<ReachabilityAction>;
  readonly tone: "default" | "warning" | "error";
  readonly recovering?: "start" | "restart";
}

/**
 * Only owner evidence distinguishes access, deletion, deliberate stop and startup failure.
 * `spokenAt` says a past moment in the reader's clock ("at 2:14 PM").
 */
export function recoveryNotice(
  read: MateRecovery,
  mateName: string,
  spokenAt?: (at: string) => string,
): RecoveryNotice | null {
  const { standing, lifecycle, stoppedBy } = read;
  const name = mateName.trim() || "The Mate";
  const recovering =
    !mateProjectUnavailable(standing) && lifecycle?.state === "running"
      ? (lifecycle.verb ?? undefined)
      : undefined;
  const say = (
    headline: string,
    secondary: string,
    actions: RecoveryNotice["actions"],
    tone: RecoveryNotice["tone"],
    details?: string,
  ): RecoveryNotice => ({
    headline,
    secondary,
    text: [headline, secondary].filter(Boolean).join(" "),
    actions,
    tone,
    ...(details ? { details } : {}),
    ...(recovering === undefined ? {} : { recovering }),
  });
  if (standing.kind === "deleted")
    return say(
      `${name}'s project was deleted.`,
      "This conversation is no longer available.",
      ["go-to-projects"],
      "default",
    );
  if (standing.kind === "denied")
    return say(
      `You no longer have access to ${name}'s project.`,
      "Ask a project owner to restore it.",
      ["go-to-projects"],
      "warning",
    );
  if (recovering !== undefined)
    return say(
      `${name} is ${recovering === "restart" ? "restarting" : "starting"}.`,
      "",
      lifecycle!.actions,
      "default",
    );
  if (lifecycle?.state === "failed")
    return say(
      lifecycle.verb === null
        ? `${name}'s container failed.`
        : `${name} couldn't ${lifecycle.verb}.`,
      lifecycle.cause,
      lifecycle.actions,
      "error",
      lifecycle.details,
    );
  // A stop and a start are the person's own: said as they stand, never as a fault.
  if (read.stop === "stopping") return say(`${name} is stopping.`, "", [], "default");
  if (read.stop === "stopped")
    return say(
      stoppedBy === undefined
        ? `${mateStoppedWords(name)}.`
        : `${mateStoppedByWords(name, stoppedBy.by, spokenAt?.(stoppedBy.at))}.`,
      "Start it to pick up where it left off.",
      ["start"],
      "default",
    );
  if (read.stop === "starting")
    return { ...say(`${name} is starting.`, "", [], "default"), recovering: "start" };
  if (read.diskFull === true)
    return say(
      `${name} last reported its disk full.`,
      "Free space before saving or running more work.",
      ["open-in-zerops"],
      "warning",
    );
  return null;
}

/** The door's named refusal is more specific than generic loss of project access. */
function isNamedChiefRefusal(reachability: Reachability | null | undefined): boolean {
  return reachability?.kind === "refused-role" && typeof reachability.chiefOwnerName === "string";
}

/** Account evidence is joined here; browser presenters receive the same decision. */
export function mateArrival(
  input: MateComingInput & {
    readonly listing?: {
      readonly complete: boolean;
      readonly wholeForPerson?: boolean;
    };
    readonly listedOnly?: boolean;
    readonly admissionRefusal?: Extract<Reachability, { readonly kind: "refused-role" }> | null;
    readonly recovery?: MateRecovery;
    readonly cameUp?: boolean;
  },
) {
  const coming = mateComing(input);
  const birth = input.birth.kind === "open" ? input.birth.birth : undefined;
  const birthProgressing =
    birth !== undefined && coming?.kind === "coming" && !coming.birth?.attention;
  const bringing =
    input.tab?.press !== undefined ||
    (birthProgressing && birth.progress.phase !== "container-starting");
  const made = input.tab?.made;
  // HQ grants the person's entry within the birth, so its entry before that is no verdict: a Mate
  // HQ is still bringing up is listed only once nothing brings it.
  const listedOnly = input.listedOnly === true && !bringing;
  const standing = input.recovery?.standing.kind;
  const sourceReachability = input.admissionRefusal ?? input.link?.reachability;
  const namedRefusal = isNamedChiefRefusal(sourceReachability);
  const unavailable = !namedRefusal && mateProjectUnavailable(input.recovery?.standing);
  const reachability: Reachability | null = namedRefusal
    ? sourceReachability!
    : unavailable
      ? { kind: "gone", because: standing === "deleted" ? "direct-not-found" : "direct-forbidden" }
      : listedOnly
        ? { kind: "refused-role" }
        : (sourceReachability ?? null);
  // The row keeps HQ's line. The page can also show the link's own way forward.
  const showComing =
    reachability?.kind !== "update-required" &&
    (birth === undefined ||
      (birthProgressing &&
        (input.link === undefined
          ? !containerDown(input.candidate?.service?.status)
          : arrivalHoldsThrough(input.link.reachability, input.link))));
  const page = mateComingPage({
    coming: showComing && !listedOnly && !unavailable ? coming : undefined,
    candidate: listedOnly || unavailable ? undefined : input.candidate,
    complete:
      unavailable ||
      ((input.listing?.complete === true || input.listing?.wholeForPerson === true) &&
        !bringing &&
        made === undefined),
    linked: !unavailable && !listedOnly && input.link?.environmentId !== undefined,
    noContainer: !unavailable && !listedOnly && input.noContainer === true,
    reachability,
  });
  const arrival = mateArrivalShown({
    page,
    cameUp: input.cameUp === true,
    failuresSinceConnect: input.link?.failuresSinceConnect ?? 0,
    addressDue:
      input.link?.answered !== true &&
      made?.startedAt !== undefined &&
      input.nowMs !== undefined &&
      input.nowMs - made.startedAt < ADDRESS_CATCH_UP_MS,
  });
  return {
    coming: unavailable || listedOnly ? undefined : coming,
    page,
    arrival,
    projectUnavailable: unavailable,
  };
}

/** Web presentation keeps its immediate opening sentence; native presentation is unchanged. */
export function mateNoticeDecision(input: {
  readonly reachability: Reachability | null;
  readonly conversationShown: boolean;
  readonly nowMs: number;
  readonly mateName: string;
  readonly recovery?: MateRecovery;
  readonly limit?: { readonly provider: string; readonly detail: string };
  /** HQ's word on the Mate's key, as the Mate's own config says it (`ServerConfig.hqKey`). */
  readonly hqKey?: MateHqKey | undefined;
  /**
   * Whether the viewer may operate the Mate's project (`platformCapabilities.operate`); undefined
   * while their access is unread.
   */
  readonly operates?: boolean | undefined;
  /** Says a past moment in the reader's clock (`recoveryNotice`). */
  readonly spokenAt?: ((at: string) => string) | undefined;
}) {
  const { reachability } = input;
  const surface = input.conversationShown ? ("banner" as const) : ("stage" as const);
  const notice =
    reachability?.kind === "ready"
      ? reachability.notice
      : reachability?.kind === "container"
        ? reachability.container
        : null;
  const namedRefusal = isNamedChiefRefusal(reachability);
  const containerRecovery =
    namedRefusal || input.recovery === undefined
      ? null
      : recoveryNotice(input.recovery, input.mateName, input.spokenAt);
  // A stopped Mate is said stopped to whoever reaches it, as its row says it: who may not operate
  // it hears that alone and goes to the projects, its Start being an operator's.
  const stoppedOnly =
    input.operates === false &&
    !namedRefusal &&
    reachability?.kind !== "refused-role" &&
    input.recovery?.stop === "stopped" &&
    containerRecovery?.recovering === undefined &&
    containerRecovery?.actions.includes("start") === true;
  // A viewer refused the Mate, or one who may not operate it while it is not up for any other
  // reason, hears its access and goes to the projects — never its container's words and verbs
  // (Start, Try again). A project deleted or denied keeps its own words.
  const access =
    !stoppedOnly &&
    !namedRefusal &&
    !mateProjectUnavailable(input.recovery?.standing) &&
    (reachability?.kind === "refused-role" ||
      (input.operates === false &&
        reachability?.kind !== "ready" &&
        (containerRecovery !== null || reachability?.kind === "container")));
  const recovery = access
    ? null
    : stoppedOnly && containerRecovery !== null
      ? {
          ...containerRecovery,
          secondary: "",
          text: containerRecovery.headline,
          actions: ["go-to-projects" as const],
        }
      : containerRecovery;
  const recovering = recovery?.recovering !== undefined;
  const phase =
    input.limit !== undefined
      ? "limit"
      : access
        ? "access"
        : recovery !== null
          ? "recovery"
          : (notice?.level === "restarting" || notice?.level === "updating") && !notice.overdue
            ? notice.level
            : reachability === null || opensQuietly(reachability)
              ? input.conversationShown
                ? "none"
                : "opening"
              : reachability.kind === "ready" && reachability.notice === null
                ? // Only a connected Mate's config is its word now; it speaks over the conversation.
                  input.hqKey === undefined || !input.conversationShown
                  ? "none"
                  : "hq-key"
                : "reachability";
  const actions: ReadonlyArray<ReachabilityAction> =
    phase === "access"
      ? ["go-to-projects"]
      : phase === "recovery"
        ? recovery!.actions
        : phase !== "reachability" || reachability === null
          ? []
          : reachability.kind === "reconnecting" && reachability.retryAtMs === undefined
            ? ["open-in-zerops"]
            : reachability.kind === "reconnecting" ||
                reachability.kind === "retrying" ||
                reachability.kind === "not-answering"
              ? [...reachabilityPhrase(reachability, input).actions, "open-in-zerops"]
              : reachabilityPhrase(reachability, input).actions;
  const severity =
    phase === "limit" ||
    phase === "access" ||
    (phase === "hq-key" && input.hqKey?.state === "refused")
      ? ("attention" as const)
      : phase === "recovery"
        ? recovery!.tone === "error"
          ? ("danger" as const)
          : recovery!.tone === "warning"
            ? ("attention" as const)
            : ("info" as const)
        : reachability?.kind === "refused-configuration" ||
            reachability?.kind === "not-answering" ||
            reachability?.kind === "no-address"
          ? ("danger" as const)
          : actions.length > 0 ||
              (reachability?.kind === "connecting" && reachability.waitingOn === "visible")
            ? ("attention" as const)
            : ("info" as const);
  return {
    phase,
    surface,
    recovery,
    recovering,
    actions,
    recoveringRestart: recovery?.recovering === "restart",
    severity,
  };
}

/** Resolve the environment before a surface expresses conversation demand. */
export function mateConversationEnvironment(
  link: Pick<MateLink, "environmentId"> | undefined,
  candidate: MateComingInput["candidate"],
): EnvironmentId | null {
  return (
    link?.environmentId ??
    (candidate?.group === "connected" ? (candidate.environmentId ?? null) : null)
  );
}

/** Project-owner refusal or deletion is terminal even for a retained environment. */
export function mateProjectUnavailable(standing: MateRecovery["standing"] | undefined): boolean {
  return standing?.kind === "deleted" || standing?.kind === "denied";
}
