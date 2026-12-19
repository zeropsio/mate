/**
 * mcpControl — the one hook a driver carries for the MCP tab
 * (`ProviderAdapterShape.mcp`), built from the few native calls each agent
 * has; the routing across instances is `mcpLive.ts`.
 *
 * - Claude Code: the SDK query's `mcpServerStatus()`, `reconnectMcpServer`,
 *   `toggleMcpServer` (the toggle also persists the project's disabled list),
 *   and `setMcpServers`, which hands a running conversation the servers added
 *   since it started (the next one reads them from its config).
 * - Codex: the app-server's `mcpServerStatus/list` for the thread and
 *   `config/mcpServer/reload`, which re-reads `config.toml`.
 * - OpenCode: its server's `mcp.list`, `connect`, `disconnect`, and `add`
 *   for a server added while it runs; a sign-in is its integration's OAuth.
 * - The ACP agents (Grok Build, Antigravity) carry no hook: `configured`.
 *
 * Signing in to a remote server is each agent's own OAuth flow, started here
 * and finished with the address the person's browser landed on: Claude Code's
 * `mcp_authenticate` takes the Mate's public sign-in page as its redirect;
 * Codex (`mcpServer/oauth/login`) and OpenCode (`integration.oauth.connect`) redirect
 * to their own listener inside the container, which the landing is relayed to.
 * Each hook is one provider instance's (one login's): its token store is that
 * login's own. A sign-in runs through one running session of the instance,
 * the conversation's or any other, a crewmate's included: it writes only the
 * login's token store, never the servers a session runs. The session that
 * signs in reconnects the server itself; once the token is stored, every other
 * running session of the instance is refreshed so it uses it, each on its own
 * bound (`claudeRefreshOthers`, `codexReload`, `openCodeRefreshOthers`).
 *
 * One of the inbound SPI files (`spi.md` §1a): it imports nothing from
 * `provider/**`, so the drivers can import it.
 *
 * @module spi/mcpControl
 */
import type { McpServerState, McpServerTool, ThreadId } from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

export interface McpLiveServer {
  readonly name: string;
  readonly state: McpServerState;
  /** Whether the agent holds an OAuth sign-in for it, where the agent says. */
  readonly signedIn?: boolean;
  readonly error?: string;
  readonly tools?: ReadonlyArray<McpServerTool>;
  /**
   * A server a Claude plugin brings (the CLI names it `plugin:<plugin>:<server>`): in no config
   * file the MCP tab reads, so it is listed apart, by the plugin and its own name.
   */
  readonly plugin?: { readonly name: string; readonly server: string };
}

/** A config change the MCP tab just wrote, as one agent's running sessions should see it. */
export type McpConfigChange =
  | {
      readonly kind: "added";
      readonly name: string;
      /** The server as this agent's config holds it. */
      readonly entry: Readonly<Record<string, unknown>>;
    }
  | { readonly kind: "removed"; readonly name: string }
  /** Its environment or headers changed: the server as this agent's config now holds it. */
  | {
      readonly kind: "changed";
      readonly name: string;
      readonly entry: Readonly<Record<string, unknown>>;
    }
  | { readonly kind: "enabled"; readonly name: string; readonly enabled: boolean };

export class ProviderMcpError extends Schema.TaggedError<ProviderMcpError>()("ProviderMcpError", {
  detail: Schema.String,
}) {}

/**
 * A sign-in the agent started for one server: the person opens `url`, and the
 * provider sends their browser to the redirect URI the URL names, carrying a
 * one-time code. Where that is the agent's own `listener` inside the
 * container, the landing's query is first carried there, as the browser would
 * have; `finish` then hands the agent the landing and succeeds once the agent
 * holds the server's tokens.
 */
export interface McpSignInStart {
  readonly kind: "open";
  readonly url: string;
  readonly listener?: URL;
  readonly finish: (landed: URL) => Effect.Effect<void, ProviderMcpError>;
  /**
   * Why the agent refused a landing its `listener` turned away, as the agent tells it, on the
   * hook's own bound; read only then, `undefined` where it can't say. Absent: the listener's
   * answer is all there is.
   */
  readonly refused?: Effect.Effect<string | undefined>;
  /** Whether the session it runs through still runs: a second press joins it only then. */
  readonly live: Effect.Effect<boolean>;
  /** Refreshes the instance's other running sessions, once `finish` stored the token. */
  readonly refresh: McpRefresh;
  /**
   * Once `finish` stored the token, the signing session's own server came back from the sign-in
   * (connected, or failed on something other than a sign-in), as the agent tells it: its status
   * read after this shows the sign-in. Unbounded here; the service bounds the wait.
   */
  readonly settled: Effect.Effect<void>;
}

/** A sign-in the agent held already: nothing for the person to do but refresh the others. */
export interface McpSignedIn {
  readonly kind: "signed-in";
  readonly refresh: McpRefresh;
}

/**
 * The instance's other running sessions taking a sign-in or sign-out, each on
 * its own bound; it never fails, so a slow session never undoes a stored one.
 */
export type McpRefresh = Effect.Effect<void>;

/** The hook a driver's adapter carries (`ProviderAdapterShape.mcp`), one per provider instance. */
export interface ProviderAdapterMcp {
  /**
   * Starts the login's own OAuth sign-in for a server, through the thread's
   * running session, or any running session of the instance when `threadId` is
   * absent. `redirectUri` is the Mate's public sign-in page, which an agent
   * that can register its own redirect sends the browser to; the others keep
   * their listener inside the container. Absent: the agent has no sign-in.
   */
  readonly signIn?: (
    threadId: ThreadId | undefined,
    name: string,
    redirectUri: string | undefined,
  ) => Effect.Effect<McpSignInStart | McpSignedIn, ProviderMcpError>;
  /**
   * Drops the login's sign-in to a server; the server then asks for one again.
   * Answers the refresh of the instance's other sessions, to run after.
   */
  readonly signOut?: (
    threadId: ThreadId | undefined,
    name: string,
  ) => Effect.Effect<McpRefresh, ProviderMcpError>;
  /** The thread's running session's servers; `undefined` when it has none running. */
  readonly status: (threadId: ThreadId) => Effect.Effect<ReadonlyArray<McpLiveServer> | undefined>;
  /**
   * The servers each running session of the adapter reports, a crewmate's
   * included, once per shared connection; a session that doesn't answer is
   * left out.
   */
  readonly statusAll: Effect.Effect<ReadonlyArray<ReadonlyArray<McpLiveServer>>>;
  readonly reconnect: (threadId: ThreadId, name: string) => Effect.Effect<void, ProviderMcpError>;
  readonly setEnabled: (
    threadId: ThreadId,
    name: string,
    enabled: boolean,
  ) => Effect.Effect<void, ProviderMcpError>;
  /** Best effort, every running session of the adapter. */
  readonly configChanged: (change: McpConfigChange) => Effect.Effect<void>;
  /**
   * Answers once the thread's running session has a server it is still starting up (a reload's
   * rebuild), within the refresh bound; at once where it is not starting. Absent: the agent says
   * no such receipt.
   */
  readonly started?: (threadId: ThreadId, name: string) => Effect.Effect<void>;
}

const detailOf = (cause: unknown): string => {
  if (cause instanceof Error && cause.message.length > 0) return cause.message;
  if (typeof cause === "object" && cause !== null && "detail" in cause) {
    return String((cause as { detail: unknown }).detail);
  }
  return String(cause);
};

const fromPromise = <A>(run: () => Promise<A>): Effect.Effect<A, ProviderMcpError> =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new ProviderMcpError({ detail: detailOf(cause) }),
  });

const asMcpError = <A>(effect: Effect.Effect<A, Error>): Effect.Effect<A, ProviderMcpError> =>
  effect.pipe(Effect.mapError((cause) => new ProviderMcpError({ detail: detailOf(cause) })));

/**
 * One running session as a hook sees it. A `profiled` one runs a thread tool
 * profile (a crewmate): its MCP servers are the profile's, so neither a
 * Reconnect or a toggle pressed in the MCP tab nor a config change reaches
 * it. A sign-in does: it writes only the agent's token store, and the
 * session is refreshed to use the token, its own servers kept
 * (`claudeRefreshOthers`, `codexReload`, `openCodeRefreshOthers`). Sessions with one `shareKey` share their MCP
 * connections (one OpenCode server): a change reaches one of them.
 */
export interface McpSession<R> {
  /**
   * The session's identity in its instance (`mcpSessionId`), the same on every read: a hook may
   * hand out a new `runtime` object each time it is asked.
   */
  readonly id: string;
  readonly runtime: R;
  readonly profiled: boolean;
  readonly shareKey?: unknown;
}

const sessionGenerations = new WeakMap<object, number>();
let lastSessionGeneration = 0;

/**
 * A session's `id`: the thread it runs and which start of it, `started` being the adapter's
 * record of that start, a new one each time. A session restarted on the same thread is another
 * session: a sign-in started through the one before can't take a landing any more.
 */
export function mcpSessionId(threadId: string, started: object): string {
  let generation = sessionGenerations.get(started);
  if (generation === undefined) {
    lastSessionGeneration += 1;
    generation = lastSessionGeneration;
    sessionGenerations.set(started, generation);
  }
  return `${threadId}#${String(generation)}`;
}

/** One connection's key: sessions that share one have one. */
const connectionOf = <R>(session: McpSession<R>): unknown => session.shareKey ?? session.id;

/** A crewmate's conversation: the MCP tab neither reconnects nor toggles its servers. */
export const CREW_KEEPS_MCP = new ProviderMcpError({
  detail: "A crewmate's tools are the crew's to set; its MCP servers can't be changed here.",
});

/** The sessions a config change reaches: none that is profiled, one per shared connection. */
const unprofiled = <R>(sessions: ReadonlyArray<McpSession<R>>): ReadonlyArray<R> => {
  const reached = new Map<unknown, R>();
  for (const session of sessions) {
    if (session.profiled) continue;
    const key = connectionOf(session);
    if (!reached.has(key)) reached.set(key, session.runtime);
  }
  return [...reached.values()];
};

/** The sessions a sign-in reaches: every one, a crewmate's too, once per shared connection. */
const everyConnection = <R>(sessions: ReadonlyArray<McpSession<R>>): ReadonlyArray<R> => {
  const reached = new Map<unknown, R>();
  for (const session of sessions) {
    const key = connectionOf(session);
    if (!reached.has(key)) reached.set(key, session.runtime);
  }
  return [...reached.values()];
};

/**
 * The session a sign-in or sign-out runs through: the thread's, or, with no
 * thread, any running session of the agent, one the person runs first. A
 * crewmate's may: a sign-in changes no server a session runs.
 */
const signingSession = <R>(
  sessions: {
    readonly get: (threadId: ThreadId) => McpSession<R> | undefined;
    readonly all: () => ReadonlyArray<McpSession<R>>;
  },
  threadId: ThreadId | undefined,
): Effect.Effect<McpSession<R>, ProviderMcpError> => {
  const session =
    threadId !== undefined
      ? sessions.get(threadId)
      : sessions.all().toSorted((a, b) => Number(a.profiled) - Number(b.profiled))[0];
  return session === undefined ? Effect.fail(NOT_RUNNING) : Effect.succeed(session);
};

/**
 * The login a sign-in or sign-out runs through: `instanceId`'s, or the
 * conversation's (`own`) where none is named. It goes through the
 * conversation's own session only when that session runs on the login;
 * otherwise through any running session of the login (`threadId` absent).
 */
export function signingLogin<I extends { readonly instanceId: string }>(
  target: { readonly instanceId: string | undefined; readonly threadId: ThreadId | undefined },
  own: I | undefined,
  instances: ReadonlyArray<I>,
): { readonly login: I; readonly threadId: ThreadId | undefined } | undefined {
  const login =
    target.instanceId === undefined || own?.instanceId === target.instanceId
      ? own
      : instances.find((instance) => instance.instanceId === target.instanceId);
  if (login === undefined) return undefined;
  return { login, threadId: login === own ? target.threadId : undefined };
}

/**
 * The instance's other running sessions, once per shared connection: the ones to refresh. A
 * session on the signing one's connection (one OpenCode server) took the sign-in with it.
 */
const othersThan = <R>(
  sessions: ReadonlyArray<McpSession<R>>,
  signing: McpSession<R>,
): ReadonlyArray<R> =>
  everyConnection(sessions.filter((session) => connectionOf(session) !== connectionOf(signing)));

/** The states of a server still asking a session for a sign-in, or refusing the one it had. */
const ASKING: ReadonlyArray<McpServerState> = ["needs-auth", "failed"];

/**
 * How long a call to a running agent (a sign-in's start, a reconnect, a toggle) may take before
 * the press hears it failed.
 */
export const LIVE_CALL_TIMEOUT_SECONDS = 15;

/** How long one session's refresh may take; past it the session is left as it is. */
const REFRESH_TIMEOUT = "10 seconds";

/**
 * Each of `runtimes` refreshed by `one`, every one on its own bound, none failing: a session
 * that doesn't take it is left as it is and named in the log.
 */
const refreshEach = <R, E>(
  runtimes: ReadonlyArray<R>,
  one: (runtime: R) => Effect.Effect<void, E>,
  about: { readonly agent: string; readonly server: string },
): McpRefresh =>
  Effect.forEach(
    runtimes,
    (runtime) =>
      one(runtime).pipe(
        Effect.timeout(REFRESH_TIMEOUT),
        Effect.catchCause((cause) =>
          Cause.hasInterruptsOnly(cause)
            ? Effect.void
            : Effect.logWarning("mcp.refresh.failed", { ...about, cause: Cause.pretty(cause) }),
        ),
      ),
    { concurrency: "unbounded", discard: true },
  );

/** Whether `signing` is still one of the running sessions. */
const stillRuns = <R>(sessions: () => ReadonlyArray<McpSession<R>>, signing: McpSession<R>) =>
  Effect.sync(() => sessions().some((session) => session.id === signing.id));

/** Each running session's servers, once per shared connection, as `read` answers in time. */
const statusOfAll = <R>(
  sessions: ReadonlyArray<McpSession<R>>,
  read: (runtime: R) => Effect.Effect<ReadonlyArray<McpLiveServer> | undefined>,
): Effect.Effect<ReadonlyArray<ReadonlyArray<McpLiveServer>>> =>
  Effect.forEach(everyConnection(sessions), read, { concurrency: "unbounded" }).pipe(
    Effect.map((answers) =>
      answers.filter((servers): servers is ReadonlyArray<McpLiveServer> => servers !== undefined),
    ),
  );

/** The thread's session for a press: none running, or a crewmate's, refuses. */
const pressable = <R>(session: McpSession<R> | undefined): Effect.Effect<R, ProviderMcpError> =>
  session === undefined
    ? Effect.fail(NOT_RUNNING)
    : session.profiled
      ? Effect.fail(CREW_KEEPS_MCP)
      : Effect.succeed(session.runtime);

/** No running session: no live state, and nothing to reconnect. */
export const NOT_RUNNING = new ProviderMcpError({
  detail: "No conversation is running on this agent.",
});

const ALL_LIVE_TIMEOUT = "5 seconds";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const optionalString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0 ? value : undefined;

function toolOf(
  name: unknown,
  description: unknown,
  annotations: unknown,
): McpServerTool | undefined {
  const toolName = optionalString(name)?.trim();
  if (toolName === undefined) return undefined;
  const notes = isRecord(annotations) ? annotations : {};
  const readOnly = notes["readOnly"] ?? notes["readOnlyHint"];
  const destructive = notes["destructive"] ?? notes["destructiveHint"];
  const text = optionalString(description);
  return {
    name: toolName,
    ...(text !== undefined ? { description: text } : {}),
    ...(typeof readOnly === "boolean" ? { readOnly } : {}),
    ...(typeof destructive === "boolean" ? { destructive } : {}),
  };
}

const definedTools = (tools: ReadonlyArray<McpServerTool | undefined>): McpServerTool[] =>
  tools.filter((tool): tool is McpServerTool => tool !== undefined);

/** Why a landing carries no code: the provider's own refusal, or none at all. */
export function landingRefusal(landed: URL): string {
  const said = landed.searchParams.get("error_description") ?? landed.searchParams.get("error");
  return said !== null && said.trim() !== ""
    ? `the sign-in was refused: ${said.trim()}`
    : "that address carries no sign-in code";
}

// ── Claude Code ──────────────────────────────────────────────────────────

/** The fields of the Claude SDK's `McpServerStatus` this reads. */
export interface ClaudeMcpStatus {
  readonly name: string;
  readonly status: string;
  readonly error?: string | undefined;
  /** `plugin`: a plugin brings it, not a config file. */
  readonly source?: string | undefined;
  readonly tools?:
    | ReadonlyArray<{
        readonly name: string;
        readonly description?: string | undefined;
        readonly annotations?: unknown;
      }>
    | undefined;
}

const CLAUDE_STATES: Readonly<Record<string, McpServerState>> = {
  connected: "connected",
  pending: "connecting",
  "needs-auth": "needs-auth",
  failed: "failed",
  disabled: "disabled",
};

export function claudeMcpLiveServers(statuses: ReadonlyArray<ClaudeMcpStatus>): McpLiveServer[] {
  return statuses.map((status) => {
    const error = optionalString(status.error);
    const plugin = claudePluginOf(status);
    return {
      name: status.name,
      state: CLAUDE_STATES[status.status] ?? "configured",
      ...(error !== undefined ? { error } : {}),
      ...(plugin !== undefined ? { plugin } : {}),
      ...(status.tools !== undefined
        ? {
            tools: definedTools(
              status.tools.map((tool) => toolOf(tool.name, tool.description, tool.annotations)),
            ),
          }
        : {}),
    };
  });
}

function claudePluginOf(status: ClaudeMcpStatus): McpLiveServer["plugin"] {
  const parts = status.name.split(":");
  if (status.source !== "plugin" && parts[0] !== "plugin") return undefined;
  if (parts[0] === "plugin" && parts.length >= 3) {
    return { name: parts[1] ?? "", server: parts.slice(2).join(":") };
  }
  return { name: "", server: status.name };
}

/** The calls of a running Claude SDK query the hook uses. */
export interface ClaudeMcpQuery {
  readonly mcpServerStatus?: () => Promise<ReadonlyArray<ClaudeMcpStatus>>;
  readonly reconnectMcpServer?: (name: string) => Promise<void>;
  readonly toggleMcpServer?: (name: string, enabled: boolean) => Promise<void>;
  /**
   * Replaces the servers handed to the running query beside its config's. A
   * method, so the SDK's narrower server type still fits: the entries are the
   * ones the MCP tab wrote into Claude's own config, in its shape.
   */
  setMcpServers?(servers: Record<string, Readonly<Record<string, unknown>>>): Promise<unknown>;
  /**
   * The CLI's `mcp_authenticate` (present on the SDK's query, not yet in its
   * types): starts a server's OAuth flow, sending the browser to
   * `redirectUri` where the provider accepts it and to the CLI's own
   * localhost listener otherwise.
   */
  readonly mcpAuthenticate?: (name: string, redirectUri?: string) => Promise<unknown>;
  /** The CLI's `mcp_oauth_callback_url`: settles once the tokens are exchanged. */
  readonly mcpSubmitOAuthCallbackUrl?: (name: string, callbackUrl: string) => Promise<unknown>;
  /** The CLI's `mcp_clear_auth`: revokes a remote server's tokens and reconnects it. */
  readonly mcpClearAuth?: (name: string) => Promise<unknown>;
}

/** Signing in is the agent's own: it has no call for it, or answered something unknown. */
const NO_SIGN_IN = new ProviderMcpError({
  detail: "This agent can't sign in to MCP servers from Mate.",
});

/** Servers by name, in the shape a Claude query takes them. */
type ClaudeServers = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

/**
 * The servers each running Claude query started with (its `mcpServers`: zcp's `zerops`, the
 * thread's own in-process tools) and the ones the MCP tab added since. `setMcpServers` replaces
 * every server handed to the query, an in-process one it does not name included, so each call
 * carries both.
 */
const claudeStartServers = new WeakMap<ClaudeMcpQuery, ClaudeServers>();
const claudeAddedServers = new WeakMap<ClaudeMcpQuery, ClaudeServers>();

/** A Claude query started with these servers: every later change hands them to it again. */
export const claudeQueryStarted = (query: ClaudeMcpQuery, servers: ClaudeServers): void => {
  claudeStartServers.set(query, servers);
};

/**
 * What a running query is handed: what it started with and what the tab added. A started server
 * keeps its name: an added one of the same name reaches the next session, which reads it from the
 * config.
 */
const claudeServerSet = (started: ClaudeServers, added: ClaudeServers): ClaudeServers => ({
  ...added,
  ...started,
});

/** One running query hears an added or removed server; one it started with stays to the next. */
const claudeSetChanged = (
  query: ClaudeMcpQuery,
  change: Extract<McpConfigChange, { kind: "added" | "removed" | "changed" }>,
): Effect.Effect<void> => {
  const set = query.setMcpServers;
  const added = claudeAddedServers.get(query) ?? {};
  // One the conversation started with keeps what it started with until the next conversation.
  if (set === undefined || (change.kind !== "added" && !(change.name in added))) {
    return Effect.void;
  }
  const next = { ...added };
  if (change.kind === "removed") delete next[change.name];
  else next[change.name] = change.entry;
  const servers = claudeServerSet(claudeStartServers.get(query) ?? {}, next);
  return fromPromise(() => set.call(query, servers)).pipe(
    Effect.tap(() => Effect.sync(() => claudeAddedServers.set(query, next))),
    Effect.ignore,
  );
};

/** A running query's servers; `undefined` when it can't say in time. */
const claudeStatus = (
  query: ClaudeMcpQuery | undefined,
): Effect.Effect<ReadonlyArray<McpLiveServer> | undefined> => {
  const read = query?.mcpServerStatus;
  if (query === undefined || read === undefined) return Effect.undefined;
  return fromPromise(() => read.call(query)).pipe(
    Effect.map(claudeMcpLiveServers),
    Effect.timeout(ALL_LIVE_TIMEOUT),
    Effect.catch(() => Effect.undefined),
  );
};

/**
 * After a sign-in or sign-out through one query, each other query that lists
 * the server in one of `states` reconnects that server alone, which dials it
 * with the token store as it now stands. The query that signed in reconnects
 * it itself once the OAuth flow completes (Claude Code 2.1.347: "OAuth
 * complete, reconnected with …").
 */
const claudeRefreshOthers = (
  others: ReadonlyArray<ClaudeMcpQuery>,
  name: string,
  states: ReadonlyArray<McpServerState>,
): McpRefresh =>
  refreshEach(
    others,
    (query) =>
      claudeStatus(query).pipe(
        Effect.flatMap((servers) => {
          const reconnect = query.reconnectMcpServer;
          const server = servers?.find((candidate) => candidate.name === name);
          return reconnect === undefined || server === undefined || !states.includes(server.state)
            ? Effect.void
            : fromPromise(() => reconnect.call(query, name));
        }),
      ),
    { agent: "claudeAgent", server: name },
  );

export function claudeMcpControl(sessions: {
  readonly get: (threadId: ThreadId) => McpSession<ClaudeMcpQuery> | undefined;
  readonly all: () => ReadonlyArray<McpSession<ClaudeMcpQuery>>;
}): ProviderAdapterMcp {
  return {
    status: (threadId) => claudeStatus(sessions.get(threadId)?.runtime),
    statusAll: Effect.suspend(() => statusOfAll(sessions.all(), claudeStatus)),
    reconnect: (threadId, name) =>
      Effect.flatMap(pressable(sessions.get(threadId)), (query) => {
        const reconnect = query.reconnectMcpServer;
        return reconnect === undefined
          ? Effect.fail(NOT_RUNNING)
          : fromPromise(() => reconnect.call(query, name));
      }),
    setEnabled: (threadId, name, enabled) =>
      Effect.flatMap(pressable(sessions.get(threadId)), (query) => {
        const toggle = query.toggleMcpServer;
        return toggle === undefined
          ? Effect.fail(NOT_RUNNING)
          : fromPromise(() => toggle.call(query, name, enabled));
      }),
    signIn: (threadId, name, redirectUri) =>
      Effect.flatMap(signingSession(sessions, threadId), (signing) => {
        const query = signing.runtime;
        const authenticate = query.mcpAuthenticate;
        const submit = query.mcpSubmitOAuthCallbackUrl;
        if (authenticate === undefined || submit === undefined) return Effect.fail(NO_SIGN_IN);
        const refresh = Effect.suspend(() =>
          claudeRefreshOthers(othersThan(sessions.all(), signing), name, ASKING),
        );
        return fromPromise(() => authenticate.call(query, name, redirectUri)).pipe(
          Effect.flatMap(
            (answer): Effect.Effect<McpSignInStart | McpSignedIn, ProviderMcpError> => {
              const started = isRecord(answer) ? answer : {};
              if (started["requiresUserAction"] !== true) {
                return Effect.succeed({ kind: "signed-in", refresh } satisfies McpSignedIn);
              }
              const url = optionalString(started["authUrl"]);
              // claude.ai's own connectors finish on claude.ai: no landing comes back here.
              if (url === undefined || started["callbackExpected"] !== true) {
                return Effect.fail(NO_SIGN_IN);
              }
              return Effect.succeed({
                kind: "open",
                url,
                finish: (landed: URL) =>
                  fromPromise(() => submit.call(query, name, landed.href)).pipe(Effect.asVoid),
                live: stillRuns(sessions.all, signing),
                refresh,
                // The query reconnects the server itself once the flow completes; whether its
                // answer to the landing waits for that reconnect, the CLI doesn't say.
                settled: Effect.void,
              } satisfies McpSignInStart);
            },
          ),
        );
      }),
    signOut: (threadId, name) =>
      Effect.flatMap(signingSession(sessions, threadId), (signing) => {
        const query = signing.runtime;
        const clear = query.mcpClearAuth;
        return clear === undefined
          ? Effect.fail(NO_SIGN_IN)
          : fromPromise(() => clear.call(query, name)).pipe(
              Effect.as(
                Effect.suspend(() =>
                  claudeRefreshOthers(othersThan(sessions.all(), signing), name, ["connected"]),
                ),
              ),
            );
      }),
    configChanged: (change) =>
      Effect.forEach(
        unprofiled(sessions.all()),
        (query) => {
          if (change.kind !== "enabled") return claudeSetChanged(query, change);
          const toggle = query.toggleMcpServer;
          return toggle === undefined
            ? Effect.void
            : fromPromise(() => toggle.call(query, change.name, change.enabled)).pipe(
                Effect.ignore,
              );
        },
        { concurrency: "unbounded", discard: true },
      ),
  };
}

// ── Codex ────────────────────────────────────────────────────────────────

const CODEX_STATES: Readonly<Record<string, McpServerState>> = {
  starting: "connecting",
  connected: "connected",
  authenticationRequired: "needs-auth",
  failed: "failed",
  cancelled: "failed",
  disabled: "disabled",
};

/**
 * Whether a server's `mcpServer/startupStatus/updated` says it came back from a sign-in: ready.
 * A failure doesn't: Codex sends one with no reason for a server still not signed in
 * (rust-v0.177.1 codex-mcp/src/connection_manager/startup.rs 55–81), so it can't tell a sign-in
 * still to come from another failure. The service's bound covers every other ending.
 */
export function codexMcpStartupSettled(update: { readonly status: string }): boolean {
  return update.status === "ready";
}

/**
 * A Codex session's waiters on a server's `mcpServer/startupStatus/updated` reading ready
 * (`codexMcpStartupSettled`), by the server's name. A waiter is armed before the call that
 * restarts the server, which answers before the server is rebuilt: a login restarts it before
 * it says it completed, and `config/mcpServer/reload` only schedules the rebuild (rust-v0.177.1
 * core/src/session/config_refresh.rs 290–320, `schedule_mcp_prewarm`).
 */
export interface CodexMcpReadiness {
  /** A waiter on `name` from now: `ready` once it came back ready; `disarm` drops it. */
  readonly arm: (name: string) => Effect.Effect<{
    readonly ready: Effect.Effect<void>;
    readonly disarm: Effect.Effect<void>;
  }>;
  /** One of the session's `mcpServer/startupStatus/updated`. */
  readonly heard: (update: {
    readonly name: string;
    readonly status: string;
  }) => Effect.Effect<void>;
}

export function makeCodexMcpReadiness(): CodexMcpReadiness {
  const waiting = new Map<string, Set<Deferred.Deferred<void>>>();
  return {
    arm: (name) =>
      Effect.sync(() => {
        const receipt = Deferred.makeUnsafe<void>();
        const waiters = waiting.get(name) ?? new Set();
        waiters.add(receipt);
        waiting.set(name, waiters);
        return {
          ready: Deferred.await(receipt),
          disarm: Effect.sync(() => {
            waiters.delete(receipt);
            if (waiters.size === 0 && waiting.get(name) === waiters) waiting.delete(name);
          }),
        };
      }),
    heard: (update) =>
      Effect.suspend(() => {
        const waiters = waiting.get(update.name);
        if (waiters === undefined || !codexMcpStartupSettled(update)) return Effect.void;
        waiting.delete(update.name);
        return Effect.forEach(waiters, (receipt) => Deferred.succeed(receipt, undefined), {
          discard: true,
        });
      }),
  };
}

/** `mcpServerStatus/list`'s `data` for a thread. */
export function codexMcpLiveServers(response: unknown): McpLiveServer[] {
  const data = isRecord(response) && Array.isArray(response["data"]) ? response["data"] : [];
  const servers: McpLiveServer[] = [];
  for (const entry of data) {
    if (!isRecord(entry)) continue;
    const name = optionalString(entry["name"]);
    if (name === undefined) continue;
    const runtime = optionalString(entry["runtimeStatus"]);
    const state: McpServerState =
      runtime !== undefined && runtime in CODEX_STATES
        ? CODEX_STATES[runtime]!
        : entry["authStatus"] === "notLoggedIn"
          ? "needs-auth"
          : "configured";
    const error = optionalString(entry["toolsError"]);
    const auth = entry["authStatus"];
    const signedIn =
      auth === "oAuth"
        ? true
        : auth === "bearerToken" || auth === "unsupported" || auth === "notLoggedIn"
          ? false
          : undefined;
    const tools = isRecord(entry["tools"])
      ? definedTools(
          Object.values(entry["tools"]).map((tool) =>
            isRecord(tool)
              ? toolOf(tool["name"], tool["description"], tool["annotations"])
              : undefined,
          ),
        )
      : undefined;
    servers.push({
      name,
      state,
      ...(signedIn !== undefined ? { signedIn } : {}),
      ...(error !== undefined ? { error } : {}),
      ...(tools !== undefined && (state === "connected" || tools.length > 0) ? { tools } : {}),
    });
  }
  return servers;
}

/** The calls of a running Codex session the hook uses. */
export interface CodexMcpRuntime {
  readonly listMcpServers?: Effect.Effect<unknown, Error> | undefined;
  readonly reloadMcpServers?: Effect.Effect<void, Error> | undefined;
  /**
   * `mcpServer/oauth/login`: the authorization URL, the app-server's
   * `mcpServer/oauthLogin/completed` for that login as `completed`, and its
   * `mcpServer/startupStatus/updated` for that server leaving the sign-in as
   * `settled`. A login whose landing Codex already took is `landed`: no address, only its
   * ending.
   */
  readonly loginMcpServer?:
    | ((name: string) => Effect.Effect<
        | {
            readonly kind: "open";
            readonly authorizationUrl: string;
            readonly completed: Effect.Effect<void, Error>;
            readonly settled: Effect.Effect<void>;
          }
        | { readonly kind: "landed"; readonly ended: Effect.Effect<void, Error> },
        Error
      >)
    | undefined;
  /** `codex mcp logout`, with the session's own binary and home. */
  readonly logoutMcpServer?: ((name: string) => Effect.Effect<void, Error>) | undefined;
  /** The session's waiters on its servers coming back ready. */
  readonly mcpReadiness?: CodexMcpReadiness | undefined;
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/**
 * The agent's own listener the authorization URL redirects to, when it is one
 * inside this container: plain http on a loopback host.
 */
export function loopbackRedirect(authorizationUrl: string): URL | undefined {
  try {
    const redirect = new URL(new URL(authorizationUrl).searchParams.get("redirect_uri") ?? "");
    return redirect.protocol === "http:" && LOOPBACK_HOSTS.has(redirect.hostname)
      ? redirect
      : undefined;
  } catch {
    return undefined;
  }
}

/** How long Codex keeps a sign-in open for the person to finish. */
export const CODEX_SIGN_IN_TIMEOUT_SECONDS = 600;

/** A running session's servers; `undefined` when it can't say in time. */
const codexStatus = (
  runtime: CodexMcpRuntime | undefined,
): Effect.Effect<ReadonlyArray<McpLiveServer> | undefined> => {
  const listMcpServers = runtime?.listMcpServers;
  if (listMcpServers === undefined) return Effect.undefined;
  return listMcpServers.pipe(
    Effect.map(codexMcpLiveServers),
    Effect.timeout(ALL_LIVE_TIMEOUT),
    Effect.catch(() => Effect.undefined),
  );
};

/**
 * Each of `runtimes` reloads its MCP servers (`config/mcpServer/reload`), a
 * crewmate's too. Each session runs its own app-server. The reload re-reads
 * `config.toml` and keeps each thread's session layer, where a crewmate's
 * `thread/start` config lives (zcp's server off, the thread's own tools), so
 * a crewmate keeps its servers. Codex rust-v0.177.1:
 * app-server/src/mcp_refresh.rs `load_refresh_config` (lines 154–164) calls
 * config_manager.rs `load_latest_config_with_session_layers` (360–384), whose
 * core/src/config/mod.rs `layer_stack_preserving_session` (2272–2287) keeps
 * the `SessionFlags` layers; `thread/start`'s `config` is that layer
 * (config_manager.rs `load_with_validation` 797–815 merges it into the CLI
 * overrides, config/src/loader/mod.rs 485–491 makes them `SessionFlags`).
 */
const codexReload = (runtimes: ReadonlyArray<CodexMcpRuntime>, name: string): McpRefresh =>
  refreshEach(runtimes, (runtime) => runtime.reloadMcpServers ?? Effect.void, {
    agent: "codex",
    server: name,
  });

/**
 * `codexReload` after a sign-in. A session whose server still asks for one (`ASKING`) answers once
 * that server came back ready from the reload, armed before it, since the reload answers before
 * the rebuild; until then its status still reads needs-auth. Any other session (the server off
 * or missing there) is reloaded without a wait: its server never comes back ready from it.
 */
const codexReloadSignedIn = (runtimes: ReadonlyArray<CodexMcpRuntime>, name: string): McpRefresh =>
  refreshEach(
    runtimes,
    (runtime) => {
      const { reloadMcpServers: reload, mcpReadiness: readiness } = runtime;
      if (reload === undefined) return Effect.void;
      if (readiness === undefined) return reload;
      return codexStatus(runtime).pipe(
        Effect.flatMap((servers) => {
          const server = servers?.find((candidate) => candidate.name === name);
          return server === undefined || !ASKING.includes(server.state)
            ? reload
            : Effect.acquireUseRelease(
                readiness.arm(name),
                ({ ready }) => reload.pipe(Effect.andThen(ready)),
                ({ disarm }) => disarm,
              );
        }),
      );
    },
    { agent: "codex", server: name },
  );

export function codexMcpControl(sessions: {
  readonly get: (threadId: ThreadId) => McpSession<CodexMcpRuntime> | undefined;
  readonly all: () => ReadonlyArray<McpSession<CodexMcpRuntime>>;
}): ProviderAdapterMcp {
  const reload = (threadId: ThreadId) =>
    Effect.flatMap(pressable(sessions.get(threadId)), (runtime) =>
      runtime.reloadMcpServers === undefined
        ? Effect.fail(NOT_RUNNING)
        : asMcpError(runtime.reloadMcpServers),
    );
  return {
    status: (threadId) => codexStatus(sessions.get(threadId)?.runtime),
    statusAll: Effect.suspend(() => statusOfAll(sessions.all(), codexStatus)),
    signIn: (threadId, name) =>
      Effect.flatMap(signingSession(sessions, threadId), (signing) => {
        const login = signing.runtime.loginMcpServer;
        if (login === undefined) return Effect.fail(NO_SIGN_IN);
        return asMcpError(login(name)).pipe(
          Effect.flatMap(
            (started): Effect.Effect<McpSignInStart | McpSignedIn, ProviderMcpError> => {
              // A sign-in finishing already: the press hears how it ends, the address used up. Its
              // landing's own settle refreshes the login's sessions.
              if (started.kind === "landed") {
                return asMcpError(started.ended).pipe(
                  Effect.as({ kind: "signed-in", refresh: Effect.void } satisfies McpSignedIn),
                );
              }
              const { authorizationUrl, completed, settled } = started;
              const listener = loopbackRedirect(authorizationUrl);
              if (listener === undefined) return Effect.fail(NO_SIGN_IN);
              return Effect.succeed({
                kind: "open",
                url: authorizationUrl,
                listener,
                finish: () => asMcpError(completed),
                live: stillRuns(sessions.all, signing),
                // Its own app-server refreshes its threads on the completed login (rust-v0.177.1
                // app-server/src/request_processors/mcp_processor.rs 366–369,
                // `invalidate_mcp_runtimes_for`); every other session reloads to use the tokens.
                refresh: Effect.suspend(() =>
                  codexReloadSignedIn(othersThan(sessions.all(), signing), name),
                ),
                // That refresh restarts the server asynchronously, after the token is stored: its
                // status reads needs-auth until the startup status says it came back.
                settled,
              } satisfies McpSignInStart);
            },
          ),
        );
      }),
    signOut: (threadId, name) =>
      Effect.flatMap(signingSession(sessions, threadId), ({ runtime }) =>
        runtime.logoutMcpServer === undefined
          ? Effect.fail(NO_SIGN_IN)
          : asMcpError(runtime.logoutMcpServer(name)).pipe(
              // A logout refreshes nothing by itself: every session reloads, the token gone.
              Effect.as(Effect.suspend(() => codexReload(everyConnection(sessions.all()), name))),
            ),
      ),
    // Armed before its status is read, so a server ready in between is never waited out.
    started: (threadId, name) =>
      Effect.suspend(() => {
        const runtime = sessions.get(threadId)?.runtime;
        const readiness = runtime?.mcpReadiness;
        if (readiness === undefined) return Effect.void;
        return refreshEach(
          [readiness],
          (armed) =>
            Effect.acquireUseRelease(
              armed.arm(name),
              ({ ready }) =>
                codexStatus(runtime).pipe(
                  Effect.flatMap((servers) =>
                    servers?.find((server) => server.name === name)?.state === "connecting"
                      ? ready
                      : Effect.void,
                  ),
                ),
              ({ disarm }) => disarm,
            ),
          { agent: "codex", server: name },
        );
      }),
    // Codex reconnects by re-reading its config; the config already holds `enabled`.
    reconnect: (threadId) => reload(threadId),
    setEnabled: (threadId) => reload(threadId),
    configChanged: () =>
      Effect.forEach(
        unprofiled(sessions.all()),
        (runtime) => Effect.ignore(runtime.reloadMcpServers ?? Effect.void),
        {
          concurrency: "unbounded",
          discard: true,
        },
      ),
  };
}

// ── OpenCode ─────────────────────────────────────────────────────────────

/** `mcp.list`'s servers: each one's name and status. */
/** OpenCode 2's MCP server statuses (`mcp.list`). */
const OPENCODE_STATES: Readonly<Record<string, McpServerState>> = {
  connected: "connected",
  pending: "connecting",
  needs_auth: "needs-auth",
  failed: "failed",
  disabled: "disabled",
};

export function openCodeMcpLiveServers(servers: unknown): McpLiveServer[] {
  if (!Array.isArray(servers)) return [];
  return servers.flatMap((server: unknown) => {
    const name = isRecord(server) ? optionalString(server["name"]) : undefined;
    if (name === undefined || !isRecord(server)) return [];
    const status = isRecord(server["status"]) ? server["status"] : {};
    const error = optionalString(status["error"]);
    const state = OPENCODE_STATES[String(status["status"])] ?? "configured";
    return [{ name, state, ...(error !== undefined ? { error } : {}) }];
  });
}

/** An OAuth sign-in an OpenCode server started for one of its servers: its integration's attempt. */
export interface OpenCodeSignIn {
  readonly integrationID: string;
  readonly attemptID: string;
  /** The authorization URL; it redirects to the OpenCode server's own listener. */
  readonly url: string;
}

/** The calls of a running OpenCode server the hook uses, in the session's directory (results unwrapped). */
export interface OpenCodeMcpClient {
  /** `mcp.list`'s servers. */
  readonly status: () => Promise<unknown>;
  readonly connect: (name: string) => Promise<unknown>;
  readonly disconnect: (name: string) => Promise<unknown>;
  readonly add: (name: string, config: Readonly<Record<string, unknown>>) => Promise<unknown>;
  /**
   * `integration.oauth.connect` for the server's integration, by its OAuth method; `undefined`
   * where the server signs in no such way.
   */
  readonly startAuth: (name: string) => Promise<OpenCodeSignIn | undefined>;
  /** `integration.oauth.status`: the attempt as it stands. */
  readonly authStatus: (signIn: OpenCodeSignIn) => Promise<unknown>;
  /** Removes the server's integration's own credentials: every OpenCode server of the login shares them. */
  readonly removeAuth: (name: string) => Promise<unknown>;
  /**
   * `read`'s answer once `done` takes it: read at once and again on each change of the server's
   * integrations, credentials or MCP servers OpenCode announces, subscribed before the first read.
   */
  readonly whenRead: <A>(
    read: () => Promise<A>,
    done: (answer: A) => boolean,
    signal: AbortSignal,
  ) => Promise<A>;
}

/**
 * How a sign-in's attempt stands (`integration.oauth.status`): still pending, the token stored, or
 * refused for OpenCode's own reason. Its listener answers once the code is exchanged, and the
 * token is stored just after (opencode 2.6.4 `Integration.oauth.connect`'s callback).
 */
const openCodeAttempt = (
  attempt: unknown,
):
  | { readonly state: "pending" | "stored" }
  | { readonly state: "refused"; readonly reason: string } => {
  const status = isRecord(attempt) ? attempt["status"] : undefined;
  if (status === "complete") return { state: "stored" };
  if (status === "expired") return { state: "refused", reason: "the sign-in expired" };
  if (status !== "failed") return { state: "pending" };
  const message = isRecord(attempt) ? optionalString(attempt["message"]) : undefined;
  return { state: "refused", reason: message?.trim().replace(/\.$/, "") ?? "OpenCode refused it" };
};

/**
 * Whether a server came back from a sign-in on an OpenCode server (`mcp.list`): it asks for none
 * and is not starting. The server reconnects by itself once its integration's credential changes.
 */
const openCodeSignInSettled = (servers: unknown, name: string): boolean => {
  const server = Array.isArray(servers)
    ? servers.find((each: unknown) => isRecord(each) && each["name"] === name)
    : undefined;
  const status = isRecord(server) && isRecord(server["status"]) ? server["status"]["status"] : "";
  return status !== "needs_auth" && status !== "pending";
};

/** A running server's servers; `undefined` when it can't say in time. */
const openCodeStatus = (
  client: OpenCodeMcpClient | undefined,
): Effect.Effect<ReadonlyArray<McpLiveServer> | undefined> => {
  if (client === undefined) return Effect.undefined;
  return fromPromise(() => client.status()).pipe(
    Effect.map(openCodeMcpLiveServers),
    Effect.timeout(ALL_LIVE_TIMEOUT),
    Effect.catch(() => Effect.undefined),
  );
};

/**
 * After a sign-in or sign-out through one OpenCode server, each other server that lists the server
 * in one of `states` connects it again: every OpenCode server of a login reads one credential
 * store, but a server reads it only when it connects (measured on 2.6.4). The one that signed in
 * reconnects by itself. `connect` also turns it on, so one turned off is left alone.
 */
const openCodeRefreshOthers = (
  others: ReadonlyArray<OpenCodeMcpClient>,
  name: string,
  states: ReadonlyArray<McpServerState>,
): McpRefresh =>
  refreshEach(
    others,
    (client) =>
      openCodeStatus(client).pipe(
        Effect.flatMap((servers) => {
          const server = servers?.find((candidate) => candidate.name === name);
          return server === undefined || !states.includes(server.state)
            ? Effect.void
            : fromPromise(async () => {
                await client.disconnect(name).catch(() => undefined);
                await client.connect(name);
              });
        }),
      ),
    { agent: "opencode", server: name },
  );

export function openCodeMcpControl(sessions: {
  readonly get: (threadId: ThreadId) => McpSession<OpenCodeMcpClient> | undefined;
  /** Sessions on one server (one `shareKey`) share its MCP connections. */
  readonly all: () => ReadonlyArray<McpSession<OpenCodeMcpClient>>;
}): ProviderAdapterMcp {
  const withClient = (threadId: ThreadId, run: (client: OpenCodeMcpClient) => Promise<unknown>) =>
    Effect.flatMap(pressable(sessions.get(threadId)), (client) =>
      fromPromise(() => run(client)).pipe(Effect.asVoid),
    );
  return {
    status: (threadId) => openCodeStatus(sessions.get(threadId)?.runtime),
    statusAll: Effect.suspend(() => statusOfAll(sessions.all(), openCodeStatus)),
    signIn: (threadId, name) =>
      Effect.flatMap(signingSession(sessions, threadId), (signing) => {
        const client = signing.runtime;
        return fromPromise(() => client.startAuth(name)).pipe(
          Effect.flatMap((started) => {
            const listener = started === undefined ? undefined : loopbackRedirect(started.url);
            if (started === undefined || listener === undefined) return Effect.fail(NO_SIGN_IN);
            const attempt = fromPromise(() => client.authStatus(started)).pipe(
              Effect.map(openCodeAttempt),
            );
            return Effect.succeed({
              kind: "open",
              url: started.url,
              listener,
              // The listener answered once the code was exchanged: the token is stored at once.
              finish: () =>
                Effect.tryPromise({
                  try: (signal) =>
                    client.whenRead(
                      () => client.authStatus(started),
                      (status) => openCodeAttempt(status).state !== "pending",
                      signal,
                    ),
                  catch: (cause) => new ProviderMcpError({ detail: detailOf(cause) }),
                }).pipe(
                  Effect.flatMap((status) => {
                    const ended = openCodeAttempt(status);
                    return ended.state === "refused"
                      ? Effect.fail(new ProviderMcpError({ detail: ended.reason }))
                      : Effect.void;
                  }),
                ),
              refused: attempt.pipe(
                Effect.map((ended) => (ended.state === "refused" ? ended.reason : undefined)),
                Effect.timeout(ALL_LIVE_TIMEOUT),
                Effect.catch(() => Effect.undefined),
              ),
              live: stillRuns(sessions.all, signing),
              refresh: Effect.suspend(() =>
                openCodeRefreshOthers(othersThan(sessions.all(), signing), name, ASKING),
              ),
              settled: Effect.tryPromise((signal) =>
                client.whenRead(
                  () => client.status(),
                  (servers) => openCodeSignInSettled(servers, name),
                  signal,
                ),
              ).pipe(Effect.ignore),
            } satisfies McpSignInStart);
          }),
        );
      }),
    signOut: (threadId, name) =>
      Effect.flatMap(signingSession(sessions, threadId), (signing) =>
        // The signing server reconnects without the credential by itself; the others hold it open.
        fromPromise(() => signing.runtime.removeAuth(name)).pipe(
          Effect.as(
            Effect.suspend(() =>
              openCodeRefreshOthers(othersThan(sessions.all(), signing), name, ["connected"]),
            ),
          ),
        ),
      ),
    reconnect: (threadId, name) =>
      withClient(threadId, async (client) => {
        await client.disconnect(name).catch(() => undefined);
        return client.connect(name);
      }),
    setEnabled: (threadId, name, enabled) =>
      withClient(threadId, (client) => (enabled ? client.connect(name) : client.disconnect(name))),
    configChanged: (change) =>
      Effect.forEach(
        unprofiled(sessions.all()),
        (client) =>
          fromPromise(() =>
            change.kind === "added" || change.kind === "changed"
              ? client.add(change.name, change.entry)
              : change.kind === "removed" || !change.enabled
                ? client.disconnect(change.name)
                : client.connect(change.name),
          ).pipe(Effect.ignore),
        { concurrency: "unbounded", discard: true },
      ),
  };
}
