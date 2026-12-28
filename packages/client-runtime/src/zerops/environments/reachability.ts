/**
 * Reachability (DESIGN §4.4): the one verdict every surface reads about a Mate target — the route
 * gate, sidebar rows and link targets, the palette, project rows, notifications and the ChatView
 * banner. A pure projection over the environment machine's four regions; the first matching row
 * of the table wins.
 *
 * Terminal verdicts are `gone`, `replaced`, `refused-role` and `update-unavailable`; everything
 * else is on its way somewhere and never unmounts content.
 */
import type { EnvironmentId } from "@t3tools/contracts";

import type { Unanswered } from "../../connection/model.ts";
import type { AbsenceEvidence } from "../knowledge/known.ts";
import { serviceStands, type ProjectStatus, type ServiceStatus } from "../platformStatus.ts";
import { MINIMUM_MATE_SERVER_VERSION, mateServerCompatibility } from "../serverCompatibility.ts";
import type { ContainerLevel } from "./containerMachine.ts";
import {
  identityRestartOffered,
  type ContainerVerdict,
  type DescriptorFacts,
  type EnvironmentMachine,
  type ExchangeCause,
  type NoOriginReason,
  type WaitingOn,
} from "./environmentMachine.ts";

/** What a connecting target waits on, for its copy. */
export type ConnectingOn =
  | Exclude<WaitingOn, "zerops">
  | "descriptor"
  | "exchange"
  /** HQ holds no live link to this Mate's container; it asks again on its own schedule. */
  | "mate-link";

/** The container levels that are a verdict of their own (row 7). */
export type ContainerReachability = Exclude<
  ContainerVerdict,
  { readonly level: "unknown" | "ready" | "address-unreachable" }
>;

/** What a live link keeps showing as a notice while the container restarts under it (row 5). */
export type ContainerNotice = Extract<
  ContainerVerdict,
  { readonly level: "restarting" } | { readonly level: "updating" }
>;

export type Reachability =
  | { readonly kind: "gone"; readonly because: AbsenceEvidence }
  | { readonly kind: "replaced"; readonly by: EnvironmentId }
  | { readonly kind: "refused-role"; readonly chiefOwnerName?: string }
  /** The link kept refusing its configuration; waits for the user or an input change. */
  | { readonly kind: "refused-configuration" }
  /** The Mate refused its credential; waits for the user or an input change. */
  | { readonly kind: "refused-credential" }
  | {
      readonly kind: "update-required";
      readonly actual: string;
      readonly minimum: string;
      readonly latest: "supported" | "unknown";
    }
  | { readonly kind: "update-unavailable" }
  | {
      readonly kind: "connecting";
      readonly waitingOn: ConnectingOn;
      readonly unavailableReason?: string;
    }
  | { readonly kind: "ready"; readonly notice: ContainerNotice | null }
  | { readonly kind: "no-address"; readonly reason: NoOriginReason }
  | { readonly kind: "address-unreachable" }
  | { readonly kind: "container"; readonly container: ContainerReachability }
  /**
   * Zerops or HQ gives no answer, so the person's access is unchecked: a wait that ends by itself.
   * `sinceMs` where it was the link's own asks that went unanswered.
   */
  | { readonly kind: "unanswered"; readonly by: Unanswered["by"]; readonly sinceMs?: number }
  | {
      readonly kind: "retrying";
      readonly retryAtMs: number;
      readonly last: ExchangeCause;
      /** Restart is offered only for identity `failed`, under its rule (`identityRestartOffered`). */
      readonly restart: boolean;
    }
  /**
   * Its server stopped answering while the platform says nothing of a start (a guessed boot): its
   * link is what fails. `overdue` once that has lasted past a boot's cap.
   */
  | { readonly kind: "not-answering"; readonly overdue: boolean }
  /** `retryAtMs`: when its link tries again, where the supervisor said. */
  | {
      readonly kind: "reconnecting";
      readonly retryAtMs?: number;
      readonly unavailableReason?: string;
    }
  | { readonly kind: "resolving" };

const TERMINAL: ReadonlySet<Reachability["kind"]> = new Set([
  "gone",
  "replaced",
  "refused-role",
  "update-unavailable",
]);

/**
 * Whether the verdict's words move with the clock, so its surface ticks: they count down to its next
 * try, or name a time that midnight makes yesterday's.
 */
export const reachabilityCountsDown = (verdict: Reachability | null): boolean =>
  verdict?.kind === "retrying" ||
  (verdict?.kind === "reconnecting" && verdict.retryAtMs !== undefined) ||
  (verdict?.kind === "unanswered" && verdict.sinceMs !== undefined);

export const isTerminalReachability = (verdict: Reachability): boolean =>
  TERMINAL.has(verdict.kind);

/**
 * Whether the verdict has no words of its own for a route still opening its conversation: its
 * presence being resolved, or a connect under way that the person can neither see paused nor act
 * on. The opening says these as its own line, and the route's deadline bounds them.
 */
export const opensQuietly = (verdict: Reachability): boolean =>
  verdict.kind === "resolving" ||
  (verdict.kind === "connecting" &&
    verdict.waitingOn !== "visible" &&
    verdict.waitingOn !== "mate-link");

/**
 * HQ's words on the last attempt to enter the Mate, where HQ refused it with words (its link's
 * `unavailableReason`); a successful attempt clears them.
 */
export const reachabilityRefusalWords = (verdict: Reachability | null): string | undefined =>
  verdict?.kind === "connecting" || verdict?.kind === "reconnecting"
    ? verdict.unavailableReason
    : undefined;

/** Whether a link to this target is still worth offering: everything but gone and replaced. */
export const environmentLinkable = (verdict: Reachability): boolean =>
  verdict.kind !== "gone" && verdict.kind !== "replaced";

/**
 * Tooling must answer before this app can rule out a restart as a way to reach the floor.
 */
const floorVerdict = (
  descriptor: DescriptorFacts,
): Extract<Reachability, { readonly kind: "update-required" | "update-unavailable" }> => {
  const { update } = descriptor;
  const latest =
    update.read !== "answered"
      ? "unknown"
      : update.update === null
        ? "none"
        : mateServerCompatibility(update.update.latest);
  if (latest === "none" || latest === "too-old") return { kind: "update-unavailable" };
  return {
    kind: "update-required",
    actual: descriptor.serverVersion,
    minimum: MINIMUM_MATE_SERVER_VERSION,
    latest,
  };
};

const CONTAINER_VERDICT_LEVELS: ReadonlySet<ContainerVerdict["level"]> = new Set([
  "creating",
  "provisioning",
  "booting",
  "restarting",
  "updating",
  "inactive",
  "needs-enable",
  "needs-update",
  "not-yet-available",
]);

const isContainerReachability = (container: ContainerVerdict): container is ContainerReachability =>
  CONTAINER_VERDICT_LEVELS.has(container.level);

const noticeOf = (container: ContainerVerdict): ContainerNotice | null =>
  container.level === "restarting" || container.level === "updating" ? container : null;

/** DESIGN §4.4's table for the environment `asked` about on this target; first match wins. */
export function selectReachability(
  machine: EnvironmentMachine,
  asked: EnvironmentId | null,
): Reachability {
  const { presence, credential, link, container } = machine;
  const unavailable =
    (link.phase === "backoff" || link.phase === "connecting") &&
    link.unavailableReason !== undefined
      ? { unavailableReason: link.unavailableReason }
      : {};
  // 1
  if (presence.kind === "gone") return { kind: "gone", because: presence.evidence };
  if (credential.kind === "retired") return { kind: "gone", because: credential.evidence };
  // 2
  const by = asked === null ? undefined : machine.superseded.get(asked);
  if (by !== undefined) return { kind: "replaced", by };
  // 3
  if (credential.kind === "refused") {
    switch (credential.reason.kind) {
      case "role":
        return {
          kind: "refused-role",
          ...(credential.reason.chiefOwnerName === undefined
            ? {}
            : { chiefOwnerName: credential.reason.chiefOwnerName }),
        };
      case "version":
        // The machine refuses a version only on a descriptor it has read.
        return machine.descriptor === null
          ? { kind: "connecting", waitingOn: "descriptor" }
          : floorVerdict(machine.descriptor);
      case "not-found":
        // HQ has no Mate here for the person: its project is gone to them, never restarting.
        return { kind: "gone", because: "direct-not-found" };
      case "project-mismatch":
        return { kind: "connecting", waitingOn: "presence" };
      case "access":
        return { kind: "connecting", waitingOn: "access" };
      case "configuration":
        return { kind: "refused-configuration" };
      case "credential":
        return { kind: "refused-credential" };
    }
  }
  const held = credential.kind === "held";
  // 4
  if (held && credential.rereading !== null && link.phase === "blocked") {
    return { kind: "connecting", waitingOn: "descriptor" };
  }
  // 5
  if (held && link.phase === "connected" && container.level !== "inactive") {
    return { kind: "ready", notice: noticeOf(container) };
  }
  // 6
  if (presence.kind === "no-origin") return { kind: "no-address", reason: presence.reason };
  if (container.level === "address-unreachable") return { kind: "address-unreachable" };
  // 7 — a boot only failed probes suggest is a link failing, never a start: a reconnect where its
  // link was lost (row 10), its server not answering otherwise.
  if (container.level === "booting" && container.guessed === true) {
    if (!(held && machine.linkLostAt !== null)) {
      return { kind: "not-answering", overdue: container.overdue };
    }
  } else if (isContainerReachability(container)) {
    return { kind: "container", container };
  }
  // 8
  if (credential.kind === "waiting" && credential.on === "zerops") {
    return { kind: "unanswered", by: "zerops" };
  }
  if (
    held &&
    (link.phase === "backoff" || link.phase === "connecting") &&
    link.unanswered !== undefined
  ) {
    return { kind: "unanswered", ...link.unanswered };
  }
  // 9
  if (credential.kind === "backoff") {
    return {
      kind: "retrying",
      retryAtMs: credential.retryAt.wall,
      last: credential.last,
      restart: credential.last.kind === "identity-failed" && identityRestartOffered(machine),
    };
  }
  // 10 — a reconnect only once something was lost: a held credential whose link never
  // connected is still a first connect (row 12).
  if (
    (held && machine.linkLostAt !== null) ||
    ((credential.kind === "none" ||
      credential.kind === "waiting" ||
      credential.kind === "exchanging") &&
      credential.reconnect)
  ) {
    return held && link.phase === "backoff" && link.retryAtMs !== null
      ? { kind: "reconnecting", retryAtMs: link.retryAtMs, ...unavailable }
      : { kind: "reconnecting", ...unavailable };
  }
  // 11
  if (presence.kind === "unknown") return { kind: "resolving" };
  // 12
  if ((link.phase === "backoff" || link.phase === "connecting") && link.noLink === true) {
    return { kind: "connecting", waitingOn: "mate-link" };
  }
  return {
    kind: "connecting",
    ...unavailable,
    // Row 8 has already taken a wait on Zerops.
    waitingOn:
      credential.kind === "waiting" && credential.on !== "zerops" ? credential.on : "exchange",
  };
}

// ── Copy ──────────────────────────────────────────────────────────────────────────────────────

/**
 * A verb the surface renders exactly once beside the verdict's message. `try-now` asks again before
 * the next automatic attempt would; `try-again` follows a definitive refusal, which nothing asks
 * again on its own.
 */
export type ReachabilityAction =
  | "go-to-projects"
  | "restart"
  | "try-now"
  | "try-again"
  | "open-in-zerops"
  | "enable"
  | "start";

/** The words of a verdict's ask-again verb, where it offers one: `try-again` over `try-now`. */
export const askAgainLabel = (actions: ReadonlyArray<string>): "Try again" | "Try now" | null =>
  actions.includes("try-again") ? "Try again" : actions.includes("try-now") ? "Try now" : null;

interface ReachabilityPhrase {
  /** The cause only; null when the verdict needs no words (a ready Mate). */
  readonly text: string | null;
  readonly actions: ReadonlyArray<ReachabilityAction>;
}

const phrase = (
  text: string | null,
  actions: ReadonlyArray<ReachabilityAction> = [],
): ReachabilityPhrase => ({ text, actions });

const CAUSE: Record<ExchangeCause["kind"], string> = {
  network: "This Mate isn't answering.",
  timeout: "This Mate isn't answering.",
  "descriptor-unreachable": "This Mate isn't answering.",
  server: "This Mate's server answered an error.",
  mint: "Zerops isn't answering.",
  "identity-unavailable": "This Mate can't reach Zerops to check who you are.",
  "identity-failed": "This Mate can't reach Zerops to check who you are.",
  install: "This tab couldn't set up the connection to this Mate.",
};

const CONNECTING: Record<ConnectingOn, string> = {
  presence: "Looking for this Mate…",
  container: "Waiting for this Mate to start…",
  access: "Checking your Zerops access…",
  visible: "Paused while this tab is in the background.",
  budget: "Connecting…",
  descriptor: "Connecting…",
  exchange: "Connecting…",
  "mate-link": "This Mate is not connected.",
};

/**
 * A restart that names no one: the one announced, and the projects row's line for any restart
 * the platform runs, ours or anyone's.
 */
export const RESTARTING_PHRASE = "This Mate is restarting.";

const UPDATE = { word: "updating", text: "Updating this Mate." } as const;
const RESTARTING_BY = {
  platform: { word: "restarting", text: "Zerops is restarting this Mate." },
  you: { word: "restarting", text: "Restarting this Mate." },
  announced: { word: "restarting", text: RESTARTING_PHRASE },
  update: UPDATE,
} as const;

type ChangeLevel = ContainerNotice | Extract<ContainerLevel, { level: ContainerNotice["level"] }>;

const changeOf = (notice: ChangeLevel) =>
  notice.level === "restarting" ? RESTARTING_BY[notice.by] : UPDATE;

export const containerChangeOf = (notice: ChangeLevel) => changeOf(notice).word;

export function reachabilityChange(verdict: Reachability | null) {
  const notice =
    verdict?.kind === "ready"
      ? verdict.notice
      : verdict?.kind === "container"
        ? noticeOf(verdict.container)
        : null;
  return notice !== null && !notice.overdue ? containerChangeOf(notice) : undefined;
}

/** A container that is down, by how it stands: Start only where it is stopped. */
const inactivePhrase = (status: ServiceStatus | ProjectStatus): ReachabilityPhrase => {
  switch (serviceStands(status)) {
    case "stopping":
      return phrase("This Mate is stopping.");
    case "failed":
      return phrase("This Mate's container failed.", ["try-now", "restart"]);
    case "gone":
      return phrase("This Mate is being deleted.");
    default:
      return phrase("This Mate isn't running.", ["try-now", "start"]);
  }
};

const containerPhrase = (
  container: ContainerReachability,
  mateName: string,
): ReachabilityPhrase => {
  // A container down, or past its cap, is asked again with Try now beside its own verb: never
  // only the way to the projects.
  if ("overdue" in container && container.overdue) {
    return phrase(`${mateName} is taking longer than usual to start.`, ["try-now", "restart"]);
  }
  switch (container.level) {
    case "creating":
    case "provisioning":
      return phrase("Coming up. A few minutes.");
    case "booting":
      return phrase("Almost there.");
    case "restarting":
    case "updating":
      return phrase(changeOf(container).text);
    case "inactive":
      return inactivePhrase(container.status);
    // Asking again changes nothing while its flag reads off: Enable is the one way on.
    case "needs-enable":
      return phrase("Zerops Mate is not enabled on this container yet.", ["enable"]);
    case "needs-update":
      return phrase("This Mate needs an update before it can start.", ["try-now", "restart"]);
    case "not-yet-available":
      return phrase("Zerops Mate is not part of this container's zcp release yet.", ["try-now"]);
  }
};

const secondsUntil = (atMs: number, nowMs: number): number =>
  Math.max(1, Math.ceil((atMs - nowMs) / 1_000));

/** The verdict's words and verbs: the cause only, each verb once (§4.4's table, §3.4 R-K3). */
export function reachabilityPhrase(
  verdict: Reachability,
  context: { readonly nowMs: number; readonly mateName: string },
): ReachabilityPhrase {
  switch (verdict.kind) {
    case "gone":
      return phrase(
        "This project is no longer available. It was deleted, or you no longer have access.",
        ["go-to-projects"],
      );
    case "replaced":
      return phrase("This Mate was redeployed. Its earlier conversations are not on it.", [
        "go-to-projects",
      ]);
    case "refused-role":
      if (verdict.chiefOwnerName !== undefined)
        return phrase(`This is ${verdict.chiefOwnerName}'s Chief Mate.`);
      // Asking again changes nothing: it is asked again on its own when their access changes.
      return phrase("You can see this project in Platform but can't operate its Mate.", [
        "go-to-projects",
      ]);
    case "refused-configuration":
      return phrase("This Mate keeps refusing its connection settings.", ["try-again"]);
    case "refused-credential":
      return phrase("This Mate didn't accept the sign-in.", ["try-again"]);
    case "update-required":
      return phrase(
        `This Mate runs ${verdict.actual}; this app needs ${verdict.minimum} or newer. ${
          verdict.latest === "supported"
            ? "Restarting it installs a newer one."
            : "Restart it to check for a newer version."
        }`,
        ["restart"],
      );
    case "update-unavailable":
      return phrase("This project's Zerops tooling offers no Mate this app supports.");
    case "connecting":
      return phrase(
        verdict.unavailableReason === undefined
          ? CONNECTING[verdict.waitingOn]
          : `${verdict.unavailableReason} ${CONNECTING[verdict.waitingOn]}`,
        verdict.waitingOn === "mate-link" ? ["try-now"] : [],
      );
    case "ready":
      return phrase(verdict.notice === null ? null : changeOf(verdict.notice).text);
    case "no-address":
      return phrase("This Mate has no public address.", ["open-in-zerops"]);
    case "address-unreachable":
      return phrase(`${context.mateName} is online. This browser can't reach its address.`, [
        "try-now",
        "open-in-zerops",
      ]);
    case "container":
      return containerPhrase(verdict.container, context.mateName);
    case "unanswered":
      return phrase(
        `${verdict.by === "zerops" ? "Zerops isn't" : "Mate's servers aren't"} answering. This Mate reconnects when it's back.`,
      );
    case "retrying":
      return phrase(
        `${CAUSE[verdict.last.kind]} Trying again in ${secondsUntil(verdict.retryAtMs, context.nowMs)} s.`,
        verdict.restart ? ["try-now", "restart"] : ["try-now"],
      );
    case "not-answering":
      return phrase(
        "This Mate isn't answering.",
        verdict.overdue ? ["try-now", "restart"] : ["try-now"],
      );
    case "reconnecting":
      return verdict.retryAtMs === undefined
        ? phrase(
            `${verdict.unavailableReason === undefined ? "" : `${verdict.unavailableReason} `}Reconnecting…`,
            ["try-now"],
          )
        : phrase(
            `${verdict.unavailableReason === undefined ? "" : `${verdict.unavailableReason} `}Reconnecting — next try in ${secondsUntil(verdict.retryAtMs, context.nowMs)} s.`,
            ["try-now"],
          );
    case "resolving":
      return phrase("Looking for this Mate…");
  }
}
