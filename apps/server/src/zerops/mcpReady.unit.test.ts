import { assert, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import {
  ConversationId,
  McpServerName,
  ProviderDriverKind,
  type McpServerAgent,
  type McpServersList,
  type Principal,
} from "@t3tools/contracts";

import { makeMcpReady, type McpReadyEngine } from "./mcp/mcpReady.ts";

const ANA: Principal = { kind: "person", subject: "ana" };
const CARD = "3f2b1c9e-8a4d-4e6f-9b1a-2c3d4e5f6a7b";
const OTHER_CARD = "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const mine = ConversationId.make("mine");
const elsewhere = ConversationId.make("elsewhere");

/** zcp's answer to a `zerops_propose_mcp` call. */
const proposed = (id: string, name: string, reason = "to read the issues you link") =>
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
          auth: { kind: "header" },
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

const listed = (
  name: string,
  agents: ReadonlyArray<Pick<McpServerAgent, "driver" | "state">>,
): McpServersList => ({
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
      const first = yield* Effect.forkChild(ready.added(CARD, "linear"));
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
          list: () =>
            Effect.succeed(
              listed("linear", [
                { driver: ProviderDriverKind.make(row.agent.driver), state: row.state },
              ]),
            ),
          started: () => Effect.void,
        });
        yield* ready.added(CARD, "linear");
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
      yield* ready.added(CARD, "linear");
      assert.deepStrictEqual(wakes, [
        {
          conversationId: mine,
          key: CARD,
          text: "Linear is connected for Claude (MCP server `linear`).",
        },
      ]);
    }),
);
