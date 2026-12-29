import { agentSignInStanding, loginFor } from "@t3tools/client-runtime/zerops/agentLogin";
import { crewRunsLine, type CrewRunsOn } from "@t3tools/client-runtime/zerops/crew/phrases";
import { oneOrMany } from "@t3tools/shared/listWords";
import type { AgentModels } from "~/components/chat/modelListState";
import type { LoginActStatus } from "~/zerops/loginAct.logic";
import {
  resolveAgentAuthorizer,
  resolveAgentOwnership,
} from "@t3tools/client-runtime/zerops/agentOwnership";
import {
  ZeropsAgentId,
  type ZeropsAgentAuth,
  type ZeropsLogin,
  type ZeropsUserId,
} from "@t3tools/contracts";
import type { RecordedAgentSignIn } from "@t3tools/client-runtime/zerops/mateSignIn";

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
  readonly writable: boolean;
  readonly canSignOut: boolean;
  readonly canAddLogin: boolean;
  readonly loginCount: number;
  readonly signOutError?: string | undefined;
  readonly usageLimit?: string | undefined;
}

const ACT_FAILED = {
  "sign-out": "Couldn't sign out: ",
  remove: "Couldn't remove it: ",
} as const satisfies Record<NonNullable<LoginActStatus["act"]>, string>;

/** What a further login's row says of its last sign-out or removal, where that failed. */
export const loginActFailure = (status: LoginActStatus | undefined): string | undefined =>
  status?.act === undefined || status.error === undefined
    ? undefined
    : ACT_FAILED[status.act] + status.error;

/**
 * Whether a further login's row offers Sign out: to its signer, or anyone where none is recorded.
 * A sign-out that failed can be pressed again even when the credential is already gone.
 */
export function extraLoginSignsOut(
  login: Pick<ZeropsLogin, "kind" | "state" | "signedInBy">,
  viewer: ZeropsUserId | undefined,
  status: LoginActStatus | undefined,
): boolean {
  // A subscription with its credential in this container holds a login, whatever its check says;
  // reconnect names a login the project had that this container lacks (ZeropsTurnAdmission).
  const holds =
    login.kind === "subscription" &&
    login.state !== "not-authorized" &&
    login.state !== "reconnect";
  const failed = status?.act === "sign-out" && status.error !== undefined;
  return (holds || failed) && (login.signedInBy === undefined || login.signedInBy === viewer);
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
  const { viewer, nameOf, writable, canSignOut, canAddLogin, loginCount } = options;
  const standing = agentSignInStanding(agent, loginFor(agent.login, viewer));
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
      line: ACT_FAILED["sign-out"] + options.signOutError,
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
    agent.credPresent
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
  const offers = rows.filter(
    ({ view }) => view.action === "sign-in" || view.action === "sign-in-again",
  );
  return (offers.find(({ id }) => id === conversationAgent) ?? offers[0])?.id;
}

/**
 * OpenCode's row line: what its models are as the pickers read them (`agentModels`) — the
 * providers whose keys are set, else how many models it offers without one; that it has none;
 * that the Mate could not reach it — then who of the Mate's crews runs on it, as every agent row.
 */
export function openCodeRowLine(input: {
  readonly keyNames: ReadonlyArray<string>;
  readonly models: AgentModels | null;
  readonly modelCount: number;
  readonly runs: CrewRunsOn | undefined;
}): string | undefined {
  const { keyNames, models, modelCount } = input;
  const said =
    models === "unreachable"
      ? "Couldn't reach OpenCode"
      : models === "updating"
        ? "Updating"
        : models === "unusable" || models === "none"
          ? "No models"
          : keyNames.length > 0
            ? keyNames.join(", ")
            : models === "usable"
              ? `${modelCount} ${oneOrMany(modelCount, "model", "models")}`
              : undefined;
  return crewRunsLine(said, input.runs);
}
