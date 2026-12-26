import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { useComposerDraftStore } from "../../composerDraftStore";
import { sentIn } from "../../composerWordsBack";
import { useQueuedMessageStore } from "../../queuedMessageStore";
import { settleRecoveredSends } from "./savedSendRecovery";

const words = (prompt: string) => ({
  prompt,
  images: [],
  nonPersistedImageIds: [],
  persistedAttachments: [],
  files: [],
  terminalContexts: [],
  reviewComments: [],
});

/** A conversation whose reload found these messages saved, beside what its composer holds. */
function reloaded(name: string, draft: string, saved: ReadonlyArray<string>) {
  const thread = scopeThreadRef(EnvironmentId.make("env-ada"), ThreadId.make(name));
  const drafts = useComposerDraftStore.getState();
  if (draft.length > 0) drafts.setPrompt(thread, draft);
  for (const text of saved)
    drafts.saveComposerSend(thread, { messageId: MessageId.make(text), content: words(text) });
  const now = () => useComposerDraftStore.getState().getComposerDraft(thread);
  return {
    thread,
    sends: now()?.pendingSends ?? [],
    composer: () => now()?.prompt ?? "",
    saved: () => (now()?.pendingSends ?? []).map(({ messageId }) => messageId),
    waiting: () =>
      useQueuedMessageStore.getState().queuesByThreadKey[scopedThreadKey(thread)] ?? [],
  };
}

// witness: apps/web/src/components/chat/savedSendRecovery.ts | if (end !== "taken") continue; → if (end !== "taken" || threadRef.threadId.length > 0) continue;
it("CSR-TAKEN: A message its Mate took before the reload is done with, and the newer draft stays as it is; breaks: its words went into the newer draft and were sent a second time", () => {
  const page = reloaded("taken", "Newer words", ["Fix the worker"]);
  settleRecoveredSends(page.thread, [{ send: page.sends[0]!, end: "taken" }]);

  expect(page.composer()).toBe("Newer words");
  expect(page.saved()).toEqual([]);
  expect(page.waiting()).toEqual([]);
  // Refused by its Mate later, it still comes back here.
  expect(sentIn("env-ada:taken").delete("Fix the worker")).toBe(true);
});

// witness: apps/web/src/components/chat/savedSendRecovery.ts | for (const { send, end } of back.toReversed()) { → for (const { send, end } of back) {
it("CSR-APART: Messages that never reached their Mate before the reload stand each on its own in their order, beside a newer draft, stay saved, and go under their own ids unless refused; breaks: they were joined into the newer draft", () => {
  const page = reloaded("apart", "Newer words", ["Fix the worker", "And the footer"]);
  settleRecoveredSends(page.thread, [
    { send: page.sends[0]!, end: "never" },
    { send: page.sends[1]!, end: "refused" },
  ]);

  expect(page.composer()).toBe("Newer words");
  expect(page.saved()).toEqual(["Fix the worker", "And the footer"]);
  expect(
    page.waiting().map(({ prompt, sendIds, savedSend, holdUntilUserAction }) => ({
      prompt,
      under: sendIds?.messageId,
      savedSend,
      holdUntilUserAction,
    })),
  ).toEqual([
    {
      prompt: "Fix the worker",
      under: "Fix the worker",
      savedSend: "Fix the worker",
      holdUntilUserAction: true,
    },
    {
      prompt: "And the footer",
      under: undefined,
      savedSend: "And the footer",
      holdUntilUserAction: true,
    },
  ]);
});

// witness: apps/web/src/components/chat/savedSendRecovery.ts | back.length === 1 && → back.length === 0 &&
it("CSR-ALONE: The one message that never reached its Mate goes back into an empty composer; breaks: it waited beside an empty composer", () => {
  const page = reloaded("alone", "", ["Fix the worker"]);
  settleRecoveredSends(page.thread, [{ send: page.sends[0]!, end: "never" }]);

  expect(page.composer()).toBe("Fix the worker");
  expect(page.saved()).toEqual([]);
  expect(page.waiting()).toEqual([]);
});

// witness: apps/web/src/composerDraftStore.ts | send.messageId === from ? { ...send, messageId: to } : send, → send,
it("CSR-NEWID: A saved message that goes again under another id is saved under that one; breaks: the Mate was asked about the refused first send after a reload and the message came back as unsent", () => {
  const page = reloaded("new-id", "Newer words", ["first-id", "beside"]);
  useComposerDraftStore
    .getState()
    .renameComposerSend(page.thread, MessageId.make("first-id"), MessageId.make("second-id"));

  expect(page.saved()).toEqual(["second-id", "beside"]);
});
