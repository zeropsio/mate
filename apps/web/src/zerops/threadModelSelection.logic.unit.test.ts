import {
  ProviderInstanceId,
  type ModelCapabilities,
  type ModelSelection,
} from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { seeThread, selectionToWrite } from "./threadModelSelection.logic";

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
  expect(pickOf("sonnet")).toBe("clear");
});

// witness: apps/web/src/zerops/threadModelSelection.logic.ts | previous.written.slice(confirmed + 1) → previous.written
it("CDS-PICKCONFIRMED: The composer drops a confirmed model pick and keeps a newer one; breaks: the first confirmation erases the second pick", () => {
  const first = { key: "first" };
  const second = { key: "second" };
  for (const newer of [false, true]) {
    const model = newer ? second.key : first.key;
    const instanceId = ProviderInstanceId.make("provider");
    const pick = { instanceId, model };
    expect(
      selectionToWrite({
        threadChanged: false,
        draft: { activeProvider: instanceId, modelSelectionByProvider: { [instanceId]: pick } },
        threadSelection: { instanceId, model: first.key },
      }),
    ).toEqual(newer ? pick : "clear");
    const seen = seeThread(
      {
        refKey: "t",
        threadKey: "initial",
        written: newer ? [first, second] : [first],
        picksAtOpen: null,
      },
      { refKey: "t", threadKey: first.key, open: true, picks: model },
    );
    expect(seen).toMatchObject({ foreign: false, written: newer ? [second] : [] });
  }
});

// witness: apps/web/src/zerops/threadModelSelection.logic.ts |   const threadKey = now.open || openedBefore ? now.threadKey : null; → const threadKey = now.threadKey;
it("CDS-PICKBEFOREOPEN: A model picked while the conversation is still opening waits for it and then goes to it, and a change made elsewhere afterwards wins; breaks: the pick is refused by a conversation not open yet and the message goes to the old model", () => {
  const nothing = { refKey: null, threadKey: null, written: [], picksAtOpen: null };
  const opening = seeThread(nothing, {
    refKey: "t",
    threadKey: "haiku",
    open: false,
    picks: "none",
  });
  expect(opening.threadKey).toBeNull();
  const picked = seeThread(opening, {
    refKey: "t",
    threadKey: "haiku",
    open: false,
    picks: "sonnet",
  });
  expect(picked).toMatchObject({ threadKey: null, foreign: false });
  const opened = seeThread(picked, {
    refKey: "t",
    threadKey: "haiku",
    open: true,
    picks: "sonnet",
  });
  expect(opened).toMatchObject({ threadKey: "haiku", foreign: false });
  const elsewhere = seeThread(opened, {
    refKey: "t",
    threadKey: "opus",
    open: true,
    picks: "sonnet",
  });
  expect(elsewhere.foreign).toBe(true);
});
