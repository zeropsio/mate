/**
 * Owners: who writes a stream of the engine's log. A conversation is one kind; a Mate's crew is
 * another. Each kind supplies a domain and a projection. One actor writes each owner's receipt,
 * events and projections in one transaction.
 *
 * Every owner shares the conversations' id space (a crew's is `crew/<crewId>`), so its events,
 * effects and wakes derive their ids as a conversation's do, and the store keys every row by it.
 * The engine's own fibers speak to any owner with the same three inputs: an effect settled, a wake
 * fired, the server restarted ({@link EngineInput}).
 *
 * @module engine/owners
 */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Schema from "effect/Schema";
import type { SqlError } from "effect/sql/SqlError";
import type {
  CommandId,
  CommandResult,
  ConversationId,
  OwnerKind,
  Principal,
  Rejection,
} from "@t3tools/contracts";

import type { Command, EffectDraft, ItemDataDraft, ItemDetailDraft } from "./domain/command.ts";

/**
 * What the engine's own fibers tell any owner (the worker, the scheduler and boot): every kind's
 * commands include these three.
 */
export const ENGINE_INPUTS = ["EffectSettled", "WakeFired", "Recovered"] as const;
export type EngineInput = Extract<Command, { readonly _tag: (typeof ENGINE_INPUTS)[number] }>;

/** The header the store stamps on every owner's event. */
interface EventHeader {
  readonly v: number;
  readonly conversationId: ConversationId;
  readonly seq: number;
  readonly at: number;
  readonly commandId: CommandId;
}

/** An event as an owner's log holds it: its tag, the header, its own fields. */
export interface OwnerEvent extends EventHeader {
  readonly _tag: string;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** An event before the store stamps its header. */
export type DraftOf<E> = DistributiveOmit<E, keyof EventHeader>;

export interface OwnerEnvelope<C> {
  readonly commandId: CommandId;
  /** The owner's id: a conversation's, or `crew/main`. */
  readonly conversationId: ConversationId;
  readonly principal: Principal;
  readonly command: C;
}

interface OwnerStep<D> {
  readonly events: ReadonlyArray<D>;
  readonly effects: ReadonlyArray<EffectDraft>;
  readonly details: ReadonlyArray<ItemDetailDraft>;
  readonly data?: ReadonlyArray<ItemDataDraft>;
  readonly result: Extract<CommandResult, { _tag: "Accepted" }>;
}

export type OwnerDecision<D> =
  | { readonly _tag: "Accept"; readonly step: OwnerStep<D> }
  | { readonly _tag: "Reject"; readonly rejection: Rejection };

/** An owner can fold its record with the domain alone. */
export interface Domain<
  S extends { readonly headSeq: number },
  C extends { readonly _tag: string },
  E extends OwnerEvent,
  D = DraftOf<E>,
> {
  readonly kind: OwnerKind;
  /** Whether an owner id is this kind's; the conversation kind takes every id no other claims. */
  readonly owns: (owner: ConversationId) => boolean;
  /**
   * The word naming the kind's latest change of meaning that kept its state's shape: with the
   * shape the build hashes (`scripts/lib/state-shapes.ts`), the key of the snapshot it reads.
   */
  readonly stateEpoch: string;
  readonly initial: (owner: ConversationId) => S;
  readonly decide: (state: S, envelope: OwnerEnvelope<C>, now: number) => OwnerDecision<D>;
  readonly evolve: (state: S, event: E) => S;
  /** A stored row, header included, read back; fails for one this build cannot read. */
  readonly decode: (row: Readonly<Record<string, unknown>>) => Effect.Effect<E, Schema.SchemaError>;
  /** Fails for an event this build could not read back: such a step is refused whole. */
  readonly encode: (event: E) => Effect.Effect<unknown, Schema.SchemaError>;
  /** What the owner's row keeps beside its head (a conversation's agent); `null` for none. */
  readonly rowAgent: (state: S) => unknown;
  /** The run an event is about, for the log's index. */
  readonly runOf: (event: E) => string | null;
  /**
   * The command-id prefixes of this kind's commands that only a sender living in the server
   * process tells: no later process can tell one again, so the boot deletes their receipts.
   */
  readonly processCommandPrefixes: ReadonlyArray<string>;
}

export type AnyDomain = Domain<any, any, any, any>;

/** Only commits need a projection. Both operations run in the step's transaction. */
export interface Projection<S, E extends OwnerEvent> {
  /** Reserves cross-owner claims before the store writes any events. */
  readonly reserve?: (events: ReadonlyArray<E>) => Effect.Effect<Rejection | undefined, SqlError>;
  /** Receives the evolved state after the store projects shared effects and wakes. */
  readonly project: (event: E, state: S) => Effect.Effect<void, SqlError>;
}

export const bindProjection =
  <
    S extends { readonly headSeq: number },
    C extends { readonly _tag: string },
    E extends OwnerEvent,
    D,
  >(
    domain: Domain<S, C, E, D>,
  ) =>
  (projection: Projection<S, E>) =>
    ({ domain, projection }) as const;

export interface ProjectionBinding {
  readonly domain: AnyDomain;
  readonly projection: Projection<never, never>;
}

export interface OwnerProjectionsShape {
  readonly get: <
    S extends { readonly headSeq: number },
    C extends { readonly _tag: string },
    E extends OwnerEvent,
    D,
  >(
    domain: Domain<S, C, E, D>,
  ) => Projection<S, E> | undefined;
}

export class OwnerProjections extends Context.Service<OwnerProjections, OwnerProjectionsShape>()(
  "t3/engine/owners/OwnerProjections",
) {}

export const ownerProjections = (bindings: ReadonlyArray<ProjectionBinding>) =>
  Layer.effect(
    OwnerProjections,
    Effect.gen(function* () {
      const byDomain = new Map<AnyDomain, Projection<never, never>>();
      for (const { domain, projection } of bindings) {
        if (byDomain.has(domain)) {
          return yield* Effect.die(new Error(`Two projections for the same ${domain.kind} domain`));
        }
        byDomain.set(domain, projection);
      }
      // Only the exact domain passed to bindProjection recovers its state and event types.
      return OwnerProjections.of({
        get: byDomain.get.bind(byDomain) as OwnerProjectionsShape["get"],
      });
    }),
  );

/**
 * The owner kinds besides the conversation, as the wiring registers them (crew's, once it runs on
 * the engine). Absent: conversations only.
 */
export class OwnerDomains extends Context.Service<OwnerDomains, ReadonlyArray<AnyDomain>>()(
  "t3/engine/owners/OwnerDomains",
) {}
