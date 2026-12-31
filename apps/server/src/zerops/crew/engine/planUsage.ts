/**
 * The plan's usage as the crew's usage stop reads it: the account's windows the instance's snapshot
 * holds — the bars the person sees — never a single streamed rate-limit event. Claude streams one
 * only near a threshold or at a refusal, so the last one could stand for days after its window
 * reset (H10, 2026-10-11: a reading of 100 % kept while the plan read 23 % / 39 %).
 *
 * @module crew/engine/planUsage
 */
import type { ServerProvider, ServerProviderUsageLimits } from "@t3tools/contracts";

import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import type { UsageWindow } from "./state.ts";

type ProviderUsage = Pick<ServerProvider, "instanceId" | "usageLimits">;
interface PlanReading {
  readonly login: string;
  readonly windows: ReadonlyArray<UsageWindow>;
}

/**
 * The plan's windows still open at `nowMs`, fullest first, each with when it renews; none when the
 * login reports none, so an agent that reports no usage never holds a crewmate.
 */
const openWindows = (
  limits: ServerProviderUsageLimits | undefined,
  nowMs: number,
): ReadonlyArray<UsageWindow> =>
  (limits?.windows ?? [])
    .map((window) => ({
      percent: window.usedPercent,
      resetsAt: window.resetsAt === undefined ? null : Date.parse(window.resetsAt),
    }))
    .filter((window) => window.resetsAt === null || window.resetsAt > nowMs)
    .toSorted((a, b) => b.percent - a.percent || (a.resetsAt ?? 0) - (b.resetsAt ?? 0));

/** Codex's answers put one window's renewal a second apart, so readings this close say the same. */
const SAME_RENEWAL_MS = 60_000;

const sameReading = (a: ReadonlyArray<UsageWindow>, b: ReadonlyArray<UsageWindow>): boolean =>
  a.length === b.length &&
  a.every(({ percent, resetsAt }, index) => {
    const other = b[index]!;
    return percent !== other.percent || resetsAt === null || other.resetsAt === null
      ? percent === other.percent && resetsAt === other.resetsAt
      : Math.abs(resetsAt - other.resetsAt) < SAME_RENEWAL_MS;
  });

/** Each instance's reading that moved since `told`, which it then holds. */
export const movedPlanUsage = (
  providers: ReadonlyArray<ProviderUsage>,
  nowMs: number,
  told: Map<string, ReadonlyArray<UsageWindow>>,
): ReadonlyArray<PlanReading> =>
  providers.flatMap((provider) => {
    const login = provider.instanceId as string;
    const windows = openWindows(provider.usageLimits, nowMs);
    const last = told.get(login);
    if (last !== undefined && sameReading(last, windows)) return [];
    told.set(login, windows);
    return [{ login, windows }];
  });

/**
 * The plan's usage as the person sees it: each login's reading now, then again whenever it moves.
 * Every run of the stream keeps its own record of what it told, so each crew hears every reading.
 */
export const planUsageReadings = <R, R2>(
  now: Effect.Effect<ReadonlyArray<ProviderUsage>, never, R>,
  changes: Stream.Stream<ReadonlyArray<ProviderUsage>, never, R2>,
): Stream.Stream<PlanReading, never, R | R2> =>
  Stream.suspend(() => {
    const told = new Map<string, ReadonlyArray<UsageWindow>>();
    return Stream.concat(Stream.fromEffect(now), changes).pipe(
      Stream.mapEffect((providers) =>
        Effect.map(Clock.currentTimeMillis, (at) => movedPlanUsage(providers, at, told)),
      ),
      Stream.flatMap((readings) => Stream.fromIterable(readings)),
    );
  });
