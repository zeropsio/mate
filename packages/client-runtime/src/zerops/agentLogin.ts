import type {
  ZeropsAgentAuth,
  ZeropsAgentAuthSnapshot,
  ZeropsAgentId,
  ZeropsAgentLoginPhase,
  ZeropsAgentLoginState,
  ZeropsLogin,
  ZeropsLoginState,
  ZeropsUserId,
} from "@t3tools/contracts";
import {
  classifyZeropsAgentAuth,
  mateLoginState,
  zeropsLoginTitle,
  type ZeropsAgentAuthFields,
} from "@t3tools/shared/zeropsAgentAuth";

import { AGENT_SIGN_IN_LABELS, ZEROPS_AGENT_NAMES } from "./agentSignIn.ts";
import { SIGN_IN_WORDS } from "./signInWords.ts";
import {
  knownPresentation,
  type Known,
  type KnownMessage,
  type KnownSurface,
} from "./knowledge/index.ts";

type AgentAuthFields = ZeropsAgentAuthFields &
  Pick<ZeropsAgentAuth, "verification" | "registration" | "flagToken"> & {
    /** Whose sign-in the Mate recorded; absent is a personal credential nobody may run. */
    readonly authorizedBy?: { readonly subject: string } | undefined;
  };
type LoginIdentity = Pick<ZeropsLogin, "agent" | "kind" | "label" | "default">;
type LoginStandingFields = LoginIdentity & Pick<ZeropsLogin, "state" | "verification">;
type SignInSubject =
  | (AgentAuthFields & Pick<ZeropsAgentAuth, "agentId">)
  | { readonly agentId: ZeropsAgentId; readonly auth: ZeropsLoginState }
  | LoginStandingFields;

type AuthAction =
  | "sign-in"
  /** A sign-in the project had no longer works here: it is signed in again. */
  | "sign-in-again"
  /** A personal credential the Mate holds no signer for: somebody signs it in through Mate. */
  | "record-sign-in"
  | "registering"
  | "check-again"
  | "register-again"
  | "none";
type RunningLoginPhase = Exclude<ZeropsAgentLoginPhase, "cancelled" | "failed" | "succeeded">;
type SignInPhase = RunningLoginPhase | "failed" | "none" | "confirming";

interface SignInPresentation<Action = AuthAction> {
  readonly label: string;
  readonly tone: "attention" | "busy" | "failed" | "off" | "ok";
  readonly action: Action;
  readonly actionLabel?: string;
  /** The status badge when it precedes a longer status line. */
  readonly badge?: string;
}

export interface AgentSignInStanding extends SignInPresentation<
  AuthAction | "continue" | "review"
> {
  readonly phase: SignInPhase;
  /** The refusal for the credential's current state, independent of any attempt to change it. */
  readonly reason: string | undefined;
}

type UnavailableAuth = Exclude<ZeropsLoginState, "authorized">;
type RefusalWords = (name: string, extra?: LoginIdentity) => string;

/**
 * Each state's label (the one vocabulary, `SIGN_IN_WORDS`) and its `reason`: the refusal a Mate's
 * server sends as its provider's message, which admission matches word for word against these
 * (`configAuthKind`), so a reason changes only together with every Mate that sends it.
 */
const UNAVAILABLE_STANDING: Readonly<
  Record<UnavailableAuth, SignInPresentation & { readonly reason: RefusalWords }>
> = {
  "not-authorized": {
    label: SIGN_IN_WORDS.needs,
    badge: "Action required",
    tone: "attention",
    action: "sign-in",
    reason: (name, extra) =>
      extra?.kind === "apiKey"
        ? `${name} has no key stored on this project. Add it again.`
        : `${name} is not signed in on this project. Sign it in to use it.`,
  },
  reconnect: {
    label: SIGN_IN_WORDS.needs,
    badge: "Action required",
    tone: "attention",
    action: "sign-in",
    reason: (name, extra) =>
      extra === undefined
        ? `${name} is signed in on this project, but this container has no login for it (it was rebuilt). Sign in again.`
        : `${name}'s login on this project no longer works. Sign in again.`,
  },
  "needs-reauth": {
    label: SIGN_IN_WORDS.needs,
    badge: "Action required",
    tone: "attention",
    action: "sign-in",
    reason: (name) => `${name}'s login on this project no longer works. Sign in again.`,
  },
  registering: {
    label: "Signed in — registering with Zerops…",
    badge: "Registering",
    tone: "busy",
    action: "registering",
    actionLabel: "Registering…",
    reason: (name, extra) =>
      `${name} is signed in and being ${extra === undefined ? "registered with Zerops" : "checked"}. It will be ready in a moment.`,
  },
};

const AUTH_STANDING: Readonly<Record<ZeropsLoginState, SignInPresentation>> = {
  ...UNAVAILABLE_STANDING,
  authorized: { label: "Authorized", tone: "ok", action: "none" },
};

export function zeropsAgentUnavailableReason(
  agentId: ZeropsAgentId,
  state: UnavailableAuth,
): string {
  return UNAVAILABLE_STANDING[state].reason(ZEROPS_AGENT_NAMES[agentId]);
}

export function zeropsLoginUnavailableReason(login: LoginIdentity, state: UnavailableAuth): string {
  return login.default
    ? zeropsAgentUnavailableReason(login.agent, state)
    : UNAVAILABLE_STANDING[state].reason(zeropsLoginTitle(login), login);
}

/** What a refusal says after the login's name, for one that has to be signed in. */
const SIGNED_OUT_REASONS = (["not-authorized", "reconnect", "needs-reauth"] as const).map((state) =>
  UNAVAILABLE_STANDING[state].reason(""),
);

/**
 * The login a Mate's server refused a turn for, as signed out then, by the name its refusal opens
 * with; `null` for any other words, a missing API key's included.
 */
export function refusedLoginName(error: string): string | null {
  const said = error.trim();
  const reason = SIGNED_OUT_REASONS.find((words) => said.endsWith(words));
  return reason === undefined || said.length === reason.length
    ? null
    : said.slice(0, said.length - reason.length);
}

const CHECK_AGAIN = {
  label: "Couldn't verify",
  tone: "failed",
  action: "check-again",
  actionLabel: "Check again",
} as const;
const REGISTER_AGAIN = {
  label: "Signed in — registration failed",
  tone: "failed",
  action: "register-again",
  actionLabel: "Register again",
} as const;

/** An agent's own row: what the card lists for it. */
function agentAuthPresentation(
  agent: AgentAuthFields,
  state: ZeropsLoginState,
): SignInPresentation {
  if (agent.verification?.status === "checking")
    return {
      label: "Checking…",
      badge: "Checking",
      tone: "busy",
      action: "registering",
      ...(agent.registration?.status === "accepted" ? {} : { actionLabel: "Checking…" }),
    };
  if (agent.verification?.status === "unknown" && agent.verification.checkedAt !== undefined)
    return CHECK_AGAIN;
  if (agent.registration?.status === "failed") return REGISTER_AGAIN;
  if (state === "registering" && agent.registration?.status === "accepted")
    return { label: "Registration accepted", tone: "off", action: "registering" };
  if (state === "reconnect" || state === "needs-reauth")
    return { ...AUTH_STANDING[state], action: "sign-in-again" };
  if (state === "authorized" && agent.flagToken)
    return { ...AUTH_STANDING.authorized, label: "The project's API key" };
  if (state === "authorized" && agent.credPresent && !agent.authorizedBy?.subject)
    return {
      label: "This sign-in was not recorded, so nobody can run it",
      tone: "failed",
      action: "record-sign-in",
    };
  return AUTH_STANDING[state];
}

function extraLoginPresentation(login: LoginStandingFields): SignInPresentation {
  if (login.verification?.status === "checking")
    return { label: "Checking", tone: "busy", action: "none" };
  if (login.verification?.status === "unknown" && login.verification.checkedAt !== undefined)
    return CHECK_AGAIN;
  if (login.state === "registering") return { label: "Checking", tone: "busy", action: "none" };
  if (login.state === "authorized")
    return { ...AUTH_STANDING.authorized, label: login.kind === "apiKey" ? "Added" : "Authorized" };
  const { label, tone } = AUTH_STANDING[login.state];
  const canSignIn = login.kind === "subscription" && login.verification?.status !== "unknown";
  return {
    label: login.kind === "apiKey" && login.state === "not-authorized" ? "No key" : label,
    tone: login.state === "not-authorized" ? "off" : tone,
    action: canSignIn ? "sign-in" : "none",
    ...(canSignIn ? { actionLabel: SIGN_IN_WORDS.press } : {}),
  };
}

const CONTINUE = { action: "continue", actionLabel: "Continue authorization" } as const;
const SESSION_STANDING: Readonly<
  Record<Exclude<SignInPhase, "none" | "failed">, SignInPresentation<"continue" | "none">>
> = {
  starting: { ...CONTINUE, label: "Starting…", badge: "Signing in", tone: "busy" },
  menu: {
    ...CONTINUE,
    label: "Choosing “Claude account with subscription”…",
    badge: "Signing in",
    tone: "busy",
  },
  "awaiting-browser": {
    ...CONTINUE,
    label: "Waiting for you to finish signing in",
    badge: "Action required",
    tone: "attention",
  },
  "awaiting-code": {
    ...CONTINUE,
    label: "Paste the code from your browser",
    badge: "Action required",
    tone: "attention",
  },
  "verifying-code": {
    ...CONTINUE,
    label: "Checking the code…",
    badge: "Checking the code",
    tone: "busy",
  },
  confirming: {
    label: "Confirming the sign-in…",
    badge: "Confirming",
    tone: "busy",
    action: "none",
  },
};

/**
 * A finished attempt yields to newer credential evidence. A success with its check still unanswered is confirming.
 */
export function agentSignInStanding(
  agent: SignInSubject,
  session?: Pick<ZeropsAgentLoginState, "phase" | "message">,
): AgentSignInStanding {
  const login = "agent" in agent ? agent : undefined;
  const agentId = "agentId" in agent ? agent.agentId : agent.agent;
  const rawAgent = "providerAuth" in agent ? agent : undefined;
  const state =
    "auth" in agent
      ? agent.auth
      : "agent" in agent
        ? agent.state
        : classifyZeropsAgentAuth(agent).kind;
  const base =
    rawAgent !== undefined
      ? agentAuthPresentation(rawAgent, state)
      : login !== undefined
        ? extraLoginPresentation(login)
        : AUTH_STANDING[state];
  const reason =
    state === "authorized"
      ? undefined
      : login === undefined
        ? zeropsAgentUnavailableReason(agentId, state)
        : zeropsLoginUnavailableReason(login, state);
  const ended = base.action === "check-again" || base.action === "register-again";
  const phase = session?.phase;

  if (
    phase === "succeeded" &&
    !ended &&
    state !== "authorized" &&
    rawAgent?.providerAuth === "unknown"
  )
    return { ...SESSION_STANDING.confirming, phase: "confirming", reason };
  if (phase === "failed" && state !== "authorized" && (login !== undefined || !ended)) {
    const label = "Sign-in failed";
    return login === undefined
      ? {
          phase,
          reason,
          label: session?.message ?? label,
          badge: label,
          tone: "failed",
          action: "review",
          actionLabel: "Review authorization",
        }
      : { ...base, phase, reason, label, tone: "failed" };
  }
  if (loginInFlight(phase)) {
    const presentation = SESSION_STANDING[phase];
    return login === undefined
      ? { ...presentation, phase, reason }
      : {
          ...presentation,
          phase,
          reason,
          label:
            phase === "verifying-code" ? "Signing in" : (presentation.badge ?? presentation.label),
        };
  }
  const actionLabel =
    base.action === "sign-in" || base.action === "sign-in-again"
      ? (base.actionLabel ?? AGENT_SIGN_IN_LABELS[agentId])
      : base.actionLabel;
  return { ...base, phase: "none", reason, ...(actionLabel === undefined ? {} : { actionLabel }) };
}

/** A login that has not ended: its credential is not a sign-in until it does. */
export const loginInFlight = (
  phase: ZeropsAgentLoginPhase | undefined,
): phase is RunningLoginPhase =>
  phase !== undefined && phase !== "succeeded" && phase !== "failed" && phase !== "cancelled";

/**
 * The login a card shows this person: none where another member's is running, which only they can
 * finish. Who started it is unsaid by an older Mate, and it shows then.
 */
export function loginFor(
  login: ZeropsAgentLoginState | undefined,
  viewer: ZeropsUserId | undefined,
): ZeropsAgentLoginState | undefined {
  const { startedBy } = login ?? {};
  const another = viewer !== undefined && startedBy !== undefined && startedBy !== viewer;
  return another && loginInFlight(login?.phase) ? undefined : login;
}

/**
 * Whether a person leaving a sign-in ends it: always, before the Mate tells of it too, but for one
 * that is done and one another member runs.
 */
export const leavingEnds = (
  login: ZeropsAgentLoginState | undefined,
  viewer: ZeropsUserId | undefined,
): boolean => loginFor(login, viewer) === login && login?.phase !== "succeeded";

/** A login the provider accepted, still to be checked, registered with Zerops and told to HQ. */
type AcceptedLogin = Pick<ZeropsAgentAuth, "login"> &
  Partial<Pick<ZeropsAgentAuth, "credPresent" | "verification" | "registration">>;

/**
 * Why a sign-in the provider accepted still signs nobody in: the Mate could not check it, or Zerops
 * did not take its registration. Undefined while either is under way, and once both went through.
 */
export function acceptedSignInStopped(agent: AcceptedLogin): string | undefined {
  if (agent.login?.phase !== "succeeded" || agent.verification?.status === "checking")
    return undefined;
  if (agent.verification?.status === "unknown" && agent.verification.checkedAt !== undefined)
    return CHECK_AGAIN.label;
  return agent.registration?.status === "failed" ? REGISTER_AGAIN.label : undefined;
}

/**
 * Whether the person's own sign-in was accepted and their Mate is finishing it: seconds in which
 * nothing is asked of them. A success whose login is gone since (signed out) finishes nothing, nor
 * one the agent then refused.
 */
export function finishesSignIn(
  agents: ReadonlyArray<AcceptedLogin & Partial<Pick<ZeropsAgentAuth, "providerAuth">>>,
  viewer: string | undefined,
): boolean {
  return agents.some(
    (agent) =>
      agent.login?.phase === "succeeded" &&
      viewer !== undefined &&
      agent.login.startedBy === viewer &&
      agent.credPresent === true &&
      (agent.providerAuth !== "unauthenticated" || agent.verification?.status === "checking") &&
      acceptedSignInStopped(agent) === undefined,
  );
}

/**
 * The agent whose sign-in the person comes back to, in another tab, on another device or after a
 * reload: one still running, else one of their own that failed, or stopped once accepted, and that
 * nobody put away.
 */
export function returnsTo(
  agents: ReadonlyArray<Pick<ZeropsAgentAuth, "agentId"> & AcceptedLogin>,
  viewer: ZeropsUserId | undefined,
): ZeropsAgentId | null {
  const left = (agent: (typeof agents)[number]) =>
    viewer !== undefined &&
    agent.login?.startedBy === viewer &&
    (acceptedSignInStopped(agent) !== undefined ||
      (agent.login?.phase === "failed" && agent.credPresent !== true));
  const agent =
    agents.find(({ login }) => loginInFlight(loginFor(login, viewer)?.phase)) ?? agents.find(left);
  return agent?.agentId ?? null;
}

/** The agent-auth feed as its surfaces read it (DESIGN §2.C C13, §3.4). */
export interface ZeropsAgentAuthView {
  /**
   * The snapshot once known, kept while stale: what the card lists and what a sign-in and the
   * dialog act on. `null` until then.
   */
  readonly snapshot: ZeropsAgentAuthSnapshot | null;
  /**
   * While no snapshot is known, what the agents' region says instead of listing none: that it
   * is checking, or why the read failed. `null` once known, or with no environment to read.
   */
  readonly unknown: KnownMessage | null;
}

const AGENT_AUTH_SURFACE: KnownSurface<ZeropsAgentAuthSnapshot> = {
  subject: "which coding agents are signed in",
  entity: "Mate",
  source: "mate",
  checking: "Checking which coding agents are signed in…",
  negative: null,
};

/** Each feed snapshot's reading, made once: a reader keeps one identity while the feed does. */
const mateReadings = new WeakMap<ZeropsAgentAuthSnapshot, ZeropsAgentAuthSnapshot>();

/** Personal credentials without a signer enter the sign-in surfaces as signed out. */
export function mateAgentAuthSnapshot(snapshot: ZeropsAgentAuthSnapshot): ZeropsAgentAuthSnapshot {
  const known = mateReadings.get(snapshot);
  if (known !== undefined) return known;
  const read = readMateAgentAuth(snapshot);
  mateReadings.set(snapshot, read);
  return read;
}

function readMateAgentAuth(snapshot: ZeropsAgentAuthSnapshot): ZeropsAgentAuthSnapshot {
  const agents = snapshot.agents.map<ZeropsAgentAuth>((agent) => {
    const auth = classifyZeropsAgentAuth(agent).kind;
    const state = mateLoginState(auth, agent.flagToken, agent.authorizedBy?.subject);
    if (state === auth) return agent;
    return {
      agentId: agent.agentId,
      credPresent: false,
      flagOAuth: false,
      flagToken: false,
      providerAuth: "unknown",
      state: "not-authorized",
      login: agent.login,
    };
  });
  const logins = snapshot.logins?.map((login) => {
    const state = mateLoginState(login.state, login.token, login.signedInBy);
    return state === login.state
      ? login
      : { ...login, state, verification: undefined, registration: undefined };
  });
  return agents.some((agent, i) => agent !== snapshot.agents[i]) ||
    logins?.some((login, i) => login !== snapshot.logins?.[i])
    ? { ...snapshot, agents, ...(logins === undefined ? {} : { logins }) }
    : snapshot;
}

/**
 * The one reading of the agent-auth feed. `undefined` is no environment to read. A feed not
 * known yet is not a Mate without agents: its region says so, and nothing asks for a sign-in.
 * Only the message is used, and none of the states it renders reads the clock; the Mate's
 * update offer is not known here, so none is made.
 */
export function zeropsAgentAuthView(
  read: Known<ZeropsAgentAuthSnapshot> | undefined,
  { includeUnrecorded = false }: { readonly includeUnrecorded?: boolean } = {},
): ZeropsAgentAuthView {
  if (read === undefined) return { snapshot: null, unknown: null };
  if (read.state === "known")
    return {
      snapshot: includeUnrecorded ? read.value : mateAgentAuthSnapshot(read.value),
      unknown: null,
    };
  return {
    snapshot: null,
    unknown: knownPresentation(read, AGENT_AUTH_SURFACE, { nowMs: 0 }).message,
  };
}
