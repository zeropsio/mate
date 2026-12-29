import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { useComposerDraftStore } from "~/composerDraftStore";
import { useQueuedMessageStore } from "~/queuedMessageStore";

import { stopConversation } from "./conversationStop";

// witness: apps/web/src/zerops/conversationStop.ts |   giveBackQueued(conversation); →   void 0;
it("CDS-STOP-GIVES-BACK: a Stop from the menu gives back what this tab had not sent", async () => {
  const environmentId = EnvironmentId.make("env-ada");
  const [stopped, open] = ["stopped", "open"].map((id) =>
    scopeThreadRef(environmentId, ThreadId.make(id)),
  ) as [ReturnType<typeof scopeThreadRef>, ReturnType<typeof scopeThreadRef>];
  const box = (thread: typeof stopped) =>
    useComposerDraftStore.getState().getComposerDraft(thread)?.prompt ?? "";
  const queue = () => useQueuedMessageStore.getState().queuesByThreadKey;
  useComposerDraftStore.getState().setPrompt(open, "Words for the other Mate");
  useQueuedMessageStore.getState().enqueue(scopedThreadKey(stopped), {
    prompt: "Fix the worker",
    images: [],
    terminalContexts: [],
    reviewComments: [],
    submissionIntent: "foreground",
    createdAt: "2026-12-29T10:00:00.000Z",
  });
  // Nothing may be left to go out by the time the Mate hears the Stop.
  const left: Array<unknown> = [];
  await stopConversation(
    () => {
      left.push(queue()[scopedThreadKey(stopped)]);
      return Promise.resolve(AsyncResult.success(undefined));
    },
    { environmentId, threadId: ThreadId.make("stopped"), turnId: "run" },
  );
  expect(left).toEqual([undefined]);
  expect(box(stopped)).toBe("Fix the worker");
  expect(box(open)).toBe("Words for the other Mate");
});
