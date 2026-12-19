import type { OpenCodeClient, UsageLimitsMeter } from "@opencode/client";
import type { ServerProviderUsageWindow } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { openCodeLocation, runOpenCodeSdk } from "../opencodeRuntime.ts";
import {
  clampPercent,
  makeUnavailableUsageLimits,
  makeUsageLimits,
} from "../providerUsageLimits.ts";

const usageWindow = (
  meter: UsageLimitsMeter,
  window: Omit<ServerProviderUsageWindow, "usedPercent" | "resetsAt">,
): ServerProviderUsageWindow => ({
  ...window,
  usedPercent: clampPercent(meter.percent),
  resetsAt: DateTime.formatIso(DateTime.makeUnsafe(meter.resetsAt)),
});

/**
 * OpenCode Go's usage windows, as the OpenCode server reads them for the account it is signed in
 * with: the server owns the sign-in, an external one's included, and Mate never reads it. An
 * account with no Go subscription has no windows.
 */
export const readOpenCodeGoUsageLimits = Effect.fn("readOpenCodeGoUsageLimits")(function* (
  client: OpenCodeClient,
  directory: string,
) {
  const checkedAt = DateTime.formatIso(yield* DateTime.now);
  return yield* runOpenCodeSdk("usage.limits", (signal) =>
    client.experimental.usage.limits(openCodeLocation(directory), { signal }),
  ).pipe(
    Effect.timeout("5 seconds"),
    Effect.map(({ data }) => {
      const go = data?.go;
      if (go === undefined) return makeUnavailableUsageLimits({ checkedAt, reason: "unsupported" });
      return makeUsageLimits({
        checkedAt,
        windows: [
          usageWindow(go.rolling, {
            id: "go_rolling",
            kind: "session",
            label: "Go · Session",
            windowDurationMins: 5 * 60,
          }),
          usageWindow(go.weekly, {
            id: "go_weekly",
            kind: "weekly",
            label: "Go · Weekly",
            windowDurationMins: 7 * 24 * 60,
          }),
          usageWindow(go.monthly, { id: "go_monthly", kind: "monthly", label: "Go · Monthly" }),
        ],
      });
    }),
    Effect.catch((error) =>
      Effect.succeed(
        makeUnavailableUsageLimits({
          checkedAt,
          reason: "probeFailed",
          message:
            error._tag === "TimeoutError"
              ? "OpenCode did not answer the usage request within 5 seconds."
              : `OpenCode could not read OpenCode Go usage: ${error.detail}`,
        }),
      ),
    ),
  );
});
