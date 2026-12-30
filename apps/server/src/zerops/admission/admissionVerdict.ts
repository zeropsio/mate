import type {
  AgentAdmissionRefusal,
  MateCheckNotice,
  MateConflictNotice,
  MateMessage,
  MateMessageItem,
  MateRefusalNotice,
  MateMessageNotAdmittedReason,
  ZeropsAgentId,
  ZeropsAgentLoginState,
  ZeropsLogin,
  ZeropsUserId,
} from "@t3tools/contracts";
import {
  zeropsAgentUnavailableReason,
  zeropsLoginUnavailableReason,
} from "@t3tools/client-runtime/zerops/agentLogin";
import { type TurnRefusal, zeropsLoginTitle } from "@t3tools/shared/zeropsAgentAuth";

import { AUTOMATED_MATE_SIGNS_NOBODY_IN } from "../ZeropsAutomation.ts";
import type { MateLogin } from "../ZeropsLogins.ts";
import type { SignerStanding } from "../ZeropsSignerStanding.ts";
import type { TurnPrincipal } from "../ZeropsTurnAdmission.ts";

/** The login a turn would spend, as the service found it. */
export type AdmissionTarget =
  /**
   * No instance named, or none that resolves to an agent Mate signs people in to: whether the
   * settings list it, and its driver where it is live.
   */
  | { readonly kind: "none"; readonly listed?: boolean; readonly driver?: string }
  /** An agent the auth feed does not list: passes unjudged, yet it is a sign-in where only the key may run. */
  | { readonly kind: "unlisted-agent" }
  /** A login beyond the defaults, and HQ's map of signers on it (`ZeropsProjectSigners.loginRefusal`). */
  | {
      readonly kind: "login";
      readonly login: Pick<MateLogin, "id" | "agent" | "kind" | "label">;
      readonly refusal: TurnRefusal | undefined;
      /** Its sign-in is in progress for the turn's person ({@link signInInProgress}). */
      readonly signingIn: boolean;
    }
  /** An agent's own login, whether its process runs on the project's token, and the map's answer (`turnRefusal`). */
  | {
      readonly kind: "agent";
      readonly agentId: ZeropsAgentId;
      readonly token: boolean;
      readonly refusal: TurnRefusal | undefined;
      /** As a login's. */
      readonly signingIn: boolean;
    };

export interface AdmissionFacts {
  readonly briefLogin?: string;
  readonly principal: TurnPrincipal;
  readonly target: AdmissionTarget;
  /** Only the organization's API key may run: an automated Mate, or a task's run anywhere. */
  readonly organizationKeyOnly: boolean;
  /**
   * HQ's standing of the person whose sign-in the run would spend.
   * Automatic Board retries require a fresh answer. `undefined`: HQ could not say. `unasked`: this caller starts nothing, so it did not ask.
   */
  readonly standing: SignerStanding | "unasked" | undefined;
  /** The message the Mate took from HQ, read by id for a message run; none once its end was acknowledged. */
  readonly mateMessage?: MateMessage | undefined;
}

type AdmissionRefusalKind =
  | "access-lost"
  | "organization-key"
  | "not-signed-in"
  | "someone-else"
  | "owner-sign-in";

/**
 * What ends a message's wait on admission, besides its conversation's agent or its owner moving
 * and, for a conflict or a refusal notice, HQ's standing of its change:
 *
 * - `sign-in`: a login, its signer or HQ's map of signers moves.
 * - `provider`: the conversation's instance, not live now, has its snapshot.
 * - `standing`: HQ says whether the owner may run turns here; the message is looked at again each minute.
 */
export type AdmissionWait = "sign-in" | "provider" | "standing";

/** What admission answers a message: run it, keep it taken until the named event, or end it. */
export type MessageAnswer =
  | { readonly kind: "run" }
  | { readonly kind: "wait"; readonly until: AdmissionWait; readonly reason: string }
  | { readonly kind: "end"; readonly reason: MateMessageNotAdmittedReason };

export type AdmissionVerdict =
  | { readonly _tag: "Admit" }
  | {
      readonly _tag: "Refuse";
      readonly kind: AdmissionRefusalKind;
      readonly message: string;
      readonly agentAdmission?: AgentAdmissionRefusal;
      readonly forNow?: true;
      /** A message's own answer (principal `mate`). */
      readonly answer?: MessageAnswer;
    }
  | {
      readonly _tag: "Undetermined";
      readonly message: string;
      /** A message's own answer (principal `mate`). */
      readonly answer?: MessageAnswer;
    };

type MessageClass =
  | "peer"
  | "conflict"
  | "refusal"
  | "check"
  | "merged-checks"
  | "service"
  | "comment";

/** Where a message's login stands for its owner. */
type MessageSignIn = "own" | "token" | "keyless" | "signingIn" | "refused" | "unknown";

/**
 * Whether a message runs, waits or ends, by what it is and the sign-in it would run on.
 *
 * - `peer`: another Mate's ask or answer, and a message the ledger no longer holds.
 * - `conflict`: HQ's notice that the Mate's own change conflicts, kept on the author's press.
 * - `refusal`: HQ's notice that Core refused to merge the Mate's setup change at its head, for
 *   something the Mate repairs on the branch; as a conflict, it stands only while HQ's standing does.
 * - `check`: HQ's notice that the Mate's own change failed its Preview build or GitHub's checks.
 * - `service`: HQ's notice that a service its project was made with did not come up.
 * - `comment`: a person's comment on the Mate's own change, whatever its head came to since.
 *
 * - `own`: a login the owner signed in here. `token`: the project's own token for this agent.
 *   `keyless`: OpenCode, which Mate signs nobody in to. A peer waits there: the run could spend the
 *   organization's key. `signingIn`: refused while its sign-in is in progress. `refused`: not signed in, another
 *   member's, nobody's on record, or an instance the settings do not list.
 *   `unknown`: HQ's map of signers, the auth feed or the instance cannot say yet.
 */
const MESSAGES: Record<MessageClass, Record<MessageSignIn, MessageAnswer["kind"]>> = {
  peer: {
    own: "run",
    token: "run",
    keyless: "wait",
    signingIn: "wait",
    refused: "wait",
    unknown: "wait",
  },
  conflict: {
    own: "run",
    token: "run",
    keyless: "run",
    signingIn: "wait",
    refused: "wait",
    unknown: "wait",
  },
  refusal: {
    own: "run",
    token: "run",
    keyless: "run",
    signingIn: "wait",
    refused: "wait",
    unknown: "wait",
  },
  check: {
    own: "run",
    token: "run",
    keyless: "run",
    signingIn: "wait",
    refused: "end",
    unknown: "wait",
  },
  "merged-checks": {
    own: "run",
    token: "run",
    keyless: "run",
    signingIn: "wait",
    refused: "wait",
    unknown: "wait",
  },
  service: {
    own: "run",
    token: "run",
    keyless: "run",
    signingIn: "wait",
    refused: "wait",
    unknown: "wait",
  },
  comment: {
    own: "run",
    token: "run",
    keyless: "run",
    signingIn: "wait",
    refused: "wait",
    unknown: "wait",
  },
};

/** The change a conflict notice is about; none for any other message. */
export const conflictOf = (
  message: MateMessage | MateMessageItem | undefined,
): MateConflictNotice | undefined =>
  message?.kind === "notice" && "conflict" in message.about ? message.about : undefined;

/** The change a check notice (a failed preview build or GitHub check) is about; none for any other message. */
export const checkOf = (
  message: MateMessage | MateMessageItem | undefined,
): MateCheckNotice | undefined =>
  message?.kind === "notice" && "failed" in message.about ? message.about : undefined;

/** The change a refusal notice is about; none for any other message. */
export const refusalOf = (
  message: MateMessage | MateMessageItem | undefined,
): MateRefusalNotice | undefined =>
  message?.kind === "notice" && "refused" in message.about ? message.about : undefined;

export function messageClass(message: MateMessage | undefined): MessageClass {
  if (message?.kind !== "notice") return "peer";
  if (conflictOf(message) !== undefined) return "conflict";
  if (refusalOf(message) !== undefined) return "refusal";
  if ("service" in message.about) return "service";
  if ("commentId" in message.about) return "comment";
  return "mergedChecks" in message.about ? "merged-checks" : "check";
}

/**
 * A message's answer where its conversation has no agent, from each of its owner's logins: it runs
 * where one does and ends only where every one ends it. No login read yet says nothing.
 */
export function bestAnswer(answers: ReadonlyArray<MessageAnswer>): MessageAnswer {
  return (
    answers.find((answer) => answer.kind === "run") ??
    answers.find((answer) => answer.kind === "wait") ??
    answers[0] ?? { kind: "wait", until: "sign-in", reason: "No login was read yet." }
  );
}

/**
 * What a message whose run its provider's usage limit ended comes to: a check notice on a login
 * admission can speak for is handed to its person at once, and any other message waits for the
 * wake that resumes its run.
 */
export function limitedAnswer(
  message: MateMessage | undefined,
  answer: MessageAnswer | undefined,
  resumes: boolean,
): "usage-limit" | "wait" | "failed" {
  if (messageClass(message) === "check" && answer !== undefined && answer.kind !== "wait")
    return "usage-limit";
  return resumes ? "wait" : "failed";
}

/**
 * A run for somebody away refused because HQ could not say their standing now: the engine asks
 * again, patiently, before the run fails with these words (`RunRefused.undetermined`).
 */
const ACCESS_UNCONFIRMED = "Couldn't check access to this project. Try again in a moment.";

/**
 * The reason another Mate's message waits on an agent that is neither signed in by its owner nor
 * authorized by the project's token.
 */
const MATE_MESSAGE_NEEDS_LOGIN =
  "Another Mate's message runs only on an agent its owner signed in here, or on the project's token.";

/** The sentence a refused turn reports. */
export function turnRefusalMessage(agentId: ZeropsAgentId, refusal: TurnRefusal): string {
  switch (refusal.kind) {
    case "not-signed-in":
      return zeropsAgentUnavailableReason(agentId, refusal.auth);
    case "someone-else":
      return "This agent was signed in by another project member — only they can run it.";
  }
}

/** The sentence a refused turn on a login beyond the defaults reports. */
export function loginRefusalMessage(
  login: Pick<MateLogin, "agent" | "kind" | "label">,
  refusal: TurnRefusal,
): string {
  const title = zeropsLoginTitle(login);
  switch (refusal.kind) {
    case "not-signed-in":
      return zeropsLoginUnavailableReason({ ...login, default: false }, refusal.auth);
    case "someone-else":
      return `${title} was signed in by another project member — only they can run it.`;
  }
}

/** The login a refusal is about and why, as clients and the engine's run ends carry it. */
export const admissionRefusalOf = (
  loginId: string,
  refusal: TurnRefusal,
): AgentAdmissionRefusal => {
  switch (refusal.kind) {
    case "someone-else":
      return { loginId, reason: "not-permitted" };
    case "not-signed-in":
      return {
        loginId,
        reason:
          refusal.auth === "needs-reauth" || refusal.auth === "reconnect"
            ? "expired-login"
            : "missing-sign-in",
      };
  }
};

/** A project token belongs to the project. Admission on it establishes no personal signer. */
function signedByPrincipal(target: AdmissionTarget): boolean {
  return (
    (target.kind === "login" && target.refusal === undefined) ||
    (target.kind === "agent" && target.refusal === undefined && !target.token)
  );
}

/**
 * The gate is read first because a crew turn or a Mate's message asks HQ about its person only on a
 * login they signed. A login nobody signed asks nobody. HQ ends a person's own session when their
 * standing changes. A stand-up is the person's own act of adding the Mate, so it needs no second check.
 */
export function asksStanding(
  principal: TurnPrincipal,
  target: AdmissionTarget,
): principal is Extract<TurnPrincipal, { readonly kind: "crew" | "mate" }> {
  return (principal.kind === "crew" || principal.kind === "mate") && signedByPrincipal(target);
}

/** What admits any turn on its login: its starter's standing, the organization's key, its sign-in. */
function turnVerdict({
  briefLogin,
  principal,
  target,
  standing,
  organizationKeyOnly,
}: AdmissionFacts): AdmissionVerdict {
  // Only `may` lets a run spend the sign-in of a person who is away. Silence leaves standing undetermined.
  if (briefLogin !== undefined) {
    const login =
      target.kind === "agent"
        ? target.agentId
        : target.kind === "login"
          ? target.login.id
          : undefined;
    if (login !== briefLogin || !signedByPrincipal(target))
      return {
        _tag: "Refuse",
        kind: "not-signed-in",
        message: "Sign in again with the login that received this task.",
      };
    if (standing === "unasked") return { _tag: "Undetermined", message: ACCESS_UNCONFIRMED };
  }
  if (briefLogin !== undefined || asksStanding(principal, target)) {
    switch (standing) {
      case undefined:
        return { _tag: "Undetermined", message: ACCESS_UNCONFIRMED };
      case "no_access":
      case "left":
        return {
          _tag: "Refuse",
          kind: "access-lost",
          message: "Whoever started this work no longer has access to this project.",
        };
      case "may":
      case "unasked":
        break;
    }
  }

  // An automated Mate or a task runs only on the organization's key. Both the default
  // Claude Code or Codex sign-in and a subscription login fall under that restriction.
  if (
    organizationKeyOnly &&
    (target.kind === "agent" ||
      target.kind === "unlisted-agent" ||
      (target.kind === "login" && target.login.kind === "subscription"))
  ) {
    return { _tag: "Refuse", kind: "organization-key", message: AUTOMATED_MATE_SIGNS_NOBODY_IN };
  }

  if ((target.kind === "login" || target.kind === "agent") && target.refusal !== undefined) {
    const { refusal } = target;
    const agentAdmission = admissionRefusalOf(
      target.kind === "login" ? target.login.id : target.agentId,
      refusal,
    );
    return {
      _tag: "Refuse",
      kind: refusal.kind,
      message:
        target.kind === "login"
          ? loginRefusalMessage(target.login, refusal)
          : turnRefusalMessage(target.agentId, refusal),
      agentAdmission,
    };
  }
  return { _tag: "Admit" };
}

/**
 * Whether a login's sign-in is in progress for `person`: their own attempt here (`startedBy` is
 * absent on one by nobody named), its registration, or its check, which a restart asks again. A
 * registration that failed says so once: nothing more of it is to come.
 */
export function signInInProgress(
  row: Pick<ZeropsLogin, "state" | "verification" | "registration"> | undefined,
  attempt: Pick<ZeropsAgentLoginState, "phase" | "startedBy"> | undefined,
  person: ZeropsUserId | undefined,
): boolean {
  if (row?.state === "registering" && row.registration?.status !== "failed") return true;
  if (row?.verification?.status === "checking") return true;
  return (
    attempt !== undefined &&
    (attempt.startedBy === undefined || attempt.startedBy === person) &&
    !["succeeded", "failed", "cancelled"].includes(attempt.phase)
  );
}

function messageSignIn(
  { target, organizationKeyOnly }: AdmissionFacts,
  turn: AdmissionVerdict,
): MessageSignIn {
  if (turn._tag === "Undetermined") return "unknown";
  if (turn._tag === "Refuse")
    return (target.kind === "login" || target.kind === "agent") && target.signingIn
      ? "signingIn"
      : "refused";
  if (signedByPrincipal(target)) return "own";
  if (!organizationKeyOnly) {
    if (target.kind === "agent" && target.token) return "token";
    if (target.kind === "none" && target.driver === "opencode") return "keyless";
  }
  const absent = target.kind === "none" && target.driver === undefined && target.listed !== true;
  return absent ? "refused" : "unknown";
}

/**
 * Whether the turn may run. A message's (principal `mate`) is admitted where {@link MESSAGES} runs
 * it; where it does not, the verdict carries the message's own answer, `wait` or `end`.
 */
export function admissionVerdict(facts: AdmissionFacts): AdmissionVerdict {
  const turn = turnVerdict(facts);
  if (facts.principal.kind !== "mate") return turn;
  const kind = MESSAGES[messageClass(facts.mateMessage)][messageSignIn(facts, turn)];
  if (kind === "run") return turn;
  const onStanding =
    turn._tag === "Undetermined" || (turn._tag === "Refuse" && turn.kind === "access-lost");
  const refused =
    turn._tag === "Admit"
      ? ({
          _tag: "Refuse",
          kind: "owner-sign-in",
          message: MATE_MESSAGE_NEEDS_LOGIN,
          forNow: true,
        } as const)
      : turn._tag === "Refuse" && onStanding
        ? ({ ...turn, forNow: true } as const)
        : turn;
  return {
    ...refused,
    answer:
      kind === "end"
        ? { kind, reason: "no-agent" }
        : {
            kind,
            until: onStanding
              ? "standing"
              : facts.target.kind === "none" && facts.target.driver === undefined
                ? "provider"
                : "sign-in",
            reason: refused.message,
          },
  };
}
