import type {
  AgentAdmissionRefusal,
  ProviderInstanceId,
  RunEnd,
  ServerProvider,
  ZeropsAgentAuthSnapshot,
  ZeropsAgentId,
  ZeropsLoginState,
  ZeropsUserId,
} from "@t3tools/contracts";
import {
  agentIdForDriverKind,
  agentIdForProviderInstance,
  isZeropsAgentId,
} from "@t3tools/contracts";
import type { Known } from "../../zerops/knowledge/index.ts";
import { resolveSpentLogin } from "../../zerops/logins.ts";
import { signedOutAgent, ZEROPS_AGENT_NAMES } from "../../zerops/agentSignIn.ts";
import { MATE_READ_ACCESS_LINE } from "../../zerops/mateAccess.ts";
import {
  agentOwnershipComposerNotice,
  resolveAgentOwnership,
} from "../../zerops/agentOwnership.ts";
import {
  classifyZeropsAgentAuth,
  mateLoginState,
  zeropsLoginTitle,
} from "@t3tools/shared/zeropsAgentAuth";

import { mateSignInNeeded, type MateSignInStanding } from "../../zerops/mateSignIn.ts";
import { needsSignIn, SIGN_IN_WORDS } from "../../zerops/signInWords.ts";
import {
  zeropsAgentAvailabilityIsRunnable,
  zeropsAgentAuthReads,
  zeropsLoginAuthReads,
  resolveZeropsAgentAvailability,
  type ZeropsAgentAvailability,
  type ZeropsAgentAuthRead,
} from "../../zerops/agentAvailability.ts";
import {
  agentSignInStanding,
  loginFor,
  mateAgentAuthSnapshot,
  refusedLoginName,
  type AgentSignInStanding,
  zeropsAgentUnavailableReason,
  zeropsLoginUnavailableReason,
} from "../../zerops/agentLogin.ts";
import type { AgentAdmissionAttention } from "../../zerops/agentAdmissionAttention.ts";

/**
 * Whether the viewer only reads along: a colleague's Mate as HQ records it, a Mate HQ says they
 * do not operate (`mateReach`), or one HQ let them in to watch. Admission's read-only, without its
 * auth read.
 */
function readsAlong(input: {
  readonly operate?: boolean | undefined;
  readonly owner?: { readonly mine: boolean } | null | undefined;
  readonly conversation?: ConversationOffers | undefined;
}): boolean {
  return (
    input.owner?.mine === false ||
    input.operate === false ||
    (input.conversation?.read === true && !input.conversation.write)
  );
}

/** What HQ's entry offers the viewer in a Mate's conversation (`mateConversationOffers`). */
interface ConversationOffers {
  readonly read: boolean;
  readonly write: boolean;
}

/**
 * Auth establishes admission, and so does whose sign-in the agent spends: an agent another project
 * member signed in is read along, as the server refuses its turn (D6, `loginTurnRefusal`).
 */
export function agentAdmission(input: {
  readonly environmentId: string;
  readonly instanceId: string | undefined;
  readonly viewerSubject: ZeropsUserId | undefined;
  readonly read: Known<ZeropsAgentAuthSnapshot> | undefined;
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly mateName: string;
  /** Whether the viewer operates the Mate (`mateReach`, HQ's entry and role); absent outside Zerops projects. */
  readonly operate?: boolean | undefined;
  readonly refusalSource?: AgentAdmissionRefusal | undefined;
  readonly empty?: boolean;
  readonly mateSignIn?: MateSignInStanding;
  readonly standUpHolds?: boolean;
  /**
   * Whose Mate it is as HQ records it (its owner against the viewer), never as a signer says: a
   * colleague's Mate is read along, its composer and its sign-in its owner's (the owner,
   * 2026-10-12: "this mate is not mine and I can still see the composer"). Absent while HQ names
   * nobody (`null`); unresolved while HQ has not said (`undefined`).
   */
  readonly owner?: { readonly mine: boolean } | null | undefined;
  /**
   * What the entry HQ let the viewer in with offers in the conversation: the ticket's the
   * connection came in on, in hand before any of its messages, else HQ's navigation's. HQ decides
   * it by the Mate's recorded owner (the opener rule), so it says whether a colleague owns the Mate
   * while HQ's navigation has not named the owner yet; nothing read where nobody let them in.
   */
  readonly conversation?: ConversationOffers | undefined;
  /**
   * An automated Mate: its agents run on the organization's key, never a person's sign-in — it
   * raises no sign-in and holds its composer for none; with no agent it can run, its composer
   * says it waits for the organization's API key (`automatedAgentUsable`).
   */
  readonly automated?: boolean | undefined;
  /** Current signers reported in the Mate's overview, by login key. */
  readonly hqSigners?: Readonly<Record<string, ZeropsUserId>> | undefined;
}) {
  if (input.automated === true) return automatedAdmission(input);
  const snapshot = input.read?.state === "known" ? input.read.value : null;
  const provider = input.providers.find((p) => p.instanceId === input.instanceId) ?? null;
  const spent = resolveSpentLogin(input.instanceId, snapshot, input.providers);
  const login = snapshot?.logins?.find((row) => !row.default && row.id === spent?.key);
  // Who writes here: HQ's navigation names the owner; before it, the ticket the connection came
  // in on says it, so the composer comes with the conversation rather than with HQ's answer. An
  // empty conversation still waits for that answer: its sign-in standing is HQ's.
  const cold =
    (input.owner === undefined && (input.conversation?.read !== true || input.empty === true)) ||
    input.read?.state === "unread" ||
    input.read?.state === "reading";
  // The Mate's agents are read a beat after its messages. HQ already says the viewer writes here —
  // the Mate is theirs, or their ticket offers it — and names nobody else who signed its agent in,
  // so the composer stands with the conversation; a send still waits for the agents (`sendWaits`).
  const writesHere =
    input.empty !== true &&
    (input.owner?.mine === true ||
      (input.conversation?.read === true && input.conversation.write)) &&
    Object.values(input.hqSigners ?? {}).every((subject) => subject === input.viewerSubject) &&
    !(input.mateSignIn !== undefined && mateSignInNeeded(input.mateSignIn));
  const signer =
    spent?.agent.authorizedBy?.subject || (spent ? input.hqSigners?.[spent.key] : undefined);
  const providerAuth = spent === undefined ? null : classifyZeropsAgentAuth(spent.agent).kind;
  const auth =
    providerAuth === null
      ? null
      : mateLoginState(providerAuth, spent?.agent.flagToken === true, signer);
  const ownership =
    spent === undefined ||
    cold ||
    spent.agent.flagToken ||
    input.viewerSubject === undefined ||
    (auth !== "authorized" && auth !== "registering")
      ? "none"
      : resolveAgentOwnership({
          credPresent: spent.agent.credPresent,
          authorizedBy: signer ? { subject: signer } : undefined,
          viewerSubject: input.viewerSubject,
        });
  const signerRefuses = ownership === "someone-else";
  const readOnly = readsAlong(input) || signerRefuses;
  const pending = spent?.agent.login;
  const inProgress =
    pending !== undefined &&
    pending.phase !== "succeeded" &&
    pending.phase !== "failed" &&
    pending.phase !== "cancelled";
  const cause = cold
    ? null
    : auth !== null && loginSignInCause(auth) === null
      ? null
      : inProgress
        ? "sign-in-in-progress"
        : auth !== null
          ? loginSignInCause(auth)
          : spent === undefined &&
              provider !== null &&
              (providerNeedsSignIn(provider) ||
                configAuthKind(provider, snapshot, input.providers) === "not-authorized" ||
                configAuthKind(provider, snapshot, input.providers) === "needs-reauth")
            ? "missing-sign-in"
            : null;
  const anotherStarted =
    inProgress && pending.startedBy !== undefined && pending.startedBy !== input.viewerSubject;
  const action =
    login?.kind === "apiKey"
      ? "manage-api-key"
      : anotherStarted
        ? "settings"
        : inProgress
          ? "continue-sign-in"
          : spent === undefined || auth !== providerAuth
            ? "sign-in"
            : endedSignIn(agentSignInStanding(spent.agent).action);
  const attention =
    readOnly || cause === null || input.instanceId === undefined
      ? null
      : admissionAttention({
          environmentId: input.environmentId,
          instanceId: input.instanceId,
          loginKey: spent?.key ?? agentIdForProviderInstance(input.instanceId) ?? input.instanceId,
          agentId: spent?.agent.agentId ?? agentIdForDriverKind(provider?.driver),
          cause,
          firstSignIn: firstSignIn(input),
          mateName: input.mateName,
          agentName:
            login === undefined
              ? (provider?.displayName ?? "coding agent")
              : zeropsLoginTitle(login),
          action,
        });
  const signInHolds =
    input.empty === true && input.mateSignIn !== undefined && mateSignInNeeded(input.mateSignIn);
  const holdsComposer = input.standUpHolds === true || signInHolds;
  const refusal =
    input.operate === false
      ? MATE_READ_ACCESS_LINE
      : signerRefuses
        ? (agentOwnershipComposerNotice(ownership) ?? null)
        : (attention?.text ?? null);
  const held =
    readOnly || cold
      ? null
      : input.standUpHolds === true
        ? standUpHoldReason(input.mateName)
        : signInHolds
          ? `${needsSignIn(input.mateName)}.`
          : null;
  return {
    attention,
    providerStatus: admissionProviderStatus(provider, snapshot, input.providers),
    explainsRefusal: admissionExplainsRefusal(attention, input.refusalSource),
    footer: readOnly
      ? ("read-only" as const)
      : cold && !writesHere
        ? ("held" as const)
        : ("composer" as const),
    canSend: !readOnly && !cold && !holdsComposer && attention === null,
    // A send that cannot go says why, Send and Enter alike: the composer refuses on it.
    sendBlockReason: refusal ?? held,
    // Held a moment — its agents' sign-in still read, or its person's stand-up on its way — a send
    // goes by itself once that is over: a request waits for it (`composerAdmits`).
    sendWaits: refusal === null && !readOnly && (cold || input.standUpHolds === true),
    // HQ's recorded owner or the ticket's entry, the project's operate permission, and the agent's
    // signer each make it read along.
    readOnly,
    holdsComposer,
  };
}

/**
 * What the conversation's selected login asks of its person.
 */
function loginSignInCause(
  state: ZeropsLoginState,
): Exclude<AgentAdmissionAttention["cause"], "sign-in-in-progress"> | null {
  return state === "authorized" || state === "registering"
    ? null
    : state === "needs-reauth" || state === "reconnect"
      ? "expired-login"
      : "missing-sign-in";
}

/** Why a composer its person's stand-up holds takes no message yet. */
const standUpHoldReason = (mateName: string) =>
  `${mateName} is standing up development. You can write once it has started.`;

/** An agent an automated Mate can run: one no person signs in to, on and ready. */
function automatedAgentUsable(providers: ReadonlyArray<ServerProvider>): boolean {
  return providers.some(
    (provider) =>
      agentIdForDriverKind(provider.driver) === undefined &&
      provider.enabled &&
      provider.installed &&
      (provider.status === "ready" || provider.status === "warning"),
  );
}

/** `agentAdmission` for an automated Mate: nobody signs it in; the organization's key runs it. */
function automatedAdmission(input: Parameters<typeof agentAdmission>[0]) {
  const readOnly = readsAlong(input);
  const cold = input.owner === undefined;
  const usable = automatedAgentUsable(input.providers);
  const holdsComposer = input.standUpHolds === true;
  // A subscription agent's status (its sign-in) is nothing of this Mate's: none is said.
  const found = input.providers.find((p) => p.instanceId === input.instanceId) ?? null;
  const provider = agentIdForDriverKind(found?.driver) === undefined ? found : null;
  const snapshot = input.read?.state === "known" ? input.read.value : null;
  const refusal =
    input.operate === false
      ? MATE_READ_ACCESS_LINE
      : usable
        ? null
        : `${input.mateName} waits for your organization's API key.`;
  return {
    attention: null,
    providerStatus: admissionProviderStatus(provider, snapshot, input.providers),
    explainsRefusal: false,
    footer: readOnly ? ("read-only" as const) : cold ? ("held" as const) : ("composer" as const),
    canSend: !readOnly && !cold && !holdsComposer && usable,
    sendBlockReason:
      refusal ?? (holdsComposer && !readOnly && !cold ? standUpHoldReason(input.mateName) : null),
    sendWaits: refusal === null && !readOnly && (cold || holdsComposer),
    readOnly,
    holdsComposer,
  };
}

export type AgentRefusalSource = AgentAdmissionRefusal;

/** The latest engine run's refusal, by its login: it joins the selected login as a command's did. */
export function engineRunRefusal(
  runs: ReadonlyArray<{ readonly ordinal: number; readonly end: RunEnd | null }> | undefined,
): AgentAdmissionRefusal | undefined {
  const latest = runs?.reduce<(typeof runs)[number] | undefined>(
    (a, b) => (a === undefined || b.ordinal > a.ordinal ? b : a),
    undefined,
  );
  const admission = latest?.end?.kind === "failed" ? latest.end.admission : undefined;
  return admission === undefined || admission.reason === "unknown"
    ? undefined
    : { loginId: admission.loginId, reason: admission.reason };
}

/** A typed refusal joins the selected login by ID, regardless of labels or words. */
function admissionExplainsRefusal(
  attention: AgentAdmissionAttention | null,
  source: AgentAdmissionRefusal | undefined,
): boolean {
  return (
    attention !== null &&
    source !== undefined &&
    source.reason !== "not-permitted" &&
    source.reason !== "unrecorded" &&
    source.loginId === attention.loginKey
  );
}

function admissionAttention(input: {
  readonly environmentId: string;
  readonly instanceId: string;
  readonly loginKey: string;
  readonly agentId: ZeropsAgentId | undefined;
  readonly cause: AgentAdmissionAttention["cause"];
  /** Its Mate has never been signed in (`firstSignIn`): the only case told as a new Mate's. */
  readonly firstSignIn: boolean;
  readonly mateName: string;
  readonly agentName: string;
  readonly action: AgentAdmissionAttention["action"];
}): AgentAdmissionAttention {
  const { cause, action, firstSignIn: first } = input;
  const agentName = isZeropsAgentId(input.loginKey)
    ? ZEROPS_AGENT_NAMES[input.loginKey]
    : input.agentName;
  const text =
    action === "manage-api-key"
      ? `${input.mateName}'s ${agentName} is unavailable. Update its key in Settings to continue.`
      : action === "settings"
        ? `Another project member started ${input.mateName}'s ${agentName} sign-in. Open Settings to manage this login.`
        : cause === "sign-in-in-progress"
          ? `${input.mateName}'s ${agentName} sign-in is not finished. Continue authorization to use it.`
          : first && cause !== "expired-login"
            ? "Your new Mate needs an AI subscription to get started."
            : `${needsSignIn(input.mateName, agentName)}.`;
  const { firstSignIn: _first, ...attention } = input;
  return {
    ...attention,
    key: JSON.stringify([input.environmentId, input.loginKey, cause]),
    severity: "attention",
    dismissible: false,
    text,
    summary:
      action === "manage-api-key"
        ? "API key required"
        : cause === "sign-in-in-progress"
          ? "Finish sign-in"
          : SIGN_IN_WORDS.press,
    actionLabel:
      action === "manage-api-key"
        ? "Manage API key"
        : action === "settings"
          ? "Settings"
          : action === "continue-sign-in"
            ? "Continue authorization"
            : action === "check-again"
              ? "Check again"
              : action === "register-again"
                ? "Register again"
                : cause === "missing-sign-in" && first
                  ? "Connect AI subscription"
                  : SIGN_IN_WORDS.press,
  };
}

/**
 * Whether the Mate has never had its agent signed in, as its sign-in standing says
 * (`mateSignInStanding`'s `need`, or signed in once); unsaid, a conversation with nothing in it yet. A Mate with work
 * behind it that lost its sign-in is signed out, never new.
 */
function firstSignIn(input: Parameters<typeof agentAdmission>[0]): boolean {
  const standing = input.mateSignIn;
  if (standing !== undefined && mateSignInNeeded(standing))
    return standing.need === "first-sign-in";
  return standing?.kind !== "signed-in" && input.empty === true;
}

/** A credential's own action as the admission offers it: a check or registration that ended, else a sign-in. */
function endedSignIn(action: AgentSignInStanding["action"]): AgentAdmissionAttention["action"] {
  return action === "check-again" || action === "register-again" ? action : "sign-in";
}

/** Normalize only admission evidence. Independent install, runtime and compatibility failures stay visible. */
function admissionProviderStatus<
  T extends {
    readonly instanceId: string;
    readonly status: string;
    readonly message?: string | undefined;
    readonly driver?: string;
    readonly installed?: boolean;
    readonly auth?: { readonly status: string };
    readonly compatibilityAdvisory?: { readonly status: string } | undefined;
  },
>(
  provider: T | null,
  snapshot: ZeropsAgentAuthSnapshot | null,
  providers: ReadonlyArray<{ readonly instanceId: string; readonly driver: string }>,
) {
  if (
    provider === null ||
    provider.installed === false ||
    (provider.status !== "warning" && provider.status !== "error")
  )
    return provider;
  const managedWords = configAuthKind(provider, snapshot, providers) !== null;
  const cliWords =
    providerNeedsSignIn(provider) &&
    (!provider.message ||
      signedOutAgent(provider.message, provider.driver) !== null ||
      /^(?:Not signed in|Not authenticated|Authentication required|Sign in with Google to use Antigravity)/u.test(
        provider.message,
      ));
  if (!managedWords && !cliWords) return provider;
  // Admission owns the auth part even when config also carries a version advisory.
  // Keep that independent evidence without presenting the obsolete auth error again.
  return provider.compatibilityAdvisory?.status === "broken" ||
    provider.compatibilityAdvisory?.status === "unsupported"
    ? { ...provider, status: "ready" as const, message: undefined }
    : null;
}

function configAuthKind(
  provider: {
    readonly instanceId: string;
    readonly message?: string | undefined;
    readonly driver?: string;
  },
  snapshot: ZeropsAgentAuthSnapshot | null,
  providers: ReadonlyArray<{ readonly instanceId: string; readonly driver: string }>,
) {
  const spent = resolveSpentLogin(provider.instanceId, snapshot, providers);
  const agentId =
    spent?.agent.agentId ??
    agentIdForDriverKind(
      provider.driver ?? providers.find((row) => row.instanceId === provider.instanceId)?.driver,
    );
  if (agentId === undefined) return null;
  const login = snapshot?.logins?.find((row) => !row.default && row.id === spent?.key);
  return (
    (["registering", "reconnect", "needs-reauth", "not-authorized"] as const).find(
      (kind) =>
        provider.message ===
        (login === undefined
          ? zeropsAgentUnavailableReason(agentId, kind)
          : zeropsLoginUnavailableReason(login, kind)),
    ) ?? null
  );
}

function providerNeedsSignIn(provider: {
  readonly installed?: boolean;
  readonly auth?: { readonly status: string };
}): boolean {
  return provider.installed === true && provider.auth?.status === "unauthenticated";
}

/**
 * A turn its agent refused for want of a sign-in, in a few words: "Claude was signed out"; `null` for
 * any other error. It says what was so then: the agent may be signed in again by now, which its
 * sign-in standing says, never this.
 */
export function admissionRefusalWords(
  error: string,
  driver?: string | null | undefined,
): string | null {
  const agent = signedOutAgent(error, driver) ?? refusedLoginName(error);
  return agent === null ? null : `${agent} was signed out`;
}

/** Web selection follows scoped auth; command permission remains the server's decision. */
export function resolveZeropsProviderAvailability(input: {
  readonly entries: ReadonlyArray<{
    readonly instanceId: ProviderInstanceId;
    readonly driverKind: string;
  }>;
  readonly agentAuth: Known<ZeropsAgentAuthSnapshot> | undefined;
  readonly viewerSubject: ZeropsUserId | undefined;
}): ReadonlyMap<ProviderInstanceId, ZeropsAgentAvailability> | undefined {
  if (input.agentAuth === undefined) return undefined;
  // Native availability retains its existing ownership path; web consumes auth facts only.
  const factsOf = (agent: ZeropsAgentAuthSnapshot["agents"][number]) => ({
    agentId: agent.agentId,
    credPresent: agent.credPresent,
    flagToken: agent.flagToken,
    providerAuth: agent.providerAuth,
    verification: agent.verification,
    registration: agent.registration,
    state: agent.state,
    loginPhase: loginFor(agent.login, input.viewerSubject)?.phase,
  });
  const authRead =
    input.agentAuth.state === "known"
      ? { ...input.agentAuth, value: mateAgentAuthSnapshot(input.agentAuth.value) }
      : input.agentAuth;
  const reads = zeropsAgentAuthReads(authRead, factsOf);
  if (reads === undefined) return undefined;
  // A login beyond the defaults answers for itself, as the server's admission
  // resolves it; until the feed is known, its driver's agent says `unknown`
  // for it like for every other instance.
  const loginReads = zeropsLoginAuthReads(authRead, factsOf);
  const map = new Map<ProviderInstanceId, ZeropsAgentAvailability>();
  const authentication = (agent: ZeropsAgentAuthRead): ZeropsAgentAvailability => {
    if (agent.state !== "known") return { kind: "unknown", read: agent };
    const auth = classifyZeropsAgentAuth(agent.value).kind;
    if (auth === "authorized") return { kind: "ready" };
    if (auth === "registering") return { kind: "registering" };
    return resolveZeropsAgentAvailability({ agent, viewerSubject: input.viewerSubject });
  };
  for (const entry of input.entries) {
    const login = loginReads(entry.instanceId);
    if (login !== undefined) {
      map.set(entry.instanceId, authentication(login));
      continue;
    }
    const agentId = agentIdForDriverKind(entry.driverKind);
    if (agentId === undefined) continue;
    const agent = reads(agentId);
    if (agent === undefined) continue;
    map.set(entry.instanceId, authentication(agent));
  }
  return map;
}

/** Unknown auth holds the initial composer without changing the selected login. */
export function isZeropsInstanceRunnable(
  availabilityByInstanceId: ReadonlyMap<ProviderInstanceId, ZeropsAgentAvailability> | undefined,
  instanceId: ProviderInstanceId,
): boolean {
  const availability = availabilityByInstanceId?.get(instanceId);
  return (
    availability === undefined ||
    availability.kind === "unknown" ||
    zeropsAgentAvailabilityIsRunnable(availability)
  );
}
