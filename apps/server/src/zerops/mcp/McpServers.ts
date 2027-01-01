/**
 * The MCP tab's server side: every installed agent's MCP servers as one list,
 * and the writes that keep them the same across agents.
 *
 * A server is added for every agent installed here, into each agent's own
 * user-scope config (`mcpAgents.ts`), never the repo — secrets stay out of
 * git, and whichever agent a conversation runs on has the same tools. zcp's
 * `zerops` is shown and reconnected, never changed. An agent whose config
 * can't be changed safely is left alone and named; the others are written. A
 * running session hears of a change where its agent can (`spi/mcpLive.ts`);
 * otherwise the next conversation reads the new config. A server added from
 * a Mate's proposal card is carried to its end here and keeps how it ended
 * (`mcpAdds.ts`), and tells the conversation that proposed it once its agent
 * can use it (`mcpReady.ts`).
 *
 * @module McpServers
 */

import {
  mcpAgentSupport,
  mcpSignInPageRefusal,
  McpServerName,
  McpServersError,
  type McpServerAddInput,
  type McpServerAuth,
  type McpServerAwaitSignInInput,
  type McpServerFinishSignInInput,
  type McpServerSignIn,
  type McpServerSignInInput,
  type McpServerSignOutInput,
  type McpSignInLanding,
  type McpServerAgent,
  type McpServerEntry,
  type McpPluginServer,
  type McpServersList,
  type McpServersListInput,
  type McpServerSetEnabledInput,
  type McpServerTargetInput,
  type McpServerUpdateInput,
  type ProviderDriverKind,
  type ProviderInstanceId,
  type ThreadId,
} from "@t3tools/contracts";
import { listWords } from "@t3tools/shared/listWords";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { HttpClient } from "effect/http";

import { ServerConfig } from "../../config.ts";
import { currentProviderThread, mcpReadyEngine } from "../../engineSessionDirectory.ts";
import { ServerSettingsService } from "../../serverSettings.ts";
import * as McpLiveModule from "../../spi/mcpLive.ts";
import {
  landingRefusal,
  McpLive,
  type McpLoginLive,
  type McpConfigChange,
  type McpLiveServer,
  type McpSignInStart,
} from "../../spi/mcpLive.ts";
import { makeMcpAdds, memoryAddsFile, nodeAddsFile, type McpAddsFile } from "./mcpAdds.ts";
import { makeMcpReady } from "./mcpReady.ts";
import { McpSetUp, McpSetUpLive, tellMcpSetUp, type McpSetUpNow } from "./mcpSetUp.ts";
import { mcpLoginSignIn, mcpServerSignsIn } from "./mcpSignIn.ts";
import { resolveMcpAgentPaths } from "./mcpAgentPaths.ts";
import {
  MANAGED_MCP_SERVER,
  makeMcpAgentStores,
  McpConfigEditError,
  McpConfigParseError,
  McpConfigUnsupported,
  type McpAgentPaths,
  type McpAgentStore,
  type McpConfigServer,
  type McpFileEdit,
  type McpFiles,
} from "./mcpAgents.ts";
import { McpFileConflict, nodeFileStore, type McpFileStore } from "./mcpFileStore.ts";

/** How each agent is named in a sentence the tab shows. */
const AGENT_NAMES: Readonly<Record<string, string>> = {
  claudeAgent: "Claude Code",
  codex: "Codex",
  opencode: "OpenCode",
  grok: "Grok Build",
  antigravity: "Antigravity",
};

const agentName = (driver: string): string => AGENT_NAMES[driver] ?? driver;

const isServerName = Schema.is(McpServerName);

/** Why one agent's config was left as it was, as a sentence the tab shows. */
function describeMcpConfigRefusal(driver: string, cause: unknown): string {
  const agent = agentName(driver);
  if (cause instanceof McpConfigParseError) {
    return `${agent}'s config at ${cause.path} isn't valid (${cause.detail}), so Mate left it as it is.`;
  }
  if (cause instanceof McpConfigUnsupported) return cause.message;
  if (cause instanceof McpConfigEditError) {
    return `${agent}'s config at ${cause.path} is written in a way Mate can't change safely (${cause.reason}); change it there by hand.`;
  }
  return `${agent}'s config could not be changed.`;
}

/** The live side the service asks (`spi/mcpLive.ts`'s `McpLive`). */
type McpLiveAccess = McpLive["Service"];

export interface McpServersOptions {
  readonly files: McpFileStore;
  readonly paths: Effect.Effect<McpAgentPaths, McpServersError>;
  readonly live: McpLiveAccess;
  /**
   * The Mate's public sign-in page (`mcpSignInPage`): the redirect URI an
   * agent that registers its own sends the browser back to. Absent off a
   * Zerops container, where no public origin names it.
   */
  readonly signInPage?: string | undefined;
  /** Carries a landing to an agent's listener inside the container (`McpSignInStart.listener`). */
  readonly relay?: (target: URL) => Effect.Effect<void, string>;
  /** Where the proposal cards' adds are kept; absent, this run alone knows them. */
  readonly adds?: McpAddsFile;
  /** Told which servers stand each time they are read. */
  readonly setUp?: SubscriptionRef.SubscriptionRef<McpSetUpNow>;
  /** A fresh, unguessable name for a started sign-in. */
  readonly newId?: Effect.Effect<string>;
}

/** The sign-in page's path, at the server's root: `/mate/mcp/oauth/callback` behind the proxy. */
export const MCP_SIGN_IN_PATH = "/mcp/oauth/callback";

/** The Mate's public sign-in page, when it has a public origin. */
function mcpSignInPage(publicOrigin: string | undefined, basePath: string): string | undefined {
  if (publicOrigin === undefined) return undefined;
  try {
    return `${new URL(publicOrigin).origin}${basePath}${MCP_SIGN_IN_PATH}`;
  } catch {
    return undefined;
  }
}

/** The redirect URI an authorization URL names, normalized; `undefined` when it names none. */
function redirectOf(url: string): string | undefined {
  try {
    const redirect = new URL(url).searchParams.get("redirect_uri");
    return redirect === null ? undefined : new URL(redirect).href;
  } catch {
    return undefined;
  }
}

/** How long a started sign-in waits for its landing. */
const SIGN_IN_TTL_MS = 10 * 60 * 1000;
/** How long the agent's listener may take to answer a relayed landing. */
const RELAY_TIMEOUT_MS = 10_000;
/**
 * How long the agent may take to exchange the code once it has the landing. With the relay
 * before it, the refreshes and the wait after it (10 s each, side by side) and the list read
 * (5 s), a finish answers within 70 s, well inside the client's 100 s
 * (`WORKSPACE_MUTATION_DEADLINE_MS` in client-runtime).
 */
const SIGN_IN_FINISH_TIMEOUT_MS = 45_000;
/** How long a sign-in waits for the signing session's server to come back from it. */
const SIGN_IN_SETTLE_TIMEOUT_MS = 10_000;

/** The landing's query carried to the listener: only the listener's own address is ever asked. */
/**
 * Carries a pasted landing to the agent's own loopback listener (`loopbackRedirect`); its answer
 * is a page. Untraced: the landing's query is a one-time code and its state, which a client span's
 * `url.full` and `url.query` would export.
 */
const relayToListener =
  (http: HttpClient.HttpClient) =>
  (target: URL): Effect.Effect<void, string> =>
    http.get(target).pipe(
      Effect.flatMap((response) =>
        response.status >= 400
          ? Effect.fail(`the agent's sign-in listener answered ${String(response.status)}`)
          : Effect.void,
      ),
      Effect.timeoutOrElse({
        duration: RELAY_TIMEOUT_MS,
        orElse: () => Effect.fail("the agent's sign-in listener didn't answer in 10 seconds"),
      }),
      Effect.catchTags({
        HttpClientError: () => Effect.fail("the agent's sign-in listener didn't answer"),
      }),
      Effect.scoped,
      Effect.provideService(HttpClient.TracerDisabledWhen, () => true),
    );

function relayedLanding(listener: URL, landed: URL): URL {
  const target = new URL(listener.href);
  target.search = landed.search;
  return target;
}

export class McpServers extends Context.Service<
  McpServers,
  {
    readonly list: (input: McpServersListInput) => Effect.Effect<McpServersList, McpServersError>;
    readonly add: (input: McpServerAddInput) => Effect.Effect<McpServersList, McpServersError>;
    readonly remove: (
      input: McpServerTargetInput,
    ) => Effect.Effect<McpServersList, McpServersError>;
    readonly setEnabled: (
      input: McpServerSetEnabledInput,
    ) => Effect.Effect<McpServersList, McpServersError>;
    readonly reconnect: (
      input: McpServerTargetInput,
    ) => Effect.Effect<McpServersList, McpServersError>;
    /** Starts an agent's sign-in to a server: `driver`'s, or the conversation's agent's. */
    readonly signIn: (
      input: McpServerSignInInput,
    ) => Effect.Effect<McpServerSignIn, McpServersError>;
    /** Replaces a server's environment or headers for every agent, keeping named values. */
    readonly update: (
      input: McpServerUpdateInput,
    ) => Effect.Effect<McpServersList, McpServersError>;
    /** Drops an agent's sign-in to a server: `driver`'s, or the conversation's agent's. */
    readonly signOut: (
      input: McpServerSignOutInput,
    ) => Effect.Effect<McpServersList, McpServersError>;
    /** Finishes a `paste` sign-in with the address the browser landed on. */
    readonly finishSignIn: (
      input: McpServerFinishSignInInput,
    ) => Effect.Effect<McpServersList, McpServersError>;
    /**
     * Finishes a `mate` sign-in from its landing on the sign-in page, found by
     * its OAuth `state`.
     */
    readonly landed: (url: URL) => Effect.Effect<void, McpServersError>;
    /**
     * Waits until a `mate` sign-in's landing is taken or refused, at most for the sign-in's
     * lifetime, and answers the list as it then stands: the receipt of a landing the browser
     * delivered to the sign-in page, not to the client.
     */
    readonly awaitSignIn: (
      input: McpServerAwaitSignInInput,
    ) => Effect.Effect<McpServersList, McpServersError>;
  }
>()("t3/zerops/mcp/McpServers") {}

/** A sign-in started and not yet landed. */
interface SignInFlow {
  readonly id: string;
  readonly name: string;
  /** The login signing in: one sign-in per login and server at a time. */
  readonly instanceId: ProviderInstanceId;
  readonly landing: McpSignInLanding;
  /** The authorization URL's `state`, which the landing must carry back. */
  readonly state: string | undefined;
  readonly start: McpSignInStart;
  readonly expiresAt: number;
  /** How its landing ended, once it did: what a client waiting on the sign-in hears. */
  readonly outcome: Deferred.Deferred<void, McpServersError>;
}

const NUDGE_TIMEOUT = "5 seconds";
/** A file an agent changed while Mate planned its change: plan again, this many times. */
const WRITE_ATTEMPTS = 3;

interface AgentServers {
  readonly store: McpAgentStore;
  readonly servers: ReadonlyArray<McpConfigServer>;
}

/** The servers the conversation's agent's plugins bring, the ones asking for the person first. */
export function mcpPluginServers(live: ReadonlyArray<McpLiveServer>): McpPluginServer[] {
  const rank = (state: McpPluginServer["state"]) =>
    state === "failed" || state === "needs-auth" ? 0 : 1;
  return live
    .flatMap((server) =>
      server.plugin === undefined
        ? []
        : [
            {
              name: server.plugin.server.slice(0, 200),
              plugin: server.plugin.name.slice(0, 200),
              state: server.state,
              ...(server.error !== undefined ? { error: server.error } : {}),
            },
          ],
    )
    .sort((a, b) => rank(a.state) - rank(b.state) || a.name.localeCompare(b.name));
}

/**
 * One entry per name across the agents, zcp's first, the rest by name. `live` is the
 * conversation's session, whose agent's state each entry carries; `running` is every agent's
 * logins, whether each runs, and what their sessions say of each login's sign-in
 * (`mcpLoginSignIn`).
 */
export function mergeMcpServers(
  agents: ReadonlyArray<AgentServers>,
  live:
    | { readonly driver: ProviderDriverKind; readonly servers: ReadonlyArray<McpLiveServer> }
    | undefined,
  running: ReadonlyArray<McpLoginLive> = [],
): McpServerEntry[] {
  const byName = new Map<
    string,
    {
      first: McpConfigServer;
      scopes: Set<string>;
      secretNames: Set<string>;
      auth: McpConfigServer["auth"];
      agents: McpServerAgent[];
    }
  >();
  for (const { store, servers } of agents) {
    for (const server of servers) {
      if (!isServerName(server.name)) continue;
      const liveServer =
        live?.driver === store.driver
          ? live.servers.find((candidate) => candidate.name === server.name)
          : undefined;
      const agent: McpServerAgent =
        liveServer !== undefined
          ? {
              driver: store.driver,
              state: liveServer.state,
              ...(liveServer.signedIn !== undefined ? { signedIn: liveServer.signedIn } : {}),
              ...(liveServer.error !== undefined ? { error: liveServer.error } : {}),
              ...(liveServer.tools !== undefined ? { tools: liveServer.tools } : {}),
            }
          : { driver: store.driver, state: server.enabled ? "configured" : "disabled" };
      const found = byName.get(server.name);
      if (found === undefined) {
        byName.set(server.name, {
          first: server,
          scopes: new Set([server.scope]),
          secretNames: new Set(server.secretNames),
          auth: server.auth,
          agents: [agent],
        });
      } else {
        found.scopes.add(server.scope);
        found.auth ??= server.auth;
        for (const secret of server.secretNames) found.secretNames.add(secret);
        found.agents.push(agent);
      }
    }
  }
  return [...byName.values()]
    .map(({ first, scopes, secretNames, auth, agents: listed }) => {
      const signing = {
        remote: first.transport.type !== "stdio",
        auth,
        headers: secretNames.size > 0 && first.transport.type !== "stdio",
      };
      const reportsOf = (login: McpLoginLive) =>
        login.sessions.flatMap((servers) => servers.filter((server) => server.name === first.name));
      const signsIn = mcpServerSignsIn(signing, running.flatMap(reportsOf));
      const serverAgents = listed.map((agent): McpServerAgent => {
        // A login with no running session has no say.
        const own = running.filter((login) => login.driver === agent.driver);
        const signIns = own.flatMap((login) => {
          const signIn = mcpLoginSignIn(signsIn, reportsOf(login));
          return signIn === undefined ? [] : [{ instanceId: login.instanceId, signIn }];
        });
        return {
          ...agent,
          ...(signIns.length === 0 ? {} : { signIns }),
          // Whether its logins run now and report at all, as the live side lists them.
          ...(own.length === 0
            ? {}
            : {
                logins: own.map(({ instanceId, running: runs }) => ({ instanceId, running: runs })),
                reportsState: own.some((login) => login.reports),
              }),
        };
      });
      // An installed agent without it, that couldn't take it as it is set up, says why.
      const cannot = agents.flatMap(({ store }) => {
        if (serverAgents.some((agent) => agent.driver === store.driver)) return [];
        const reason = store.cannot({ transport: first.transport, auth });
        return reason === null ? [] : [{ driver: store.driver, reason }];
      });
      return {
        name: McpServerName.make(first.name),
        transport: first.transport,
        managed: first.name === MANAGED_MCP_SERVER,
        scope: scopes.has("user") ? ("user" as const) : ("project" as const),
        ...(secretNames.size > 0 ? { secretNames: [...secretNames].toSorted() } : {}),
        ...(auth !== undefined ? { auth } : {}),
        ...(cannot.length > 0 ? { cannot } : {}),
        agents: serverAgents,
      };
    })
    .toSorted((a, b) =>
      a.managed !== b.managed ? (a.managed ? -1 : 1) : a.name.localeCompare(b.name),
    );
}

/**
 * Whether an agent here already has a server named `name`: one the list shows (`listed`), or one
 * it can't show, as Claude Code's WebSocket servers, that adding a server of that name would write
 * over (`unlisted`); `undefined` when the name is free.
 */
export function mcpServerNameHeld(
  agents: ReadonlyArray<{
    readonly store: McpAgentStore;
    readonly servers: ReadonlyArray<McpConfigServer>;
  }>,
  files: McpFiles,
  name: string,
): "listed" | "unlisted" | undefined {
  if (agents.some(({ servers }) => servers.some((found) => found.name === name))) return "listed";
  const unlisted = agents.some(({ store }) => {
    // A config that does not parse holds nothing to keep; the add refuses its agent on its own.
    try {
      return store.stored(files, name) !== undefined;
    } catch (cause) {
      if (cause instanceof McpConfigParseError) return false;
      throw cause;
    }
  });
  return unlisted ? "unlisted" : undefined;
}

/**
 * `edit`'s changes to an agent that lists the server `name`; none to one that holds it in a way
 * Mate can't show, as Claude Code's WebSocket servers, so Remove or Turn off never touches it.
 */
export function editListedServer(
  store: McpAgentStore,
  files: McpFiles,
  name: string,
  edit: () => ReadonlyArray<McpFileEdit>,
): ReadonlyArray<McpFileEdit> {
  return store.read(files).some((server) => server.name === name) ? edit() : [];
}

interface Loaded {
  readonly stores: ReadonlyArray<McpAgentStore>;
  readonly installed: ReadonlyArray<ProviderDriverKind>;
  readonly files: McpFiles;
}

/** One agent's planned change, or why it was left alone. */
type Planned =
  | { readonly store: McpAgentStore; readonly edits: ReadonlyArray<McpFileEdit> }
  | { readonly store: McpAgentStore; readonly refused: string };

/** The service over its sources: `layer` wires them from the server's config. */
export const make = Effect.fn("McpServers.make")(function* (options: McpServersOptions) {
  const { files, live } = options;
  const sessionThread = yield* currentProviderThread;
  const writes = yield* Semaphore.make(1);
  const configReads = yield* Semaphore.make(1);
  const adds = yield* makeMcpAdds(options.adds ?? memoryAddsFile);

  const fail = (operation: string, detail: string, cause?: unknown) =>
    new McpServersError({ operation, detail, ...(cause !== undefined ? { cause } : {}) });

  const loadStores = Effect.gen(function* () {
    const paths = yield* options.paths;
    const stores = makeMcpAgentStores(paths);
    const installed = yield* live.installedDrivers;
    const chosen = installed.flatMap((driver) => {
      const store = stores.get(driver);
      return store === undefined ? [] : [store];
    });
    const texts = new Map<string, string>();
    yield* Effect.forEach(
      [...new Set(chosen.flatMap((store) => store.paths))],
      (path) =>
        files.read(path).pipe(
          Effect.map((text) => {
            if (text !== undefined) texts.set(path, text);
          }),
        ),
      { concurrency: 8, discard: true },
    );
    return { stores: chosen, installed, files: texts } satisfies Loaded;
  });

  /** A store's servers; a config it cannot parse is left out of the list and named in the log. */
  const readAgents = (loaded: Loaded) =>
    Effect.forEach(loaded.stores, (store) =>
      Effect.gen(function* () {
        for (const problem of store.problems(loaded.files)) {
          yield* Effect.logWarning("An MCP config next to an agent's could not be read.", {
            driver: store.driver,
            path: problem.path,
            detail: problem.detail,
          });
        }
        try {
          return { store, servers: store.read(loaded.files) };
        } catch (cause) {
          yield* Effect.logWarning("An agent's MCP config could not be read.", {
            driver: store.driver,
            detail: describeMcpConfigRefusal(store.driver, cause),
          });
          return { store, servers: [] as ReadonlyArray<McpConfigServer> };
        }
      }),
    );

  /**
   * The agents' configs as they are now. They alone say which servers are set up, one read after
   * another, so an older read never replaces a newer one.
   */
  const configured = Effect.gen(function* () {
    const loaded = yield* loadStores;
    const agents = yield* readAgents(loaded);
    if (options.setUp !== undefined) {
      const servers = mergeMcpServers(agents, undefined);
      yield* tellMcpSetUp(options.setUp, servers, adds.shown(servers));
    }
    return { loaded, agents };
  }).pipe(configReads.withPermits(1));

  const list = (operation: string, threadId: ThreadId | undefined) =>
    Effect.gen(function* () {
      const { loaded, agents } = yield* configured;
      const session = yield* sessionThread(threadId);
      // Side by side: each bounds itself, and a sign-in's answer waits on both.
      const [liveState, running] = yield* Effect.all(
        [session === undefined ? Effect.undefined : live.status(session), live.statusAll],
        { concurrency: 2 },
      );
      const plugins = liveState === undefined ? [] : mcpPluginServers(liveState.servers);
      const servers = mergeMcpServers(agents, liveState, running);
      return {
        servers,
        agents: loaded.installed,
        ...(plugins.length > 0 ? { plugins } : {}),
        adds: adds.shown(servers),
      } satisfies McpServersList;
    }).pipe(Effect.withSpan(`McpServers.${operation}`));

  const cards = yield* makeMcpReady({
    engine: yield* mcpReadyEngine,
    adds,
    list: (threadId) => list("mcp.servers.ready", threadId),
    started: (threadId, name) =>
      Effect.flatMap(sessionThread(threadId), (session) =>
        session === undefined ? Effect.void : live.started(session, name),
      ),
  });
  /** The proposal cards' readiness, read apart from the press: the answer never waits on it. */
  const ready = {
    added: (proposal: string) => Effect.asVoid(Effect.forkDetach(cards.added(proposal))),
    changed: (name: string) => Effect.asVoid(Effect.forkDetach(cards.changed(name))),
  };

  yield* Effect.forkDetach(cards.resumed);
  // One read at the start: the attention learns which servers stand, and an add the restart cut
  // ends here once, so the conversation that proposed it still hears.
  if (options.setUp !== undefined || adds.cut()) {
    yield* Effect.forkDetach(
      list("mcp.servers.start", undefined).pipe(
        Effect.flatMap(({ servers }) => adds.settleCut(servers)),
        Effect.flatMap((added) => Effect.forEach(added, ready.added, { discard: true })),
        Effect.catch((error) =>
          Effect.logWarning("zerops mcp: the servers could not be read at the start", {
            detail: error.detail,
          }),
        ),
      ),
    );
  }

  /** Each agent's edits, or the sentence that says why its config was left alone. */
  const plan = (
    stores: ReadonlyArray<McpAgentStore>,
    edit: (store: McpAgentStore) => ReadonlyArray<McpFileEdit>,
  ): Planned[] =>
    stores.map((store) => {
      try {
        return { store, edits: edit(store) };
      } catch (cause) {
        return { store, refused: describeMcpConfigRefusal(store.driver, cause) };
      }
    });

  /**
   * A change to every agent's config: planned from the files as they are,
   * written under Claude Code's lock, and planned again when an agent wrote
   * one of them meanwhile. The agents that refused are named after the ones
   * that took it; none taking it is the change's failure.
   */
  const change = (input: {
    readonly operation: string;
    readonly name: string;
    /** The past tense the sentence uses: "added", "removed", "turned off". */
    readonly done: string;
    /** Refusals before any file is read again, on the first attempt only. */
    readonly check: (loaded: Loaded, attempt: number) => Effect.Effect<void, McpServersError>;
    readonly edit: (store: McpAgentStore, loaded: Loaded) => ReadonlyArray<McpFileEdit>;
    readonly nudge: (store: McpAgentStore) => McpConfigChange;
    readonly threadId: ThreadId | undefined;
  }) =>
    writes.withPermits(1)(
      Effect.gen(function* () {
        const paths = yield* options.paths;
        const attempt = (index: number): Effect.Effect<Planned[], McpServersError> =>
          Effect.gen(function* () {
            const loaded = yield* loadStores;
            yield* input.check(loaded, index);
            const planned = plan(loaded.stores, (store) => input.edit(store, loaded));
            for (const entry of planned) {
              if (!("edits" in entry)) continue;
              for (const edit of entry.edits) {
                yield* files.write(edit.path, edit.text, loaded.files.get(edit.path));
              }
            }
            return planned;
          }).pipe(
            Effect.catchTags({
              McpFileConflict: (conflict: McpFileConflict) =>
                index + 1 < WRITE_ATTEMPTS
                  ? attempt(index + 1)
                  : Effect.fail(
                      fail(
                        input.operation,
                        `${conflict.path} kept changing while Mate wrote it. Try again in a moment.`,
                      ),
                    ),
            }),
          );
        const planned = yield* files.locked(paths.claudeConfigs, attempt(0));
        const took = planned.filter(
          (entry): entry is Extract<Planned, { edits: unknown }> =>
            "edits" in entry && entry.edits.length > 0,
        );
        yield* Effect.forEach(
          took,
          ({ store }) => live.configChanged(store.driver, input.nudge(store)),
          { concurrency: "unbounded", discard: true },
        ).pipe(Effect.timeout(NUDGE_TIMEOUT), Effect.ignore);
        const refused = planned.flatMap((entry) => ("refused" in entry ? [entry.refused] : []));
        if (refused.length > 0) {
          const lead =
            took.length > 0
              ? `${input.name} was ${input.done} for ${listWords(took.map(({ store }) => agentName(store.driver)))}, not for the rest. `
              : "";
          return yield* fail(input.operation, `${lead}${refused.join(" ")}`);
        }
        return yield* list(input.operation, input.threadId);
      }),
    );

  /** The agents' servers of this name, refusing zcp's, an unknown one, and one only the repo holds. */
  const target = (operation: string, name: string) => (loaded: Loaded, index: number) =>
    Effect.gen(function* () {
      if (name === MANAGED_MCP_SERVER) {
        return yield* fail(operation, "Zerops' own server can't be changed here.");
      }
      if (index > 0) return;
      const agents = yield* readAgents(loaded);
      const found = agents.flatMap(({ servers }) =>
        servers.filter((server) => server.name === name),
      );
      if (found.length === 0) {
        return yield* fail(operation, `There is no server named ${name}.`);
      }
      if (found.every((server) => server.scope === "project")) {
        return yield* fail(
          operation,
          `${name} is set up in the project's .mcp.json, so it is changed there, not here.`,
        );
      }
    });

  const add: McpServers["Service"]["add"] = (input) => {
    const operation = "mcp.servers.add";
    // A command takes an environment, a URL takes headers; never the other.
    const server: McpServerAddInput =
      input.transport.type === "stdio"
        ? {
            name: input.name,
            transport: input.transport,
            ...(input.env ? { env: input.env } : {}),
          }
        : {
            name: input.name,
            transport: input.transport,
            // An API key is one more header; the rest of a sign-in is each agent's to write.
            ...(input.headers || input.auth?.kind === "header"
              ? {
                  headers: {
                    ...input.headers,
                    ...(input.auth?.kind === "header"
                      ? { [input.auth.name]: input.auth.value }
                      : {}),
                  },
                }
              : {}),
            ...(input.auth !== undefined && input.auth.kind !== "header"
              ? { auth: input.auth }
              : {}),
          };
    const added = change({
      operation,
      name: input.name,
      done: "added",
      threadId: input.threadId,
      check: (loaded, index) =>
        Effect.gen(function* () {
          if (input.name === MANAGED_MCP_SERVER) {
            return yield* fail(operation, "Zerops' own server can't be changed here.");
          }
          const support = mcpAgentSupport(
            loaded.stores.map((store) => store.driver),
            server,
          );
          if (support.blocked !== null) {
            const reasons = support.refused.map((item) => item.message);
            return yield* fail(operation, [support.blocked, ...reasons].join(" "));
          }
          // A later attempt finds the server its first one already wrote somewhere.
          if (index > 0) return;
          const held = mcpServerNameHeld(yield* readAgents(loaded), loaded.files, input.name);
          if (held === "listed") {
            return yield* fail(operation, `A server named ${input.name} is already set up.`);
          }
          if (held === "unlisted") {
            return yield* fail(
              operation,
              `A server named ${input.name} is already set up in a way Mate can't show. Choose another name.`,
            );
          }
          // The name is free: a card still waiting on it lost its server to a removal a restart cut.
          yield* adds.removed(input.name);
        }),
      // An agent that can't use it is left out, and the list says why.
      edit: (store, loaded) =>
        store.cannot(server) === null ? store.add(loaded.files, server) : [],
      nudge: (store) => ({ kind: "added", name: server.name, entry: store.entry(server) }),
    });
    const proposal = input.proposal;
    if (proposal === undefined) return added;
    // The list it answers with is read once the add has ended, so it says so.
    const listed = list(operation, input.threadId);
    return adds
      .run(proposal, input.name, added, listed, ready.added(proposal))
      .pipe(Effect.andThen(listed));
  };

  const remove: McpServers["Service"]["remove"] = (input) =>
    change({
      operation: "mcp.servers.remove",
      name: input.name,
      done: "removed",
      threadId: input.threadId,
      check: target("mcp.servers.remove", input.name),
      edit: (store, loaded) =>
        editListedServer(store, loaded.files, input.name, () =>
          store.remove(loaded.files, input.name),
        ),
      nudge: () => ({ kind: "removed", name: input.name }),
    }).pipe(Effect.tap(() => adds.removed(input.name)));

  const setEnabled: McpServers["Service"]["setEnabled"] = (input) =>
    change({
      operation: "mcp.servers.setEnabled",
      name: input.name,
      done: input.enabled ? "turned on" : "turned off",
      threadId: input.threadId,
      check: target("mcp.servers.setEnabled", input.name),
      edit: (store, loaded) =>
        editListedServer(store, loaded.files, input.name, () =>
          store.setEnabled(loaded.files, input.name, input.enabled),
        ),
      nudge: () => ({ kind: "enabled", name: input.name, enabled: input.enabled }),
    });

  const reconnect: McpServers["Service"]["reconnect"] = (input) =>
    Effect.gen(function* () {
      const operation = "mcp.servers.reconnect";
      const session = yield* sessionThread(input.threadId);
      if (session !== undefined && (yield* live.status(session)) !== undefined) {
        yield* live
          .reconnect(session, input.name)
          .pipe(
            Effect.mapError((error) =>
              fail(operation, `${input.name} could not reconnect: ${error.detail}`, error),
            ),
          );
      }
      yield* ready.changed(input.name);
      return yield* list(operation, input.threadId);
    });

  const newId = options.newId ?? Effect.die("No sign-in names here.");
  const ended = (name: string) =>
    `This sign-in to ${name} has ended. Press Sign in to start again.`;
  /**
   * The sign-ins still waiting for their landing, whose outcome is pending: one leaves it the
   * moment it ends (landed, refused, replaced or expired), so a press only ever joins one that
   * can still take a landing.
   */
  const flows = new Map<string, SignInFlow>();
  /** Every sign-in started, landed or not, until it expires: what a waiter finds. */
  const startedFlows = new Map<string, SignInFlow>();
  const liveFlows = Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    for (const [id, flow] of startedFlows) if (flow.expiresAt <= now) startedFlows.delete(id);
    for (const [id, flow] of flows) {
      if (flow.expiresAt > now) continue;
      flows.delete(id);
      yield* Deferred.fail(flow.outcome, fail("mcp.servers.signIn", ended(flow.name)));
    }
    return flows;
  });

  /**
   * The press under way for each login and server, until it answers: a press meanwhile hears its
   * answer rather than queuing behind it, so two presses at once answer as fast as one.
   */
  const pressing = new Map<string, Deferred.Deferred<McpServerSignIn, McpServersError>>();
  const pressOnce = (
    instanceId: ProviderInstanceId,
    name: string,
    press: Effect.Effect<McpServerSignIn, McpServersError>,
  ) =>
    Effect.suspend(() => {
      const key = `${instanceId}\u0000${name}`;
      const first = pressing.get(key);
      if (first !== undefined) return Deferred.await(first);
      const answer = Deferred.makeUnsafe<McpServerSignIn, McpServersError>();
      pressing.set(key, answer);
      // Whole, so a press that joined always hears an answer, and a sign-in started or a held
      // one's refresh is never cut off; bounded by the agent's start (15 s) and the refresh (10 s).
      return Effect.uninterruptible(
        press.pipe(
          Effect.onExit((exit) => {
            pressing.delete(key);
            return Deferred.done(answer, exit);
          }),
        ),
      );
    });

  const signIn: McpServers["Service"]["signIn"] = (input) =>
    Effect.gen(function* () {
      const operation = "mcp.servers.signIn";
      const session = yield* sessionThread(input.threadId);
      const instanceId =
        input.instanceId ?? (session === undefined ? undefined : yield* live.instanceOf(session));
      if (instanceId === undefined) {
        return yield* fail(
          operation,
          "Open a conversation with this Mate first: its agent is the one that signs in.",
        );
      }
      return yield* pressOnce(
        instanceId,
        input.name,
        Effect.gen(function* () {
          const open = yield* liveFlows;
          const waiting = [...open.values()].find(
            (flow) => flow.name === input.name && flow.instanceId === instanceId,
          );
          // A sign-in whose session ended can't take a landing any more: a new one replaces it.
          if (waiting !== undefined && (yield* waiting.start.live)) {
            return {
              kind: "open",
              url: waiting.start.url,
              landing: waiting.landing,
              flow: waiting.id,
            } as const;
          }
          if (waiting !== undefined) {
            open.delete(waiting.id);
            yield* Deferred.fail(waiting.outcome, fail(operation, ended(input.name)));
          }
          return yield* startSignIn(operation, input.name, { session, instanceId });
        }),
      );
    });

  const startSignIn = (
    operation: string,
    name: McpServerSignInInput["name"],
    who: { readonly session: ThreadId | undefined; readonly instanceId: ProviderInstanceId },
  ) =>
    Effect.gen(function* () {
      const { started } = yield* live
        .signIn({ name, threadId: who.session, instanceId: who.instanceId }, options.signInPage)
        .pipe(
          Effect.mapError((error) =>
            fail(operation, `${name} can't sign in: ${error.detail}`, error),
          ),
        );
      if (started.kind === "signed-in") {
        // Held already: the login's other sessions take it before the answer, as after a landing.
        yield* started.refresh;
        yield* ready.changed(name);
        return { kind: "signed-in" } as const;
      }
      // The server names its own sign-in page: only a web address is handed to a browser.
      const refused = mcpSignInPageRefusal(started.url);
      if (refused !== null) {
        return yield* fail(operation, `${name} can't sign in: ${refused}.`);
      }
      const page = options.signInPage === undefined ? undefined : new URL(options.signInPage).href;
      const landing: McpSignInLanding =
        page !== undefined && redirectOf(started.url) === page ? "mate" : "paste";
      const open = yield* liveFlows;
      const id = yield* newId;
      const flow: SignInFlow = {
        id,
        name,
        instanceId: who.instanceId,
        landing,
        state: new URL(started.url).searchParams.get("state") ?? undefined,
        start: started,
        expiresAt: (yield* Clock.currentTimeMillis) + SIGN_IN_TTL_MS,
        outcome: yield* Deferred.make<void, McpServersError>(),
      };
      open.set(id, flow);
      startedFlows.set(id, flow);
      return { kind: "open", url: started.url, landing, flow: id } as const;
    });

  /**
   * One landing, once: the sign-in ends with it whether the agent takes it or not, and a client
   * waiting on it (`awaitSignIn`) hears how. An address from another sign-in is not this one's
   * landing: this one waits on.
   */
  const complete = (operation: string, flow: SignInFlow, landed: URL) =>
    Effect.gen(function* () {
      const refuse = (detail: string) => fail(operation, `${flow.name} didn't sign in: ${detail}`);
      if (flow.state !== undefined && landed.searchParams.get("state") !== flow.state) {
        return yield* refuse("that address belongs to a different sign-in.");
      }
      flows.delete(flow.id);
      // Once the landing is taken nothing stops the rest: a closed landing tab or a dropped
      // connection still lets the agent store the token, every session take it and the waiter
      // hear how the sign-in ended. Each step is bounded (relay 10 s, finish 45 s, settle 10 s).
      yield* Effect.uninterruptible(
        handOver(flow, landed, refuse).pipe(
          Effect.andThen(settle(flow)),
          Effect.andThen(ready.changed(flow.name)),
          Effect.onExit((exit) => Deferred.done(flow.outcome, exit)),
        ),
      );
    });

  /** The landing handed to the agent, until it holds the token. */
  const handOver = (flow: SignInFlow, landed: URL, refuse: (detail: string) => McpServersError) =>
    Effect.gen(function* () {
      if (!landed.searchParams.has("code")) return yield* refuse(`${landingRefusal(landed)}.`);
      const listener = flow.start.listener;
      if (listener !== undefined) {
        if (options.relay === undefined) return yield* refuse("this Mate can't reach the agent.");
        // A listener that turned the landing away leaves the agent's own reason, where it says one.
        yield* options
          .relay(relayedLanding(listener, landed))
          .pipe(
            Effect.catch((detail) =>
              (flow.start.refused ?? Effect.undefined).pipe(
                Effect.flatMap((reason) => Effect.fail(refuse(`${reason ?? detail}.`))),
              ),
            ),
          );
      }
      yield* flow.start.finish(landed).pipe(
        Effect.timeoutOrElse({
          duration: SIGN_IN_FINISH_TIMEOUT_MS,
          orElse: () =>
            Effect.fail({
              detail: `the agent did not finish in ${String(SIGN_IN_FINISH_TIMEOUT_MS / 1000)} seconds`,
            }),
        }),
        Effect.mapError((error) => refuse(`${error.detail}.`)),
      );
    });

  /**
   * The token is stored: the sign-in is done. Before the list is read, the login's other
   * sessions take the token and the signing session's server comes back from it, side by side
   * and each on its own bound, so the card never offers this login Sign in again. Past a bound
   * the list is read as it stands, the sign-in done all the same.
   */
  const settle = (flow: SignInFlow) =>
    Effect.gen(function* () {
      const settled = flow.start.settled.pipe(
        Effect.timeout(SIGN_IN_SETTLE_TIMEOUT_MS),
        Effect.ignore,
      );
      yield* Effect.all([flow.start.refresh, settled], { concurrency: 2, discard: true });
    });

  const finishSignIn: McpServers["Service"]["finishSignIn"] = (input) =>
    Effect.gen(function* () {
      const operation = "mcp.servers.finishSignIn";
      const flow = (yield* liveFlows).get(input.flow);
      if (flow === undefined || flow.name !== input.name) {
        return yield* fail(operation, ended(input.name));
      }
      let landed: URL;
      try {
        landed = new URL(input.landed);
      } catch {
        return yield* fail(operation, "Paste the whole address from the browser's address bar.");
      }
      // An address with no code is no landing: the sign-in waits on, for the person to paste again.
      if (!landed.searchParams.has("code")) {
        return yield* fail(operation, `${flow.name} didn't sign in: ${landingRefusal(landed)}.`);
      }
      yield* complete(operation, flow, landed);
      return yield* list(operation, input.threadId);
    });

  const landed: McpServers["Service"]["landed"] = (url) =>
    Effect.gen(function* () {
      const operation = "mcp.servers.landed";
      const state = url.searchParams.get("state");
      const flow = [...(yield* liveFlows).values()].find(
        (candidate) => candidate.landing === "mate" && state !== null && candidate.state === state,
      );
      if (flow === undefined) {
        return yield* fail(operation, "This Mate isn't waiting for this sign-in any more.");
      }
      // The client that started it waits on this (`awaitSignIn`), as the page's reader does.
      yield* complete(operation, flow, url);
    });

  const awaitSignIn: McpServers["Service"]["awaitSignIn"] = (input) =>
    Effect.gen(function* () {
      const operation = "mcp.servers.awaitSignIn";
      yield* liveFlows;
      const flow = startedFlows.get(input.flow);
      if (flow === undefined || flow.name !== input.name) {
        return yield* fail(operation, ended(input.name));
      }
      // Its lifetime, and the most a landing at its last moment takes to finish (`complete`).
      const left = flow.expiresAt - (yield* Clock.currentTimeMillis);
      yield* Deferred.await(flow.outcome).pipe(
        Effect.timeoutOrElse({
          duration:
            Math.max(0, left) +
            RELAY_TIMEOUT_MS +
            SIGN_IN_FINISH_TIMEOUT_MS +
            SIGN_IN_SETTLE_TIMEOUT_MS,
          orElse: () => Effect.fail(fail(operation, ended(input.name))),
        }),
      );
      return yield* list(operation, input.threadId);
    });

  const update: McpServers["Service"]["update"] = (input) => {
    // Each agent's server as it will stand, for its running sessions.
    const changed = new Map<string, Readonly<Record<string, unknown>>>();
    return change({
      operation: "mcp.servers.update",
      name: input.name,
      done: "changed",
      threadId: input.threadId,
      check: target("mcp.servers.update", input.name),
      edit: (store, loaded) => {
        const server = store.read(loaded.files).find((found) => found.name === input.name);
        if (server === undefined || server.scope !== "user") return [];
        const stored = store.readSecrets(loaded.files, input.name);
        const values: Record<string, string> = { ...input.values };
        // An API key is a header, and a server reached by one signs in no other way.
        if (input.auth?.kind === "header") values[input.auth.name] = input.auth.value;
        for (const name of input.keep) {
          const kept = stored[name];
          if (kept !== undefined && !(name in values)) values[name] = kept;
        }
        for (const [name, from] of Object.entries(input.renamed ?? {})) {
          const kept = stored[from];
          if (kept !== undefined && !(name in values)) values[name] = kept;
        }
        const secrets = store.setSecrets(loaded.files, input.name, values);
        const auth: McpServerAuth | undefined =
          input.auth?.kind === "header" ? { kind: "none" } : input.auth;
        if (auth !== undefined) {
          const reason = store.cannot({ transport: server.transport, auth });
          if (reason !== null) throw new McpConfigUnsupported(reason);
        }
        // The sign-in is changed over the secrets' change, in the same files.
        const afterSecrets = new Map(loaded.files);
        for (const edit of secrets) afterSecrets.set(edit.path, edit.text);
        const authEdits = auth === undefined ? [] : store.setAuth(afterSecrets, input.name, auth);
        const edits = [
          ...secrets.filter((edit) => !authEdits.some((later) => later.path === edit.path)),
          ...authEdits,
        ];
        // Running sessions get the server as written, its on/off mark and own app included.
        const after = new Map(afterSecrets);
        for (const edit of authEdits) after.set(edit.path, edit.text);
        const written = store.stored(after, input.name);
        if (written !== undefined) changed.set(store.driver, written);
        return edits;
      },
      nudge: (store) => ({
        kind: "changed",
        name: input.name,
        entry: changed.get(store.driver) ?? {},
      }),
    }).pipe(Effect.tap(() => ready.changed(input.name)));
  };

  const signOut: McpServers["Service"]["signOut"] = (input) =>
    Effect.gen(function* () {
      const operation = "mcp.servers.signOut";
      const session = yield* sessionThread(input.threadId);
      if (session === undefined && input.instanceId === undefined) {
        return yield* fail(
          operation,
          "Open a conversation with this Mate first: its agent is the one that signs out.",
        );
      }
      // The login's other sessions drop the token before the list is read, each on its bound,
      // and a press gone meanwhile still leaves each of them refreshed.
      yield* Effect.uninterruptibleMask((restore) =>
        restore(
          live.signOut({ name: input.name, threadId: session, instanceId: input.instanceId }),
        ).pipe(Effect.flatMap((refresh) => refresh)),
      ).pipe(
        Effect.mapError((error) =>
          fail(operation, `${input.name} can't sign out: ${error.detail}`, error),
        ),
      );
      return yield* list(operation, input.threadId);
    });

  return {
    // An add a card asked for ends before the list says how it stands.
    list: (input) => Effect.andThen(adds.settled, list("mcp.servers.list", input.threadId)),
    signOut,
    update,
    add,
    remove,
    setEnabled,
    reconnect,
    signIn,
    finishSignIn,
    landed,
    awaitSignIn,
  } satisfies McpServers["Service"];
});

export const layer = Layer.effect(
  McpServers,
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    const settings = yield* ServerSettingsService;
    const live = yield* McpLive;
    const files = yield* nodeFileStore;
    const http = yield* HttpClient.HttpClient;
    const crypto = yield* SecureRandom.SecureRandom;
    const resolve =
      yield* Effect.context<Effect.Services<ReturnType<typeof resolveMcpAgentPaths>>>();
    return yield* make({
      files,
      live,
      adds: yield* nodeAddsFile(config.stateDir),
      setUp: yield* McpSetUp,
      signInPage: mcpSignInPage(config.zerops?.publicOrigin, config.basePath),
      newId: crypto.uuidV4().pipe(Effect.orDie),
      relay: relayToListener(http),
      paths: settings.getSettings.pipe(
        Effect.mapError(
          (cause) =>
            new McpServersError({
              operation: "mcp.servers.paths",
              detail: "The server's settings could not be read.",
              cause,
            }),
        ),
        Effect.flatMap((current) =>
          resolveMcpAgentPaths({
            homeDir: config.homeDir,
            cwd: config.cwd,
            env: process.env,
            settings: current,
          }),
        ),
        Effect.provide(resolve),
      ),
    });
  }),
);

/**
 * The service with its live side: provided beside the Zerops feeds in
 * `server.ts`, on top of the provider runtime it asks for live state.
 */
export const McpServersLayerLive = layer.pipe(
  Layer.provide(McpLiveModule.layer),
  Layer.provide(McpSetUpLive),
);
