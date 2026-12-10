import { agentSignInStanding } from "@t3tools/client-runtime/zerops/agentLogin";
import {
  resolveAgentAuthorizer,
  resolveAgentOwnership,
} from "@t3tools/client-runtime/zerops/agentOwnership";
import { ZeropsAgentId, type ZeropsAgentAuth, type ZeropsUserId } from "@t3tools/contracts";
import type { RecordedAgentSignIn } from "@t3tools/client-runtime/zerops/mateSignIn";
import type { MateLoginRow } from "@t3tools/client-runtime/zerops/logins";

type AgentRowAction =
  | "sign-in"
  | "sign-in-again"
  | "record-sign-in"
  | "use-my-account"
  | "continue"
  | "cancel"
  | "retry-sign-in"
  | "switch-account"
  | "account-menu"
  | "check-again"
  | "register-again"
  | "retry-sign-out"
  | "add-login";

export interface AgentRowView {
  readonly line?: string;
  /** Sign out stands beside the action: the row holds a login whatever its check says. */
  readonly signOut?: true;
  readonly tone?: "warning" | "danger";
  readonly action?: AgentRowAction;
}

interface AgentRowOptions {
  readonly viewer: ZeropsUserId | undefined;
  readonly nameOf?: ((subject: string) => string | undefined) | undefined;
  readonly mateName: string | null;
  readonly writable: boolean;
  readonly canSignOut: boolean;
  readonly canAddLogin: boolean;
  readonly loginCount: number;
  readonly signOutError?: string | undefined;
  readonly usageLimit?: string | undefined;
}

export function agentsInCatalogueOrder(agents: ReadonlyArray<ZeropsAgentAuth>) {
  return ZeropsAgentId.literals.flatMap((id) => agents.find((agent) => agent.agentId === id) ?? []);
}

function personalSignInLine(mine: boolean, name: string | undefined) {
  if (mine) return "Signed in by you";
  return name === undefined
    ? "Signed in by another member · only they run it"
    : `Signed in by ${name} · only ${name} runs it`;
}

export function recordedAgentRows(
  signIns: ReadonlyArray<RecordedAgentSignIn>,
  viewer: ZeropsUserId | undefined,
  nameOf: (subject: string) => string | undefined,
) {
  return signIns.map((signIn) => ({
    id: signIn.agentId,
    line:
      signIn.kind === "key"
        ? "The project's API key"
        : personalSignInLine(signIn.signer === viewer, nameOf(signIn.signer)),
  }));
}

/** Shape the feed's credential and attempt evidence into one line and one control. */
export function agentRowView(agent: ZeropsAgentAuth, options: AgentRowOptions): AgentRowView {
  const { viewer, nameOf, mateName, writable, canSignOut, canAddLogin, loginCount } = options;
  const standing = agentSignInStanding(agent, agent.login, { mateName });
  const signer = resolveAgentAuthorizer(agent, viewer);
  const ownership = resolveAgentOwnership({
    credPresent: agent.credPresent,
    authorizedBy: signer,
    viewerSubject: viewer,
  });
  const signerName = signer === undefined ? undefined : nameOf?.(signer.subject);
  const personalLine = personalSignInLine(ownership === "mine", signerName);

  if (!writable) {
    if (agent.flagToken) return { line: "The project's API key" };
    return agent.authorizedBy === undefined
      ? {}
      : { line: personalSignInLine(agent.authorizedBy.subject === viewer, signerName) };
  }
  if (loginCount > 1 && canAddLogin)
    return {
      line:
        options.usageLimit === undefined
          ? `${loginCount} logins`
          : `${options.usageLimit} · ${loginCount} logins`,
      ...(options.usageLimit === undefined ? {} : { tone: "warning" }),
      action: "add-login",
    };
  if (options.signOutError !== undefined)
    return {
      line: "Couldn't sign out: " + options.signOutError,
      tone: "danger",
      action: "retry-sign-out",
    };
  if (standing.action === "continue") {
    if (standing.phase === "awaiting-browser")
      return { line: "Waiting for you to finish signing in", action: "cancel" };
    if (standing.phase === "verifying-code") return { line: "Checking the code…" };
    return {
      line: standing.phase === "awaiting-code" ? "Waiting for the code" : standing.label,
      action: "continue",
    };
  }
  // A login that is held but not working still signs out: a failed check or sign-in is exactly
  // when someone wants out. Only its signer, or anyone where none is recorded, ends it.
  const signOut =
    canSignOut &&
    ownership !== "someone-else" &&
    (signer === undefined || signer.subject === viewer) &&
    !agent.flagToken &&
    (agent.credPresent || agent.flagOAuth)
      ? ({ signOut: true } as const)
      : {};
  if (standing.action === "review")
    return { line: standing.label, tone: "danger", action: "retry-sign-in", ...signOut };
  if (standing.action === "registering" || standing.phase === "confirming")
    return { line: standing.label };
  if (standing.action === "check-again" || standing.action === "register-again") {
    if (ownership === "someone-else")
      return {
        line: standing.label + " · " + personalLine,
        tone: "danger",
        action: "use-my-account",
      };
    return { line: standing.label, tone: "danger", action: standing.action, ...signOut };
  }
  if (standing.tone === "busy") return { line: standing.label };

  if (standing.action === "sign-in-again")
    return {
      line: standing.label,
      tone: "warning",
      action: ownership === "someone-else" ? "use-my-account" : "sign-in-again",
      ...signOut,
    };
  if (standing.action === "sign-in") return { action: "sign-in" };
  if (standing.action === "record-sign-in")
    return { line: standing.label, tone: "danger", action: "record-sign-in", ...signOut };
  if (agent.flagToken) return { line: standing.label };
  const line =
    options.usageLimit === undefined ? personalLine : options.usageLimit + " · " + personalLine;
  return {
    line,
    ...(options.usageLimit === undefined ? {} : { tone: "warning" }),
    action:
      ownership === "someone-else"
        ? "use-my-account"
        : canSignOut
          ? "account-menu"
          : "switch-account",
  };
}

export function primaryAgentSignIn(
  rows: ReadonlyArray<{ readonly id: ZeropsAgentId; readonly view: AgentRowView }>,
  conversationAgent: ZeropsAgentId | undefined,
): ZeropsAgentId | undefined {
  const offers = rows.filter(({ view }) => view.action === "sign-in");
  return (offers.find(({ id }) => id === conversationAgent) ?? offers[0])?.id;
}

/** What a login beyond the defaults offers, in order; the card gives each its words and press. */
export type ExtraLoginOffer =
  | "continue"
  | "cancel"
  | "check-again"
  | "sign-in"
  | "use-my-account"
  | "switch-account"
  | "sign-out"
  | "remove";

export function extraLoginOffers(
  login: Pick<
    MateLoginRow,
    "kind" | "state" | "signedInBy" | "agent" | "label" | "default" | "verification" | "login"
  >,
  viewer: ZeropsUserId | undefined,
  can: { readonly signOut: boolean; readonly remove: boolean },
): ReadonlyArray<ExtraLoginOffer> {
  const standing = agentSignInStanding(login, login.login);
  const other = login.signedInBy !== undefined && login.signedInBy !== viewer;
  // A subscription with a credential on disk holds a login, whatever its check says.
  const holds = login.kind === "subscription" && login.state !== "not-authorized";
  const offers: ExtraLoginOffer[] = [];
  if (standing.action === "continue") offers.push("continue", "cancel");
  if (standing.action === "check-again" && !other) offers.push("check-again");
  if (standing.action === "sign-in" || standing.action === "review")
    offers.push(other ? "use-my-account" : "sign-in");
  if (standing.action === "none" && login.state === "authorized" && login.kind === "subscription")
    offers.push(other ? "use-my-account" : "switch-account");
  if (holds && !other && can.signOut && standing.action !== "continue") offers.push("sign-out");
  if (!other && can.remove) offers.push("remove");
  return offers;
}
