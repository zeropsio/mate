/**
 * ZeropsCheckRelay — zcp's stand-up, live on the call that started it.
 *
 * A stand-up (`zerops_standup`) takes minutes, and its progress never reaches the card through
 * the call itself: the Claude CLI's headless stream drops MCP progress notifications. zcp writes
 * the same progress into its status file (`ZCP_STATUS_FILE`, its `standup` section), so while a
 * stand-up call runs this reads the file at each change and relays every change as the call's
 * progress, live on the call's item in the engine's record (`MateEngine.callProgress`), never
 * stored. One stand-up is followed per thread, its newest call; its call's end clears it. A
 * Draft's stage check is HQ's (a Preview build of origin `describe` it queues after a handover,
 * never after a working note), told to the Mate as any failed build is: nothing of it is read here.
 *
 * @module ZeropsCheckRelay
 */
import type { SpiEvent } from "@t3tools/contracts";
import { completionReceipt } from "@t3tools/shared/completionReceipt";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import { MateEngine, type ProgressItem } from "../engine/MateEngine.ts";
import { ProviderRuntimeEventBus } from "../spi/ProviderRuntimeEventBus.ts";
import { ZeropsSetup } from "./ZeropsSetup.ts";
import { ZeropsZcpStatus, type ZcpStatus } from "./ZeropsZcpStatus.ts";
import { SECTION_SKEW_MS } from "./zeropsSetupSteps.ts";

/** The stand-up tool, as the event's tool call names it (its `mcp__…__` prefix stripped). */
export const STAND_UP_TOOL_NAME = "zerops_standup";

/** The longest a call is followed: past zcp's own limit for a stand-up. */
export const CHECK_RELAY_LIMIT = Duration.hours(2);

/** A service's error, cut: a card line, not a log. */
const MAX_ERROR_LENGTH = 300;

/** What the card reads of a stand-up: `payload.zeropsStandUp`. */
export interface StandUpProgress {
  readonly phase: string;
  readonly state: string;
  readonly services: ReadonlyArray<{
    readonly hostname: string;
    readonly step: string;
    readonly state: string;
    readonly processId: string;
    readonly at: string;
    readonly error?: string;
  }>;
}

/**
 * The stand-up section as this call's progress, or `undefined` while it is
 * none of this call's: absent, idle, or run by a call that began before this
 * one did (the previous call's, until zcp writes this one's). A section is
 * matched by the start of the call now running it — a stage call's, for the
 * section its first call left waiting — else, from a zcp that stamps none,
 * by its own start.
 */
export const standUpProgressOf = (
  status: ZcpStatus | undefined,
  callStartedAt: string,
): StandUpProgress | undefined => {
  const section = status?.standup;
  if (section === undefined || section.state === undefined || section.state === "idle") {
    return undefined;
  }
  const started = Date.parse(section.callStartedAt);
  const callStarted = Date.parse(callStartedAt);
  if (!Number.isFinite(started) || started < callStarted - SECTION_SKEW_MS) return undefined;
  return {
    phase: section.phase,
    state: section.state,
    services: section.services.map((service) => ({
      hostname: service.hostname,
      step: service.step,
      state: service.state,
      processId: service.processId,
      at: service.at,
      ...(service.error === "" ? {} : { error: service.error.slice(0, MAX_ERROR_LENGTH) }),
    })),
  };
};

/** One string per distinct progress: a write only when it moves. */
const progressKey = (progress: unknown): string => JSON.stringify(progress);

const isStandUpCall = (event: SpiEvent) =>
  event.toolCall?.name === STAND_UP_TOOL_NAME && event.itemId !== undefined;

export class ZeropsCheckRelay extends Context.Service<
  ZeropsCheckRelay,
  {
    readonly nextPass: Effect.Effect<void>;
    readonly finished: Effect.Effect<void>;
  }
>()("t3/zerops/ZeropsCheckRelay") {}

/** A followed call: its id, its thread, when it started, what was last written, where. */
interface Followed {
  readonly callId: string;
  readonly threadId: string;
  readonly startedAt: string;
  last: string | undefined;
  item: ProgressItem | undefined;
  fiber?: Fiber.Fiber<void>;
}

export const make = Effect.gen(function* () {
  const bus = yield* ProviderRuntimeEventBus;
  const setup = yield* ZeropsSetup;
  const zcpStatus = yield* ZeropsZcpStatus;
  const engine = yield* MateEngine;
  const scope = yield* Effect.scope;
  /**
   * The one stand-up call followed per thread — its newest: a newer call in the thread (a retry
   * of one that died without an end) ends it, so a dead call is never followed on and a retry's
   * progress never lands on its card.
   */
  const standUps = new Map<string, Followed>();
  const passes = completionReceipt();
  /** One pass at a time: a call's fiber's and its end's never interleave. */
  const lock = yield* Semaphore.make(1);

  const show = (call: Followed, progress: unknown) =>
    Effect.gen(function* () {
      const target = call.item ?? {
        providerThread: call.threadId,
        toolName: STAND_UP_TOOL_NAME,
      };
      call.item = (yield* engine.callProgress(target, progress)) ?? call.item;
    });

  /** A pass: whether its MCP process is provably gone, which leaves the last write. */
  const standUpPass = (call: Followed) =>
    Effect.gen(function* () {
      const status = yield* zcpStatus.current;
      const progress = standUpProgressOf(status, call.startedAt);
      if (progress === undefined) return false;
      if (yield* setup.standUpGone(status)) return true;
      const written = progressKey(progress);
      if (written === call.last) return false;
      yield* show(call, progress);
      call.last = written;
      return false;
    });

  const pass = (call: Followed) =>
    lock
      .withPermits(1)(standUpPass(call))
      .pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("zerops check relay: a pass failed", cause).pipe(Effect.as(false)),
        ),
        Effect.ensuring(passes.complete),
      );

  /** Read at the call's start, then at each change of the file, until its pass says it is over. */
  const follow = (call: Followed) =>
    Effect.scoped(
      Effect.gen(function* () {
        const changes = yield* zcpStatus.changes;
        while (!(yield* pass(call))) yield* changes.next;
      }),
    ).pipe(
      Effect.timeout(CHECK_RELAY_LIMIT),
      Effect.ignore({
        log: "Warn",
        message: "zerops check relay: a call was not followed to its end",
      }),
    );

  const unfollow = (threadId: string) =>
    Effect.gen(function* () {
      const followed = standUps.get(threadId);
      standUps.delete(threadId);
      if (followed?.fiber !== undefined) yield* Fiber.interrupt(followed.fiber);
    });

  /** Each thread's call that last ended: a late update of it is no new call. */
  const ended = new Set<string>();

  const begin = (event: SpiEvent) =>
    Effect.gen(function* () {
      const call: Followed = {
        callId: event.itemId!,
        threadId: event.threadId,
        startedAt: event.createdAt,
        last: undefined,
        item: undefined,
      };
      standUps.set(event.threadId, call);
      yield* setup.noteStandUpCall({
        threadId: event.threadId,
        turnId: event.turnId ?? undefined,
        startedAt: event.createdAt,
      });
      call.fiber = yield* Effect.forkIn(follow(call), scope);
    });

  const handle = (event: SpiEvent) =>
    Effect.gen(function* () {
      if (!isStandUpCall(event)) return;
      const callId = event.itemId!;
      const followed = standUps.get(event.threadId);
      const same = followed?.callId === callId;
      // A call starts at its start — or, from an ACP agent, which sends none, at its first update.
      const begins =
        event.type === "item.started" || (event.type === "item.updated" && !ended.has(callId));
      if (begins && !same) {
        yield* unfollow(event.threadId);
        yield* begin(event);
        return;
      }
      if (event.type !== "item.completed" || followed === undefined || !same) return;
      ended.add(callId);
      yield* unfollow(event.threadId);
      // The call's end: what the file says of it last, once more.
      yield* pass(followed);
      // Its result is in the record now: what was live of it goes.
      yield* engine.callProgress(
        { providerThread: event.threadId, toolName: STAND_UP_TOOL_NAME },
        null,
      );
    });

  yield* Effect.forkScoped(Stream.runForEach(bus.events, handle));
  return {
    nextPass: Effect.suspend(passes.next),
    finished: Effect.suspend(() =>
      Effect.forEach(
        [...standUps.values()].flatMap((call) => (call.fiber === undefined ? [] : [call.fiber])),
        Fiber.await,
        { discard: true },
      ),
    ),
  };
});

export const layer = Layer.effect(ZeropsCheckRelay, make);
