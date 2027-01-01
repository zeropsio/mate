/**
 * The changes a conversation proposes on cards a person decides, apart from the questions to other
 * Mates and the releases `sendCards` reads: HQ keeps the decision, so a decided card is listed too.
 *
 * @module engine/read/proposalCards
 */
import { readZeropsProposal, type ZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import type { ConversationId, MateAttentionProposal } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** How long a card asks for its decision. */
export const PROPOSAL_ASKS_MS = 14 * 24 * 60 * 60 * 1000;

/** A card of one conversation, and the MCP server it would add. */
export interface ProposalCard {
  readonly ask: Omit<MateAttentionProposal, "threadId">;
  readonly server?: string;
}

/** A conversation's cards as read up to a place in its record. */
export interface ProposalCards {
  /** By the item that shows it: one that changes later takes the place of its earlier reading. */
  readonly cards: ReadonlyMap<string, ProposalCard>;
  readonly upTo: number;
}

/** What the attention says of `proposal`; none where another of its lists asks for it. */
function askOf(
  proposal: ZeropsProposal,
): Omit<MateAttentionProposal, "threadId" | "itemId" | "since"> | undefined {
  const { id } = proposal;
  switch (proposal.kind) {
    case "service.start":
    case "service.restart":
    case "service.stop":
    case "domain.add": {
      const { kind, projectId, serviceId } = proposal;
      return { id, kind, projectId, serviceId };
    }
    case "env.set":
    case "env.reveal": {
      const { kind, projectId, serviceId } = proposal;
      return { id, kind, projectId, ...(serviceId === undefined ? {} : { serviceId }) };
    }
    case "mcp.add":
      return { id, kind: proposal.kind, projectId: proposal.projectId };
    case "access.set": {
      const projectIds = [...new Set(proposal.params.projects.map((project) => project.id))];
      return projectIds.length === 0 ? undefined : { id, kind: proposal.kind, projectIds };
    }
    case "mate.message":
    case "chief.message":
    case "release.offer":
      return undefined;
  }
}

/**
 * `held` brought to now by what `conversation`'s record gained since it; with none held, by the
 * calls that still ask (`PROPOSAL_ASKS_MS`).
 */
export const readProposalCards = (conversation: ConversationId, held: ProposalCards | undefined) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const asksSince = (yield* Clock.currentTimeMillis) - PROPOSAL_ASKS_MS;
    // The place first: a call committed between the two reads is read again, never missed.
    const [head] = yield* sql<{ readonly head_seq: number }>`
      SELECT head_seq FROM engine_conversation WHERE conversation_id = ${conversation}
    `;
    const after = held?.upTo ?? 0;
    const rows = yield* sql<{
      readonly item_id: string;
      readonly at: number;
      readonly tool: string | null;
      readonly result: string | null;
    }>`
      SELECT item_id, at, json_extract(body_json, '$.result.toolName') AS tool,
        json_extract(body_json, '$.result.resultText') AS result
      FROM engine_item INDEXED BY engine_item_by_rev
      WHERE conversation_id = ${conversation} AND rev > ${after} AND kind = 'call'
        AND at >= ${asksSince} AND (${after} > 0 OR instr(body_json, 'proposal') > 0)
      ORDER BY opened_seq
    `;
    const cards = new Map(
      [...(held?.cards ?? [])].filter(([, { ask }]) => Date.parse(ask.since) >= asksSince),
    );
    for (const { item_id: itemId, at, tool, result } of rows) {
      const proposal = readZeropsProposal(tool ?? "", result ?? undefined);
      const ask = proposal === undefined ? undefined : askOf(proposal);
      if (proposal === undefined || ask === undefined) {
        cards.delete(itemId);
        continue;
      }
      cards.set(itemId, {
        ask: { ...ask, itemId, since: DateTime.formatIso(DateTime.makeUnsafe(at)) },
        ...(proposal.kind === "mcp.add" ? { server: proposal.params.server.name } : {}),
      });
    }
    return { cards, upTo: head?.head_seq ?? after } satisfies ProposalCards;
  });
