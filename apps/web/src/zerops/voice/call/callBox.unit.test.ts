import { EnvironmentId, ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { leftSendSettings } from "~/components/chat/leftSend.logic";
import { tellSendOutcome } from "~/hooks/useComposerSendRequests";
import { useQueuedMessageStore } from "~/queuedMessageStore";

import { callBoxOf } from "./callBox";

const place = [EnvironmentId.make("environment-1"), ThreadId.make("thread-1")] as const;
const inChat = () => Object.values(useQueuedMessageStore.getState().queuesByThreadKey).flat();

// witness: apps/web/src/zerops/voice/call/callBox.ts | : queue().release(key, held.id, sendIds); → : queue().enqueue(key, { ...pressed(text, sendIds.messageId), sendIds });
it("VCH-ONEBUBBLE: An order refused in the chat and said again goes as that one message from its place, never a second beside it", async () => {
  useQueuedMessageStore.setState({ queuesByThreadKey: {} });
  const box = callBoxOf({ environmentId: place[0], threadId: place[1] }, ...place, {
    stop: async () => true,
    answer: async () => true,
    taken: () => false,
    settings: () => undefined,
  });
  const first = box.sendPast("Zmenši nadpis.", "call-a");
  expect(box.waits("call-a")).toBe(true);
  tellSendOutcome(inChat()[0]!.sendIds!.messageId, { kind: "waits", why: "Signed out." });
  expect(await first.outcome).toEqual({ kind: "waits", why: "Signed out." });
  useQueuedMessageStore.setState(({ queuesByThreadKey }) => ({
    queuesByThreadKey: Object.fromEntries(
      Object.entries(queuesByThreadKey).map(([key, queue]) => [
        key,
        queue.map((message) => ({ ...message, holdUntilUserAction: true as const })),
      ]),
    ),
  }));

  const behind = box.sendPast("Zvětši patičku.", "call-c");
  expect(box.stuck(behind.id)).toBe(true);

  box.sendPast("zmenši nadpis", "call-b");
  expect(inChat().map(({ prompt }) => prompt)).toEqual(["Zmenši nadpis.", "Zvětši patičku."]);
  expect(inChat()[0]).not.toHaveProperty("holdUntilUserAction");
  expect(box.stuck(behind.id)).toBe(false);
  useQueuedMessageStore.setState({ queuesByThreadKey: {} });
});

// witness: apps/web/src/zerops/voice/call/callBox.ts | held === "" ? text : `${held}\n\n${text}` → text
it("VCH-KEPT: Remarks a call leaves stand in the box after what its person wrote there, and nothing is sent; breaks: a half-written message is gone as the call ends", () => {
  const box = callBoxOf({ environmentId: place[0], threadId: place[1] }, ...place, {
    stop: async () => true,
    answer: async () => true,
    taken: () => true,
    settings: () => undefined,
  });
  box.keep("zmenši fotku");
  expect(box.read()).toBe("zmenši fotku");
  box.write("Rozepsané. ");
  box.keep("zmenši fotku\na patičku");
  expect(box.read()).toBe("Rozepsané.\n\nzmenši fotku\na patičku");
  expect(inChat()).toEqual([]);
  box.write("");
});

// witness: apps/web/src/zerops/voice/call/callBox.ts | ...(settings === undefined ? {} : { settings }), → ...{},
it("VCH-SETTINGS: An order said on a call that waits in the chat goes with the access its box showed as it was said, wherever its person is by then; breaks: an agent set to Supervised edits files unasked after the person opens another chat", () => {
  useQueuedMessageStore.setState({ queuesByThreadKey: {} });
  const at = (runtimeMode: "approval-required" | "auto-accept-edits") => ({
    modelSelection: { instanceId: ProviderInstanceId.make("claudeAgent"), model: "opus" },
    runtimeMode,
  });
  const shown = at("auto-accept-edits");
  const box = callBoxOf({ environmentId: place[0], threadId: place[1] }, ...place, {
    stop: async () => true,
    answer: async () => true,
    taken: () => false,
    settings: () => ({ picked: at("approval-required"), shown }),
  });
  box.sendPast("Zmenši nadpis.", "call-d");
  expect(leftSendSettings(inChat()[0]!.settings, shown).runtimeMode).toBe("approval-required");
  useQueuedMessageStore.setState({ queuesByThreadKey: {} });
});
