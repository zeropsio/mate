/**
 * The plan's usage as the crew's usage stop reads it: the account's windows the instance's snapshot
 * holds — the bars the person sees — never a single streamed rate-limit event. Claude streams one
 * only near a threshold or at a refusal, so the last one could stand for days after its window
 * reset (H10, 2026-10-11: a reading of 100 % kept while the plan read 23 % / 39 %).
 *
 * @module crew/engine/planUsage
 */
import type { ServerProvider, ServerProviderUsageLimits } from "@t3tools/contracts";

import type { UsageWindow } from "./state.ts";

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

/** Each instance's reading that moved since `told`, which it then holds. */
export const movedPlanUsage = (
  providers: ReadonlyArray<Pick<ServerProvider, "instanceId" | "usageLimits">>,
  nowMs: number,
  told: Map<string, string>,
): ReadonlyArray<{ readonly login: string; readonly windows: ReadonlyArray<UsageWindow> }> =>
  providers.flatMap((provider) => {
    const login = provider.instanceId as string;
    const windows = openWindows(provider.usageLimits, nowMs);
    const key = JSON.stringify(windows);
    if (told.get(login) === key) return [];
    told.set(login, key);
    return [{ login, windows }];
  });
