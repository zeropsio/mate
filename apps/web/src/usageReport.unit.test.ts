import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { ModelTotals } from "@t3tools/shared/usageMerge";
import { useOpenModel } from "./components/usage/useOpenModel";
import { expect, it } from "vite-plus/test";

import { metricsOffered } from "./components/usage/usageShortcuts";
import type { AgentUsageRead } from "@t3tools/client-runtime/data";
import type { UsageReport } from "@t3tools/contracts";
import {
  usagePageHidesCosts,
  usageReadsShown,
  usageTokensKnown,
  type UsageReads,
} from "./state/usage.logic";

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

// witness: apps/web/src/state/usage.logic.ts | return roleCode !== undefined && !mayReadBilling(roleCode); → return false;
it("RP-COSTTAB: Usage opened on Limits, Voice or Pictures offers no Cost to a Developer before any report is read, while an Owner, an Admin and a reader of unknown role keep it until a report says; breaks: a Developer is offered Cost that turns into Tokens", () => {
  expect(usagePageHidesCosts(null, "BASIC_USER")).toBe(true);
  expect(usagePageHidesCosts(null, "READ_ONLY")).toBe(true);
  expect(usagePageHidesCosts(null, "ADMIN")).toBe(false);
  expect(usagePageHidesCosts(null, "OWNER")).toBe(false);
  expect(usagePageHidesCosts(null, undefined)).toBe(false);
  const read = readAt("1");
  if (read.kind !== "read") throw new Error("Missing usage report");
  const priced = { ...read.report, nativeCosts: { USD: "9" } };
  expect(usagePageHidesCosts(read.report, "ADMIN")).toBe(true);
  expect(usagePageHidesCosts(priced, "BASIC_USER")).toBe(false);
});

// witness: apps/web/src/components/usage/usageShortcuts.ts | !(costsHidden && option.value === "cost") → true
it("RP-COSTKEY: A reader whose costs are hidden is offered no Cost, neither its tab nor its letter, and keeps every other metric; breaks: a Developer on Limits presses C and lands on Tokens", () => {
  const values = (hidden: boolean) => metricsOffered(hidden).map((option) => option.value);
  expect(values(true)).toEqual(["tokens", "voice", "made", "limits"]);
  expect(values(false)).toEqual(["cost", "tokens", "voice", "made", "limits"]);
});

// witness: apps/web/src/state/usage.logic.ts | usageCostsHidden(read.report) === hidden → true
it("RP-REPORT: A redacted report shows its tokens and time without an earlier price while other sections still read", () => {
  const prior = readAt("1");
  if (prior.kind !== "read") throw new Error("Missing usage report");
  const priced = { ...prior, report: { ...prior.report, nativeCosts: { USD: "9" } } };
  const kept = { primary: priced, models: priced, providers: priced, periods: priced };
  const current = {
    ...prior,
    report: {
      ...prior.report,
      totals: totals("480", "1", "0"),
      exactSince: "2026-01-01T00:00:00.000Z",
    },
  };
  const shown = usageReadsShown(kept, { ...kept, primary: current, periods: { kind: "reading" } });
  expect(shown.primary).toEqual(current);
  expect(shown.models.kind).toBe("reading");
});

// witness: apps/web/src/components/usage/useOpenModel.ts | row.provider === selected.provider && row.model === selected.model → row.model === selected.model
it("RP-MODEL-ACCESS: An open model follows its provider in the current report and closes when removed", () => {
  const priced: ModelTotals = {
    provider: "codex",
    model: "v1",
    costUsd: 9,
    totalTokens: 4,
    records: 1,
    unpricedRecords: 0,
    unpricedTokens: 0,
    costShare: 1,
    tokenShare: 1,
    tokens: {
      uncachedInputTokens: 0,
      cachedInputTokens: 0,
      cacheCreationTokens: 0,
      outputTokens: 4,
      reasoningTokens: 0,
    },
  };
  const hidden = { ...priced, costKnown: false, costUsd: 0, costShare: 0 };
  const other = { ...hidden, provider: "grok" as const };
  let selection!: ReturnType<typeof useOpenModel>;
  function Report({ models }: { models: ModelTotals[] }) {
    selection = useOpenModel(models);
    return null;
  }
  const report = (...models: ModelTotals[]) => createElement(Report, { models });
  let view!: ReactTestRenderer;
  act(() => {
    view = create(report(priced));
  });
  try {
    act(() => selection[1](priced));
    expect(selection[0]).toBe(priced);
    act(() => view.update(report(other, hidden)));
    expect(selection[0]).toBe(hidden);
    act(() => view.update(report(other)));
    expect(selection[0]).toBeNull();
    act(() => view.update(report(priced)));
    expect(selection[0]).toBeNull();
  } finally {
    act(() => view.unmount());
  }
});
