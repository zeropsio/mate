import { assert, expect, it } from "vite-plus/test";

import { contextUsage } from "../../design/context.fixtures";
import { resumeCompactionOfferKey } from "./ContextWindowMeter.logic";

// witness: apps/web/src/components/chat/ContextWindowMeter.logic.ts | input.dismissed.has(key) → input.dismissed.has(input.threadId)
it("CS-KEEP-HISTORY: Context offers Summarise on returning to a long Claude conversation and Keep full history dismisses only that conversation's current snapshot", () => {
  const reading = {
    threadId: "inventory",
    usage: contextUsage,
    provider: "claudeAgent",
    now: "2026-11-20T10:24:00.000Z",
    phase: "ready",
    sending: false,
    pendingUserInputs: 0,
    detailLoading: false,
    readAlong: false,
    permanentlyDismissed: false,
    nativeDismissed: false,
    dismissed: new Set<string>(),
  } satisfies Parameters<typeof resumeCompactionOfferKey>[0];

  const key = resumeCompactionOfferKey(reading);
  assert.isNotNull(key);
  const dismissed = new Set([key]);
  const cases: ReadonlyArray<[Partial<Parameters<typeof resumeCompactionOfferKey>[0]>, boolean]> = [
    [{ dismissed }, false],
    [{ dismissed, threadId: "checkout" }, true],
    [
      {
        dismissed,
        usage: { ...contextUsage, updatedAt: "2026-11-20T09:15:00.000Z" },
        now: "2026-11-20T10:25:00.000Z",
      },
      true,
    ],
    [{ permanentlyDismissed: true }, false],
    [{ nativeDismissed: true }, false],
    [{ sending: true }, false],
    [{ phase: "running" }, false],
    [{ pendingUserInputs: 1 }, false],
    [{ detailLoading: true }, false],
    [{ readAlong: true }, false],
    [{ provider: "codex" }, false],
    [{ threadId: undefined }, false],
    [{ usage: null }, false],
    [{ usage: { ...contextUsage, usedTokens: 99_999 } }, false],
    [{ usage: { ...contextUsage, usedTokens: 100_000 } }, true],
    [{ now: "2026-11-20T10:23:59.999Z" }, false],
    [{ now: "unknown" }, false],
  ];
  for (const [changes, offered] of cases) {
    expect(
      resumeCompactionOfferKey({ ...reading, ...changes }) !== null,
      JSON.stringify(changes),
    ).toBe(offered);
  }
});
