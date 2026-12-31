import { EnvironmentId, type ExecutionEnvironmentDescriptor } from "@t3tools/contracts";
import type * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

const ConnectionTargetBase = {
  environmentId: EnvironmentId,
  label: Schema.String,
};

export class PrimaryConnectionTarget extends Schema.TaggedClass<PrimaryConnectionTarget>()(
  "PrimaryConnectionTarget",
  {
    ...ConnectionTargetBase,
    httpBaseUrl: Schema.String,
    wsBaseUrl: Schema.String,
  },
) {}

export class BearerConnectionTarget extends Schema.TaggedClass<BearerConnectionTarget>()(
  "BearerConnectionTarget",
  {
    ...ConnectionTargetBase,
    connectionId: Schema.String,
  },
) {}

export class SshConnectionTarget extends Schema.TaggedClass<SshConnectionTarget>()(
  "SshConnectionTarget",
  {
    ...ConnectionTargetBase,
    connectionId: Schema.String,
  },
) {}

/**
 * A Mate opened through HQ
 * (`zeropsio/mate-hq:docs/architecture/identity-and-access.md`, "Opening a Mate"): it holds no
 * credential of its own. Every attempt asks HQ for a ticket for the Mate's project and opens the
 * socket at the origin HQ names, with the ticket as its first frame; the connection is the session.
 */
export class ZeropsMateConnectionTarget extends Schema.TaggedClass<ZeropsMateConnectionTarget>()(
  "ZeropsMateConnectionTarget",
  {
    ...ConnectionTargetBase,
    /** The organisation whose HQ session asks for the tickets. */
    orgId: Schema.String,
    projectId: Schema.String,
    /** The Mate's base URL as it was found; the socket goes where each ticket says. */
    httpBaseUrl: Schema.String,
  },
) {}

export const ConnectionTarget = Schema.Union([
  PrimaryConnectionTarget,
  BearerConnectionTarget,
  SshConnectionTarget,
  ZeropsMateConnectionTarget,
]);
export type ConnectionTarget = typeof ConnectionTarget.Type;

export const PersistedConnectionTarget = Schema.Union([
  BearerConnectionTarget,
  SshConnectionTarget,
  ZeropsMateConnectionTarget,
]);
export type PersistedConnectionTarget = typeof PersistedConnectionTarget.Type;

export type NetworkStatus = "unknown" | "offline" | "online";

const ConnectionTransientReason = Schema.Literals([
  "network",
  "timeout",
  "transport",
  "endpoint-unavailable",
  "remote-unavailable",
  // HQ holds no live link to the Mate's container (an imported Mate): retried like any transient
  // reason, but its own cause so the page can say so.
  "mate-not-linked",
  // The Mate closed the socket `4401`: it took back this connection's ticket, or refused it. Only
  // HQ decides access, so all this asks for is a new ticket, at once and once.
  "mate-access-ended",
  // The Mate closed the socket `1012`: it restarts on purpose and comes back. Retried like any
  // transient reason; its container reads the close as an announced restart.
  "mate-restarting",
  // The Mate closed the socket `1012` `update`: its release loader switches it to another version
  // in place. As `mate-restarting`, but its container reads it as an announced update.
  "mate-updating",
]);
type ConnectionTransientReason = typeof ConnectionTransientReason.Type;

export const ConnectionBlockedReason = Schema.Literals([
  "authentication",
  "configuration",
  "permission",
  // The door knows the caller and will not let them in: they are `READ_ONLY`
  // on this Mate's project, so it is theirs to see in the list and not to
  // open (D5). Its own reason because it is not a fault to recover from —
  // there is nothing to retry and nothing to fix.
  "read-only",
  // HQ has no Mate here this person may open: it was deleted, or their access to its project
  // ended. HQ does not say which, and nothing to retry changes it until their access does.
  "not-found",
  "unsupported",
]);
export type ConnectionBlockedReason = typeof ConnectionBlockedReason.Type;

export class ConnectionTransientError extends Schema.TaggedError<ConnectionTransientError>()(
  "ConnectionTransientError",
  {
    reason: ConnectionTransientReason,
    detail: Schema.String,
    /** The part of `detail` HQ itself sent, where HQ refused with words; the web's own fallbacks are only `detail`. */
    hqWords: Schema.optionalKey(Schema.String),
    /** Whose silence keeps the person's access unchecked, and since when (`SILENCE_TOLD_MS`). */
    unanswered: Schema.optionalKey(
      Schema.Struct({ by: Schema.Literals(["zerops", "hq"]), sinceMs: Schema.Number }),
    ),
    traceId: Schema.optionalKey(Schema.String),
  },
) {
  override get message(): string {
    return this.detail;
  }
}
export type Unanswered = NonNullable<ConnectionTransientError["unanswered"]>;

export class ConnectionBlockedError extends Schema.TaggedError<ConnectionBlockedError>()(
  "ConnectionBlockedError",
  {
    reason: ConnectionBlockedReason,
    detail: Schema.String,
    chiefOwnerName: Schema.optionalKey(Schema.String),
    serverVersion: Schema.optionalKey(Schema.String),
    minimumServerVersion: Schema.optionalKey(Schema.String),
    traceId: Schema.optionalKey(Schema.String),
    /**
     * An `authentication` block whose session merely reached the end of its
     * life — by its own deadline, or by the server's word. Nothing is wrong:
     * the door that minted it mints the next, so it reads as reconnecting.
     */
    expired: Schema.optionalKey(Schema.Boolean),
  },
) {
  override get message(): string {
    return this.detail;
  }
}

export type ConnectionAttemptError = ConnectionTransientError | ConnectionBlockedError;

export interface PreparedHttpAuthorization {
  readonly _tag: "Bearer";
  readonly token: string;
}

/**
 * How long a Mate connection may stay open (`grantSeconds`, wire-grant), and how to ask HQ for the
 * ticket that extends it (`extend: true`), presented on the open connection.
 */
export interface ConnectionGrant {
  readonly seconds: number;
  readonly entry: import("@t3tools/shared/hqStream").HqMateAdmission;
  readonly ask: Effect.Effect<
    Pick<
      import("../platform/capabilities.ts").IssuedMateTicket,
      "ticket" | "grantSeconds" | "entry"
    >,
    ConnectionAttemptError
  >;
}

export interface PreparedConnection {
  /** The engine conversation protocol reported by the Mate. */
  readonly mateEngine?: number;
  /** The Mate's engine decides itself whether a message goes into the running work or after it. */
  readonly sendInto?: true;
  /** The Mate says what became of a message once and for good (`engine.settle`). */
  readonly settle?: true;
  /** The Mate takes a crew press sent again under its own name once (`CrewPressId`). */
  readonly crewPressIds?: true;
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly httpBaseUrl: string;
  readonly socketUrl: string;
  /** Sent as the socket's first frame: a Mate connection's ticket (`{"ticket": …}`). */
  readonly firstFrame?: string;
  /** A Mate connection's grant: the browser extends it before it ends. */
  readonly grant?: ConnectionGrant;
  readonly httpAuthorization: PreparedHttpAuthorization | null;
  readonly target: ConnectionTarget;
}

/** What the engine reports at the HTTP door or in the admitted socket's config. */
export function engineProtocolEvidence(
  environment: ExecutionEnvironmentDescriptor,
): Pick<PreparedConnection, "mateEngine" | "sendInto" | "settle" | "crewPressIds"> {
  const { mateEngine, sendInto, settle, crewPressIds } = environment.capabilities;
  return {
    ...(mateEngine === undefined ? {} : { mateEngine: mateEngine.protocol }),
    ...(sendInto === true ? { sendInto } : {}),
    ...(settle === true ? { settle } : {}),
    ...(crewPressIds === true ? { crewPressIds } : {}),
  };
}

export type SupervisorConnectionPhase =
  | "available"
  | "offline"
  | "connecting"
  | "backoff"
  | "connected"
  | "blocked";

export type ConnectionAttemptStage = "preparing" | "opening" | "synchronizing";

export interface SupervisorConnectionState {
  readonly desired: boolean;
  readonly network: NetworkStatus;
  readonly phase: SupervisorConnectionPhase;
  readonly stage: ConnectionAttemptStage | null;
  readonly attempt: number;
  readonly generation: number;
  readonly lastFailure: ConnectionAttemptError | null;
  readonly retryAt: number | null;
}

type ConnectionProjectionPhase = "disconnected" | "synchronizing" | "ready";

export function connectionProjectionPhase(
  state: SupervisorConnectionState,
): ConnectionProjectionPhase {
  switch (state.phase) {
    case "connecting":
      return "synchronizing";
    case "connected":
      return "ready";
    case "available":
    case "offline":
    case "backoff":
    case "blocked":
      return "disconnected";
  }
}

export const AVAILABLE_CONNECTION_STATE: SupervisorConnectionState = Object.freeze({
  desired: false,
  network: "unknown",
  phase: "available",
  stage: null,
  attempt: 0,
  generation: 0,
  lastFailure: null,
  retryAt: null,
});
