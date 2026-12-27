import type { SubscribeUpdateChanges } from "../update/subscribeChanges.ts";
/**
 * ProviderRuntimeEventBus - the owned SPI seam for provider runtime events.
 *
 * `apps/server/src/zerops/**` (and, in a future slice, the orchestration
 * reactors that read `ProviderService.streamEvents` today) should depend on
 * this tag instead of reaching into `~/provider/**` directly. `spi/**` is the
 * only owned place allowed to import driver internals — see
 * `docs/internals/zerops/` (SPI plan, D3).
 *
 * `events` stays a THIN wrapper over the delivery guarantee (D6):
 * `ProviderService.streamEvents` is already an unbounded, per-access fresh
 * subscription that never drops an accepted event for a live subscriber and
 * never blocks the producer or another subscriber. This bus adds exactly
 * ONE stage on top — the SPI-4
 * `toolCall` enrichment below — and no bounded/dropping buffer of its own,
 * so the same lossless-while-subscribed guarantee still holds: an
 * enrichment map is a synchronous per-element transform, not a second
 * broadcast.
 *
 * @module ProviderRuntimeEventBus
 */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import {
  PROVIDER_RUNTIME_SPI_VERSION,
  type CanonicalItemType,
  type SpiEnrichmentFailure,
  type SpiEvent,
  type ProviderRuntimeEvent,
} from "@t3tools/contracts";

import { ProviderService } from "../provider/Services/ProviderService.ts";
import { enrichedEvent } from "./enrich.ts";

export interface ProviderRuntimeEventBusShape {
  readonly eventBarrier?: {
    readonly events: Stream.Stream<{ readonly sequence: number; readonly event: SpiEvent }>;
    readonly position: Effect.Effect<{ readonly published: number; readonly processing: number }>;
    readonly changes: Stream.Stream<void>;
    readonly subscribeChanges?: SubscribeUpdateChanges;
  };
  /**
   * The SPI version this bus was built against (`providerRuntimeSpi.ts`) — a
   * hook for a future adapter-version gate, not yet read by anything.
   */
  readonly version: typeof PROVIDER_RUNTIME_SPI_VERSION;

  /**
   * The canonical provider runtime event stream, decoupled from
   * `~/provider/**` and carrying the owned `toolCall` and `fileUse`
   * enrichments (`apps/server/src/spi/toolCall.ts`, `fileUse.ts`). Every access is a fresh
   * subscription, exactly as `ProviderService.streamEvents` is today: an
   * event published before a given subscriber starts running is invisible
   * to it, and a subscriber that falls behind is never dropped or blocked
   * against.
   */
  readonly events: Stream.Stream<SpiEvent>;

  /**
   * One entry per tool-lifecycle item whose `data` shape enrichment could
   * not read — the loud side channel for what would otherwise be a silent
   * `event.toolCall` or `event.fileUse` missing on a driver shape change. Every
   * occurrence is published here (for a caller that wants a count); the
   * corresponding `Effect.logWarning` fires only once per (provider,
   * itemType, reason) signature over this bus's lifetime. A fresh
   * subscription per access, same as `events` — nothing is buffered for a
   * subscriber that arrives late.
   */
  readonly enrichmentFailures: Stream.Stream<SpiEnrichmentFailure>;
}

export class ProviderRuntimeEventBus extends Context.Service<
  ProviderRuntimeEventBus,
  ProviderRuntimeEventBusShape
>()("t3/spi/ProviderRuntimeEventBus") {}

/**
 * Builds the enriched `events`/`enrichmentFailures` pair over a raw provider
 * event stream, for `ProviderRuntimeEventBusLive`.
 */
const enrich = (
  rawEvents: Stream.Stream<SpiEvent>,
): Effect.Effect<
  Pick<ProviderRuntimeEventBusShape, "events" | "enrichmentFailures"> & {
    readonly enrichEvent: (event: ProviderRuntimeEvent) => Effect.Effect<SpiEvent>;
  }
> =>
  Effect.gen(function* () {
    const failuresHub = yield* PubSub.unbounded<SpiEnrichmentFailure>();
    const warnedSignatures = yield* Ref.make(new Set<string>());

    const report = (event: ProviderRuntimeEvent, itemType: CanonicalItemType, reason: string) =>
      Effect.gen(function* () {
        const failure: SpiEnrichmentFailure = {
          eventId: event.eventId,
          provider: event.provider,
          itemType,
          reason,
        };
        const signature = `${failure.provider}:${failure.itemType}:${failure.reason}`;
        const alreadyWarned = (yield* Ref.get(warnedSignatures)).has(signature);
        if (!alreadyWarned) {
          yield* Ref.update(warnedSignatures, (signatures) => new Set(signatures).add(signature));
          yield* Effect.logWarning(
            "SPI enrichment could not read a recognized tool item's data shape",
            failure,
          );
        }
        yield* PubSub.publish(failuresHub, failure);
      });

    const enrichEvent = (event: ProviderRuntimeEvent) =>
      Effect.gen(function* () {
        const enriched = enrichedEvent(event);
        for (const { itemType, reason } of enriched.unread) yield* report(event, itemType, reason);
        return enriched.event;
      });
    const events = rawEvents.pipe(Stream.mapEffect(enrichEvent));
    return { events, enrichmentFailures: Stream.fromPubSub(failuresHub), enrichEvent };
  });

export const ProviderRuntimeEventBusLive = Layer.effect(
  ProviderRuntimeEventBus,
  Effect.gen(function* () {
    const provider = yield* ProviderService;
    const enriched = yield* enrich(provider.streamEvents);
    const barrier = provider.eventBarrier;
    return {
      ...(barrier === undefined
        ? {}
        : {
            eventBarrier: {
              position: barrier.position,
              changes: barrier.changes,
              ...(barrier.subscribeChanges === undefined
                ? {}
                : { subscribeChanges: barrier.subscribeChanges }),
              events: barrier.events.pipe(
                Stream.mapEffect(({ sequence, event }) =>
                  enriched.enrichEvent(event).pipe(Effect.map((event) => ({ sequence, event }))),
                ),
              ),
            },
          }),
      version: PROVIDER_RUNTIME_SPI_VERSION,
      ...enriched,
    } satisfies ProviderRuntimeEventBusShape;
  }),
);
