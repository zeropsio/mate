import { agentSignInStanding } from "@t3tools/client-runtime/zerops/agentLogin";
import {
  resolveAgentAuthorizer,
  resolveAgentOwnership,
} from "@t3tools/client-runtime/zerops/agentOwnership";
import { ZeropsAgentId, type ZeropsAgentAuth, type ZeropsUserId } from "@t3tools/contracts";
import type { RecordedAgentSignIn } from "@t3tools/client-runtime/zerops/mateSignIn";
import { classifyZeropsAgentAuth } from "@t3tools/shared/zeropsAgentAuth";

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
  const standing = agentSignInStanding(agent, agent.login);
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
  if (standing.action === "review")
    return { line: standing.label, tone: "danger", action: "retry-sign-in" };
  if (standing.action === "registering" || standing.phase === "confirming")
    return { line: standing.label };
  if (standing.action === "check-again" || standing.action === "register-again") {
    if (ownership === "someone-else")
      return {
        line: standing.label + " · " + personalLine,
        tone: "danger",
        action: "use-my-account",
      };
    return { line: standing.label, tone: "danger", action: standing.action };
  }
  if (standing.tone === "busy") return { line: standing.label };

  const state = classifyZeropsAgentAuth(agent).kind;
  if (standing.action === "sign-in") {
    const action = ownership === "someone-else" ? "use-my-account" : "sign-in-again";
    if (state === "reconnect")
      return {
        line:
          mateName === null ? "No login on this computer" : `No login on ${mateName}’s computer`,
        tone: "warning",
        action,
      };
    if (state === "needs-reauth") return { line: "Sign-in ran out", tone: "warning", action };
    return { action: "sign-in" };
  }
  if (agent.flagToken) return { line: "The project's API key" };
  if (ownership === "unrecorded")
    return {
      line: "This sign-in was not recorded, so nobody can run it",
      tone: "danger",
      action: "record-sign-in",
    };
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
