/**
 * A Mate's proposal to connect an MCP server for its agents, on its card: what it is, where it
 * connects and how it signs in; the keys it needs, typed by the person and never shown to the
 * agent; Add, which writes it for every agent the Mate runs (`mcp.servers.add`); then Sign in for
 * each login that waits for one where the Mate says each login's sign-in (`mcpAgentSignIns`),
 * else for the conversation's agent. What the card shows after Add comes from the Mate's
 * server list, never from this tab's memory, so a reload draws it as it stands. The view is a list
 * of steps — approve, provide, connect — and one outcome line. Nothing here acts.
 */
import {
  MCP_AGENT_LIMITS,
  MCP_APP_REDIRECTS,
  PROVIDER_DISPLAY_NAMES,
  type McpServerAddInput,
  type McpServerAgent,
  type McpServerEntry,
  type McpServersList,
  type ProviderDriverKind,
} from "@t3tools/contracts";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import {
  connectedAgents,
  type McpServerFinishedInput,
  mcpServerFinished,
} from "@t3tools/client-runtime/zerops/mcpFinished";
import type { ZeropsProposal } from "@t3tools/client-runtime/zerops/model";

import { type AskState, notNowWords } from "../../ask/ask.logic";
import {
  mcpAgentSignIns,
  type McpAgentSignIn,
  type McpLogins,
  type McpSigner,
} from "../../mcp/mcpSignIns";
import type { ProposalStage } from "./proposal.logic";

export type McpProposal = Extract<ZeropsProposal, { kind: "mcp.add" }>;

/** Where the proposal stands: the person's decision, then the server as the Mate lists it. */
export type McpProposalStatus =
  | { readonly kind: "proposed" }
  /** Undecided, but a server of its name is set up here already. */
  | { readonly kind: "already" }
  | { readonly kind: "declined" }
  | { readonly kind: "adding" }
  /** Approved before a reload, and not listed: this tab did not see how it ended. */
  | { readonly kind: "unseen" }
  /** `again`: the Mate carries an Add to its end and keeps it, so it is pressed again here. */
  | { readonly kind: "add-failed"; readonly words: string; readonly again: boolean }
  | { readonly kind: "reading" }
  | { readonly kind: "gone" }
  | { readonly kind: "connecting" }
  /** `signer`: the login the Mate says waits; `null` where it says no login's own. */
  | { readonly kind: "needs-sign-in"; readonly agent: string; readonly signer: McpSigner | null }
  | {
      readonly kind: "connected";
      readonly tools: number | undefined;
      readonly agents: ReadonlyArray<string>;
    }
  /**
   * Added and finished for the agents that have it, none of them saying it is connected yet;
   * `unreported`: the agent, where it signs in but reports no state, so nobody can say it did.
   */
  | {
      readonly kind: "set-up";
      readonly agents: ReadonlyArray<string>;
      readonly unreported: string | null;
    }
  /** Added and a sign-in may wait, while `agent`'s running session hasn't said, or the Mate can't. */
  | { readonly kind: "checking"; readonly agent: string | null }
  /**
   * Added, and a sign-in still waits, but no session of `agent` runs to open one: the person's
   * next message starts it, and its Sign in shows then.
   */
  | { readonly kind: "no-session"; readonly agent: string | null }
  | { readonly kind: "failed"; readonly words: string; readonly agent: string }
  | { readonly kind: "off" };

/** One value the person types: a key (hidden), or their own app's client ID (shown). */
interface McpProposalField {
  readonly key: string;
  readonly label: string;
  readonly where: string;
  readonly hidden: boolean;
  /** Left empty, nothing is sent (an app with no client secret). */
  readonly optional: boolean;
}

export type McpProposalStep =
  /** Masked fields the person types: never the agent's, never in the chat. */
  | {
      readonly kind: "provide";
      readonly fields: ReadonlyArray<McpProposalField>;
    }
  | { readonly kind: "approve"; readonly label: string; readonly blocked: string | null };

interface McpProposalOutcome {
  readonly tone: "working" | "done" | "attention" | "failed" | "quiet";
  readonly words: string;
}

export interface McpProposalView {
  readonly title: string;
  readonly connects: string;
  /** How it signs in, while it is still to be added. */
  readonly signsIn: string | null;
  /** Who proposed it: the reason reads as its words. */
  readonly proposer: string;
  /** Why, in the Mate's words. */
  readonly reason: string | null;
  /** Proposed for more than this Mate: only this Mate is set up for now. */
  readonly scopeLine: string | null;
  readonly docsUrl: string | null;
  readonly steps: ReadonlyArray<McpProposalStep>;
  readonly outcome: McpProposalOutcome | null;
  /** The installed agents that can't use it as proposed, saying why; `null` when all can. */
  readonly cannot: string | null;
  /** Where its own app sends each agent back: the addresses the person registers in it. */
  readonly redirects: ReadonlyArray<{ readonly agent: string; readonly url: string }>;
  /** The keys it is added with: what "Change key" asks for again, masked. */
  readonly keys: ReadonlyArray<McpProposalField>;
}

function agentName(driver: ProviderDriverKind): string {
  return PROVIDER_DISPLAY_NAMES[driver] ?? driver;
}

/** Whether a server of this sign-in signs in when asked (OAuth, the person's own app). */
function signsInAuth(auth: McpServerFinishedInput["auth"]): boolean {
  return auth === "oauth" || auth === "oauth-app";
}

/** The most telling state first: what a card shows when no agent is the conversation's. */
const TELLING: ReadonlyArray<McpServerAgent["state"]> = [
  "failed",
  "needs-auth",
  "connecting",
  "connected",
  "configured",
  "disabled",
];

function entryOf(proposal: McpProposal, list: McpServersList): McpServerEntry | undefined {
  return list.servers.find((server) => server.name === proposal.params.server.name);
}

/**
 * How the server stands: an agent the Mate says waits for a sign-in first, the conversation's
 * before the others; else for the conversation's agent, or the most telling agent's state.
 */
function listedStatus(
  entry: McpServerEntry,
  auth: McpServerFinishedInput["auth"],
  driver: ProviderDriverKind | null,
  logins: McpLogins,
): McpProposalStatus {
  const signIns = mcpAgentSignIns(entry, driver, logins);
  const waiting = signIns.find((item) => item.signIn === "needed");
  if (waiting !== undefined) {
    return { kind: "needs-sign-in", agent: waiting.signer.agent, signer: waiting.signer };
  }
  const agent =
    (driver === null ? undefined : entry.agents.find((each) => each.driver === driver)) ??
    TELLING.map((state) => entry.agents.find((each) => each.state === state)).find(
      (each) => each !== undefined,
    );
  const who = agent === undefined ? null : agentName(agent.driver);
  // Added with no state that says it connected: finished; else a sign-in no session of the agent
  // can open yet, where the Mate says none runs; else it runs and hasn't said, or the Mate can't
  // tell: being checked.
  const added = (): McpProposalStatus => {
    const finished = mcpServerFinished({
      auth,
      state: agent?.state ?? "configured",
      signIn: signIns.find((item) => agent === undefined || item.signer.driver === agent.driver)
        ?.signIn,
      reportsState: agent?.reportsState,
    });
    if (finished) {
      return {
        kind: "set-up",
        agents: entry.agents.map((each) => agentName(each.driver)),
        unreported: agent?.reportsState === false && signsInAuth(auth) ? who : null,
      };
    }
    const runs = agent?.logins === undefined || agent.logins.some((login) => login.running);
    return runs ? { kind: "checking", agent: who } : { kind: "no-session", agent: who };
  };
  if (agent === undefined) return added();
  switch (agent.state) {
    case "connected": {
      const connected = connectedAgents(entry);
      return {
        kind: "connected",
        tools: connected.toolCount,
        agents: connected.drivers.map(agentName),
      };
    }
    case "connecting":
      return { kind: "connecting" };
    case "needs-auth":
      return { kind: "needs-sign-in", agent: agentName(agent.driver), signer: null };
    case "failed":
      return {
        kind: "failed",
        words: agent.error?.trim() || "It didn't start.",
        agent: agentName(agent.driver),
      };
    case "disabled":
      return { kind: "off" };
    case "configured":
      return added();
  }
}

/**
 * Where a proposal stands: undecided or declined as the person's decision says; once approved, as
 * the Mate's server list shows the server and how its Add ended (`adds`) — never what this tab
 * remembers. An approval of which the Mate, read since, holds no Add never reached it. An older
 * Mate keeps no adds: the decision's own end says it there.
 */
export function mcpProposalStatus(input: {
  readonly proposal: McpProposal;
  readonly stage: ProposalStage;
  /** A failed approval's words, as HQ keeps them. */
  readonly failure: string | undefined;
  /** The Mate's servers; null until read. */
  readonly list: McpServersList | null;
  /** Whether `list` was read after the approval HQ holds. */
  readonly readSince?: boolean;
  /** The conversation's agent: whose state the card carries. */
  readonly driver: ProviderDriverKind | null;
  /** The Mate's logins, which name a login where its agent has more than one. */
  readonly logins?: McpLogins;
}): McpProposalStatus {
  const { proposal, list, driver } = input;
  const entry = list === null ? undefined : entryOf(proposal, list);
  const add = list?.adds?.find((each) => each.proposal === proposal.id);
  // The Mate added it for this card, whatever HQ took of the press.
  const stage = add?.state === "added" && input.stage !== "declined" ? "done" : input.stage;
  if (stage !== "declined" && entry === undefined && list?.adds !== undefined) {
    if (add?.state === "added") return { kind: "gone" };
    if (add?.state === "failed")
      return { kind: "add-failed", words: add.message ?? "It wasn't added.", again: true };
    if (stage === "running" || stage === "unseen")
      return input.readSince === true
        ? { kind: "add-failed", words: "It never reached the Mate.", again: true }
        : { kind: "adding" };
  }
  switch (stage) {
    case "open":
      return entry === undefined ? { kind: "proposed" } : { kind: "already" };
    case "declined":
      return { kind: "declined" };
    case "failed":
      return {
        kind: "add-failed",
        words: input.failure ?? "It wasn't added.",
        again: list?.adds !== undefined,
      };
    case "running":
    case "unseen":
    case "done":
      if (entry !== undefined) {
        return listedStatus(entry, proposal.params.server.auth.kind, driver, input.logins ?? []);
      }
      if (stage === "running") return { kind: "adding" };
      if (list === null) return { kind: "reading" };
      return stage === "unseen" ? { kind: "unseen" } : { kind: "gone" };
  }
}

/** The Mate's own words of an Add that took for some of its agents and not for others. */
export function mcpAddedInPart(proposal: McpProposal, list: McpServersList | null) {
  const add = list?.adds?.find((each) => each.proposal === proposal.id);
  const entry = list === null ? undefined : entryOf(proposal, list);
  if (add?.state !== "failed" || list === null || entry === undefined) return undefined;
  const has = new Set(entry.agents.map((each) => each.driver));
  return list.agents.every((driver) => has.has(driver)) ? undefined : add.message;
}

/** What the proposal asks of an agent's config: an SSE server, or a sign-in through an own app. */
function needs(proposal: McpProposal): "sse" | "ownApp" | null {
  const { server } = proposal.params;
  if (server.transport.type === "sse") return "sse";
  return server.auth.kind === "oauth-app" ? "ownApp" : null;
}

/** Whether an agent can take what the proposal needs; an agent the table doesn't name can. */
const canTake = (driver: ProviderDriverKind, need: "sse" | "ownApp"): boolean =>
  MCP_AGENT_LIMITS[driver]?.[need] ?? true;

const CANNOT_WORDS = {
  sse: "can't use SSE servers",
  ownApp: "can't sign in with your own app",
} as const;

/**
 * The installed agents that can't use the server as proposed, by name and why (`MCP_AGENT_LIMITS`,
 * what each agent's config can take); `null` where every one can.
 */
function mcpCannot(
  proposal: McpProposal,
  agents: ReadonlyArray<ProviderDriverKind>,
): string | null {
  const need = needs(proposal);
  if (need === null) return null;
  const unable = agents.filter((driver) => !canTake(driver, need)).map(agentName);
  return unable.length === 0 ? null : `${listWords(unable)} ${CANNOT_WORDS[need]}.`;
}

/** Why this Mate cannot add the server: none of its installed agents can use it; null where one can. */
function mcpUnsupported(
  proposal: McpProposal,
  mateName: string,
  agents: ReadonlyArray<ProviderDriverKind>,
): string | null {
  const need = needs(proposal);
  if (need === null || agents.some((driver) => canTake(driver, need))) return null;
  return `None of ${mateName}'s agents ${CANNOT_WORDS[need].replace("can't", "can")}.`;
}

function connects(proposal: McpProposal): string {
  const { transport } = proposal.params.server;
  if (transport.type === "stdio") {
    return `Runs ${[transport.command, ...transport.args].join(" ")}`;
  }
  try {
    const url = new URL(transport.url);
    const path = url.pathname === "/" ? "" : url.pathname;
    return `Connects to ${url.host}${path}`;
  } catch {
    return `Connects to ${transport.url}`;
  }
}

/** How it signs in, as the facts' "signs in" row goes on: lowercase, after the label. */
function signsIn(proposal: McpProposal): string {
  const { server, credentials } = proposal.params;
  const scopes =
    server.auth.scopes === undefined || server.auth.scopes.length === 0
      ? ""
      : ` (${server.auth.scopes.join(", ")})`;
  switch (server.auth.kind) {
    case "oauth":
      return `on ${server.title}'s page once it is added${scopes}`;
    case "oauth-app":
      return `with an OAuth app you registered${scopes}`;
    case "header":
      return "with the key you type here";
    case "none":
      return credentials.length === 0 ? "not needed" : "with the key you type here";
  }
}

/** The fields its own app's sign-in takes: the client ID, and a client secret where it has one. */
const MCP_APP_CLIENT_ID = "oauth-app:clientId";
const MCP_APP_CLIENT_SECRET = "oauth-app:clientSecret";

function fieldsOf(proposal: McpProposal): ReadonlyArray<McpProposalField> {
  const { server, credentials } = proposal.params;
  const keys = credentials.map((field) => ({
    key: field.key,
    label: field.label,
    where: fieldWhere(field),
    hidden: true,
    optional: false,
  }));
  if (server.auth.kind !== "oauth-app") return keys;
  const where = "Kept in each agent's config";
  return [
    ...keys,
    {
      key: MCP_APP_CLIENT_ID,
      label: "Your app's client ID",
      where,
      hidden: false,
      optional: false,
    },
    {
      key: MCP_APP_CLIENT_SECRET,
      label: "Your app's client secret, if it has one",
      where,
      hidden: true,
      optional: true,
    },
  ];
}

function fieldWhere(field: McpProposal["params"]["credentials"][number]): string {
  return field.placement === "env"
    ? `Kept as ${field.key}`
    : `Sent as ${field.headerName ?? field.key}`;
}

const SCOPE_WORDS = { project: "the whole project", org: "the whole organization" } as const;

/** The way on for a sign-in no session can open yet: the person's message starts one. */
function noSessionWords(mateName: string, agent: string | null): string {
  const runs = agent === null ? `${mateName}'s coding agent` : `${mateName}'s ${agent}`;
  return `Sign-in opens here once ${runs} runs. Send ${mateName} a message to start it.`;
}

function outcomeOf(
  status: McpProposalStatus,
  title: string,
  mateName: string,
): McpProposalOutcome | null {
  switch (status.kind) {
    case "proposed":
      return null;
    case "already":
      return { tone: "quiet", words: `${title} is set up here already.` };
    case "declined":
      return { tone: "quiet", words: "Declined." };
    case "adding":
      return { tone: "working", words: `Adding ${title}…` };
    case "unseen":
      return { tone: "quiet", words: "Approved." };
    case "add-failed":
      return { tone: "failed", words: status.words };
    case "reading":
      return { tone: "working", words: "Reading the Mate's MCP servers…" };
    case "gone":
      return { tone: "quiet", words: `${title} is no longer set up here.` };
    case "connecting":
      return { tone: "working", words: `${title} is connecting…` };
    case "needs-sign-in":
      return {
        tone: "attention",
        words: `${title} is added. ${status.agent} waits for you to sign in.`,
      };
    case "connected":
      return {
        tone: "done",
        words:
          `${title} is connected for ${listWords(status.agents)}` +
          (status.tools === undefined
            ? ""
            : ` · ${String(status.tools)} ${oneOrMany(status.tools, "tool", "tools")}`),
      };
    case "set-up":
      return {
        tone: "done",
        words:
          `${title} is added for ${listWords(status.agents)}` +
          (status.unreported === null
            ? ""
            : `; ${status.unreported} doesn't report its sign-in here`),
      };
    case "checking":
      return {
        tone: "working",
        words: `Checking ${title}${status.agent === null ? "" : ` for ${status.agent}`}…`,
      };
    case "no-session":
      return { tone: "attention", words: noSessionWords(mateName, status.agent) };
    case "failed":
      return { tone: "failed", words: `${status.agent}: ${status.words}` };
    case "off":
      return { tone: "quiet", words: `${title} is turned off.` };
  }
}

/** Whether the person can add it now: not yet decided, or its Add failed on a Mate that keeps it. */
export const canAdd = (status: McpProposalStatus): boolean =>
  status.kind === "proposed" || (status.kind === "add-failed" && status.again);

/** The card: its facts, the steps the person takes now, and how it stands. */
export function mcpProposalView(input: {
  readonly proposal: McpProposal;
  readonly mateName: string;
  readonly status: McpProposalStatus;
  /** Why Add cannot run yet (HQ, the list being read); absent when it can. */
  readonly approveBlocked: string | undefined;
  /** The agents installed in the Mate, as its server list says: who the server is written for. */
  readonly agents: ReadonlyArray<ProviderDriverKind>;
}): McpProposalView {
  const { proposal, mateName, status, agents } = input;
  const { server, scope } = proposal.params;
  const steps: McpProposalStep[] = [];
  const proposed = canAdd(status);
  if (proposed) {
    const fields = fieldsOf(proposal);
    if (fields.length > 0) steps.push({ kind: "provide", fields });
    steps.push({
      kind: "approve",
      label: `Add ${server.title}`,
      blocked: mcpUnsupported(proposal, mateName, agents) ?? input.approveBlocked ?? null,
    });
  }
  return {
    title: `Set up ${server.title} for ${mateName}`,
    connects: connects(proposal),
    signsIn: proposed ? signsIn(proposal) : null,
    proposer: mateName,
    reason: proposal.reason === undefined || proposal.reason.trim() === "" ? null : proposal.reason,
    scopeLine:
      scope === "mate"
        ? null
        : `Proposed for ${SCOPE_WORDS[scope]}. Only ${mateName} is set up for now.`,
    docsUrl: server.docsUrl ?? null,
    steps,
    outcome: outcomeOf(status, server.title, mateName),
    cannot: proposed ? mcpCannot(proposal, agents) : null,
    keys: fieldsOf(proposal).filter((field) => !field.key.startsWith("oauth-app:")),
    redirects:
      proposed && server.auth.kind === "oauth-app"
        ? agents.flatMap((driver) => {
            const redirect = MCP_APP_REDIRECTS[driver];
            return redirect === undefined || !canTake(driver, "ownApp")
              ? []
              : [{ agent: agentName(driver), url: redirect.url }];
          })
        : [],
  };
}

/**
 * The server as `mcp.servers.add` writes it for every agent: each key the person typed in its
 * place — a command's environment, a remote server's header after its prefix —, its transport
 * (stdio, streamable HTTP or SSE) and its sign-in (the agents' own, or the person's own app with
 * the client ID they typed). Refused until every field it needs is typed, and where none of the
 * Mate's agents can use it.
 */
export function mcpAddInput(
  proposal: McpProposal,
  values: Readonly<Record<string, string>>,
  agents: ReadonlyArray<ProviderDriverKind>,
): { readonly input: McpServerAddInput } | { readonly refused: string } {
  const { server, credentials } = proposal.params;
  const unsupported = mcpUnsupported(proposal, "this Mate", agents);
  if (unsupported !== null) return { refused: unsupported };
  const typed = (key: string) => values[key]?.trim() ?? "";
  for (const field of credentials) {
    if (typed(field.key) === "") return { refused: `Type the ${field.label} first.` };
  }
  if (server.auth.kind === "oauth-app" && typed(MCP_APP_CLIENT_ID) === "") {
    return { refused: "Give your app's client ID." };
  }
  const env: Record<string, string> = {};
  const headers: Record<string, string> = {};
  for (const field of credentials) {
    if (field.placement === "env") env[field.key] = typed(field.key);
    else headers[field.headerName ?? field.key] = `${field.prefix ?? ""}${typed(field.key)}`;
  }
  const transport =
    server.transport.type === "stdio"
      ? { type: "stdio" as const, command: server.transport.command, args: server.transport.args }
      : { type: server.transport.type, url: server.transport.url };
  const scopes =
    server.auth.scopes === undefined || server.auth.scopes.length === 0
      ? {}
      : { scopes: server.auth.scopes };
  const secret = typed(MCP_APP_CLIENT_SECRET);
  const auth =
    // Signing in when the server asks is every agent's own default: said only with scopes.
    server.auth.kind === "oauth"
      ? "scopes" in scopes
        ? { auth: { kind: "oauth" as const, ...scopes } }
        : {}
      : server.auth.kind === "oauth-app"
        ? {
            auth: {
              kind: "oauth-app" as const,
              clientId: typed(MCP_APP_CLIENT_ID),
              ...(secret === "" ? {} : { clientSecret: secret }),
              ...scopes,
            },
          }
        : {};
  return {
    input: {
      name: server.name,
      transport,
      ...(Object.keys(env).length === 0 ? {} : { env }),
      ...(Object.keys(headers).length === 0 ? {} : { headers }),
      ...(transport.type === "stdio" ? {} : auth),
    },
  };
}

// ---------------------------------------------------------------------------
// The proposal on the ask card
// ---------------------------------------------------------------------------

/** The presses an MCP ask offers in its state, beside the state's words. */
export interface McpAskFace {
  readonly state: AskState;
  /** The main press and what it does; a working press keeps its place, held. */
  readonly main: {
    readonly label: string;
    readonly does: "add" | "signIn";
    /** The agent a Sign in is for; `null`: the conversation's, in its Tools. */
    readonly signer?: McpSigner | null;
  } | null;
  /** Not now, while the proposal is undecided. */
  readonly notNow: boolean;
  /** The next press after a failure. */
  readonly action: "addAgain" | "signInAgain" | "changeKey" | "tryAgain" | null;
  /** A quiet note after the presses ("as Claude"), where no steps say whose access. */
  readonly note: string | null;
}

/**
 * The card follows HQ's decision and the Mate's server list. Sign in takes the person to Tools.
 */
export function mcpAskFace(input: {
  readonly view: McpProposalView;
  readonly status: McpProposalStatus;
  /** An Add pressed here, still on its way. */
  readonly busy: boolean;
  readonly title: string;
  /** Whether it signs in when asked (OAuth): a failure may be a sign-in run out. */
  readonly signsIn: boolean;
  /**
   * Whether the Mate says each agent's sign-in: a sign-in run out then reads as one needed, so a
   * failure is never offered a Sign in again.
   */
  readonly signInsTold: boolean;
  /** Whether it is added with keys the person typed: a failure may be a key that no longer works. */
  readonly keyed: boolean;
  /** Who said Not now, by name, and when. */
  readonly by: string | null;
  readonly at: string | null;
}): McpAskFace {
  const { status, title } = input;
  const failedAction =
    input.signsIn && !input.signInsTold ? "signInAgain" : input.keyed ? "changeKey" : "tryAgain";
  const add = { label: `Add ${title}`, does: "add" } as const;
  const none = { main: null, notNow: false, action: null, note: null } as const;
  const words = input.view.outcome?.words ?? "";
  switch (status.kind) {
    case "proposed":
      return input.busy
        ? {
            ...none,
            main: add,
            state: { kind: "working", words: `Adding ${title}…`, pressed: "main" },
          }
        : { ...none, main: add, notNow: true, state: { kind: "waiting" } };
    case "adding":
      return { ...none, main: add, state: { kind: "working", words, pressed: "main" } };
    case "reading":
    case "connecting":
    case "checking":
      return { ...none, state: { kind: "working", words, pressed: null } };
    case "needs-sign-in":
      return {
        ...none,
        main: {
          label:
            status.signer === null
              ? `Sign in to ${title}`
              : `Sign in to ${title} for ${status.signer.agent}`,
          does: "signIn",
          signer: status.signer,
        },
        // A server that signs in when asked shows its steps, whose Sign in says whose access.
        note: input.signsIn ? null : `as ${status.agent}`,
        state: { kind: "waiting" },
      };
    case "connected":
    case "set-up":
    case "already":
      return { ...none, state: { kind: "done", words: words.replace(/\.$/u, ""), told: null } };
    // Nothing to press until a session runs: the sign-in step says the way on.
    case "no-session":
      return { ...none, state: { kind: "waiting" } };
    case "failed":
      return {
        ...none,
        action: failedAction,
        state: { kind: "failed", words },
      };
    case "add-failed":
      if (input.busy)
        return {
          ...none,
          main: add,
          state: { kind: "working", words: `Adding ${title}…`, pressed: "main" },
        };
      return {
        ...none,
        ...(status.again ? { main: add, action: "addAgain" as const } : {}),
        state: { kind: "failed", words },
      };
    case "declined":
      return { ...none, state: { kind: "notNow", words: notNowWords(input.by, input.at) } };
    case "unseen":
    case "gone":
    case "off":
      return { ...none, state: { kind: "replaced", words } };
  }
}

/** One numbered step on the card; `signer`: a Sign in press of its own, for that agent. */
export interface McpProgressStep {
  readonly id: string;
  readonly label: string;
  readonly detail: string | null;
  readonly state: "done" | "now" | "next";
  readonly end: string | undefined;
  readonly signer: McpSigner | null;
}

/**
 * A server that signs in when asked is steps whose order is real — add it, then sign in —
 * numbered on the card, each as far as it got; `null` for one Add alone does. Where the Mate says
 * each agent's sign-in, each agent that can sign in is a step of its own: the first waiting one is
 * the card's main press, each after it has its own.
 */
export function mcpProgress(
  proposal: McpProposal,
  status: McpProposalStatus,
  mateName: string,
  signIns: ReadonlyArray<McpAgentSignIn> = [],
): ReadonlyArray<McpProgressStep> | null {
  const { server } = proposal.params;
  if (!signsInAuth(server.auth.kind)) return null;
  // Not now, or a server of its name set up here already, leaves nothing to do: no steps.
  if (status.kind === "declined" || status.kind === "already") return null;
  const added =
    status.kind !== "proposed" && status.kind !== "adding" && status.kind !== "add-failed";
  // Finished as the status says it (`listedStatus` asks mcpServerFinished): never done before.
  const signedIn = status.kind === "connected" || status.kind === "set-up";
  const agent = status.kind === "needs-sign-in" ? status.agent : null;
  // A sign-in no running session can open yet: the step says the way on, with nothing to press.
  const noSession: McpProgressStep | null =
    status.kind === "no-session"
      ? {
          id: "sign-in",
          label:
            status.agent === null
              ? `Sign in to ${server.title}`
              : `Sign in to ${server.title} for ${status.agent}`,
          detail: noSessionWords(mateName, status.agent),
          state: "now",
          end: undefined,
          signer: null,
        }
      : null;
  const address = connects(proposal).replace(/^(Connects to|Runs) /u, "");
  const addStep: McpProgressStep = {
    id: "add",
    label: `Add ${server.title}`,
    detail: address,
    state: added ? "done" : "now",
    end: added ? "Added" : undefined,
    signer: null,
  };
  // An agent that reports no sign-in has no step Mate could follow: Add alone, the line says the rest.
  if (status.kind === "set-up" && status.unreported !== null) return [addStep];
  if (added && signIns.length > 0) {
    const now = signIns.find((item) => item.signIn === "needed");
    return [
      addStep,
      ...signIns.map((item): McpProgressStep => {
        const done = mcpServerFinished({
          auth: server.auth.kind,
          state: undefined,
          signIn: item.signIn,
          reportsState: undefined,
        });
        return {
          id: `sign-in:${item.signer.instanceId}`,
          label: `Sign in to ${server.title} for ${item.signer.agent}`,
          detail: "as you",
          state: done ? "done" : item === now ? "now" : "next",
          end: done ? "Signed in" : undefined,
          signer: done || item === now ? null : item.signer,
        };
      }),
      ...(noSession === null ? [] : [noSession]),
    ];
  }
  return [
    addStep,
    noSession ?? {
      id: "sign-in",
      label: `Sign in to ${server.title}`,
      detail: agent === null ? "as you" : `as you; ${agent} uses your access`,
      state: signedIn ? "done" : added ? "now" : "next",
      end: signedIn ? "Signed in" : undefined,
      signer: null,
    },
  ];
}

/**
 * A new key for a server already added, as `mcp.servers.update` replaces it for every agent: each
 * key the person typed in its place, as Add puts it. The stored one is never read back. Refused
 * until every key is typed.
 */
export function mcpKeyUpdate(
  proposal: McpProposal,
  values: Readonly<Record<string, string>>,
): { readonly values: Readonly<Record<string, string>> } | { readonly refused: string } {
  const typed: Record<string, string> = {};
  for (const field of proposal.params.credentials) {
    const value = values[field.key]?.trim() ?? "";
    if (value === "") return { refused: `Type the ${field.label} first.` };
    if (field.placement === "env") typed[field.key] = value;
    else typed[field.headerName ?? field.key] = `${field.prefix ?? ""}${value}`;
  }
  return { values: typed };
}
