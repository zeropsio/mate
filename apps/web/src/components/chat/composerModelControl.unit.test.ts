import { ProviderDriverKind } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { composerModelControlLabel } from "./ComposerModelControl.logic";

const labelOf = (provider: string, modelName: string) =>
  composerModelControlLabel({
    provider: ProviderDriverKind.make(provider),
    modelName,
    descriptors: [],
    ultrathinkPromptControlled: false,
  }).model;

// witness: apps/web/src/components/chat/ComposerModelControl.logic.ts | return /\s\d/u.test(rest) ? rest : modelName; → return rest.length > 0 ? rest : modelName;
it("CS-MODELNAMED: The composer's model control drops the agent's own word from a model's name only when a name remains, so a model named by the agent's word and a version keeps both", () => {
  expect(labelOf("claudeAgent", "Claude 9.1")).toBe("Claude 9.1");
  expect(labelOf("claudeAgent", "Claude Test 7")).toBe("Test 7");
  expect(labelOf("opencode", "OpenCode")).toBe("OpenCode");
  expect(labelOf("codex", "Model 3")).toBe("Model 3");
});

// witness: apps/web/src/components/chat/ComposerModelControl.logic.ts | return /\s\d/u.test(rest) ? rest : modelName; → return rest.length > 0 && !/^\d/u.test(rest) ? rest : modelName;
it("CS-PRODUCTNAME: The composer's model control keeps a model's name whole where what follows the agent's word carries no version, so the agent's own product is never cut to a common word; breaks: Grok Build reads Build", () => {
  expect(labelOf("grok", "Grok Build")).toBe("Grok Build");
  expect(labelOf("claudeAgent", "Claude Test 7")).toBe("Test 7");
});
