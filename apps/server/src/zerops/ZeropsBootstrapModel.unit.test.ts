import { describe, expect, it } from "vite-plus/test";
import type { ServerProvider } from "@t3tools/contracts";

import { mainConversationAgent } from "./ZeropsBootstrapModel.ts";

/** Claude Code's default instance as the registry publishes it, serving these models. */
const claudeOn = (models: ReadonlyArray<{ slug: string; isDefault?: boolean }>): ServerProvider =>
  ({ instanceId: "claudeAgent", driver: "claudeAgent", models }) as unknown as ServerProvider;

const standUp = (providers: ReadonlyArray<ServerProvider>) =>
  mainConversationAgent({
    conversation: undefined,
    agents: ["claude-code"],
    ready: undefined,
    projectDefault: null,
    automatedModel: undefined,
    providers,
  })?.model;

describe("mainConversationAgent", () => {
  // witness: apps/server/src/zerops/ZeropsBootstrapModel.ts | (automatedModel ?? selectionOnAgent(agentId, thread, projectDefault, providers)) → (automatedModel ?? selectionOnAgent(agentId, thread, projectDefault, []))
  it("RH-CLIDEFAULT: A new Mate's main conversation opens on the default model only when the installed Claude Code serves it, else on the model that CLI offers; breaks: a Mate stood up while Claude Code is still upgrading opens on Opus 5.6, which its CLI cannot run", () => {
    expect(
      standUp([
        claudeOn([{ slug: "claude-opus-5-5", isDefault: true }, { slug: "claude-sonnet-5-5" }]),
      ]),
    ).toBe("claude-opus-5-5");
    expect(
      standUp([
        claudeOn([{ slug: "claude-opus-5-6" }, { slug: "claude-opus-5-5", isDefault: true }]),
      ]),
    ).toBe("claude-opus-5-6");
    expect(standUp([])).toBe("claude-opus-5-6");
  });
});
