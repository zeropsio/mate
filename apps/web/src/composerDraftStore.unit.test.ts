import {
  DEFAULT_UNIFIED_SETTINGS,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  type UnifiedSettings,
} from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { deriveEffectiveComposerModelState } from "./composerDraftStore";

const codex = ProviderInstanceId.make("codex");
const provider: ServerProvider = {
  instanceId: codex,
  driver: ProviderDriverKind.make("codex"),
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-13T09:00:00.000Z",
  models: [
    { slug: "model-a", name: "Model A", isCustom: false, isDefault: true, capabilities: null },
    { slug: "model-b", name: "Model B", isCustom: false, capabilities: null },
  ],
  slashCommands: [],
  skills: [],
};

const modelFor = (input: {
  readonly threadModel: string;
  readonly threadStarted: boolean;
  readonly settings?: UnifiedSettings;
}) =>
  deriveEffectiveComposerModelState({
    draft: null,
    threadStarted: input.threadStarted,
    providers: [provider],
    selectedProvider: ProviderDriverKind.make("codex"),
    selectedInstanceId: codex,
    threadModelSelection: { instanceId: codex, model: input.threadModel },
    projectModelSelection: null,
    settings: input.settings ?? DEFAULT_UNIFIED_SETTINGS,
  }).selectedModel;

// witness: apps/web/src/providerModels.ts |   "codex", →   "claudeAgent",
it("RP-MODELHOLDS: A Codex conversation keeps the model it picked when the agent's model list comes back without it; breaks: the next message goes to the default model after a failed model read", () => {
  expect(modelFor({ threadModel: "model-c", threadStarted: true })).toBe("model-c");
  expect(modelFor({ threadModel: "model-b", threadStarted: true })).toBe("model-b");
});

// witness: apps/web/src/composerDraftStore.ts | preserveHiddenSelection: preserveThreadModel && input.threadStarted, → preserveHiddenSelection: false,
it("RP-HIDDENKEPT: Hiding a model in Settings keeps it for a started conversation that runs it and leaves it out of a new one; breaks: hiding a model moves a running conversation to the default model", () => {
  const settings: UnifiedSettings = {
    ...DEFAULT_UNIFIED_SETTINGS,
    providerModelPreferences: { [codex]: { hiddenModels: ["model-b"], modelOrder: [] } },
  };
  expect(modelFor({ threadModel: "model-b", threadStarted: true, settings })).toBe("model-b");
  expect(modelFor({ threadModel: "model-b", threadStarted: false, settings })).toBe("model-a");
});
