/**
 * The account's engine conversations: one host per account store — its subscriptions, its
 * operations and its streamed text — and the route a Mate's conversation takes, decided at the
 * door from the protocol its descriptor names: the engine, or an update of the app.
 *
 * @module data/engineHost
 */
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Atom, type AtomRegistry } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import type { PreparedConnection } from "../connection/model.ts";
import {
  engineProtocol,
  makeEngineConversationWire,
  makeMateEngineConversations,
} from "./adapters/mateEngine.ts";
import { ENGINE_LIVE_POLICY, makeEngineLiveText, type EngineLiveText } from "./engineLive.ts";
import {
  makeEngineCallWire,
  makeMateEngineOperations,
  type MateEngineOperations,
} from "./operations/executors/mateEngine.ts";
import type { AccountStore } from "./store.ts";

export interface MateEngineHost {
  readonly store: AccountStore;
  /** The registry the store publishes into: where its projections are read. */
  readonly atoms: AtomRegistry.AtomRegistry;
  readonly conversations: ReturnType<typeof makeMateEngineConversations>;
  readonly operations: MateEngineOperations;
  readonly live: EngineLiveText;
  /**
   * Published pages: a height this client laid one out at, recorded for its later views. A view's
   * own measurement, sent once and forgotten: a failure only means a later view measures again.
   */
  readonly pages: {
    readonly recordHeight: (input: {
      readonly environmentId: string;
      readonly conversationId: string;
      readonly itemId: string;
      readonly width: number;
      readonly height: number;
    }) => void;
  };
  /**
   * The person writes in a conversation: its agent starts its session now, so the message waits
   * for none. Asked again every {@link WRITING_ASK_MS} while they write, before the Mate closes one
   * no message came to. Lost or unknown to an older Mate, the message starts it as before.
   */
  readonly writing: (input: {
    readonly environmentId: string;
    readonly conversationId: string;
  }) => void;
  readonly close: () => void;
}

/** Under the time a Mate keeps a session opened for a message not sent yet (`PREPARED_IDLE_MS`). */
const WRITING_ASK_MS = 4 * 60_000;

/** This client and the Mate speak no common protocol: the person updates one. Never retried. */
export class MateEngineUnsupported extends Schema.TaggedError<MateEngineUnsupported>()(
  "MateEngineUnsupported",
  { message: Schema.String },
) {}

/** The signed-in account's host; `null` until its store mounts. */
export const mateEngineHostAtom = Atom.make<MateEngineHost | null>(null).pipe(Atom.keepAlive);

export function makeMateEngineHost(options: {
  readonly store: AccountStore;
  readonly atoms: AtomRegistry.AtomRegistry;
  readonly registry: EnvironmentRegistry["Service"];
  readonly makeId: () => string;
  readonly setTimer: (callback: () => void, delayMs: number) => unknown;
  readonly clearTimer: (handle: unknown) => void;
  /** The language the person's app runs in, as a BCP 47 tag: each send carries it. */
  readonly locale: () => string | undefined;
}): MateEngineHost {
  const live = makeEngineLiveText({
    policy: ENGINE_LIVE_POLICY,
    setTimer: options.setTimer,
    clearTimer: options.clearTimer,
  });
  const wire = makeEngineConversationWire(options.registry);
  const conversations = makeMateEngineConversations({
    store: options.store,
    wire,
    live,
    setTimer: options.setTimer,
    clearTimer: options.clearTimer,
  });
  const operations = makeMateEngineOperations({
    store: options.store,
    wire: makeEngineCallWire(options.registry, options.locale),
    makeId: options.makeId,
  });
  const asked = new Set<string>();
  return {
    store: options.store,
    atoms: options.atoms,
    conversations,
    operations,
    live,
    pages: {
      recordHeight: ({ environmentId, conversationId, itemId, width, height }) => {
        Effect.runFork(
          (
            wire.recordPageHeight?.({ environmentId, conversationId }, itemId, width, height) ??
            Effect.void
          ).pipe(Effect.ignore),
        );
      },
    },
    writing: ({ environmentId, conversationId }) => {
      const key = `${environmentId}/${conversationId}`;
      if (asked.has(key)) return;
      asked.add(key);
      options.setTimer(() => asked.delete(key), WRITING_ASK_MS);
      Effect.runFork(
        (
          wire.prepareSession?.({ environmentId, conversationId }, options.makeId()) ?? Effect.void
        ).pipe(Effect.ignore),
      );
    },
    close: () => {
      operations.close();
      conversations.close();
      live.close();
    },
  };
}

/** Where a Mate's conversation is read and written. */
export type EngineRoute =
  | { readonly kind: "unknown" }
  | { readonly kind: "engine"; readonly protocol: number }
  /** The Mate serves only a newer protocol: the person updates the app. */
  | { readonly kind: "update" };

export function engineRouteOf(prepared: Pick<PreparedConnection, "mateEngine">): EngineRoute {
  if (prepared.mateEngine === undefined) return { kind: "unknown" };
  const protocol = engineProtocol(prepared.mateEngine);
  return protocol === null ? { kind: "update" } : { kind: "engine", protocol };
}
