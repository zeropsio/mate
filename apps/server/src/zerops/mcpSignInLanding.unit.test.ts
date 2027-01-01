import { expect, it } from "@effect/vitest";
import {
  McpServerName,
  ProviderDriverKind,
  ProviderInstanceId,
  ThreadId,
  type McpServersList,
} from "@t3tools/contracts";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Cause from "effect/Cause";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import { FetchHttpClient } from "effect/http";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../config.ts";
import { MateEngine } from "../engine/MateEngine.ts";
import { inertMateEngine } from "../engine/testing/inertEngine.ts";
import * as ServerSettings from "../serverSettings.ts";
import {
  codexMcpControl,
  makeCodexMcpReadiness,
  McpLive,
  type CodexMcpReadiness,
  type CodexMcpRuntime,
  type McpSignInTarget,
} from "../spi/mcpLive.ts";
import * as McpServers from "./mcp/McpServers.ts";
import type { McpFileStore } from "./mcp/mcpFileStore.ts";
import { McpSetUpLive } from "./mcp/mcpSetUp.ts";
import { resolveZeropsEnvironment } from "./ZeropsEnvironment.ts";

const origin = "https://mate.example";
const page = `${origin}/mcp/oauth/callback`;
const name = McpServerName.make("figma");
const threadId = ThreadId.make("thread-1");

const mainLogin = ProviderInstanceId.make("claudeAgent");

/**
 * The service on a Zerops container with a public origin, its agent's sign-in held open at its
 * landing (`entered`, `release`), and the start of the `held` login's sign-in held until `started`.
 */
const signingIn = Effect.gen(function* () {
  const entered = yield* Deferred.make<void>();
  const release = yield* Deferred.make<void>();
  const starting = yield* Deferred.make<void>();
  const started = yield* Deferred.make<void>();
  let state = 0;
  /** Whether the session each sign-in runs through still runs. */
  const session = { runs: true };
  /** Each sign-in the service asked an agent to start. */
  const targets: McpSignInTarget[] = [];
  /** The login whose sign-in start is held; with `signedIn`, the login holds the sign-in already. */
  const held: { instanceId: ProviderInstanceId | undefined; signedIn: boolean } = {
    instanceId: undefined,
    signedIn: false,
  };
  const live = Layer.mock(McpLive)({
    installedDrivers: Effect.succeed([]),
    status: () => Effect.succeed(undefined),
    statusAll: Effect.succeed([]),
    instanceOf: () => Effect.succeed(mainLogin),
    signIn: (target) =>
      Effect.gen(function* () {
        targets.push(target);
        if (held.instanceId !== undefined && target.instanceId === held.instanceId) {
          yield* Deferred.succeed(starting, undefined);
          yield* Deferred.await(started);
        }
        state += 1;
        if (held.signedIn) {
          return {
            instanceId: target.instanceId ?? mainLogin,
            started: { kind: "signed-in" as const, refresh: Effect.void },
          };
        }
        const authorize = new URL("https://figma.example/oauth/authorize");
        authorize.searchParams.set("redirect_uri", page);
        authorize.searchParams.set("state", `s${String(state)}`);
        return {
          instanceId: target.instanceId ?? mainLogin,
          started: {
            kind: "open" as const,
            url: authorize.href,
            finish: () =>
              Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release))),
            live: Effect.sync(() => session.runs),
            refresh: Effect.void,
            settled: Effect.void,
          },
        };
      }),
  });
  const config = Layer.effect(
    ServerConfig.ServerConfig,
    Effect.map(ServerConfig.ServerConfig, (base) => ({
      ...base,
      zerops: resolveZeropsEnvironment({
        projectId: "p1",
        apiHost: undefined,
        publicOrigin: origin,
      }),
    })),
  ).pipe(Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "mcp-sign-in-" })));
  const mcp = yield* McpServers.McpServers.pipe(
    Effect.provide(
      McpServers.layer.pipe(
        Layer.provide(live),
        Layer.provide(McpSetUpLive),
        Layer.provide(
          Layer.succeed(MateEngine, { ...inertMateEngine, generation: () => Effect.succeed(1) }),
        ),
        Layer.provide(FetchHttpClient.layer),
        Layer.provide(SecureRandom.layerWebCrypto),
        Layer.provide(ServerSettings.layerTest()),
        Layer.provide(config),
        Layer.provide(NodeServices.layer),
      ),
    ),
  );
  return { mcp, entered, release, targets, session, held, starting, started };
});

const landing = (state: string, query: Readonly<Record<string, string>>) => {
  const url = new URL(page);
  url.searchParams.set("state", state);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return url;
};

// witness: apps/server/src/zerops/mcp/McpServers.ts | Effect.onExit((exit) => Deferred.done(flow.outcome, exit)), → Effect.onExit(() => Effect.void),
it.effect(
  "RH25: A sign-in that lands on the Mate's own page answers the client waiting on it once the agent took the landing, with the list as it then stands, or with the page's own refusal; breaks: the card and Tools stay at Sign in after the person signed in",
  () =>
    Effect.gen(function* () {
      const { mcp, entered, release } = yield* signingIn;
      const first = yield* mcp.signIn({ name, threadId });
      expect(first).toMatchObject({ kind: "open", landing: "mate" });
      if (first.kind !== "open") return;
      const waiter = yield* Effect.forkChild(mcp.awaitSignIn({ name, flow: first.flow, threadId }));
      const shown = yield* Effect.forkChild(mcp.landed(landing("s1", { code: "c1" })));
      yield* Deferred.await(entered);
      expect(waiter.pollUnsafe()).toBeUndefined();
      yield* Deferred.succeed(release, undefined);
      yield* Fiber.join(shown);
      yield* TestClock.adjust("12 minutes");
      expect(yield* Fiber.await(waiter)).toEqual(Exit.succeed(yield* mcp.list({ threadId })));

      const second = yield* mcp.signIn({ name, threadId });
      if (second.kind !== "open") return;
      const refusedWaiter = yield* Effect.forkChild(
        mcp.awaitSignIn({ name, flow: second.flow, threadId }),
      );
      const refused = yield* Effect.flip(mcp.landed(landing("s2", { error: "access_denied" })));
      yield* TestClock.adjust("12 minutes");
      const heard = yield* Fiber.await(refusedWaiter);
      expect(Exit.isFailure(heard) ? Cause.squash(heard.cause) : heard).toBe(refused);
    }),
);

// witness: apps/server/src/zerops/mcp/McpServers.ts | (flow) => flow.name === input.name && flow.instanceId === instanceId, → (flow) => flow.name === input.name && flow.instanceId !== instanceId,
it.effect(
  "RH-SIGNINJOIN: Sign in for a login no conversation runs signs that login in, a second press while its sign-in waits answers with the same page rather than starting another, and a press after the session it ran through ended starts a new one; breaks: the first page's landing is refused as another sign-in's, a crew's login can't be signed in, or a press keeps handing out a dead page",
  () =>
    Effect.gen(function* () {
      const { mcp, targets, session } = yield* signingIn;
      const crew = ProviderInstanceId.make("codex-crew");
      const first = yield* mcp.signIn({ name, instanceId: crew });
      const again = yield* mcp.signIn({ name, instanceId: crew });
      expect(again).toEqual(first);
      expect(targets).toEqual([{ name, threadId: undefined, instanceId: crew }]);
      session.runs = false;
      const fresh = yield* mcp.signIn({ name, instanceId: crew });
      expect([fresh.kind === "open" && first.kind === "open" && fresh.flow !== first.flow]).toEqual(
        [true],
      );
    }),
);

// witness: apps/server/src/zerops/mcp/McpServers.ts | const key = `${instanceId}\u0000${name}`; → const key = name;
it.effect(
  "RH-SIGNINLOCK: A press for a login and server made while that sign-in still starts waits for it and joins it, while a press for another login of the same server goes ahead; breaks: two sign-ins race and the first page's landing is refused, or one login's slow start holds every other",
  () =>
    Effect.gen(function* () {
      const { mcp, targets, held, starting, started } = yield* signingIn;
      const crew = ProviderInstanceId.make("codex-crew");
      held.instanceId = crew;
      const other = ProviderInstanceId.make("codex-other");
      // Detached: a press runs whole, so a case's end never waits on its held start.
      const first = yield* Effect.forkDetach(mcp.signIn({ name, instanceId: crew }));
      yield* Deferred.await(starting);
      const second = yield* Effect.forkChild(mcp.signIn({ name, instanceId: crew }));
      const elsewhere = yield* Effect.forkChild(mcp.signIn({ name, instanceId: other }));
      for (let turn = 0; turn < 20; turn += 1) yield* Effect.yieldNow;
      expect(elsewhere.pollUnsafe()?._tag).toBe("Success");
      yield* Deferred.succeed(started, undefined);
      expect(yield* Fiber.join(second)).toEqual(yield* Fiber.join(first));
      expect(targets.map((target) => target.instanceId)).toEqual([crew, other]);
    }),
);

// witness: apps/server/src/zerops/mcp/McpServers.ts | if (first !== undefined) return Deferred.await(first); → if (first === null) return Deferred.await(first);
it.effect(
  "RH-SIGNINPRESSES: A second press for a login that holds its sign-in already, made while the first press's start is under way, hears the first one's answer and starts nothing; breaks: the second press waits out the first and then signs in and refreshes again, past the client's deadline",
  () =>
    Effect.gen(function* () {
      const { mcp, targets, held, starting, started } = yield* signingIn;
      const crew = ProviderInstanceId.make("codex-crew");
      held.instanceId = crew;
      held.signedIn = true;
      const first = yield* Effect.forkDetach(mcp.signIn({ name, instanceId: crew }));
      yield* Deferred.await(starting);
      const second = yield* Effect.forkDetach(mcp.signIn({ name, instanceId: crew }));
      for (let turn = 0; turn < 20; turn += 1) yield* Effect.yieldNow;
      yield* Deferred.succeed(started, undefined);
      const answers = [yield* Fiber.join(first), yield* Fiber.join(second)];
      expect([answers, targets.length]).toEqual([
        [{ kind: "signed-in" }, { kind: "signed-in" }],
        1,
      ]);
    }),
);

// witness: apps/server/src/zerops/mcp/McpServers.ts | flows.delete(flow.id); → void flow.id;
it.effect(
  "RH-SIGNINRETRY: A press after a sign-in's landing was refused (the person cancelled at the provider) starts a new sign-in, and a client waiting on the new one waits for its landing; breaks: Continue after Cancel opens the dead page again and the card answers the old refusal at once",
  () =>
    Effect.gen(function* () {
      const { mcp, targets } = yield* signingIn;
      const first = yield* mcp.signIn({ name, threadId });
      yield* Effect.flip(mcp.landed(landing("s1", { error: "access_denied" })));
      const second = yield* mcp.signIn({ name, threadId });
      if (first.kind !== "open" || second.kind !== "open") return yield* Effect.die("no page");
      const waiter = yield* Effect.forkChild(
        mcp.awaitSignIn({ name, flow: second.flow, threadId }),
      );
      for (let turn = 0; turn < 20; turn += 1) yield* Effect.yieldNow;
      expect([second.flow !== first.flow, targets.length, waiter.pollUnsafe()]).toEqual([
        true,
        2,
        undefined,
      ]);
    }),
);

// witness: apps/server/src/zerops/mcp/McpServers.ts | yield* Deferred.fail(waiting.outcome, fail(operation, ended(input.name))); → yield* Effect.void;
it.effect(
  "RH-SIGNINREPLACED: A sign-in replaced by a new press, its session gone, tells the client waiting on it that it ended; breaks: the card waits on a sign-in that can never land until it expires",
  () =>
    Effect.gen(function* () {
      const { mcp, session } = yield* signingIn;
      const first = yield* mcp.signIn({ name, threadId });
      if (first.kind !== "open") return yield* Effect.die("no page");
      const waiter = yield* Effect.forkChild(mcp.awaitSignIn({ name, flow: first.flow, threadId }));
      session.runs = false;
      yield* mcp.signIn({ name, threadId });
      for (let turn = 0; turn < 20; turn += 1) yield* Effect.yieldNow;
      const heard = waiter.pollUnsafe();
      expect(
        heard !== undefined && Exit.isFailure(heard) ? Cause.squash(heard.cause) : heard,
      ).toMatchObject({
        detail: "This sign-in to figma has ended. Press Sign in to start again.",
      });
    }),
);

// witness: apps/server/src/zerops/mcp/McpServers.ts | if (!landed.searchParams.has("code")) { → if (false) {
it.effect(
  "RH-PASTEAGAIN: A pasted address that carries the sign-in's state but no code is refused and leaves the sign-in waiting, so the address pasted next signs in; breaks: one wrong paste ends the sign-in and the person must start over at the provider",
  () =>
    Effect.gen(function* () {
      const { mcp, release } = yield* signingIn;
      const started = yield* mcp.signIn({ name, threadId });
      if (started.kind !== "open") return yield* Effect.die("no page");
      const waiter = yield* Effect.forkChild(
        mcp.awaitSignIn({ name, flow: started.flow, threadId }),
      );
      const wrong = yield* Effect.flip(
        mcp.finishSignIn({ name, flow: started.flow, landed: landing("s1", {}).href, threadId }),
      );
      yield* Deferred.succeed(release, undefined);
      const right = yield* Effect.exit(
        mcp.finishSignIn({
          name,
          flow: started.flow,
          landed: landing("s1", { code: "c1" }).href,
          threadId,
        }),
      );
      for (let turn = 0; turn < 20; turn += 1) yield* Effect.yieldNow;
      const heard = waiter.pollUnsafe();
      expect([
        wrong.detail,
        Exit.isSuccess(right),
        heard !== undefined && Exit.isSuccess(heard),
      ]).toEqual(["figma didn't sign in: that address carries no sign-in code.", true, true]);
    }),
);

// witness: apps/server/src/zerops/mcp/McpServers.ts | handOver(flow, landed, refuse).pipe( → Effect.interruptible(handOver(flow, landed, refuse)).pipe(
it.effect(
  "RH-SIGNINFINISHING: A landing dropped (the tab closed, the connection lost) while the agent still exchanges its code lets the agent finish, and the client waiting on the sign-in hears that it signed in; breaks: the card reports a sign-in as failed that the agent completed a moment later",
  () =>
    Effect.gen(function* () {
      const { mcp, entered, release } = yield* signingIn;
      const started = yield* mcp.signIn({ name, threadId });
      if (started.kind !== "open") return yield* Effect.die("no page");
      const waiter = yield* Effect.forkChild(
        mcp.awaitSignIn({ name, flow: started.flow, threadId }),
      );
      const shown = yield* Effect.forkChild(mcp.landed(landing("s1", { code: "c1" })));
      yield* Deferred.await(entered);
      yield* Effect.forkChild(Fiber.interrupt(shown));
      for (let turn = 0; turn < 20; turn += 1) yield* Effect.yieldNow;
      yield* Deferred.succeed(release, undefined);
      for (let turn = 0; turn < 20; turn += 1) yield* Effect.yieldNow;
      const heard = waiter.pollUnsafe();
      expect(heard === undefined ? "still waiting" : heard._tag).toBe("Success");
    }),
);

const codexLogin = ProviderInstanceId.make("codex");
const codexConfig = "/home/.codex/config.toml";

/** A running session of the Codex login: its server signed in once it came back ready. */
interface CodexSession {
  ready: boolean;
  readonly readiness: CodexMcpReadiness;
}

/**
 * The service over a Codex login whose config has the server, the login's sessions run by its
 * own MCP control: the signing session and, with `crew`, a crewmate's. Each session's server
 * asks for a sign-in until `cameBack` says it restarted ready, as Codex's startup status does
 * once the server took the token. The sign-in's token is stored when `finished` is.
 */
const settling = (withCrew: boolean) =>
  Effect.gen(function* () {
    const finished = yield* Deferred.make<void>();
    const signing: CodexSession = { ready: false, readiness: makeCodexMcpReadiness() };
    const crew: CodexSession = { ready: false, readiness: makeCodexMcpReadiness() };
    const runtime = (session: CodexSession): CodexMcpRuntime => ({
      listMcpServers: Effect.sync(() => ({
        data: [
          {
            name,
            runtimeStatus: session.ready ? "connected" : "authenticationRequired",
            authStatus: session.ready ? "oAuth" : "notLoggedIn",
          },
        ],
      })),
      reloadMcpServers: Effect.void,
      mcpReadiness: session.readiness,
      loginMcpServer: () =>
        Effect.gen(function* () {
          const settle = yield* session.readiness.arm(name);
          const authorize = new URL("https://figma.example/oauth/authorize");
          authorize.searchParams.set("redirect_uri", "http://127.0.0.1:40123/callback");
          authorize.searchParams.set("state", "s1");
          return {
            kind: "open" as const,
            authorizationUrl: authorize.href,
            completed: Deferred.succeed(finished, undefined).pipe(Effect.asVoid),
            settled: settle.ready,
          };
        }),
    });
    const sessions = [
      { id: threadId, runtime: runtime(signing), profiled: false },
      ...(withCrew ? [{ id: "thread-crew", runtime: runtime(crew), profiled: true }] : []),
    ];
    const control = codexMcpControl({
      get: (id) => sessions.find((session) => session.id === id),
      all: () => sessions,
    });
    const signInThrough = control.signIn;
    if (signInThrough === undefined) return yield* Effect.die("Codex has no sign-in");
    const live = yield* McpLive.pipe(
      Effect.provide(
        Layer.mock(McpLive)({
          installedDrivers: Effect.succeed([ProviderDriverKind.make("codex")]),
          status: () => Effect.succeed(undefined),
          statusAll: Effect.map(control.statusAll, (servers) => [
            {
              instanceId: codexLogin,
              driver: ProviderDriverKind.make("codex"),
              running: true,
              reports: true,
              sessions: servers,
            },
          ]),
          instanceOf: () => Effect.succeed(codexLogin),
          signIn: () =>
            signInThrough(threadId, name, page).pipe(
              Effect.map((started) => ({ instanceId: codexLogin, started })),
              Effect.orDie,
            ),
        }),
      ),
    );
    const files: McpFileStore = {
      read: (path) =>
        Effect.succeed(
          path === codexConfig
            ? '[mcp_servers.figma]\nurl = "https://mcp.figma.com/mcp"\n'
            : undefined,
        ),
      write: () => Effect.die("nothing is written here"),
      locked: (_paths, effect) => effect,
    };
    const mcp = yield* McpServers.make({
      files,
      live,
      signInPage: page,
      relay: () => Effect.void,
      newId: Effect.succeed("flow-1"),
      paths: Effect.succeed({
        cwd: "/work",
        claudeConfigs: ["/home/.claude.json"],
        codexConfigs: [codexConfig],
        grokConfig: "/home/.grok/config.toml",
        antigravityConfig: "/home/.gemini/config/mcp_config.json",
        openCodeConfig: "/home/.config/opencode/opencode.json",
      }),
    }).pipe(
      Effect.provide(
        Layer.succeed(MateEngine, { ...inertMateEngine, generation: () => Effect.succeed(1) }),
      ),
    );
    const signedIn = Effect.gen(function* () {
      const started = yield* mcp.signIn({ name, instanceId: codexLogin });
      if (started.kind !== "open") return yield* Effect.die("the sign-in didn't open");
      // Detached: what follows the token can't be interrupted, so a case's end never waits on it.
      const done = yield* Effect.forkDetach(
        mcp.finishSignIn({ name, flow: started.flow, landed: landing("s1", { code: "c1" }).href }),
      );
      yield* Deferred.await(finished);
      for (let turn = 0; turn < 20; turn += 1) yield* Effect.yieldNow;
      return done;
    });
    const cameBack = (session: CodexSession) =>
      Effect.suspend(() => {
        session.ready = true;
        return session.readiness.heard({ name, status: "ready" });
      });
    return { mcp, signedIn, signing, crew, cameBack };
  });

// witness: apps/server/src/zerops/mcp/McpServers.ts | if (support.blocked !== null) { → if (loaded.stores.length === 0) {
it.effect(
  "RH-MCPSUPPORT: If the only installed agent refuses SSE, the Mate refuses Add before it can report success without writing a config",
  () =>
    Effect.gen(function* () {
      const { mcp } = yield* settling(false);
      const result = yield* Effect.exit(
        mcp.add({
          name: McpServerName.make("example"),
          transport: { type: "sse", url: "https://mcp.example.com/sse" },
        }),
      );
      expect(Exit.isFailure(result) ? Cause.squash(result.cause) : result).toMatchObject({
        operation: "mcp.servers.add",
        detail: expect.stringContaining("Codex"),
      });
    }),
);

/** The Codex login's verdict on the server in a list the service returned. */
const verdictOf = (list: McpServersList) =>
  list.servers.find((server) => server.name === name)?.agents[0]?.signIns;

// witness: apps/server/src/zerops/mcp/McpServers.ts | const settled = flow.start.settled.pipe( → const settled = Effect.void.pipe(
it.effect(
  "RH-SIGNINSETTLE: After a sign-in stores the token, the list it answers with is read once the signing session's server came back from the sign-in, so a server that asked for one until then reads signed in; breaks: right after a Codex sign-in the card and Tools offer Sign in again",
  () =>
    Effect.gen(function* () {
      const { signedIn, signing, cameBack } = yield* settling(false);
      const done = yield* signedIn;
      yield* cameBack(signing);
      expect(verdictOf(yield* Fiber.join(done))).toEqual([
        { instanceId: codexLogin, signIn: "signed-in" },
      ]);
    }),
);

// witness: apps/server/src/zerops/mcp/McpServers.ts | Effect.timeout(SIGN_IN_SETTLE_TIMEOUT_MS), → Effect.timeout("1 hour"),
it.effect(
  "RH-SETTLEBOUND: A sign-in whose server never says it came back answers 10 seconds after the token is stored, with the list as it then stands; breaks: the person's sign-in hangs on a status that never comes",
  () =>
    Effect.gen(function* () {
      const { signedIn } = yield* settling(false);
      const done = yield* signedIn;
      yield* TestClock.adjust("10 seconds");
      for (let turn = 0; turn < 20; turn += 1) yield* Effect.yieldNow;
      expect(done.pollUnsafe()?._tag).toBe("Success");
      expect(verdictOf(yield* Fiber.join(done))).toEqual([
        { instanceId: codexLogin, signIn: "needed" },
      ]);
    }),
);

// witness: apps/server/src/spi/mcpControl.ts | ({ ready }) => reload.pipe(Effect.andThen(ready)), → () => reload,
it.effect(
  "RH-SIGNINCREW: After a sign-in stores the token, the list it answers with is read once each of the login's other sessions, a crewmate's included, reloaded and its server came back ready with the token, so the whole login reads signed in; breaks: after signing in for a Codex crew the card offers Sign in again for the login just signed in",
  () =>
    Effect.gen(function* () {
      const { signedIn, signing, crew, cameBack } = yield* settling(true);
      const done = yield* signedIn;
      yield* cameBack(signing);
      for (let turn = 0; turn < 20; turn += 1) yield* Effect.yieldNow;
      const beforeCrew = done.pollUnsafe();
      yield* cameBack(crew);
      expect([beforeCrew, verdictOf(yield* Fiber.join(done))]).toEqual([
        undefined,
        [{ instanceId: codexLogin, signIn: "signed-in" }],
      ]);
    }),
);

// witness: apps/server/src/zerops/mcp/McpServers.ts | Effect.andThen(settle(flow)), → Effect.andThen(Effect.interruptible(settle(flow))),
it.effect(
  "RH-SIGNINHELD: A landing dropped (the tab closed, the connection lost) after the agent stored the token still lets the login's other sessions take it and tells the client waiting on the sign-in that it signed in; breaks: the card reports a stored sign-in as failed and a crewmate keeps asking for one",
  () =>
    Effect.gen(function* () {
      const { mcp, signedIn, signing, crew, cameBack } = yield* settling(true);
      const done = yield* signedIn;
      const waiter = yield* Effect.forkChild(mcp.awaitSignIn({ name, flow: "flow-1" }));
      yield* Effect.forkChild(Fiber.interrupt(done));
      for (let turn = 0; turn < 20; turn += 1) yield* Effect.yieldNow;
      yield* cameBack(signing);
      yield* cameBack(crew);
      for (let turn = 0; turn < 20; turn += 1) yield* Effect.yieldNow;
      const heard = waiter.pollUnsafe();
      expect(
        heard === undefined
          ? "still waiting"
          : Exit.isSuccess(heard)
            ? verdictOf(heard.value)
            : Cause.pretty(heard.cause),
      ).toEqual([{ instanceId: codexLogin, signIn: "signed-in" }]);
    }),
);

/**
 * The service over a login whose sign-in redirects to its agent's own listener, which turns every
 * landing away; asked why, the agent says `reason`. Answers the refusal a pasted landing hears.
 */
const listenerRefusal = (reason: string | undefined) =>
  Effect.gen(function* () {
    const login = ProviderInstanceId.make("opencode");
    const authorize = new URL("https://figma.example/oauth/authorize");
    authorize.searchParams.set("redirect_uri", "http://127.0.0.1:40125/callback");
    authorize.searchParams.set("state", "s1");
    const live = yield* McpLive.pipe(
      Effect.provide(
        Layer.mock(McpLive)({
          signIn: () =>
            Effect.succeed({
              instanceId: login,
              started: {
                kind: "open" as const,
                url: authorize.href,
                listener: new URL("http://127.0.0.1:40125/callback"),
                finish: () => Effect.void,
                refused: Effect.succeed(reason),
                live: Effect.succeed(true),
                refresh: Effect.void,
                settled: Effect.void,
              },
            }),
        }),
      ),
    );
    const mcp = yield* McpServers.make({
      files: {
        read: () => Effect.succeed(undefined),
        write: () => Effect.die("nothing is written here"),
        locked: (_paths, effect) => effect,
      },
      live,
      signInPage: page,
      relay: () => Effect.fail("the agent's sign-in listener answered 400"),
      newId: Effect.succeed("flow-1"),
      paths: Effect.succeed({
        cwd: "/work",
        claudeConfigs: ["/home/.claude.json"],
        codexConfigs: [codexConfig],
        grokConfig: "/home/.grok/config.toml",
        antigravityConfig: "/home/.gemini/config/mcp_config.json",
        openCodeConfig: "/home/.config/opencode/opencode.json",
      }),
    }).pipe(
      Effect.provide(
        Layer.succeed(MateEngine, { ...inertMateEngine, generation: () => Effect.succeed(1) }),
      ),
    );
    const started = yield* mcp.signIn({ name, instanceId: login });
    if (started.kind !== "open") return yield* Effect.die("the sign-in didn't open");
    const landed = new URL("http://127.0.0.1:40125/callback?code=c1&state=s1");
    const refused = yield* Effect.flip(
      mcp.finishSignIn({ name, flow: started.flow, landed: landed.href }),
    );
    return refused.detail;
  });

// witness: apps/server/src/zerops/mcp/McpServers.ts | (flow.start.refused ?? Effect.undefined).pipe( → Effect.undefined.pipe(
it.effect(
  "RH-LISTENERREFUSED: A landing the agent's own sign-in listener turns away ends the sign-in with the agent's reason where it says one, and with the listener's answer where it doesn't; breaks: an OpenCode sign-in whose code the provider refused tells the person only that a listener answered 400",
  () =>
    Effect.gen(function* () {
      expect([
        yield* listenerRefusal("Invalid authorization code format"),
        yield* listenerRefusal(undefined),
      ]).toEqual([
        "figma didn't sign in: Invalid authorization code format.",
        "figma didn't sign in: the agent's sign-in listener answered 400.",
      ]);
    }),
);
