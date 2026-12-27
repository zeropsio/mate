import { expect, it } from "vite-plus/test";

import type { AgentUsageRead } from "@t3tools/client-runtime/data";
import type { UsageReport } from "@t3tools/contracts";
import { usageReadsShown, usageTokensKnown, type UsageReads } from "./state/usage.logic";

const totals = (tokens: string, records: string, unknownComponents: string) => ({
  tokens,
  uncachedInput: "0",
  cachedInput: "0",
  cacheCreation: "0",
  output: tokens,
  reasoning: "0",
  records,
  unknownComponents,
});

// witness: apps/web/src/state/usage.logic.ts | return totals.tokens !== "0" || totals.unknownComponents === "0"; → return totals.unknownComponents === "0";
it("RP-TOKENSUNREPORTED: A usage row whose every turn reported no tokens has an unknown token count, while a row with tokens, a split only partly known included, and a row of turns that used none have known counts; breaks: an agent that tells no tokens reads as zero tokens, or a Codex row with an unknown cache split reads as not reported", () => {
  expect(usageTokensKnown(totals("0", "5", "5"))).toBe(false);
  expect(usageTokensKnown(totals("9586", "3", "1"))).toBe(true);
  expect(usageTokensKnown(totals("0", "2", "0"))).toBe(true);
});

const readAt = (accounting: string, access = "a1", stale = false): AgentUsageRead => ({
  kind: "read",
  stale,
  report: { generation: { accounting, access, pricing: "p1" } } as unknown as UsageReport,
});
const setAt = (accounting: string): UsageReads => {
  const read = readAt(accounting);
  return { primary: read, models: read, providers: read, periods: read };
};

// witness: apps/web/src/state/usage.logic.ts | : kept; → : now;
it("RP-TURNDRAWN: While a reported turn moves the usage reports one by one, the last set that agreed stays drawn whole, and gives way once all agree again; breaks: the usage page turns into loading shapes at every reported turn", () => {
  const kept = setAt("1");
  const moving = { ...kept, primary: readAt("2"), models: readAt("2") };
  expect(usageReadsShown(kept, moving)).toBe(kept);
  const whole = setAt("2");
  expect(usageReadsShown(kept, whole)).toBe(whole);
});

// witness: apps/web/src/state/usage.logic.ts | read.report.generation.access === access → true
it("RP-TURNKEPT: The usage reports kept through a reported turn are let go when a read fails or the reader's access moved, and say when they are old; breaks: figures a person may no longer see stay drawn, or a failed read looks current", () => {
  const kept = setAt("1");
  const failed = { ...kept, primary: { kind: "unavailable", reason: "HQ is away" } } as const;
  expect(usageReadsShown(kept, failed)).toBe(failed);
  const moved = { ...kept, primary: readAt("2", "a2") };
  expect(usageReadsShown(kept, moved)).toMatchObject({
    primary: moved.primary,
    models: { kind: "reading" },
  });
  const old = { ...kept, primary: readAt("2", "a1", true) };
  expect(usageReadsShown(kept, old)).toMatchObject({
    primary: { stale: true, report: { generation: { accounting: "1" } } },
    models: { kind: "read" },
  });
});
