import { expect, it } from "@effect/vitest";
import { McpServerName, ProviderDriverKind, ThreadId } from "@t3tools/contracts";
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
import { McpLive } from "../spi/mcpLive.ts";
import * as McpServers from "./mcp/McpServers.ts";
import { resolveZeropsEnvironment } from "./ZeropsEnvironment.ts";

const origin = "https://mate.example";
const page = `${origin}/mcp/oauth/callback`;
const name = McpServerName.make("figma");
const threadId = ThreadId.make("thread-1");

/** The service on a Zerops container with a public origin, its agent's sign-in held open. */
const signingIn = Effect.gen(function* () {
  const entered = yield* Deferred.make<void>();
  const release = yield* Deferred.make<void>();
  let state = 0;
  const live = Layer.mock(McpLive)({
    installedDrivers: Effect.succeed([]),
    status: () => Effect.succeed(undefined),
    signIn: () =>
      Effect.sync(() => {
        state += 1;
        const authorize = new URL("https://figma.example/oauth/authorize");
        authorize.searchParams.set("redirect_uri", page);
        authorize.searchParams.set("state", `s${String(state)}`);
        return {
          driver: ProviderDriverKind.make("claudeAgent"),
          started: {
            url: authorize.href,
            finish: () =>
              Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release))),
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
  return { mcp, entered, release };
});

const landing = (state: string, query: Readonly<Record<string, string>>) => {
  const url = new URL(page);
  url.searchParams.set("state", state);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return url;
};

// witness: apps/server/src/zerops/mcp/McpServers.ts | Effect.onExit((exit) => Deferred.done(flow.outcome, exit)), → Effect.onExit(() => Effect.void),
it.effect(
  "RH+1: A sign-in that lands on the Mate's own page answers the client waiting on it once the agent took the landing, with the list as it then stands, or with the page's own refusal; breaks: the card and Tools stay at Sign in after the person signed in",
  () =>
    Effect.gen(function* () {
      const { mcp, entered, release } = yield* signingIn;
      const first = yield* mcp.signIn({ name, threadId });
      expect(first).toMatchObject({ kind: "open", landing: "mate" });
      if (first.kind !== "open") return;
      const waiter = yield* Effect.forkChild(mcp.awaitSignIn({ name, flow: first.flow, threadId }));
      const page = yield* Effect.forkChild(mcp.landed(landing("s1", { code: "c1" })));
      yield* Deferred.await(entered);
      expect(waiter.pollUnsafe()).toBeUndefined();
      yield* Deferred.succeed(release, undefined);
      expect(yield* Fiber.join(page)).toBe(name);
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
