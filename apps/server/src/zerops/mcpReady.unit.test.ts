import { assert, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import {
  ConversationId,
  McpServerName,
  ProviderDriverKind,
  ProviderInstanceId,
  type McpServerAgent,
  type McpServersList,
  type Principal,
} from "@t3tools/contracts";

import { MateEngine } from "../engine/MateEngine.ts";
import { inertMateEngine } from "../engine/testing/inertEngine.ts";
import { McpLive } from "../spi/mcpLive.ts";
import { makeMcpAdds, memoryAddsFile, type McpAddsFile } from "./mcp/mcpAdds.ts";
import { makeMcpReady, type McpReadyEngine } from "./mcp/mcpReady.ts";
import * as McpServers from "./mcp/McpServers.ts";

const ANA: Principal = { kind: "person", subject: "ana" };
const CARD = "3f2b1c9e-8a4d-4e6f-9b1a-2c3d4e5f6a7b";
const OTHER_CARD = "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const mine = ConversationId.make("mine");
const elsewhere = ConversationId.make("elsewhere");

/** zcp's answer to a `zerops_propose_mcp` call. */
const proposed = (
  id: string,
  name: string,
  reason = "to read the issues you link",
  auth = "header",
) =>
  JSON.stringify({
    proposal: {
      id,
      kind: "mcp.add",
      summary: `Set up ${name}`,
      reason,
      projectId: "project-1",
      projectName: "shop",
      params: {
        scope: "mate",
        server: {
          name,
          title: name === "linear" ? "Linear" : "GitHub",
          transport: { type: "http", url: `https://mcp.${name}.example/mcp` },
          auth: { kind: auth },
        },
        credentials: [
          { key: "KEY", label: "Key", placement: "header", headerName: "Authorization" },
        ],
      },
    },
    note: "Nothing is set up yet.",
  });

const agentOf = (driver: string, profile = "default") => ({
  driver,
  instanceId: driver,
  profile: { kind: profile },
});

const listed = (name: string, agents: ReadonlyArray<McpServerAgent>): McpServersList => ({
  servers: [
    {
      name: McpServerName.make(name),
      transport: { type: "http", url: `https://mcp.${name}.example/mcp` },
      managed: false,
      agents: agents.map((agent) => ({ ...agent })),
    },
  ],
  agents: agents.map((agent) => agent.driver),
});

/** The Mate's ledger once card `proposal` added server `name`. */
const waitingFor = (proposal: string, name: string) =>
  Effect.gen(function* () {
    const adds = yield* makeMcpAdds(memoryAddsFile);
    const done = Effect.succeed(listed(name, []));
    yield* adds.run(proposal, name, done, done);
    return adds;
  });

/** The engine as the note reaches it: its record's calls and conversations, what it was told. */
const engineOf = (input: {
  readonly calls: ReadonlyArray<{
    readonly conversationId: ConversationId;
    readonly resultText: string;
  }>;
  readonly agents: Readonly<Record<string, ReturnType<typeof agentOf>>>;
}) => {
  const wakes: Array<{ conversationId: string; key: string; text: string }> = [];
  const replaced: Array<string> = [];
  const engine: McpReadyEngine = {
    wake: (request) =>
      Effect.sync(() => {
        wakes.push({
          conversationId: request.conversationId,
          key: request.key,
          text: request.text,
        });
      }),
    wakeHeld: (_kind, key) => Effect.sync(() => wakes.some((wake) => wake.key === key)),
    finishedCalls: (naming) =>
      Effect.succeed(
        input.calls
          .filter((call) => call.resultText.includes(naming))
          .map((call) => ({ ...call, principal: ANA, toolName: "zerops_propose_mcp" })),
      ),
    conversation: (id) => Effect.succeed({ archived: false, agent: input.agents[id] ?? null }),
    deliver: (conversationId) => Effect.sync(() => void replaced.push(conversationId)),
  };
  return { engine, wakes, replaced };
};

// witness: apps/server/src/zerops/mcp/mcpReady.ts | one.withPermits(1), → (effect) => effect,
it.effect(
  "RH-MCPREADYONCE: Two changes heard at once for one finished card wake its conversation once; breaks: a sign-in's settle and the add both tell the Mate, and it answers the card twice",
  () =>
    Effect.gen(function* () {
      const { engine, wakes } = engineOf({
        calls: [{ conversationId: mine, resultText: proposed(CARD, "linear") }],
        agents: { [mine]: agentOf("claudeAgent") },
      });
      const held = yield* Deferred.make<void>();
      const ready = yield* makeMcpReady({
        engine,
        adds: yield* waitingFor(CARD, "linear"),
        list: () =>
          Deferred.await(held).pipe(
            Effect.as(
              listed("linear", [
                { driver: ProviderDriverKind.make("claudeAgent"), state: "connected" },
              ]),
            ),
          ),
        started: () => Effect.void,
      });
      const first = yield* Effect.forkChild(ready.added(CARD));
      const second = yield* Effect.forkChild(ready.changed("linear"));
      yield* Effect.yieldNow;
      yield* Deferred.succeed(held, undefined);
      yield* Fiber.join(first);
      yield* Fiber.join(second);
      assert.deepStrictEqual(
        wakes.map((wake) => [wake.conversationId, wake.key]),
        [[mine, CARD]],
      );
    }),
);

// witness: apps/server/src/zerops/mcp/mcpReady.ts | conversation.agent?.profile.kind === "crewmate" → conversation.agent?.profile.kind === "crew"
it.effect(
  "RH-MCPREADYTOOLS: A finished card replaces the session tools only of a conversation whose agent cannot hear of an added server (Grok Build, Antigravity: listed configured), never of one whose agent reports it, and a crewmate's conversation is neither replaced nor woken; breaks: the crew's session is closed under it, or a Claude session is reopened for nothing",
  () =>
    Effect.gen(function* () {
      const rows = [
        { agent: agentOf("grok"), state: "configured", replaced: true, woken: true },
        { agent: agentOf("antigravity"), state: "configured", replaced: true, woken: true },
        { agent: agentOf("claudeAgent"), state: "connected", replaced: false, woken: true },
        { agent: agentOf("grok", "crewmate"), state: "configured", replaced: false, woken: false },
      ] as const;
      const seen = [];
      for (const row of rows) {
        const { engine, wakes, replaced } = engineOf({
          calls: [{ conversationId: mine, resultText: proposed(CARD, "linear") }],
          agents: { [mine]: row.agent },
        });
        const ready = yield* makeMcpReady({
          engine,
          adds: yield* waitingFor(CARD, "linear"),
          list: () =>
            Effect.succeed(
              listed("linear", [
                { driver: ProviderDriverKind.make(row.agent.driver), state: row.state },
              ]),
            ),
          started: () => Effect.void,
        });
        yield* ready.added(CARD);
        seen.push({ replaced: replaced.length > 0, woken: wakes.length > 0 });
      }
      assert.deepStrictEqual(
        seen,
        rows.map(({ replaced, woken }) => ({ replaced, woken })),
      );
    }),
);

// witness: apps/server/src/zerops/mcp/mcpReady.ts | return proposal?.kind === "mcp.add" && proposal.id === id ? [{ ...found, proposal }] : []; → return proposal?.kind === "mcp.add" ? [{ ...found, proposal }] : [];
it.effect(
  "RH-MCPREADYCARD: A finished card wakes the conversation whose proposal carries its id, telling of that proposal's server, never one whose answer only mentions the id; breaks: another conversation's card is answered, or the Mate is told of the wrong server",
  () =>
    Effect.gen(function* () {
      const { engine, wakes } = engineOf({
        calls: [
          {
            conversationId: elsewhere,
            resultText: proposed(OTHER_CARD, "github", `after ${CARD}`),
          },
          { conversationId: mine, resultText: proposed(CARD, "linear") },
        ],
        agents: { [mine]: agentOf("claudeAgent"), [elsewhere]: agentOf("claudeAgent") },
      });
      const ready = yield* makeMcpReady({
        engine,
        adds: yield* waitingFor(CARD, "linear"),
        list: () =>
          Effect.succeed({
            servers: [
              ...listed("linear", [
                { driver: ProviderDriverKind.make("claudeAgent"), state: "connected" },
              ]).servers,
              ...listed("github", [
                { driver: ProviderDriverKind.make("claudeAgent"), state: "connected" },
              ]).servers,
            ],
            agents: [ProviderDriverKind.make("claudeAgent")],
          }),
        started: () => Effect.void,
      });
      yield* ready.added(CARD);
      assert.deepStrictEqual(wakes, [
        {
          conversationId: mine,
          key: CARD,
          text: "Linear is connected for Claude (MCP server `linear`).",
        },
      ]);
    }),
);

// witness: apps/server/src/zerops/mcp/mcpReady.ts | const tools = connectedAgents(entry).toolCount; → const tools = entry.agents[0]?.tools?.length;
it.effect(
  "RH-MCPCOUNT: The conversation hears the connected agent's tool count even when another agent comes first; breaks: the note loses the count",
  () =>
    Effect.gen(function* () {
      const { engine, wakes } = engineOf({
        calls: [{ conversationId: mine, resultText: proposed(CARD, "linear") }],
        agents: { [mine]: agentOf("codex") },
      });
      const agents: McpServerAgent[] = [
        { driver: ProviderDriverKind.make("claudeAgent"), state: "configured" },
        {
          driver: ProviderDriverKind.make("codex"),
          state: "connected",
          tools: [{ name: "search" }],
        },
      ];
      const ready = yield* makeMcpReady({
        engine,
        adds: yield* waitingFor(CARD, "linear"),
        list: () => Effect.succeed(listed("linear", agents)),
        started: () => Effect.void,
      });
      yield* ready.added(CARD);
      assert.deepStrictEqual(
        wakes.map((wake) => wake.text),
        ["Linear (MCP server `linear`, 1 tool): added for Claude; connected for Codex."],
      );
    }),
);

// witness: apps/server/src/zerops/mcp/mcpReady.ts | let standing = mcpServerFinished({ entry, auth: auth.kind, agent }); → let standing = mcpServerFinished({ entry, auth: auth.kind, agent: { ...agent, instanceId: agent.driver } });
it.effect(
  "RH-MCPREADYLOGIN: The note waits for the proposing login in either sign-in order. The default login alone would wake the wrong conversation.",
  () =>
    Effect.gen(function* () {
      const driver = ProviderDriverKind.make("codex");
      const own = ProviderInstanceId.make("codex-work");
      const other = ProviderInstanceId.make("codex");
      for (const first of [own, other]) {
        const { engine, wakes } = engineOf({
          calls: [
            { conversationId: mine, resultText: proposed(CARD, "search", undefined, "oauth") },
          ],
          agents: { [mine]: { ...agentOf(driver), instanceId: own } },
        });
        const signed = [first];
        const ready = yield* makeMcpReady({
          engine,
          adds: yield* waitingFor(CARD, "search"),
          list: () => {
            const agent: McpServerAgent = {
              driver,
              state: "configured",
              reportsState: true,
              logins: [own, other].map((instanceId) => ({
                instanceId,
                running: signed.includes(instanceId),
              })),
              signIns: signed.map((instanceId) => ({ instanceId, signIn: "signed-in" as const })),
            };
            return Effect.succeed(listed("search", [agent]));
          },
          started: () => Effect.void,
        });
        yield* ready.added(CARD);
        assert.strictEqual(wakes.length, first === own ? 1 : 0);
        signed.push(first === own ? other : own);
        yield* ready.changed("search");
        assert.deepStrictEqual(
          wakes.map((wake) => wake.key),
          [CARD],
        );
      }
    }),
);

type LinearAuth = "oauth" | "header";

/** A Mate whose agent is to use Linear, over a disk that outlives each of its runs. */
const mateOf = (auth: LinearAuth = "oauth") => {
  const { engine, wakes } = engineOf({
    calls: [{ conversationId: mine, resultText: proposed(CARD, "linear", undefined, auth) }],
    agents: { [mine]: agentOf("codex") },
  });
  const codex = ProviderDriverKind.make("codex");
  const name = McpServerName.make("linear");
  const configs = new Map<string, string>();
  let kept: Readonly<Record<string, unknown>> = {};
  /** What the agent's running session says of it; none where no session runs. */
  let state: "needs-auth" | "failed" | "connected" | undefined =
    auth === "oauth" ? "needs-auth" : "failed";
  const adds: McpAddsFile = {
    read: Effect.sync(() => kept),
    write: (next) => Effect.sync(() => void (kept = JSON.parse(JSON.stringify(next)))),
  };
  /** One run of the Mate, from its start. */
  const run = Effect.gen(function* () {
    const live = yield* McpLive.pipe(
      Effect.provide(
        Layer.mock(McpLive)({
          installedDrivers: Effect.succeed([codex]),
          status: () =>
            Effect.sync(() =>
              state === undefined ? undefined : { driver: codex, servers: [{ name, state }] },
            ),
          reconnect: () => Effect.void,
          configChanged: () => Effect.void,
          statusAll: Effect.sync(() => [
            {
              instanceId: ProviderInstanceId.make("codex"),
              driver: codex,
              running: state !== undefined,
              reports: true,
              sessions: state === undefined ? [] : [[{ name, state }]],
            },
          ]),
        }),
      ),
    );
    return yield* McpServers.make({
      files: {
        read: (path) => Effect.sync(() => configs.get(path)),
        write: (path, text) => Effect.sync(() => void configs.set(path, text)),
        locked: (_paths, effect) => effect,
      },
      live,
      adds,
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
          ...engine,
          generation: () => Effect.succeed("running"),
        } as never),
      ),
    );
  });
  const settled = Effect.forEach(Array.from({ length: 50 }), () => Effect.yieldNow, {
    discard: true,
  });
  const server = {
    name,
    transport: { type: "http", url: "https://mcp.linear.example/mcp" },
  } as const;
  return {
    run: Effect.tap(run, () => settled),
    add: (mcp: McpServers.McpServers["Service"], proposal?: string) =>
      Effect.andThen(
        mcp.add({
          ...server,
          auth:
            auth === "oauth"
              ? { kind: "oauth" }
              : { kind: "header", name: "Authorization", value: "Bearer key" },
          ...(proposal === undefined ? {} : { proposal }),
        }),
        settled,
      ),
    /** The agent has no session, as after a restart, until a person's change opens one. */
    sessionEnds: Effect.sync(() => void (state = undefined)),
    connect: (mcp: McpServers.McpServers["Service"]) =>
      Effect.andThen(
        Effect.suspend(() => {
          state = "connected";
          return mcp.reconnect({ name });
        }),
        settled,
      ),
    /** The Mate stops once its agents' settings hold no server, before anything else was kept. */
    stopsAfterRemoval: Effect.sync(() => configs.clear()),
    remove: (mcp: McpServers.McpServers["Service"]) =>
      Effect.andThen(mcp.remove({ name }), settled),
    told: () => wakes.map((wake) => [wake.conversationId, wake.key]),
  };
};

// witness: apps/server/src/zerops/mcp/mcpAdds.ts | if (Option.isSome(add)) kept.set(proposal, add.value); → if (Option.isSome(add)) kept.set(proposal, { name: add.value.name, state: add.value.state });
it.effect(
  "RH-MCPREADYRESTART: A conversation whose card was added hears once the person signs in, also when the Mate restarted in between, and only once over later restarts; breaks: the person signs in and the Mate that asked for the tool never carries on",
  () =>
    Effect.gen(function* () {
      const mate = mateOf();
      yield* mate.add(yield* mate.run, CARD);
      assert.deepStrictEqual(mate.told(), []);
      const second = yield* mate.run;
      assert.deepStrictEqual(mate.told(), []);
      yield* mate.connect(second);
      assert.deepStrictEqual(mate.told(), [[mine, CARD]]);
      yield* mate.connect(yield* mate.run);
      assert.deepStrictEqual(mate.told(), [[mine, CARD]]);
    }),
);

// witness: apps/server/src/zerops/mcp/McpServers.ts | }).pipe(Effect.tap(() => adds.removed(input.name))); → });
it.effect(
  "RH-MCPREADYREMOVED: A card whose server the person removed waits no more, so the same server added by hand after a restart tells its conversation nothing; breaks: a Mate starts work on a tool its card lost long ago",
  () =>
    Effect.gen(function* () {
      const mate = mateOf();
      const first = yield* mate.run;
      yield* mate.add(first, CARD);
      yield* mate.remove(first);
      const second = yield* mate.run;
      yield* mate.add(second);
      yield* mate.connect(second);
      assert.deepStrictEqual(mate.told(), []);
    }),
);

// witness: apps/server/src/zerops/mcp/McpServers.ts | yield* adds.removed(input.name); →
it.effect(
  "RH-MCPREADYCUTREMOVAL: A card whose server's removal the restart cut waits no more once a server of that name is added anew; breaks: a Mate starts work on a tool another person set up for themselves",
  () =>
    Effect.gen(function* () {
      const mate = mateOf();
      yield* mate.add(yield* mate.run, CARD);
      yield* mate.stopsAfterRemoval;
      const second = yield* mate.run;
      yield* mate.add(second);
      yield* mate.connect(second);
      assert.deepStrictEqual(mate.told(), []);
    }),
);

// witness: apps/server/src/zerops/mcp/mcpReady.ts | if (resumed && unheard) return; →
it.effect(
  "RH-MCPREADYFAILED: A card whose agent could not use the server tells nothing at a restart, where no session says how it is, and tells once the server is mended; breaks: a Mate starts work on a server whose key was refused, and hears nothing once it works",
  () =>
    Effect.gen(function* () {
      const mate = mateOf("header");
      yield* mate.add(yield* mate.run, CARD);
      yield* mate.sessionEnds;
      const second = yield* mate.run;
      assert.deepStrictEqual(mate.told(), []);
      yield* mate.connect(second);
      assert.deepStrictEqual(mate.told(), [[mine, CARD]]);
    }),
);

// witness: apps/server/src/zerops/mcp/mcpReady.ts | if (!adds.waiting(name).includes(id)) return; →
it.effect(
  "RH-MCPREADYGONE: A server removed while the agent's session was still starting it tells nothing; breaks: a Mate starts work on a tool the person just took away",
  () =>
    Effect.gen(function* () {
      const { engine, wakes } = engineOf({
        calls: [{ conversationId: mine, resultText: proposed(CARD, "linear") }],
        agents: { [mine]: agentOf("codex") },
      });
      const adds = yield* waitingFor(CARD, "linear");
      const ready = yield* makeMcpReady({
        engine,
        adds,
        list: () =>
          Effect.succeed(
            listed("linear", [{ driver: ProviderDriverKind.make("codex"), state: "connecting" }]),
          ),
        started: () => Effect.asVoid(adds.removed("linear")),
      });
      yield* ready.added(CARD);
      assert.deepStrictEqual(wakes, []);
    }),
);
