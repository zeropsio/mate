/**
 * The MCP servers this Mate's agents have, as last read: a card that would add one of them asks
 * nothing any more, so the attention leaves it out. The Mate reads them once as it starts.
 *
 * @module mcpSetUp
 */
import type { McpServerAdd, McpServerEntry } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SubscriptionRef from "effect/SubscriptionRef";

export interface McpSetUpNow {
  readonly servers: ReadonlySet<string>;
  /** The proposals whose Add ended with the server added. */
  readonly added: ReadonlySet<string>;
}

export class McpSetUp extends Context.Service<
  McpSetUp,
  SubscriptionRef.SubscriptionRef<McpSetUpNow>
>()("t3/zerops/mcp/mcpSetUp") {}

export const makeMcpSetUp = SubscriptionRef.make<McpSetUpNow>({
  servers: new Set(),
  added: new Set(),
});

const same = (left: ReadonlySet<string>, right: ReadonlySet<string>) =>
  left.size === right.size && [...left].every((each) => right.has(each));

/** What a read of the servers found; a read that found nothing new tells nobody. */
export const tellMcpSetUp = (
  held: SubscriptionRef.SubscriptionRef<McpSetUpNow>,
  listed: ReadonlyArray<Pick<McpServerEntry, "name">>,
  adds: ReadonlyArray<McpServerAdd>,
) =>
  Effect.gen(function* () {
    const next: McpSetUpNow = {
      servers: new Set(listed.map(({ name }) => name)),
      added: new Set(adds.flatMap(({ state, proposal }) => (state === "added" ? [proposal] : []))),
    };
    const now = yield* SubscriptionRef.get(held);
    if (!same(now.servers, next.servers) || !same(now.added, next.added))
      yield* SubscriptionRef.set(held, next);
  });

/** One instance between the servers and the attention: memoized by reference. */
export const McpSetUpLive = Layer.effect(McpSetUp, makeMcpSetUp);
