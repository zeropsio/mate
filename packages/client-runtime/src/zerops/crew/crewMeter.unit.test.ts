import { ProviderInstanceId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewMetered } from "./crewMeter.ts";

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
