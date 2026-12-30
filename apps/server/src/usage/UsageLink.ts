/** Live Mate turns are captured independently of HQ connectivity and browser demand. */
import { AGENT_USAGE_CAPTURE_PROTOCOL, UsageProviderKind } from "@t3tools/contracts";
import type { KeyLinkDown, LinkUsageSender, MateLinkUp } from "@t3tools/shared/mateLink";
import type { UsageLinkUp, UsageLinkDown } from "@t3tools/shared/agentUsage";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import { ServerConfig } from "../config.ts";
import { ProviderRuntimeEventBus } from "../spi/ProviderRuntimeEventBus.ts";
import { ZeropsProjectFeed } from "../zerops/ZeropsProjectFeed.ts";
import { makeUsageOutbox } from "./UsageOutbox.ts";

export interface UsageLane {
  readonly ping: Effect.Effect<void>;
  /** The link's usage sender as HQ's opening names it (its `welcome`); none: HQ names none. */
  readonly sender: (usage: LinkUsageSender | undefined) => Effect.Effect<void>;
  readonly receive: (message: KeyLinkDown) => Effect.Effect<void>;
  readonly run: Effect.Effect<never>;
}
export interface UsageLink {
  readonly open: (
    send: (frame: MateLinkUp) => Effect.Effect<void>,
  ) => Effect.Effect<UsageLane, never, Scope.Scope>;
}
const decodeProvider = Schema.decodeUnknownEffect(UsageProviderKind);

/** The refusals that are about the sending Mate, not about what it sent. */
const SENDER_REFUSALS: ReadonlySet<string> = new Set(["mate_retired", "credential_revoked"]);

export const makeUsageLink = Effect.gen(function* () {
  const outbox = yield* makeUsageOutbox;
  const bus = yield* ProviderRuntimeEventBus;
  const config = yield* ServerConfig;
  const feed = yield* ZeropsProjectFeed;
  let wake: (() => void) | undefined;
  // Acquire the SPI subscription before this layer returns and command admission can open.
  yield* Effect.forkScoped(
    bus.events.pipe(
      Stream.runForEach((event) =>
        event.type === "turn.usage.completed"
          ? Effect.gen(function* () {
              const provider = yield* decodeProvider(
                event.provider === "claudeAgent" ? "claude" : event.provider,
              );
              yield* outbox.record({ provider, at: event.createdAt, ...event.payload });
              wake?.();
            }).pipe(
              Effect.catchCause((cause) =>
                Effect.logError("Usage fact rejected; later turns remain independent", cause),
              ),
            )
          : Effect.void,
      ),
    ),
    { startImmediately: true },
  );
  let active: object | undefined;
  return {
    open: (send) =>
      Effect.gen(function* () {
        const lane = {};
        type Work =
          | { readonly type: "sender"; readonly usage: LinkUsageSender | undefined }
          | { readonly type: "receipt"; readonly message: KeyLinkDown }
          | { readonly type: "ping" }
          | { readonly type: "changed" };
        const changed = yield* Queue.unbounded<Work>();
        let negotiated = false;
        let flight: UsageLinkUp | undefined;
        // New turns follow the refused batch in rowid order. Only its turns need individual receipts.
        let alone = 0;
        let lastSender: LinkUsageSender | undefined;
        const safe = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
          effect.pipe(
            Effect.catchCause((cause) =>
              Effect.logError("Usage delivery failed; outbox retained", cause),
            ),
            Effect.asVoid,
          );
        const next = (resend = false) =>
          Effect.gen(function* () {
            if (!negotiated || active !== lane) return;
            if (flight) {
              if (resend) yield* send(flight);
              return;
            }
            flight = yield* outbox.batch(alone > 0 ? 1 : undefined);
            if (flight) yield* send(flight);
          });
        // The link's key proves the project, so the sender HQ names is this Mate's.
        const negotiate = Effect.fnUntraced(function* (usage: LinkUsageSender | undefined) {
          lastSender = usage;
          if (negotiated || !config.zerops || usage?.capture !== AGENT_USAGE_CAPTURE_PROTOCOL)
            return;
          // HQ's word before the Mate's own Zerops read, which may still name the organization it left.
          const orgId =
            usage.orgId ??
            Option.getOrUndefined(Option.map(yield* feed.ownProject, ({ clientId }) => clientId));
          if (orgId === undefined) return;
          yield* outbox.bind({
            orgId,
            projectId: config.zerops.projectId,
            mateId: usage.mateId,
          });
          active = lane;
          negotiated = true;
          wake = () => Queue.offerUnsafe(changed, { type: "changed" });
          yield* next();
        });
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            if (active === lane) {
              active = undefined;
              wake = undefined;
            }
          }),
        );
        const receive = Effect.fnUntraced(function* (message: KeyLinkDown) {
          if (!negotiated || active !== lane || !flight || !message.type.startsWith("usage-"))
            return;
          const receipt = message as UsageLinkDown;
          if (receipt.type === "usage-error") {
            // HQ names a frame it cannot decode `unknown`: it cannot read this Mate's frames, whichever batch it was.
            const undecodable = receipt.batchId === "unknown";
            // HQ refuses this Mate or its key, whatever the batch: none of its turns is at fault.
            const senderRefused = SENDER_REFUSALS.has(receipt.code);
            if (receipt.batchId !== flight.batchId && !undecodable) return;
            if (receipt.disposition === "transient") {
              yield* Effect.logWarning("HQ did not acknowledge usage; batch resent", receipt);
              return;
            }
            if (receipt.disposition === "refused" && !undecodable && !senderRefused) {
              const facts = flight.facts.length;
              if (facts > 1) {
                alone = facts;
                yield* Effect.logWarning("HQ refused usage; batch goes one by one", {
                  ...receipt,
                  facts,
                });
              } else {
                yield* outbox.park(flight.facts[0]!);
                if (alone > 0) alone--;
                yield* Effect.logWarning("HQ refused usage; turn parked", { ...receipt, facts });
              }
              flight = undefined;
              yield* next();
              return;
            }
            // Fenced, unsupported, undecodable or refused as a sender: this lane sends nothing until a fresh opening negotiates again.
            yield* Effect.logWarning("HQ closed the usage lane; outbox retained", receipt);
            flight = undefined;
            alone = 0;
            negotiated = false;
            lastSender = undefined;
            if (active === lane) {
              active = undefined;
              wake = undefined;
            }
            return;
          }
          if (receipt.batchId !== flight.batchId) return;
          yield* outbox.acknowledge(flight, receipt.accepted);
          if (alone > 0 && receipt.accepted.length > 0) alone--;
          flight = undefined;
          yield* next();
        });
        // Storage recovery must not hold the connection's reader or delay its pongs.
        return {
          sender: (usage) => Queue.offer(changed, { type: "sender", usage }).pipe(Effect.asVoid),
          ping: Queue.offer(changed, { type: "ping" }).pipe(Effect.asVoid),
          receive: (message) =>
            Queue.offer(changed, { type: "receipt", message }).pipe(Effect.asVoid),
          run: Effect.forever(
            Queue.take(changed).pipe(
              Effect.flatMap((work) =>
                safe(
                  work.type === "sender"
                    ? negotiate(work.usage)
                    : work.type === "receipt"
                      ? receive(work.message)
                      : work.type === "ping"
                        ? Effect.suspend(() =>
                            !negotiated && lastSender ? negotiate(lastSender) : next(true),
                          )
                        : next(),
                ),
              ),
            ),
          ),
        } satisfies UsageLane;
      }),
  } satisfies UsageLink;
});
