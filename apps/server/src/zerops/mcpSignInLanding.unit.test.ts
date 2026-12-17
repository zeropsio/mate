import { expect, it } from "@effect/vitest";
import { McpServerName, ProviderInstanceId, ThreadId } from "@t3tools/contracts";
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
import { McpLive, type McpSignInTarget } from "../spi/mcpLive.ts";
import * as McpServers from "./mcp/McpServers.ts";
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
  /** The login whose sign-in start is held. */
  const held: { instanceId: ProviderInstanceId | undefined } = { instanceId: undefined };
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
      const first = yield* Effect.forkChild(mcp.signIn({ name, instanceId: crew }));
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
