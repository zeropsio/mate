import {
  ProviderInstanceId,
  type ModelCapabilities,
  type ModelSelection,
} from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { selectionToWrite } from "./threadModelSelection.logic";

const claude = ProviderInstanceId.make("claudeAgent");
const capabilities = {
  optionDescriptors: [
    {
      id: "effort",
      label: "Effort",
      type: "select",
      options: [
        { id: "medium", label: "Medium", isDefault: true },
        { id: "high", label: "High" },
        { id: "xhigh", label: "Extra High" },
      ],
    },
  ],
} as unknown as ModelCapabilities;
const thread: ModelSelection = {
  instanceId: claude,
  model: "sonnet",
  options: [{ id: "effort", value: "xhigh" }],
};
const pickOf = (model: string) =>
  selectionToWrite({
    threadChanged: false,
    draft: {
      activeProvider: claude,
      modelSelectionByProvider: { [claude]: { instanceId: claude, model } },
    },
    threadSelection: thread,
    capabilitiesFor: () => capabilities,
  });

// witness: apps/web/src/zerops/threadModelSelection.logic.ts |     pick.model !== threadSelection.model → false
it("CDS-MODELRESET: Picking another model starts it on its own default effort and window, and the same model keeps its picks; breaks: Extra High picked on Sonnet rides along to Haiku", () => {
  expect(pickOf("haiku")).toEqual({ instanceId: claude, model: "haiku" });
  expect(pickOf("sonnet")).toBeNull();
});
