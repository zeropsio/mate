import { ProviderInstanceId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewLoginMeter, crewMetered } from "./crewMeter.ts";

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
