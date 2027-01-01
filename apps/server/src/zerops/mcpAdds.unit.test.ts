import { expect, it } from "@effect/vitest";
import { McpServersError, ProviderDriverKind, type McpServersList } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { MateEngine } from "../engine/MateEngine.ts";
import { inertMateEngine } from "../engine/testing/inertEngine.ts";
import { McpLive } from "../spi/mcpLive.ts";
import * as McpServers from "./mcp/McpServers.ts";
import { makeMcpAdds, type McpAddsFile } from "./mcp/mcpAdds.ts";
import { makeMcpSetUp } from "./mcp/mcpSetUp.ts";

const CARD = "3f2b1c9e-8a4d-4e6f-9b1a-2c3d4e5f6a7b";
const OTHER_CARD = "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const LIST: McpServersList = { servers: [], agents: [] };
const LINEAR = [{ name: "linear" }];
const listed = Effect.succeed(LIST);

/** The state directory's file, held across two runs of the Mate. */
const fileOf = () => {
  let held: Readonly<Record<string, unknown>> = {};
  const file: McpAddsFile = {
    read: Effect.sync(() => held),
    write: (adds) => Effect.sync(() => void (held = adds)),
  };
  return file;
};

// witness: apps/server/src/zerops/mcp/mcpAdds.ts | Effect.andThen(Effect.forkDetach(carried), Deferred.await(end)) → carried
it.effect(
  "RH-MCPADDENDS: A card's add goes on once the press that asked for it is gone, a second press while it runs adds nothing twice, and a list waits for its end and says it, a failure in its own words until it is pressed again; breaks: the tab is closed and the card says Adding for good, or the tool is added twice",
  () =>
    Effect.gen(function* () {
      const adds = yield* makeMcpAdds(fileOf());
      const entered = yield* Deferred.make<void>();
      const written = yield* Deferred.make<void>();
      let count = 0;
      const refused = Effect.gen(function* () {
        count += 1;
        yield* Deferred.succeed(entered, undefined);
        yield* Deferred.await(written);
        return yield* new McpServersError({ operation: "add", detail: "Its config is broken." });
      });
      const press = yield* Effect.forkChild(adds.run(CARD, "linear", refused, listed));
      yield* Deferred.await(entered);
      yield* Fiber.interrupt(press);
      const second = yield* Effect.forkChild(
        Effect.exit(adds.run(CARD, "linear", refused, listed)),
        { startImmediately: true },
      );
      const read = yield* Effect.forkChild(
        Effect.map(adds.settled, () => adds.shown([])),
        { startImmediately: true },
      );
      expect(adds.shown([])).toEqual([]);
      yield* Deferred.succeed(written, undefined);
      expect(yield* Fiber.join(read)).toEqual([
        { proposal: CARD, state: "failed", message: "Its config is broken." },
      ]);
      expect((yield* Fiber.join(second))._tag).toBe("Failure");
      expect(count).toBe(1);

      yield* adds.run(CARD, "linear", listed, listed);
      expect(adds.shown(LINEAR)).toEqual([{ proposal: CARD, state: "added" }]);
    }),
);

// witness: apps/server/src/zerops/mcp/mcpAdds.ts | return servers.some((server) => server.name === name) → return servers.length === 0
it.effect(
  "RH-MCPADDCUT: After the Mate's restart in the middle of a card's add, its list says added where the server was written and failed where it was not, with nothing the person typed kept; breaks: the card says Adding for good after a restart, or a key lies in the Mate's state",
  () =>
    Effect.gen(function* () {
      const file = fileOf();
      const before = yield* makeMcpAdds(file);
      yield* Effect.forkChild(before.run(CARD, "linear", Effect.never, listed), {
        startImmediately: true,
      });
      yield* Effect.yieldNow;
      expect(yield* file.read).toEqual({ [CARD]: { name: "linear", state: "adding" } });

      const after = yield* makeMcpAdds(file);
      expect(after.shown([])).toEqual([
        { proposal: CARD, state: "failed", message: "The Mate restarted before it was added." },
      ]);
      expect(after.shown(LINEAR)).toEqual([{ proposal: CARD, state: "added" }]);
    }),
);

// witness: apps/server/src/zerops/mcp/mcpReady.ts | engine.finishedCalls(id) → engine.finishedCalls(KIND)
it.effect(
  "RH-MCPADDRESUME: A Mate that starts with a card's add the restart cut keeps how it ended and, where the server was written, reads the proposal's conversation so its agent hears, all once; breaks: the tool stands, the card says added and the agent that asked for it is never told",
  () =>
    Effect.gen(function* () {
      const file = fileOf();
      yield* file.write({
        [CARD]: { name: "linear", state: "adding" },
        [OTHER_CARD]: { name: "github", state: "adding" },
      });
      const heard = yield* Deferred.make<string>();
      const live = yield* McpLive.pipe(
        Effect.provide(
          Layer.mock(McpLive)({
            installedDrivers: Effect.succeed([ProviderDriverKind.make("codex")]),
            status: () => Effect.succeed(undefined),
            statusAll: Effect.succeed([]),
          }),
        ),
      );
      yield* McpServers.make({
        files: {
          read: (path) =>
            Effect.succeed(
              path === "/home/.codex/config.toml"
                ? '[mcp_servers.linear]\nurl = "https://mcp.linear.app/mcp"\n'
                : undefined,
            ),
          write: () => Effect.die("nothing is written here"),
          locked: (_paths, effect) => effect,
        },
        live,
        adds: file,
        signInPage: "https://mate.example/mcp/oauth/callback",
        relay: () => Effect.void,
        newId: Effect.succeed("flow-1"),
        paths: Effect.succeed({
          cwd: "/work",
          claudeConfigs: ["/home/.claude.json"],
          codexConfigs: ["/home/.codex/config.toml"],
          grokConfig: "/home/.grok/config.toml",
          antigravityConfig: "/home/.gemini/config/mcp_config.json",
          openCodeConfig: "/home/.config/opencode/opencode.json",
        }),
      }).pipe(
        Effect.provide(
          Layer.succeed(MateEngine, {
            ...inertMateEngine,
            wakeHeld: () => Effect.succeed(false),
            finishedCalls: (naming) => Effect.as(Deferred.succeed(heard, naming), []),
          }),
        ),
      );
      expect(yield* Deferred.await(heard)).toBe(CARD);
      expect(yield* file.read).toMatchObject({
        [CARD]: { name: "linear", state: "added" },
        [OTHER_CARD]: {
          name: "github",
          state: "failed",
          message: "The Mate restarted before it was added.",
        },
      });
    }),
);

// witness: apps/server/src/zerops/mcp/McpServers.ts | if (options.setUp !== undefined || adds.cut()) { → if (adds.cut()) {
it.effect(
  "RH-MCPSETUPBOOT: A Mate that starts knows the servers its agents already have before anybody opens their list; breaks: after every restart Needs you asks again to connect a server that works",
  () =>
    Effect.gen(function* () {
      const live = yield* McpLive.pipe(
        Effect.provide(
          Layer.mock(McpLive)({
            installedDrivers: Effect.succeed([ProviderDriverKind.make("codex")]),
            status: () => Effect.succeed(undefined),
            statusAll: Effect.succeed([]),
          }),
        ),
      );
      const setUp = yield* makeMcpSetUp;
      yield* McpServers.make({
        files: {
          read: (path) =>
            Effect.succeed(
              path === "/home/.codex/config.toml"
                ? '[mcp_servers.linear]\nurl = "https://mcp.linear.app/mcp"\n'
                : undefined,
            ),
          write: () => Effect.die("nothing is written here"),
          locked: (_paths, effect) => effect,
        },
        live,
        adds: fileOf(),
        setUp,
        signInPage: "https://mate.example/mcp/oauth/callback",
        relay: () => Effect.void,
        newId: Effect.succeed("flow-1"),
        paths: Effect.succeed({
          cwd: "/work",
          claudeConfigs: ["/home/.claude.json"],
          codexConfigs: ["/home/.codex/config.toml"],
          grokConfig: "/home/.grok/config.toml",
          antigravityConfig: "/home/.gemini/config/mcp_config.json",
          openCodeConfig: "/home/.config/opencode/opencode.json",
        }),
      }).pipe(Effect.provide(Layer.succeed(MateEngine, inertMateEngine)));
      for (let turn = 0; turn < 100; turn += 1) yield* Effect.yieldNow;
      expect([...(yield* SubscriptionRef.get(setUp)).servers]).toEqual(["linear"]);
    }),
);

// witness: apps/server/src/zerops/mcp/McpServers.ts | const servers = mergeMcpServers(agents, liveState, running); → const servers = mergeMcpServers(agents, liveState, running); if (options.setUp !== undefined) yield* tellMcpSetUp(options.setUp, servers, []);
it.effect(
  "RH-MCPSETUPREAD: A server set up while an agent answers slowly stays known as set up; breaks: Needs you asks again to connect a server that was just added",
  () =>
    Effect.gen(function* () {
      const held = yield* Deferred.make<void>();
      let config = "";
      let slow = true;
      const live = yield* McpLive.pipe(
        Effect.provide(
          Layer.mock(McpLive)({
            installedDrivers: Effect.succeed([ProviderDriverKind.make("codex")]),
            status: () => Effect.succeed(undefined),
            statusAll: Effect.suspend(() => (slow ? Deferred.await(held) : Effect.void)).pipe(
              Effect.as([]),
            ),
          }),
        ),
      );
      const setUp = yield* makeMcpSetUp;
      const servers = yield* McpServers.make({
        files: {
          read: (path) => Effect.succeed(path === "/home/.codex/config.toml" ? config : undefined),
          write: () => Effect.die("nothing is written here"),
          locked: (_paths, effect) => effect,
        },
        live,
        adds: fileOf(),
        setUp,
        signInPage: "https://mate.example/mcp/oauth/callback",
        relay: () => Effect.void,
        newId: Effect.succeed("flow-1"),
        paths: Effect.succeed({
          cwd: "/work",
          claudeConfigs: ["/home/.claude.json"],
          codexConfigs: ["/home/.codex/config.toml"],
          grokConfig: "/home/.grok/config.toml",
          antigravityConfig: "/home/.gemini/config/mcp_config.json",
          openCodeConfig: "/home/.config/opencode/opencode.json",
        }),
      }).pipe(Effect.provide(Layer.succeed(MateEngine, inertMateEngine)));
      const known = Effect.map(SubscriptionRef.get(setUp), (now) => [...now.servers]);
      for (let turn = 0; turn < 100; turn += 1) yield* Effect.yieldNow;
      slow = false;
      config = '[mcp_servers.linear]\nurl = "https://mcp.linear.app/mcp"\n';
      yield* servers.list({});
      expect(yield* known).toEqual(["linear"]);
      yield* Deferred.succeed(held, undefined);
      for (let turn = 0; turn < 100; turn += 1) yield* Effect.yieldNow;
      expect(yield* known).toEqual(["linear"]);
    }),
);

// witness: apps/server/src/zerops/mcp/mcpAdds.ts | kept.set(proposal, add); → { kept.set(proposal, add); if (kept.size > 200) kept.delete([...kept.keys()][0]!); }
it.effect(
  "RH-MCPADDALLKEPT: A Mate says how every card's add ended, the oldest of many included; breaks: an early card offers its Add again and the tool is added twice",
  () =>
    Effect.gen(function* () {
      const file = fileOf();
      const adds = yield* makeMcpAdds(file);
      yield* adds.run(CARD, "linear", listed, listed);
      for (let each = 0; each < 200; each += 1)
        yield* adds.run(`card-${each}`, "linear", listed, listed);
      expect((yield* makeMcpAdds(file)).shown(LINEAR)[0]).toEqual({
        proposal: CARD,
        state: "added",
      });
    }),
);
