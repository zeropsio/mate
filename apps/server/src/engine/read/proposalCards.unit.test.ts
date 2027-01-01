import { assert, it } from "@effect/vitest";
import { ConversationId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import * as TestClock from "effect/testing/TestClock";

import { engineDatabase } from "../testing/fixtures.ts";
import { PROPOSAL_ASKS_MS, readProposalCards } from "./proposalCards.ts";

const conversation = ConversationId.make("main");

/** The main conversation's call `item`, as its move `seq` left it, with this result of a zcp tool. */
const call = (seq: number, item: string, result: object, at = seq * 1000) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const body = JSON.stringify({
      result: { toolName: "zerops_propose", resultText: JSON.stringify(result) },
    });
    yield* sql`
      INSERT INTO engine_conversation (conversation_id, head_seq, updated_at)
      VALUES (${conversation}, ${seq}, 1) ON CONFLICT DO UPDATE SET head_seq = ${seq}
    `;
    yield* sql`
      INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
        opened_seq, rev, at)
      VALUES (${item}, ${conversation}, 'r', 'call', 'closed', '{"kind":"mate"}', ${body}, ${seq},
        ${seq}, ${at})
      ON CONFLICT DO UPDATE SET body_json = ${body}, rev = ${seq}
    `;
  });

const restart = (id: string) => ({
  proposal: {
    id,
    kind: "service.restart",
    summary: "Restart api",
    projectId: "shop",
    serviceId: "api",
  },
});

const others = [
  {
    proposal: {
      id: "p-env",
      kind: "env.set",
      summary: "Set a key",
      projectId: "shop",
      params: { scope: "project", key: "STRIPE_KEY", value: "a-secret-value", secret: true },
    },
  },
  {
    proposal: {
      id: "p-access",
      kind: "access.set",
      summary: "Let Vera in",
      params: {
        projects: [
          { id: "shop", name: "Shop" },
          { id: "stage", name: "Stage" },
          { id: "shop", name: "Shop" },
        ],
        people: [{ person: "Vera", level: "full" }],
      },
    },
  },
  {
    proposal: {
      id: "p-mcp",
      kind: "mcp.add",
      summary: "Add Linear",
      projectId: "mate",
      params: {
        scope: "mate",
        server: {
          name: "linear",
          title: "Linear",
          transport: { type: "http", url: "https://mcp.example.com" },
          auth: { kind: "none" },
        },
        credentials: [],
      },
    },
  },
];

// witness: apps/server/src/engine/read/proposalCards.ts | case "release.offer": → case "release.offer": return { id, kind: "mcp.add", projectId: "x" };
it.effect(
  "RS-PROPOSALSTART: The first reading of a conversation finds every change it still proposes, each with its item and what it acts on, never its words or values, and leaves out a question to a Mate, a release and a card older than 14 days; breaks: a card that waited while the Mate was off is in nobody's Needs you, or one call is asked for twice",
  () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(PROPOSAL_ASKS_MS + 1_500);
      yield* call(1, "i-old", restart("p-old"));
      yield* call(2, "i-restart", restart("p-restart"));
      yield* call(3, "i-env", others[0]!);
      yield* call(4, "i-access", others[1]!);
      yield* call(5, "i-mcp", others[2]!);
      yield* call(6, "i-words", { note: "No proposal here." });
      yield* call(7, "i-release", {
        proposal: {
          id: "p-release",
          kind: "release.offer",
          summary: "Release the app",
          params: { head: "abc", suggestion: "v1.2.0" },
        },
      });
      const { cards, upTo } = yield* readProposalCards(conversation, undefined);
      const asks = [...cards.values()];
      assert.deepStrictEqual(asks, [
        {
          ask: {
            id: "p-restart",
            kind: "service.restart",
            projectId: "shop",
            serviceId: "api",
            itemId: "i-restart",
            since: "1970-01-01T00:00:02.000Z",
          },
        },
        {
          ask: {
            id: "p-env",
            kind: "env.set",
            projectId: "shop",
            itemId: "i-env",
            since: "1970-01-01T00:00:03.000Z",
          },
        },
        {
          ask: {
            id: "p-access",
            kind: "access.set",
            projectIds: ["shop", "stage"],
            itemId: "i-access",
            since: "1970-01-01T00:00:04.000Z",
          },
        },
        {
          ask: {
            id: "p-mcp",
            kind: "mcp.add",
            projectId: "mate",
            itemId: "i-mcp",
            since: "1970-01-01T00:00:05.000Z",
          },
          server: "linear",
        },
      ]);
      assert.strictEqual(upTo, 7);
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/proposalCards.ts | cards.delete(itemId); → void itemId;
it.effect(
  "RS-PROPOSALMOVE: A later reading takes what moved since: a card that changed stands in its earlier place, one whose call no longer proposes goes, and one that asked for 14 days ends without a move; breaks: Needs you keeps a card its conversation no longer shows",
  () =>
    Effect.gen(function* () {
      yield* call(1, "i-1", restart("p-1"));
      yield* call(2, "i-2", restart("p-2"));
      yield* call(3, "i-3", restart("p-3"));
      const first = yield* readProposalCards(conversation, undefined);
      yield* call(4, "i-1", restart("p-1b"));
      yield* call(5, "i-2", { note: "It ended without a card." });
      const later = yield* readProposalCards(conversation, first);
      const ids = (read: typeof first) => [...read.cards.values()].map(({ ask }) => ask.id);
      assert.deepStrictEqual([ids(later), later.upTo], [["p-1b", "p-3"], 5]);
      yield* TestClock.setTime(PROPOSAL_ASKS_MS + 2_000);
      assert.deepStrictEqual(ids(yield* readProposalCards(conversation, later)), ["p-3"]);
    }).pipe(Effect.provide(engineDatabase())),
);
