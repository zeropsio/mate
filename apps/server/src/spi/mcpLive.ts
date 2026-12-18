/**
 * mcpLive — how a running session's MCP servers stand, as its agent reports
 * them, and the nudges that reach it after the MCP tab changed a config.
 *
 * The drivers carry one optional, additive hook (`ProviderAdapterShape.mcp`)
 * built here from the few native calls each agent has, so the mapping and the
 * routing stay owned and a port of a driver only has to keep those calls:
 *
 * - Claude Code: the SDK query's `mcpServerStatus()`, `reconnectMcpServer`,
 *   `toggleMcpServer` (the toggle also persists the project's disabled list),
 *   and `setMcpServers` for a server added while a conversation runs.
 * - Codex: the app-server's `mcpServerStatus/list` for the thread and
 *   `config/mcpServer/reload`, which re-reads `config.toml` — the nudge after
 *   every write, and the closest it has to a reconnect.
 * - OpenCode: its server's `/mcp` status, `connect`, `disconnect`, and `add`
 *   for a server added while it runs.
 * - The ACP agents (Grok Build, Antigravity) carry no hook: `configured`.
 *
 * @module spi/mcpLive
 */
import type { ProviderDriverKind, ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { ProviderInstanceRegistry } from "../provider/Services/ProviderInstanceRegistry.ts";
import { ProviderRegistry } from "../provider/Services/ProviderRegistry.ts";
import {
  type McpConfigChange,
  type McpLiveServer,
  type McpRefresh,
  type McpSignedIn,
  type McpSignInStart,
  LIVE_CALL_TIMEOUT_SECONDS,
  NOT_RUNNING,
  type ProviderAdapterMcp,
  ProviderMcpError,
  signingLogin,
} from "./mcpControl.ts";

export * from "./mcpControl.ts";

// ── Routing ──────────────────────────────────────────────────────────────

/**
 * Whose sign-in: the login (provider instance) `instanceId`'s, through the
 * conversation's session when it runs on that login and through any running
 * session of it otherwise; with no `instanceId`, the conversation's login's.
 */
export interface McpSignInTarget {
  readonly name: string;
  readonly threadId: ThreadId | undefined;
  readonly instanceId: ProviderInstanceId | undefined;
}

/**
 * What one login's running sessions report. Each login keeps its own token
 * store: a Claude login its own `CLAUDE_CONFIG_DIR`, OpenCode its own home,
 * a Codex login a shadow home whose `.credentials.json` is linked to the
 * shared home's only when that file existed as the shadow was laid
 * (`materializeCodexShadowHome`), so no two logins are known to share one.
 */
export interface McpLoginLive {
  readonly instanceId: ProviderInstanceId;
  readonly driver: ProviderDriverKind;
  /** Whether a session of the login runs now, any conversation's, as its adapter lists them. */
  readonly running: boolean;
  /** Whether its agent reports its servers' states (it carries `ProviderAdapterMcp`). */
  readonly reports: boolean;
  /** Each running session's servers that answered, once per shared connection. */
  readonly sessions: ReadonlyArray<ReadonlyArray<McpLiveServer>>;
}

/** The live side of the MCP tab, across every configured provider instance. */
export class McpLive extends Context.Service<
  McpLive,
  {
    /** The thread's running session: its driver and its servers; `undefined` when none runs. */
    readonly status: (
      threadId: ThreadId,
    ) => Effect.Effect<
      | { readonly driver: ProviderDriverKind; readonly servers: ReadonlyArray<McpLiveServer> }
      | undefined
    >;
    readonly reconnect: (threadId: ThreadId, name: string) => Effect.Effect<void, ProviderMcpError>;
    readonly setEnabled: (
      threadId: ThreadId,
      name: string,
      enabled: boolean,
    ) => Effect.Effect<void, ProviderMcpError>;
    /** Every login here: whether a session of it runs, and what its sessions report. */
    readonly statusAll: Effect.Effect<ReadonlyArray<McpLoginLive>>;
    /** The login the thread's running session runs on; `undefined` when none runs. */
    readonly instanceOf: (threadId: ThreadId) => Effect.Effect<ProviderInstanceId | undefined>;
    /** Starts a login's own sign-in to a server (`ProviderAdapterMcp.signIn`). */
    readonly signIn: (
      target: McpSignInTarget,
      redirectUri: string | undefined,
    ) => Effect.Effect<
      {
        readonly instanceId: ProviderInstanceId;
        readonly started: McpSignInStart | McpSignedIn;
      },
      ProviderMcpError
    >;
    /**
     * Drops a login's sign-in to a server (`ProviderAdapterMcp.signOut`): the
     * refresh of its other sessions, to run after.
     */
    readonly signOut: (target: McpSignInTarget) => Effect.Effect<McpRefresh, ProviderMcpError>;
    /** The drivers installed here, each once: the agents an added server is written for. */
    readonly installedDrivers: Effect.Effect<ReadonlyArray<ProviderDriverKind>>;
    /**
     * Answers once the thread's running session has server `name` up, where its agent says when
     * a server it is starting comes up (`ProviderAdapterMcp.started`), within the refresh bound;
     * at once otherwise.
     */
    readonly started: (threadId: ThreadId, name: string) => Effect.Effect<void>;
    /** Every running session of every instance of `driver`, best effort. */
    readonly configChanged: (
      driver: ProviderDriverKind,
      change: McpConfigChange,
    ) => Effect.Effect<void>;
  }
>()("t3/spi/mcpLive") {}

const answeredInTime = <A>(effect: Effect.Effect<A, ProviderMcpError>) =>
  effect.pipe(
    Effect.timeoutOrElse({
      duration: Duration.seconds(LIVE_CALL_TIMEOUT_SECONDS),
      orElse: () =>
        Effect.fail(
          new ProviderMcpError({
            detail: `the agent did not answer in ${String(LIVE_CALL_TIMEOUT_SECONDS)} seconds`,
          }),
        ),
    }),
  );

export const layer = Layer.effect(
  McpLive,
  Effect.gen(function* () {
    const registry = yield* ProviderInstanceRegistry;
    const providers = yield* ProviderRegistry;
    const running = Effect.fn("McpLive.running")(function* (threadId: ThreadId) {
      for (const instance of yield* registry.listInstances) {
        if (yield* instance.adapter.hasSession(threadId)) return instance;
      }
      return undefined;
    });
    /**
     * Runs `act` through the login the target names: the conversation's
     * session where it runs on that login, else any running session of it.
     */
    const throughLogin = <A>(
      target: McpSignInTarget,
      act: (
        hook: ProviderAdapterMcp,
        threadId: ThreadId | undefined,
      ) => Effect.Effect<A, ProviderMcpError>,
    ) =>
      Effect.gen(function* () {
        const own = target.threadId === undefined ? undefined : yield* running(target.threadId);
        const signing = signingLogin(target, own, yield* registry.listInstances);
        const hook = signing?.login.adapter.mcp;
        if (signing === undefined || hook === undefined) return yield* NOT_RUNNING;
        return {
          instanceId: signing.login.instanceId,
          value: yield* act(hook, signing.threadId),
        };
      });
    const hookOf = (threadId: ThreadId) =>
      running(threadId).pipe(
        Effect.flatMap((instance) =>
          instance?.adapter.mcp === undefined
            ? Effect.fail(NOT_RUNNING)
            : Effect.succeed(instance.adapter.mcp),
        ),
      );
    return {
      status: (threadId) =>
        Effect.gen(function* () {
          const instance = yield* running(threadId);
          const hook = instance?.adapter.mcp;
          if (instance === undefined || hook === undefined) return undefined;
          const servers = yield* hook.status(threadId);
          return servers === undefined ? undefined : { driver: instance.driverKind, servers };
        }),
      reconnect: (threadId, name) =>
        hookOf(threadId).pipe(
          Effect.flatMap((hook) => answeredInTime(hook.reconnect(threadId, name))),
        ),
      setEnabled: (threadId, name, enabled) =>
        hookOf(threadId).pipe(
          Effect.flatMap((hook) => answeredInTime(hook.setEnabled(threadId, name, enabled))),
        ),
      statusAll: registry.listInstances.pipe(
        Effect.flatMap((instances) =>
          Effect.forEach(
            instances,
            (instance) => {
              const hook = instance.adapter.mcp;
              return Effect.all(
                [
                  Effect.map(instance.adapter.listSessions(), (sessions) =>
                    sessions.some((session) => session.status !== "closed"),
                  ),
                  hook === undefined ? Effect.succeed([]) : hook.statusAll,
                ],
                { concurrency: 2 },
              ).pipe(
                Effect.map(([running, sessions]): McpLoginLive => ({
                  instanceId: instance.instanceId,
                  driver: instance.driverKind,
                  running,
                  reports: hook !== undefined,
                  sessions,
                })),
              );
            },
            { concurrency: "unbounded" },
          ),
        ),
      ),
      started: (threadId, name) =>
        running(threadId).pipe(
          Effect.flatMap(
            (instance) => instance?.adapter.mcp?.started?.(threadId, name) ?? Effect.void,
          ),
        ),
      instanceOf: (threadId) =>
        running(threadId).pipe(Effect.map((instance) => instance?.instanceId)),
      signIn: (target, redirectUri) =>
        throughLogin(target, (hook, threadId) =>
          hook.signIn === undefined
            ? Effect.fail(
                new ProviderMcpError({
                  detail: "This agent can't sign in to MCP servers from Mate.",
                }),
              )
            : answeredInTime(hook.signIn(threadId, target.name, redirectUri)),
        ).pipe(Effect.map(({ instanceId, value }) => ({ instanceId, started: value }))),
      signOut: (target) =>
        throughLogin(target, (hook, threadId) =>
          hook.signOut === undefined
            ? Effect.fail(
                new ProviderMcpError({
                  detail: "This agent can't sign out of MCP servers from Mate.",
                }),
              )
            : answeredInTime(hook.signOut(threadId, target.name)),
        ).pipe(Effect.map(({ value }) => value)),
      installedDrivers: providers.getProviders.pipe(
        Effect.map((snapshots) => [
          ...new Set(snapshots.filter((snapshot) => snapshot.installed).map((s) => s.driver)),
        ]),
      ),
      configChanged: (driver, change) =>
        registry.listInstances.pipe(
          Effect.flatMap((instances) =>
            Effect.forEach(
              instances.filter((instance) => instance.driverKind === driver),
              (instance) => instance.adapter.mcp?.configChanged(change) ?? Effect.void,
              { concurrency: "unbounded", discard: true },
            ),
          ),
        ),
    } satisfies McpLive["Service"];
  }),
);
