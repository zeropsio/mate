import { ProviderDriverKind, ProviderInstanceId, type ServerProvider } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { deriveProviderInstanceEntries } from "../../providerInstances";
import { agentUsageLimitLines, continueOnAgent, type AgentLimitClock } from "./agentUsageLimit";

const now = Date.parse("2026-12-12T10:00:00.000Z");
const clock: AgentLimitClock = { now, until: (iso) => `<${iso}>` };
const checkedAt = "2026-12-12T09:00:00.000Z";
const usedUp = {
  checkedAt,
  windows: [
    {
      id: "seven_day",
      kind: "weekly" as const,
      label: "Weekly",
      usedPercent: 100,
      resetsAt: "2026-12-16T01:59:59.643Z",
    },
  ],
};
const agent = (driver: string, patch: Partial<ServerProvider> = {}): ServerProvider => ({
  instanceId: ProviderInstanceId.make(driver),
  driver: ProviderDriverKind.make(driver),
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt,
  models: [
    { slug: `${driver}-small`, name: "Small", isCustom: false, capabilities: null },
    {
      slug: `${driver}-default`,
      name: "Default",
      isCustom: false,
      isDefault: true,
      capabilities: null,
    },
  ],
  slashCommands: [],
  skills: [],
  ...patch,
});

// witness: apps/web/src/components/chat/agentUsageLimit.ts |     if (usageLimitedUntil(entry.snapshot.usageLimits, now) !== null) continue; →     if (false) continue;
it("CS-CONTINUEON: Work a usage limit holds goes on with the first other agent the picker offers and the reader can run whose account has room, on its default model, and with none where no other agent would answer; breaks: Use another agent leads to a page where nothing runs the work, or onto an agent at its limit too", () => {
  const entries = deriveProviderInstanceEntries([
    agent("claudeAgent", { usageLimits: usedUp }),
    agent("cursor", { usageLimits: usedUp }),
    agent("grok"),
    agent("opencode", { enabled: false }),
    agent("codex"),
  ]);
  const runnable = (entry: { readonly instanceId: string }) => entry.instanceId !== "grok";
  expect([
    continueOnAgent(entries, "claudeAgent", runnable, now)?.model,
    continueOnAgent(entries.slice(0, 2), "claudeAgent", runnable, now),
  ]).toEqual(["codex-default", null]);
});

// witness: apps/web/src/components/chat/agentUsageLimit.ts |   if (pause !== undefined && !limits.has(pause.agent)) limits.set(pause.agent, pause.until); →   if (false) limits.set(pause.agent, pause.until);
it("CS-AGENTLIMITS: Each of a Mate's agents at its usage limit says so until its provider's reset, and an agent the Mate's pause names does too where no window shows it; breaks: Claude out of its weekly usage reads Signed in by you once the work went on with Codex", () => {
  const lines = agentUsageLimitLines(
    [
      agent("claudeAgent", { usageLimits: usedUp }),
      agent("codex", { usageLimits: { checkedAt, windows: [] } }),
    ],
    { agent: "grok", until: "2026-12-13T00:00:00.000Z" },
    clock,
  );
  // Which agents, until when: the reset as the reader's clock writes it.
  expect(Object.entries(lines).map(([id, line]) => [id, /<(.+)>/u.exec(line)?.[1]])).toEqual([
    ["claude-code", "2026-12-16T01:59:59.643Z"],
    ["grok", "2026-12-13T00:00:00.000Z"],
  ]);
});
