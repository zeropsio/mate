import {
  COMING_UP_LINE,
  ALMOST_THERE_LINE,
  TAKING_LONGER_LINE,
  RESTARTING_SERVICE_STATUSES,
  mateProjectChangeOf,
} from "@t3tools/client-runtime/data";
/**
 * What a row on the projects screen says and offers — the words and the verb,
 * not the pixels.
 *
 * This is the picker's judgement moved into one pure place: the four-way
 * bucket `candidates.ts` already made, the container's health probe, and the
 * socket's phase for a registered environment, folded into a status, a
 * one-line detail and at most one action. The tree renders whatever this
 * returns and decides nothing itself (R5).
 */

import {
  connectionBannerCopy,
  type EnvironmentConnectionPresentation,
} from "@t3tools/client-runtime/connection";
import {
  hasMate,
  isGenericPlatformError,
  readZeropsMembership,
  type ZeropsEnvironmentRole,
  type ZeropsEnvironmentServices,
  type FlowReleaseRow,
  type GroupRowTone,
} from "@t3tools/client-runtime/zerops";
import {
  mateHasNoContainer,
  type ZeropsCandidate,
} from "@t3tools/client-runtime/zerops/candidates";
import { type HqMateOfferStates, type HqStructure } from "@t3tools/client-runtime/zerops/hq";
import { RESTARTING_PHRASE } from "@t3tools/client-runtime/zerops/environments";
import type { CandidatePresence } from "@t3tools/client-runtime/zerops/projections";
import {
  mateOnlyOwnerOpensIt,
  type MateVisibility,
} from "@t3tools/client-runtime/zerops/mateAccess";
import type { ZeropsContainerHealth } from "@t3tools/client-runtime/zerops/containerHealth";
import {
  mateDeleting,
  mateStartOwner,
  startsAgain,
} from "@t3tools/client-runtime/zerops/mateState";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import { mateProjectChangeLine, MATE_STOP_WORDS } from "./SidebarMateRow.logic";

export type ZeropsRowCandidate = ZeropsCandidate & {
  readonly connection?: EnvironmentConnectionPresentation;
  /**
   * Whether the inventory has read what decides this row's container
   * (`selectCandidates`). An `unknown` row sits in the unavailable bucket
   * with nothing to say against it; it is being checked, not refused.
   */
  readonly presence?: CandidatePresence;
};

/**
 * No Mate is on this container yet: its flag reads off (the container machine's `needs-enable`).
 * Enable writes HQ's record itself, so HQ holding none is no reason to withhold it.
 */
const awaitsEnable = (input: ZeropsRowInput): boolean =>
  input.health === "predates-mate" && input.mateFlag === false;

export const NOT_IN_HQ_LINE = "Not in this HQ";

/** A Mate whose project holds no container: its body is gone, the tag declares it, nothing runs it. */
export const NO_CONTAINER_LINE = "This Mate has no computer yet.";

export interface ZeropsRowInput {
  readonly coming?: import("@t3tools/client-runtime/data").MateComing | undefined;
  /** What says a project is its person's own (`plainZeropsProject`); none, and nothing is. */
  readonly plainEvidence?: PlainProjectEvidence | undefined;
  /** HQ's current placement holds no record of it and no birth or press brings it up (`mateState`). */
  readonly outsideHq?: boolean;
  readonly candidate: ZeropsRowCandidate;
  /** Absent = the health probe has not answered yet. */
  readonly health: ZeropsContainerHealth | undefined;
  /** The environment's role in its project, when it has one. */
  readonly role?: ZeropsEnvironmentRole | undefined;
  /**
   * What this viewer may do with this Mate (D5). `listed` is shown and never
   * opened; absent means the caller is not making that distinction (an
   * environment that is not a Mate, a list with no membership to judge by).
   */
  readonly visibility?: MateVisibility | undefined;
  /** Who owns it, when the account can be read for a name. */
  readonly ownerName?: string | undefined;
  /**
   * The platform process, when one is known to be running against this
   * candidate's container — what an `initializing` row's detail names,
   * instead of a generic "Zerops Mate is starting."
   */
  readonly runningProcessKind?: "restart-service" | "start-project" | undefined;
  /**
   * `ZCP_MATE_ENABLED`'s own read, by key (`data/projections/mateVariables`),
   * made once no Mate answers its container — the fact that tells a
   * container with no Mate yet apart from one merely away (spec-mate §4.5,
   * H9). `"unknown"` for a read that failed; absent for one not yet made.
   */
  readonly mateFlag?: boolean | "unknown" | undefined;
  /**
   * This client is waiting on the container itself — the wait a creation
   * started, resumed after a reload, or the identity exchange in flight. The
   * row then offers no verb and says only how long is left; the wait ends in
   * the conversation, not on a click.
   */
  readonly waiting?: boolean | undefined;
  /**
   * Its container's first build is past its grace (`firstBuildOverdue`): still on its way, taking
   * longer than usual.
   */
  readonly firstBuildOverdue?: boolean | undefined;
  /** Which verbs the caller can actually perform; a verb it cannot is never offered. */
  readonly can: {
    /** Opening covers connecting: a ready Mate opens by connecting first. */
    readonly open: boolean;
    readonly enable: boolean;
    readonly setUpMate: boolean;
    /**
     * *Set up Mate* on an existing plain project (`plainZeropsProject`): HQ offers the viewer writing
     * the new Mate's record (`create_mate_record`), which the press registers before its container.
     */
    readonly setUpPlainProject?: boolean;
    readonly start: boolean;
    readonly restart: boolean;
    /** Removing a failed setup through HQ's Mate deletion. */
    readonly remove: boolean;
  };
}

/** Whether HQ offers the person the record of a Mate whose setup failed, to remove it. */
export const mayRemoveMate = (offers: HqMateOfferStates | undefined): boolean =>
  offers?.held === true && offers.edit.kind === "allowed";

/**
 * Opening is the Mate's door's decision; the platform verbs are offered to whoever `mateState` says
 * operates the project. Setting a Mate up is HQ's start, so it is offered only where that start
 * would admit the person.
 * A Mate the person may only see is the row's `visibility` (HQ's `person.entry`). Removing a failed
 * setup requires HQ's offer to edit its Mate record; setting up a plain project requires HQ's
 * offer to create that record.
 */
export function mateRowCan(
  offers: HqMateOfferStates | undefined,
  operates: boolean,
): ZeropsRowInput["can"] {
  return {
    open: true,
    enable: operates,
    setUpMate:
      offers !== undefined && (offers.held ? offers.setUp : offers.createRecord).kind === "allowed",
    start: operates,
    restart: operates,
    remove: mayRemoveMate(offers),
    setUpPlainProject: offers?.held === false && offers.createRecord.kind === "allowed",
  };
}

export type ZeropsRowAction =
  /** The card's one action: a connected Mate opens, a ready one connects and then opens. */
  | { readonly kind: "open"; readonly label: "Open" }
  | { readonly kind: "enable"; readonly label: "Enable Zerops Mate" }
  | { readonly kind: "set-up-mate"; readonly label: "Set up Mate" }
  | { readonly kind: "start"; readonly label: "Start" }
  /** A project the platform failed to create is taken off the account. */
  | { readonly kind: "remove"; readonly label: "Remove" }
  | { readonly kind: "restart"; readonly label: "Restart" }
  /**
   * A re-probe, nothing that writes (H9) — offered for `unreachable` and
   * `stalled`, which a browser cannot tell apart from a container that
   * simply predates Zerops Mate (spec-mate §4.5). Only a read fact, never
   * this inference, may justify the restart `enable` performs.
   */
  | { readonly kind: "retry-probe"; readonly label: "Try again" }
  /** The container is on its way, the probe or the socket still busy: no verb yet. */
  | { readonly kind: "pending" }
  | { readonly kind: "not-in-hq" }
  | { readonly kind: "none" };

/**
 * How a Mate's "Set up Mate" verb reads while a setup is running.
 *
 * Setting up a half-made Mate is serialised — one import at a time, because
 * the provisioning wait is a single slot. Only the row being set up was
 * disabled, so every other Mate kept a verb that looked pressable and did
 * nothing at all: the guard returned before it reached the platform and said
 * nothing on the way out.
 *
 * Serialising is fine. A control that lies about it is not, so a row waiting
 * its turn is unpressable and keeps its own name — it is not "Setting up…",
 * because it is not.
 */
export function setUpMateVerb(input: {
  readonly candidateKey: string;
  readonly settingUpKey: string | null;
}): { readonly disabled: boolean; readonly label: "Set up Mate" | "Setting up…" } {
  if (input.settingUpKey === null) return { disabled: false, label: "Set up Mate" };
  return input.settingUpKey === input.candidateKey
    ? { disabled: true, label: "Setting up…" }
    : { disabled: true, label: "Set up Mate" };
}

/** What Set up Mate does to the project, by the listing's read of its zcp service. */
export type SetUpMateEffect = "adds-container" | "restarts-container" | "unread";

export function setUpMateEffect(
  candidate: Pick<ZeropsCandidate, "service" | "missingContainer">,
): SetUpMateEffect {
  if (candidate.service !== undefined) return "restarts-container";
  return candidate.missingContainer === true ? "adds-container" : "unread";
}

export interface ZeropsRowPresentation {
  readonly status: {
    readonly label: string;
    readonly pulse?: boolean;
    readonly tone: ServiceStatusToneId;
  };
  /** One muted line: an error, the health prose, or the bucket's reason. */
  readonly detail?: string;
  /** True when the detail is a failure and should read as one. */
  readonly detailIsError?: boolean;
}

const RUNNING_PROCESS_DETAIL: Readonly<
  Record<NonNullable<ZeropsRowInput["runningProcessKind"]>, string>
> = {
  "restart-service": "Restarting the container",
  "start-project": "Starting the project",
};

/** The line under a Mate whose project is gone on Zerops while HQ still holds it. */
const MATE_PROJECT_GONE_LINE = "Its project is gone on Platform. HQ still holds this Mate.";

/**
 * The line under a project the platform failed to create, with the
 * platform's own words when it gave any worth repeating. Its empty internal
 * error says nothing a person can act on, so the line stays at the fact.
 */
export function creationFailedLine(message: string | undefined): string {
  const said = message?.trim();
  if (!said || isGenericPlatformError(said)) return "Could not be created.";
  const sentence = said.charAt(0).toUpperCase() + said.slice(1);
  return `Could not be created. ${/[.!?]$/u.test(sentence) ? sentence : `${sentence}.`}`;
}

/**
 * The sentence `connection/errors.ts` gives a 500 from the door — an
 * `EnvironmentInternalError` read as `remote-unavailable`. The words say
 * "not allowed" where the server fell over, so the row says what happened.
 */
const DOOR_INTERNAL_ERROR_SENTENCE = "The environment could not authorize the connection.";
const EXCHANGE_PREFIX = "Could not connect to this container. ";

/**
 * A connect failure as the Mate's own line. The exchange writes "Could not
 * connect to this container. <reason>"; the row already names the Mate, so
 * the sentence shortens to the reason — and a 500 gets the honest sentence
 * instead of one that reads as a refusal.
 */
export function connectFailureLine(error: string): string {
  if (!error.startsWith(EXCHANGE_PREFIX)) return error;
  const reason = error.slice(EXCHANGE_PREFIX.length);
  return reason === DOOR_INTERNAL_ERROR_SENTENCE
    ? "Could not connect. The Mate's server answered an error."
    : `Could not connect. ${reason}`;
}

/**
 * Whether a Mate is up: connected, or its container answered ready. What
 * the add verbs of a group wait for — a group is offered more only once its
 * first Mate has booted.
 */
export function mateIsUp(input: {
  readonly candidate: Pick<ZeropsCandidate, "group">;
  readonly health: ZeropsContainerHealth | undefined;
}): boolean {
  return (
    input.candidate.group === "connected" ||
    (input.candidate.group === "ready" && input.health === "ready")
  );
}

/**
 * Whether a group is offered more — its menu, its card's add verbs and *Add
 * production* — which it is once its first Mate is up, and not a minute
 * before.
 */
export function groupAddsOffered(
  environments: ReadonlyArray<{ readonly item: ZeropsCandidate }>,
  health: ReadonlyMap<string, ZeropsContainerHealth>,
): boolean {
  return environments.some(
    ({ item }) => hasMate(item) && mateIsUp({ candidate: item, health: health.get(item.key) }),
  );
}

function isConnectionInFlight(candidate: ZeropsRowCandidate): boolean {
  const phase = candidate.connection?.phase;
  return phase === "available" || phase === "connecting" || phase === "reconnecting";
}

/**
 * The bucket's reason, phrased for a person. `candidates.ts` writes reasons
 * for the log — "container is STOPPED", "container is starting (ACTIVE)" — and
 * a row is not a log: platform status tokens read in lowercase words, a
 * trailing parenthesis goes, "container" gets its article, and the line ends
 * as a sentence does.
 */
export function zeropsReasonSentence(reason: string): string {
  const withoutParenthesis = reason.replace(/\s*\([^)]*\)\s*$/u, "").trim();
  const worded = withoutParenthesis.replace(/\b[A-Z][A-Z_]+\b/gu, (token) =>
    token.toLowerCase().replaceAll("_", " "),
  );
  const withArticle = /^container\b/u.test(worded) ? `the ${worded}` : worded;
  const sentence = withArticle.charAt(0).toUpperCase() + withArticle.slice(1);
  return /[.!?]$/u.test(sentence) ? sentence : `${sentence}.`;
}

/**
 * Whether an environment without a Mate is offered one. A Mate is a coding
 * agent with a shell in the environment; that is what a dev box is for, and
 * not what stage or production are for — those get their code from dev, not
 * from an agent typing into them. An environment with no role is not
 * judged: it may well be somebody's dev box.
 */
export function mateSetupOffered(role: ZeropsEnvironmentRole | undefined): boolean {
  return role !== "stage" && role !== "prod";
}

/**
 * What says a project is its person's own — evidence the caller gathers once for the page: HQ's
 * records and this tab's own presses (`plainZeropsProject`).
 */
export interface PlainProjectEvidence {
  /** Every project HQ holds any record of (`hqRecordedProjects`), a press's included. */
  readonly hqRecords: ReadonlySet<string>;
  /** The projects this tab is making or finishing. */
  readonly local: ReadonlySet<string>;
}

/**
 * An existing plain Zerops project, on HQ's word (security review 1, 11; ADR 0002, HQ holds the
 * structure): no Mate, no place in HQ and no record of it there at all, and not one this tab is
 * making. A project's tags and its age decide nothing. Anything nothing can tell apart — HQ's
 * structure not known — is not plain.
 */
function plainZeropsProject(
  project: ZeropsCandidate["project"],
  evidence: PlainProjectEvidence | undefined,
): boolean {
  if (evidence === undefined) return false;
  return (
    project.hq === undefined &&
    !evidence.hqRecords.has(project.id) &&
    !evidence.local.has(project.id)
  );
}

/**
 * The projects of an application held with no Mate that HQ offers Set up Mate on: none has a Mate's
 * row to wear the verb, so its card and page draw one for each.
 */
export function plainSetUpCandidates<
  T extends {
    readonly project: {
      readonly hq?:
        | {
            readonly appId: string | null;
            readonly mate: unknown;
            readonly setUpOffered?: true | boolean;
          }
        | undefined;
    };
  },
>(candidates: ReadonlyArray<T>, groupId: string): ReadonlyArray<T> {
  return candidates.filter(
    (candidate) =>
      candidate.project.hq !== undefined &&
      candidate.project.hq.setUpOffered === true &&
      candidate.project.hq.appId === groupId &&
      candidate.project.hq.mate == null,
  );
}

/**
 * The page's evidence for `plainZeropsProject`: none while HQ's structure is not known, so nothing is
 * plain then.
 */
export function plainEvidenceOf(input: {
  readonly hqKnown: boolean;
  readonly structure: HqStructure | null;
  /** The projects this tab is making or finishing. */
  readonly local: Iterable<string>;
}): PlainProjectEvidence | undefined {
  if (!input.hqKnown || input.structure === null) return undefined;
  return {
    hqRecords: new Set(hqRecordedProjects(input.structure)),
    local: new Set(input.local),
  };
}

/**
 * Every project HQ's structure holds any record of: placed in an application or none, a
 * birth bound to it, an environment, or one whose removal HQ has not finished.
 */
export function hqRecordedProjects(structure: HqStructure): ReadonlySet<string> {
  const recorded = new Set<string>();
  for (const mate of structure.ungrouped) recorded.add(mate.projectId);
  for (const app of structure.apps) {
    for (const project of app.projects) recorded.add(project.projectId);
    for (const id of app.contents?.deletingProjectIds ?? []) recorded.add(id);
    // Environments HQ refused this reader are still among its projects above.
    const environments = Array.isArray(app.environments) ? app.environments : [];
    for (const environment of environments) {
      if (environment.target.kind === "zerops") recorded.add(environment.target.projectId);
    }
    for (const birth of app.births ?? []) {
      if (birth.projectId != null) recorded.add(birth.projectId);
    }
  }
  return recorded;
}

/**
 * Platform transition — the project or its zcp service is on its way to or
 * from STOPPED. Neither has a verb: the platform is already doing the work,
 * offering one would only race it.
 */
function transitionalStatus(candidate: ZeropsRowCandidate): "starting" | "stopping" | undefined {
  const projectStatus = candidate.project.status;
  const serviceStatus = candidate.service?.status;
  if (projectStatus === "STARTING" || serviceStatus === "STARTING") return "starting";
  if (projectStatus === "STOPPING" || serviceStatus === "STOPPING") return "stopping";
  return undefined;
}

/** The project, or its zcp service while the project is ACTIVE, is STOPPED. */
function isStopped(candidate: ZeropsRowCandidate): boolean {
  return candidate.project.status === "STOPPED" || candidate.service?.status === "STOPPED";
}

export function deriveZeropsRowPresentation(input: ZeropsRowInput): ZeropsRowPresentation {
  const { candidate, health, runningProcessKind } = input;
  if (input.outsideHq && !awaitsEnable(input)) {
    return { status: { label: NOT_IN_HQ_LINE, tone: "off" }, detail: NOT_IN_HQ_LINE };
  }

  // A Zerops role that only reads the Mate outranks whatever its container is
  // doing. A person who cannot open it is not waiting for it to start, and
  // telling them it is "Ready" would be an invitation the door refuses.
  if (input.visibility === "listed") {
    return {
      status: { label: "Read-only", tone: "off" },
      detail: mateOnlyOwnerOpensIt(input.ownerName),
    };
  }
  const change = mateProjectChangeLine(mateProjectChangeOf(candidate.project.hq?.operation));
  if (change !== undefined) {
    const failed = change.kind === "mate-change-failed";
    return {
      status: { label: change.label, tone: failed ? "failed" : "busy" },
      detail: change.text,
      detailIsError: failed,
    };
  }

  // Its flag read off outranks a socket: what it says is that Zerops Mate needs enabling.
  if (candidate.group === "connected" && !awaitsEnable(input)) {
    return { status: { label: "Connected", tone: "ok" } };
  }
  if (candidate.group === "provisioning") {
    if (RESTARTING_SERVICE_STATUSES.has(candidate.service?.status ?? "")) {
      return {
        status: { label: "Restarting", pulse: true, tone: "busy" },
        // The container already exists; "Coming up" would say it is being made.
        detail: RESTARTING_PHRASE,
      };
    }
    // A container that ran before starts again, as its menu row says it: never "Coming up".
    if (startsAgain(candidate.service)) {
      return {
        status: { label: "Starting", pulse: true, tone: "busy" },
        detail: MATE_STOP_WORDS.starting,
      };
    }
    return {
      status: { label: "Preparing", pulse: true, tone: "busy" },
      detail: input.firstBuildOverdue === true ? TAKING_LONGER_LINE : COMING_UP_LINE,
    };
  }
  if (candidate.group === "unavailable") {
    // Deleted on Zerops while HQ still holds its Mate: said as it is, nothing offered.
    if (candidate.projectGone === true) {
      return { status: { label: "Gone", tone: "off" }, detail: MATE_PROJECT_GONE_LINE };
    }
    // The platform failed to make the project: it will sit in NEW for good,
    // so the row says so in the failed tone rather than "coming up" forever.
    if (candidate.creationFailed !== undefined) {
      return {
        status: { label: "Not created", tone: "failed" },
        detail: creationFailedLine(candidate.creationFailed.message),
        detailIsError: true,
      };
    }
    // A project that merely has no container is not unavailable. Read on a
    // Mate's card this is a Mate whose body is gone — the tag declares it,
    // nothing runs it — and the verb beside it sets it up again; an
    // environment's row never shows this word at all, because for stage and
    // production a missing container is the default and not a fault.
    if (mateHasNoContainer(candidate)) {
      return { status: { label: "No computer", tone: "off" }, detail: NO_CONTAINER_LINE };
    }
    const transitional = transitionalStatus(candidate);
    if (transitional !== undefined) {
      return {
        status: {
          label: transitional === "stopping" ? "Stopping" : "Starting",
          pulse: true,
          tone: "busy",
        },
      };
    }
    if (isStopped(candidate)) {
      return { status: { label: "Stopped", tone: "off" }, detail: "Stopped" };
    }
    // A container still being made answers with whatever it is busy with —
    // "The container is ready to deploy.", "Public access is off for this
    // container." — and neither is progress towards a Mate: one is a deploy
    // state and the other is a routing setting, shown to somebody waiting to
    // be told their Mate is up.
    //
    // Worse, the inventory moves a creating candidate between `provisioning`
    // and `unavailable`, so the row flipped between the two vocabularies:
    // measured 2026-09-19, `Coming up.` → `ready to deploy.` → `Coming up.` →
    // `ready to deploy.` inside 0.8 s. Progress that goes backwards. While the
    // creation is on its way this says exactly what the provisioning branch
    // says, so there is nothing for it to disagree with.
    if (input.waiting === true) {
      return { status: { label: "Preparing", pulse: true, tone: "busy" }, detail: COMING_UP_LINE };
    }
    // Unknown is not unavailable: the inventory has not yet said whether a
    // container is there, so the row is still being checked (DESIGN §3.4).
    // A plain project offered Set up Mate is not being checked: nothing reads its services until
    // something leases it, and its Set up Mate reads them as it runs.
    if (candidate.presence === "unknown" && deriveZeropsRowAction(input).kind !== "set-up-mate") {
      return { status: { label: "Checking", pulse: true, tone: "busy" } };
    }
    return {
      status: { label: "Not available", tone: "off" },
      ...(candidate.reason === undefined ? {} : { detail: zeropsReasonSentence(candidate.reason) }),
    };
  }

  // Ready: what the socket, then the probe, have to say. A failed socket
  // names its cause (`connectionBannerCopy`), never the failure's own words,
  // which carry the container's host and URL.
  const connection = candidate.connection;
  const failed =
    connection !== undefined &&
    (connection.phase === "error" ||
      (connection.phase === "reconnecting" && connection.error !== null));
  if (failed) {
    const cause = connectionBannerCopy(connection, null)?.description ?? null;
    return {
      status:
        connection.phase === "error"
          ? { label: "Connection failed", tone: "failed" }
          : { label: "Reconnecting", tone: "attention" },
      ...(cause === null ? {} : { detail: cause }),
      detailIsError: true,
    };
  }
  if (isConnectionInFlight(candidate)) {
    // The status cell says it; a second line saying it again would only
    // arrive and leave with the socket, moving every row below.
    return {
      status: {
        label: connection?.phase === "reconnecting" ? "Reconnecting" : "Connecting",
        pulse: true,
        tone: "busy",
      },
    };
  }
  switch (health) {
    case "predates-mate":
      // The flag reads on: this is a container mid-init, not one waiting on
      // Enable — `ZCP_MATE_ENABLED` is what zcp keys every mate-shaped
      // effect off, so an install not finished yet answers exactly like a
      // container that never had it (H9).
      if (input.mateFlag === true) {
        return {
          detail: "Zerops Mate is starting.",
          status: { label: "Starting", pulse: true, tone: "busy" },
        };
      }
      if (input.mateFlag === "unknown") {
        return {
          detail: "Could not tell whether Zerops Mate is enabled here.",
          status: { label: "Not answering", tone: "attention" },
        };
      }
      return {
        detail: "Zerops Mate is not enabled on this container yet.",
        status: { label: "Needs Zerops Mate", tone: "attention" },
      };
    case "unreachable":
      return {
        detail: "Not answering right now.",
        status: { label: "Not answering", tone: "attention" },
      };
    case "initializing":
      return {
        detail:
          runningProcessKind === undefined
            ? ALMOST_THERE_LINE
            : RUNNING_PROCESS_DETAIL[runningProcessKind],
        status: { label: "Starting", pulse: true, tone: "busy" },
      };
    case "stalled":
      return {
        detail: "Not answering right now.",
        status: { label: "Not answering", tone: "attention" },
      };
    case "ready":
      return {
        status: { label: "Ready", tone: "ok" },
        ...(input.waiting === true ? { detail: ALMOST_THERE_LINE } : {}),
      };
    default:
      return {
        status: { label: "Checking", pulse: true, tone: "busy" },
        ...(input.waiting === true ? { detail: ALMOST_THERE_LINE } : {}),
      };
  }
}

/**
 * What a Mate's card on its project's page holds at its trailing edge. A coming Mate holds its
 * menu, where Delete is (and Continue where its setup resumes). Any other Mate holds its one verb.
 */
export function mateCardHoldsMenu(coming: ZeropsRowInput["coming"]): boolean {
  return coming?.kind === "coming";
}

/**
 * Whether a Mate's line carries its row's verb — *Enable Zerops Mate*, *Set up Mate*, *Try again* —
 * which then takes the line from whatever the Mate was last on: a decision waiting on the person
 * outranks a subject, so a Mate with stored activity or a socket is never left without its verb.
 */
export function mateLineHoldsVerb(action: ZeropsRowAction): boolean {
  return action.kind === "enable" || action.kind === "set-up-mate" || action.kind === "retry-probe";
}

/** What a press on a Mate's card opens: none where its line holds a verb, a button of its own. */
export function mateCardPress<Open>(action: ZeropsRowAction, open: Open): Open | undefined {
  return mateLineHoldsVerb(action) ? undefined : open;
}

/** Whether HQ offers the person a Mate on this plain project, and none is on its way there. */
function plainSetUpOffered(
  input: ZeropsRowInput,
  role: ZeropsEnvironmentRole | undefined,
): boolean {
  return (
    input.coming?.kind !== "coming" &&
    input.can.setUpPlainProject === true &&
    mateSetupOffered(role) &&
    plainZeropsProject(input.candidate.project, input.plainEvidence)
  );
}

export function deriveZeropsRowAction(input: ZeropsRowInput): ZeropsRowAction {
  const { candidate, health, can } = input;
  const role = input.role ?? readZeropsMembership(candidate.project).role;
  if (input.outsideHq && !awaitsEnable(input)) {
    // Its container stands already: taking it in is the plain project's Set up Mate. Not on a
    // project on its way off Zerops.
    return plainSetUpOffered(input, role) && !mateDeleting(candidate.project.status, false)
      ? { kind: "set-up-mate", label: "Set up Mate" }
      : { kind: "not-in-hq" };
  }
  // HQ's offer after a deleted adoption, whatever the attempt's zcp service reads meanwhile and
  // whether the person may open this Mate: HQ decided it for them.
  if (candidate.project.hq?.setUpOffered === true) {
    return { kind: "set-up-mate", label: "Set up Mate" };
  }
  // A verb the door would refuse is not offered (D5). The row says why in
  // place of it.
  if (input.visibility === "listed") return { kind: "none" };

  const change = mateProjectChangeOf(candidate.project.hq?.operation);
  const enable: ZeropsRowAction = can.enable
    ? { kind: "enable", label: "Enable Zerops Mate" }
    : { kind: "none" };
  switch (candidate.group) {
    // Its flag read off is the one fact that offers Enable, a socket or none (H9).
    case "connected":
      if (awaitsEnable(input)) return enable;
      return can.open ? { kind: "open", label: "Open" } : { kind: "none" };
    // The container is being made; the face is asleep and the line says how
    // long. Nothing to click: the wait is the page's, not the person's.
    case "provisioning":
      return { kind: "none" };
    case "unavailable":
      // Nothing will ever run here; the one thing to do is take it away.
      if (candidate.creationFailed !== undefined) {
        return can.remove ? { kind: "remove", label: "Remove" } : { kind: "none" };
      }
      // An explicit dev role or a declared Mate with no container, or an existing plain project its
      // viewer may bring a Mate into (`plainZeropsProject`) — its services read with none, or not
      // read at all: 0.13 reads them only once something leases the project, and Set up Mate reads
      // them as it runs, importing nothing where a container is there already. Never an
      // environment an earlier group tagged, whose role nothing here can read.
      if (
        (input.coming?.kind !== "coming" &&
          can.setUpMate &&
          mateSetupOffered(role) &&
          candidate.missingContainer === true &&
          (role === "dev" || role === "devstage" || hasMate(candidate))) ||
        ((candidate.missingContainer === true ||
          (candidate.service === undefined && candidate.presence === "unknown")) &&
          plainSetUpOffered(input, role))
      ) {
        return { kind: "set-up-mate", label: "Set up Mate" };
      }
      if (transitionalStatus(candidate) !== undefined) return { kind: "none" };
      return can.start &&
        change?.open !== true &&
        mateStartOwner(candidate) !== null &&
        isStopped(candidate)
        ? { kind: "start", label: "Start" }
        : { kind: "none" };
    case "ready":
      break;
  }

  // A container from before Zerops Mate answers no route with a CORS header,
  // so from a browser it looks exactly like one that is merely away — the
  // platform still says the service is ACTIVE. Only `predates-mate` offers
  // the restart: `unreachable` and `stalled` get a harmless re-probe instead
  // (H9) — a browser cannot justify a restart from an inferred state, only
  // from a read fact (spec-mate §4.5).
  if (health === "unreachable" || health === "stalled") {
    return { kind: "retry-probe", label: "Try again" };
  }
  if (health === "predates-mate") {
    // The flag says this container is mid-init, or the flag could not be
    // read at all: neither is "not enabled", so neither offers the restart
    // — only a harmless re-probe (H9). Enable is offered on the one read
    // fact that means it: the flag off.
    if (input.mateFlag === true || input.mateFlag === "unknown") {
      return { kind: "retry-probe", label: "Try again" };
    }
    if (input.mateFlag === undefined) return { kind: "pending" };
    return enable;
  }
  if (isConnectionInFlight(candidate) || health === undefined || health === "initializing") {
    return { kind: "pending" };
  }
  if (input.waiting === true) return { kind: "pending" };
  return can.open ? { kind: "open", label: "Open" } : { kind: "none" };
}

/**
 * What an environment holds, as the row's one muted line: the developer's
 * services by hostname and when code last landed — `app, db · deployed 2h
 * ago` — or "No services yet" for a project holding only the platform's.
 * Undefined while the services are unread, so the row can leave the place
 * empty rather than claim there is nothing.
 */
export function environmentSummaryLine(
  services: ZeropsEnvironmentServices | undefined,
  age: (isoDate: string) => string,
): string | undefined {
  if (services === undefined) return undefined;
  if (services.hostnames.length === 0) return "No services yet";
  const names = services.hostnames.join(", ");
  return services.deployedAt === undefined
    ? names
    : `${names} · deployed ${age(services.deployedAt)}`;
}

/**
 * A release row's tone as a dot's: where it stands against production first —
 * running there, or its deploy failed — else HQ's verdict on it; none before
 * it spoke.
 */
export function releaseRowTone(
  release: Pick<FlowReleaseRow, "verdict" | "standing">,
): ServiceStatusToneId {
  if (release.standing === "live") return "ok";
  if (release.standing === "deploy-failed") return "failed";
  return release.verdict === "approved" ? "ok" : "failed";
}

/**
 * A deploy's tone as a dot's, for a group environment's row.
 *
 * `undefined` where the row model says `neutral`: nothing has been deployed
 * there, or nothing has said yet how it went, and a dot
 * without a word is exactly what rule R5 forbids. A row that has nothing to
 * say about its deploy says nothing.
 */
export function deployRowTone(tone: GroupRowTone): ServiceStatusToneId | undefined {
  switch (tone) {
    case "good":
      return "ok";
    case "pending":
      return "busy";
    case "bad":
      return "failed";
    case "neutral":
      return undefined;
  }
}
