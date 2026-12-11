import { ProviderInstanceId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewLoginMeter, crewMetered, crewSpendOf } from "./crewMeter.ts";
import { crewRunLimitParts } from "./phrases.ts";

/** Each login's provider instance as the Mate reports its account: Claude Max, an API key, Codex on ChatGPT, Cursor naming none. */
const PROVIDERS = [
  {
    instanceId: ProviderInstanceId.make("claudeAgent"),
    auth: { status: "authenticated" as const, type: "max" },
  },
  {
    instanceId: ProviderInstanceId.make("claude-api-key"),
    auth: { status: "authenticated" as const, type: "apiKey" },
  },
  {
    instanceId: ProviderInstanceId.make("codex"),
    auth: { status: "authenticated" as const, type: "chatgpt" },
  },
  { instanceId: ProviderInstanceId.make("cursor"), auth: { status: "authenticated" as const } },
];

// witness: packages/client-runtime/src/zerops/crew/crewMeter.ts | if (meters.has("plan") && meters.has("metered")) return "mixed"; → if (meters.has("plan") && meters.has("metered")) return "plan";
it("CA9: A crew's run costs money only where a crewmate's login is metered: all on a plan is plan, all metered is metered, both is mixed, and any login whose account is not known — or providers not read — is unknown; breaks: a crew on a Claude subscription is asked for a dollar budget, or a crew on an API key shows no money", () => {
  expect([
    crewMetered(["claudeAgent", "codex"], PROVIDERS),
    crewMetered(["claude-api-key"], PROVIDERS),
    crewMetered(["claudeAgent", "claude-api-key"], PROVIDERS),
    crewMetered(["claudeAgent", "cursor"], PROVIDERS),
    crewMetered(["claudeAgent"], undefined),
  ]).toEqual(["plan", "metered", "mixed", "unknown", "unknown"]);
});

// witness: packages/client-runtime/src/zerops/crew/crewMeter.ts | return kind.startsWith("claude") || PLAN.has(kind) ? "plan" : "unknown"; → return PLAN.has(kind) ? "plan" : "unknown";
it('CA10: A Claude subscription is a plan however its CLI names it: the long form ("Claude Max") and a plan under that form the list has not met yet; a login of another agent naming an account the list does not know stays unknown; breaks: a crew on a new Claude plan is shown a dollar figure beside its plan\'s usage', () => {
  const login = (type: string) =>
    crewLoginMeter({ auth: { status: "authenticated" as const, type } });
  expect([
    login("Claude Max"),
    login("Claude Orbit"),
    login("claude_max_20"),
    login("opencode"),
  ]).toEqual(["plan", "plan", "plan", "unknown"]);
});

// witness: packages/client-runtime/src/zerops/crew/phrases.ts |     meter !== "unknown" || budgetUsd !== "unlimited" || Math.round(run.spentUsd * 100) !== 0; →     true;
it("CA11: A run's limits show what it spent wherever money may mean something, except a crew whose logins are not known that spent nothing with no dollar limit set, where a zero spend says nothing; a metered or mixed crew keeps its spend at zero, and a dollar limit always shows; breaks: a crew on a subscription whose account is unread reads $0.00 spent beside its plan's percent, or a metered crew's money vanishes before its first cent", () => {
  const run = (spentUsd: number, budgetUsd: number | "unlimited") => ({
    spentUsd,
    usagePercent: 0,
    options: {
      budgetUsd,
      timeLimitHours: 8 as const,
      stopAtUsagePercent: 80,
      landing: "person" as const,
      devGrant: false,
      leadMayStart: false,
    },
  });
  const money = (
    spentUsd: number,
    budgetUsd: number | "unlimited",
    meter: "unknown" | "metered" | "mixed",
  ) => crewRunLimitParts(run(spentUsd, budgetUsd), 0, meter).some((part) => part.kind === "money");
  expect([
    money(0, "unlimited", "unknown"),
    money(0.004, "unlimited", "unknown"),
    money(1.2, "unlimited", "unknown"),
    money(0, 20, "unknown"),
    money(0, "unlimited", "metered"),
    money(0, "unlimited", "mixed"),
  ]).toEqual([false, false, true, true, true, true]);
});

// witness: packages/shared/src/crewSpend.ts | for (const login of logins) { → for (const login of logins.slice(0, 1)) {
it("CA-SPEND: A crew offers a dollar budget only where the Mate would keep it: every crewmate's agent reports what it spends; one whose agent doesn't, or that the Mate has no agent for, holds the spend at No limit; a crew on plans alone offers no spend, and agents not read yet offer the pick; breaks: Give it a task offers $10 to a crew with a Codex builder and the Mate refuses the press", () => {
  const agents = [
    {
      instanceId: ProviderInstanceId.make("claude-api-key"),
      displayName: "Claude",
      threadProfile: { tools: true, reportsSpend: true },
    },
    {
      instanceId: ProviderInstanceId.make("codex"),
      displayName: "Codex",
      threadProfile: { tools: true, reportsSpend: false },
    },
  ];
  const kindOf = (
    meter: "metered" | "unknown" | "plan",
    logins: ReadonlyArray<string>,
    catalog?: typeof agents,
  ) => crewSpendOf(meter, logins, catalog).kind;
  expect([
    kindOf("metered", ["claude-api-key"], agents),
    kindOf("unknown", ["claude-api-key", "codex"], agents),
    kindOf("unknown", ["claude-api-key", "gone"], agents),
    kindOf("plan", ["codex"], agents),
    kindOf("unknown", ["codex"]),
  ]).toEqual(["pick", "unkept", "unkept", "none", "pick"]);
});
