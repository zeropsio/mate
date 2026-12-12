/**
 * ZeropsCheckRelay — zcp's long checks, live on the call that started them, and the
 * conversation woken with a check's outcome when the call no longer waits for it.
 *
 * zcp runs two checks that take minutes: a stand-up (`zerops_standup`) and a Draft's stage
 * check (`zerops_workflow action="describe-change"` on a Draft that changes how its stage
 * builds). Their progress never reaches the card through the call itself: the Claude CLI's
 * headless stream drops MCP progress notifications. zcp writes the same progress into its status
 * file (`ZCP_STATUS_FILE`: the `standup` section, the `checks` array), so while such a check
 * runs this reads the file at each change and relays every change as its call's progress, live
 * on the call's item in the engine's record (`MateEngine.callProgress`), never stored.
 *
 * A Draft check outlives its call: describe-change waits for it a few minutes, then returns and
 * leaves it running in zcp's MCP process. Its progress stays on the call's item until it ends;
 * an outcome the call did not return (`told: false`), or a check whose process died, wakes the
 * conversation that made the call, once per Draft revision: the engine's wake id
 * (`check`, `<app>/<number>/<head>`) is the persisted mark, so neither a second reader nor a
 * restart wakes it twice. A restart of this server (an update) loses what it followed, while the
 * check may run on or have died with the agent's CLI: at its boot it takes up every check whose
 * call the record opened before it started, from the record's call (`MateEngine.callsOf`), and
 * follows it to its end or its process's death. A process can die without a write, so while a
 * followed entry reads running and not told it is read again every `CHECK_PROCESS_LOOK` besides
 * at each change of the file; nothing else is read on a timer.
 *
 * @module ZeropsCheckRelay
 */
import { wakeId as deriveWakeId, type SpiEvent } from "@t3tools/contracts";
import { completionReceipt } from "@t3tools/shared/completionReceipt";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import { MateEngine, type CallOpened, type ProgressItem } from "../engine/MateEngine.ts";
import { ProviderRuntimeEventBus } from "../spi/ProviderRuntimeEventBus.ts";
import { afterBoot } from "../spi/serverCommandReadiness.ts";
import { ZeropsSetup } from "./ZeropsSetup.ts";
import { ZeropsZcpStatus, type ZcpCheck, type ZcpStatus } from "./ZeropsZcpStatus.ts";
import { SECTION_SKEW_MS } from "./zeropsSetupSteps.ts";

/** The stand-up tool, as the event's tool call names it (its `mcp__…__` prefix stripped). */
export const STAND_UP_TOOL_NAME = "zerops_standup";

/** The tool and action whose call starts a Draft's stage check. */
export const CHECK_TOOL_NAME = "zerops_workflow";
export const CHECK_ACTION = "describe-change";

/** The longest a call is followed: past zcp's own limit for a stand-up or a check. */
export const CHECK_RELAY_LIMIT = Duration.hours(2);

/** How often a followed call is read again without a change of the file: its process may have died. */
export const CHECK_PROCESS_LOOK = Duration.seconds(20);

/** How often a refused wake is asked again, `CHECK_PROCESS_LOOK` apart: ten minutes of an update. */
const WAKE_ASKS = 30;

/** The wake kind a check's outcome arrives under. */
export const CHECK_WAKE_KIND = "check";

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

/** What the card reads of a Draft's check: `payload.zeropsStandUp.check`. */
export interface CheckProgress {
  readonly check: {
    readonly number: number;
    readonly head: string;
    readonly state: ZcpCheck["state"];
    readonly startedAt: string;
    readonly since: string;
    readonly parts: ReadonlyArray<{
      readonly hostname: string;
      readonly phase: string;
      readonly state: string;
      readonly at: string;
      readonly reason?: string;
    }>;
  };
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

/**
 * The check a describe-change call started: the entry zcp stamped with that call's start, within
 * {@link SECTION_SKEW_MS} of it (zcp's clock and the event's are the same machine's, read at
 * slightly different moments), the nearest where several are. None while zcp has written none for
 * it, and none once the Draft's next check replaced it.
 */
export const checkOf = (
  status: ZcpStatus | undefined,
  callStartedAt: string,
): ZcpCheck | undefined => {
  const callStarted = Date.parse(callStartedAt);
  if (!Number.isFinite(callStarted)) return undefined;
  let found: { readonly check: ZcpCheck; readonly off: number } | undefined;
  for (const check of status?.checks ?? []) {
    const off = Math.abs(Date.parse(check.callStartedAt) - callStarted);
    if (!(off <= SECTION_SKEW_MS)) continue;
    if (found === undefined || off < found.off) found = { check, off };
  }
  return found?.check;
};

/**
 * The record's call a check stamped with its start belongs to: the nearest within seconds of it,
 * opened before this server started (a later one this server follows from its start). None where
 * the record holds no such call.
 */
export const callOfCheck = (
  check: ZcpCheck,
  calls: ReadonlyArray<CallOpened>,
  serverStartedAt: number,
): CallOpened | undefined => {
  const callStarted = Date.parse(check.callStartedAt);
  if (!Number.isFinite(callStarted)) return undefined;
  let found: { readonly call: CallOpened; readonly off: number } | undefined;
  for (const call of calls) {
    const off = Math.abs(call.at - callStarted);
    if (!(off <= SECTION_SKEW_MS) || !(call.at < serverStartedAt)) continue;
    if (found === undefined || off < found.off) found = { call, off };
  }
  return found?.call;
};

export const checkProgressOf = (check: ZcpCheck): CheckProgress => ({
  check: {
    number: check.number,
    head: check.head,
    state: check.state,
    startedAt: check.startedAt,
    since: check.since,
    parts: check.parts.map((part) => ({
      hostname: part.hostname,
      phase: part.phase,
      state: part.state,
      at: part.at,
      ...(part.reason === "" ? {} : { reason: part.reason.slice(0, MAX_ERROR_LENGTH) }),
    })),
  },
});

/** One Draft revision's check: the key its one wake is armed under. */
export const checkWakeKey = (check: Pick<ZcpCheck, "app" | "number" | "head">): string =>
  `${check.app}/${String(check.number)}/${check.head}`;

/** The agent's words for a check that ended without zcp's own answer. */
const stoppedText = (check: ZcpCheck): string =>
  `The stage check of Draft #${String(check.number)} (commit ${check.head.slice(0, 12)}) stopped before it ended: zcp's process running it is gone, so it has no outcome. Nothing was written to HQ for it. Describe the change again to check it, and tell the person.`;

/**
 * What the conversation is woken with when a check ends, or `undefined` where nobody is owed one:
 * still running, or its outcome already returned by the call that started it (`told`), or said
 * by a zcp that writes no `told` (whose call always returned it). A running entry whose process
 * is gone and an unfinished one without an outcome carry this server's own words.
 */
export const checkWakeOf = (
  check: ZcpCheck,
  processGone: boolean,
): { readonly key: string; readonly text: string } | undefined => {
  const key = checkWakeKey(check);
  if (check.state === "running") return processGone ? { key, text: stoppedText(check) } : undefined;
  if (check.told !== false) return undefined;
  return { key, text: check.outcome === "" ? stoppedText(check) : check.outcome };
};

/** One string per distinct progress: a write only when it moves. */
const progressKey = (progress: unknown): string => JSON.stringify(progress);

const isStandUpCall = (event: SpiEvent) =>
  event.toolCall?.name === STAND_UP_TOOL_NAME && event.itemId !== undefined;

const isCheckCall = (event: SpiEvent) => {
  const args = event.toolCall?.arguments;
  return (
    event.toolCall?.name === CHECK_TOOL_NAME &&
    event.itemId !== undefined &&
    typeof args === "object" &&
    args !== null &&
    (args as { readonly action?: unknown }).action === CHECK_ACTION
  );
};

export class ZeropsCheckRelay extends Context.Service<
  ZeropsCheckRelay,
  {
    readonly nextPass: Effect.Effect<void>;
    readonly finished: Effect.Effect<void>;
  }
>()("t3/zerops/ZeropsCheckRelay") {}

/** A followed call: its id, its thread and turn, when it started, what was last written, where. */
interface Followed {
  readonly kind: "standup" | "check";
  readonly callId: string;
  readonly threadId: string;
  readonly turnId: string | undefined;
  readonly startedAt: string;
  last: string | undefined;
  item: ProgressItem | undefined;
  /** `check` only: its entry was read once; its call returned. */
  seen: boolean;
  callEnded: boolean;
  /** `check` only: its entry reads running, not told, with a process to look at. */
  watching?: boolean;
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
  /**
   * The Draft checks followed, by call: each until its entry ends, its process dies or the
   * Draft's next check replaces it — past its call's end, and beside the thread's later calls.
   */
  const checks = new Map<string, Followed>();
  const passes = completionReceipt();
  /** One pass at a time per call: its fiber's and its end's never interleave. */
  const lock = yield* Semaphore.make(1);

  const show = (call: Followed, progress: unknown) =>
    Effect.gen(function* () {
      const target =
        call.item ??
        (call.callEnded
          ? yield* engine.itemOfCall(call.threadId, call.callId)
          : {
              providerThread: call.threadId,
              toolName: call.kind === "standup" ? STAND_UP_TOOL_NAME : CHECK_TOOL_NAME,
            });
      if (target === undefined) return;
      call.item = (yield* engine.callProgress(target, progress)) ?? call.item;
    });

  /** The conversation that made the call, woken with the check's outcome once per revision. */
  const wake = (call: Followed, owed: { readonly key: string; readonly text: string }) =>
    Effect.gen(function* () {
      const conversationId =
        call.item?.conversationId ??
        (yield* engine.itemOfCall(call.threadId, call.callId))?.conversationId;
      const run =
        call.turnId === undefined
          ? undefined
          : yield* engine.runOf({ providerTurnId: call.turnId });
      if (conversationId === undefined || run === undefined) {
        yield* Effect.logWarning("zerops check relay: no conversation to tell a check's end", {
          thread: call.threadId,
          key: owed.key,
        });
        return;
      }
      const wakeId = deriveWakeId(conversationId, CHECK_WAKE_KIND, owed.key);
      if ((yield* engine.runOf({ wakeId })) !== undefined) return;
      // A wake refused (an update's boot holds admission until zcp commits it) is asked again
      // apart from the pass, for as long as the relay follows a check: the check is over either way.
      yield* Effect.forkIn(
        Effect.suspend(() =>
          Effect.flatMap(Clock.currentTimeMillis, (dueAt) =>
            engine.wake({
              conversationId,
              kind: CHECK_WAKE_KIND,
              key: owed.key,
              principal: run.principal,
              text: owed.text,
              dueAt,
            }),
          ),
        ).pipe(
          Effect.retry({
            schedule: Schedule.spaced(CHECK_PROCESS_LOOK),
            times: WAKE_ASKS,
          }),
          Effect.catchCause((cause) =>
            Effect.logWarning("zerops check relay: a check's end was not told", {
              key: owed.key,
              cause,
            }),
          ),
        ),
        scope,
      );
    });

  /** A stand-up pass: whether its MCP process is provably gone, which leaves the last write. */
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

  /** A check pass: whether the check is over for this call — ended, died, replaced or never begun. */
  const checkPass = (call: Followed) =>
    Effect.gen(function* () {
      const check = checkOf(yield* zcpStatus.current, call.startedAt);
      if (check === undefined) {
        // Replaced by the Draft's next check, or a describe that started none.
        if (!call.seen && !call.callEnded) return false;
        if (call.item !== undefined) yield* engine.callProgress(call.item, null);
        return true;
      }
      call.seen = true;
      call.watching =
        check.state === "running" && check.told !== true && check.process !== undefined;
      const gone =
        check.state === "running" &&
        check.process !== undefined &&
        (yield* setup.processGone(check.process));
      if (check.state === "running" && !gone) {
        const progress = checkProgressOf(check);
        const written = progressKey(progress);
        if (written !== call.last) {
          yield* show(call, progress);
          call.last = written;
        }
        return false;
      }
      // Its end: what was live of it goes, and the outcome its call did not return goes to its conversation.
      if (call.item !== undefined) yield* engine.callProgress(call.item, null);
      const owed = checkWakeOf(check, gone);
      if (owed !== undefined) yield* wake(call, owed);
      return true;
    });

  const pass = (call: Followed) =>
    lock
      .withPermits(1)(call.kind === "standup" ? standUpPass(call) : checkPass(call))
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
        // The one miss no write reports is a zcp killed mid-check: only while its entry reads
        // running and not told is the file read again on a timer, beside its changes.
        while (!(yield* pass(call)))
          yield* call.watching === true
            ? Effect.raceFirst(changes.next, Effect.sleep(CHECK_PROCESS_LOOK))
            : changes.next;
      }),
    ).pipe(
      Effect.timeout(CHECK_RELAY_LIMIT),
      Effect.ignore,
      Effect.ensuring(
        Effect.suspend(() => {
          if (checks.get(call.callId) === call) checks.delete(call.callId);
          return Effect.void;
        }),
      ),
    );

  const unfollowStandUp = (threadId: string) =>
    Effect.gen(function* () {
      const followed = standUps.get(threadId);
      standUps.delete(threadId);
      if (followed?.fiber !== undefined) yield* Fiber.interrupt(followed.fiber);
    });

  /** Each thread's call that last ended: a late update of it is no new call. */
  const ended = new Set<string>();

  const begin = (event: SpiEvent, kind: Followed["kind"]) =>
    Effect.gen(function* () {
      const call: Followed = {
        kind,
        callId: event.itemId!,
        threadId: event.threadId,
        turnId: event.turnId ?? undefined,
        startedAt: event.createdAt,
        last: undefined,
        item: undefined,
        seen: false,
        callEnded: false,
      };
      if (kind === "standup") {
        standUps.set(event.threadId, call);
        yield* setup.noteStandUpCall({
          threadId: event.threadId,
          turnId: event.turnId ?? undefined,
          startedAt: event.createdAt,
        });
      } else {
        checks.set(call.callId, call);
      }
      call.fiber = yield* Effect.forkIn(follow(call), scope);
    });

  const handle = (event: SpiEvent) =>
    Effect.gen(function* () {
      const kind = isStandUpCall(event) ? "standup" : isCheckCall(event) ? "check" : undefined;
      if (kind === undefined) return;
      const callId = event.itemId!;
      const followed = kind === "standup" ? standUps.get(event.threadId) : checks.get(callId);
      const same = followed?.callId === callId;
      // A call starts at its start — or, from an ACP agent, which sends none, at its first update.
      const begins =
        event.type === "item.started" || (event.type === "item.updated" && !ended.has(callId));
      if (begins && !same) {
        if (kind === "standup") yield* unfollowStandUp(event.threadId);
        yield* begin(event, kind);
        return;
      }
      if (event.type !== "item.completed" || followed === undefined || !same) return;
      ended.add(callId);
      followed.callEnded = true;
      if (kind === "check") {
        // Its check may run on past it: one pass now, the fiber follows the rest.
        if (yield* pass(followed)) {
          checks.delete(callId);
          if (followed.fiber !== undefined) yield* Fiber.interrupt(followed.fiber);
        }
        return;
      }
      yield* unfollowStandUp(event.threadId);
      // The call's end: what the file says of it last, once more.
      yield* pass(followed);
      // Its result is in the record now: what was live of it goes.
      yield* engine.callProgress(
        { providerThread: event.threadId, toolName: STAND_UP_TOOL_NAME },
        null,
      );
    });

  /**
   * At boot: every check zcp's file holds that its call did not hear the end of, made by a call
   * the record opened before this server started — what a restart left — followed from there.
   */
  const startedAt = yield* Clock.currentTimeMillis;
  const takeUp = Effect.gen(function* () {
    const status = yield* zcpStatus.current;
    for (const check of status?.checks ?? []) {
      if (check.told === true) continue;
      const callStarted = Date.parse(check.callStartedAt);
      if (!Number.isFinite(callStarted)) continue;
      const opened = callOfCheck(
        check,
        yield* engine.callsOf({
          toolName: CHECK_TOOL_NAME,
          from: callStarted - SECTION_SKEW_MS,
          to: callStarted + SECTION_SKEW_MS,
        }),
        startedAt,
      );
      if (opened === undefined) continue;
      const call: Followed = {
        kind: "check",
        callId: `record:${opened.itemId}`,
        threadId: "",
        turnId: opened.providerTurnId,
        startedAt: check.callStartedAt,
        last: undefined,
        item: { conversationId: opened.conversationId, itemId: opened.itemId },
        seen: false,
        callEnded: true,
      };
      if (checks.has(call.callId)) continue;
      checks.set(call.callId, call);
      call.fiber = yield* Effect.forkIn(follow(call), scope);
    }
  });

  yield* Effect.forkScoped(Stream.runForEach(bus.events, handle));
  yield* Effect.forkScoped(
    afterBoot(takeUp).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("zerops check relay: the checks a restart left were not taken up", cause),
      ),
    ),
  );
  return {
    nextPass: Effect.suspend(passes.next),
    finished: Effect.suspend(() =>
      Effect.forEach(
        [...standUps.values(), ...checks.values()].flatMap((call) =>
          call.fiber === undefined ? [] : [call.fiber],
        ),
        Fiber.await,
        { discard: true },
      ),
    ),
  };
});

export const layer = Layer.effect(ZeropsCheckRelay, make);
