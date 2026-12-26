import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { CommandId, EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { useComposerDraftStore } from "../../composerDraftStore";
import { sentIn } from "../../composerWordsBack";
import { queuedSendAttemptIds, useQueuedMessageStore } from "../../queuedMessageStore";
import { letGoOfSent, settleRecoveredSends } from "./savedSendRecovery";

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
it("CS-RELOAD-TAKEN: A message its Mate took before the reload is done with, and the newer draft stays as it is; breaks: its words went into the newer draft and were sent a second time", () => {
  const page = reloaded("taken", "Newer words", ["Fix the worker"]);
  settleRecoveredSends(page.thread, [{ send: page.sends[0]!, end: "taken" }]);

  expect(page.composer()).toBe("Newer words");
  expect(page.saved()).toEqual([]);
  expect(page.waiting()).toEqual([]);
  // Refused by its Mate later, it still comes back here.
  expect(sentIn("env-ada:taken").delete("Fix the worker")).toBe(true);
});

// witness: apps/web/src/components/chat/savedSendRecovery.ts | for (const { send } of back.toReversed()) { → for (const { send } of back) {
it("CS-RELOAD-APART: Messages their Mate did not take before the reload stand each on its own in their order, beside a newer draft, stay saved, and go again under ids of their own; breaks: they were joined into the newer draft", () => {
  const page = reloaded("apart", "Newer words", ["Fix the worker", "And the footer"]);
  settleRecoveredSends(page.thread, [
    { send: page.sends[0]!, end: "refused" },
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
      under: undefined,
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
it("CS-RELOAD-ALONE: The one message its Mate did not take goes back into an empty composer; breaks: it waited beside an empty composer", () => {
  const page = reloaded("alone", "", ["Fix the worker"]);
  settleRecoveredSends(page.thread, [{ send: page.sends[0]!, end: "refused" }]);

  expect(page.composer()).toBe("Fix the worker");
  expect(page.saved()).toEqual([]);
  expect(page.waiting()).toEqual([]);
});

// witness: apps/web/src/composerDraftStore.ts | send.messageId === from ? { ...send, messageId: to } : send, → send,
it("CS-RELOAD-NEWID: A saved message that goes again under another id is saved under that one; breaks: the Mate was asked about the refused first send after a reload and the message came back as unsent", () => {
  const page = reloaded("new-id", "Newer words", ["first-id", "beside"]);
  useComposerDraftStore
    .getState()
    .renameComposerSend(page.thread, MessageId.make("first-id"), MessageId.make("second-id"));

  expect(page.saved()).toEqual(["second-id", "beside"]);
});

// witness: apps/web/src/queuedMessageStore.ts | : engineAgainId(savedSend); → : undefined;
it("CS-RELOAD-TWOTABS: A message two tabs hold goes under one id from either, and once the conversation has it the other tab lets go of it; breaks: each tab sent it under an id of its own and the Mate got it twice", () => {
  const page = reloaded("two-tabs", "Newer words", ["first-id", "beside"]);
  settleRecoveredSends(
    page.thread,
    page.sends.map((send) => ({ send, end: "refused" as const })),
  );
  let minted = 0;
  const goesAs = () =>
    queuedSendAttemptIds({
      given: undefined,
      message: page.waiting()[0]!,
      mint: () => {
        minted += 1;
        return {
          commandId: CommandId.make(`command-${minted}`),
          messageId: MessageId.make(`minted-${minted}`),
        };
      },
    }).messageId;
  const id = goesAs();
  expect(goesAs()).toBe(id);

  letGoOfSent(page.thread, page.waiting(), [{ id: "first-id" }]);
  expect(page.saved()).toEqual(["first-id", "beside"]);
  letGoOfSent(page.thread, page.waiting(), [{ id }]);
  expect(page.waiting().map(({ prompt }) => prompt)).toEqual(["beside"]);
  expect(page.saved()).toEqual(["beside"]);
});

// witness: apps/web/src/components/chat/savedSendRecovery.ts | aimBack(threadRef, only.send.about); → void aimBack;
it("CS-RELOAD-AIM: A saved message its Mate did not take keeps the Draft it went about, back in the composer and held beside another; breaks: it goes again about no Draft, or about the newer words' one", () => {
  const about = { kind: "change" as const, appId: "app-1", number: 7 };
  const drafts = useComposerDraftStore.getState();
  const alone = reloaded("aim-alone", "", ["Fix the worker"]);
  settleRecoveredSends(alone.thread, [{ send: { ...alone.sends[0]!, about }, end: "refused" }]);
  expect(drafts.getComposerAim(alone.thread)).toEqual(about);

  const beside = reloaded("aim-beside", "Newer words", ["Fix the worker"]);
  settleRecoveredSends(beside.thread, [{ send: { ...beside.sends[0]!, about }, end: "refused" }]);
  expect(beside.waiting().map((entry) => entry.about)).toEqual([about]);
  expect(drafts.getComposerAim(beside.thread)).toBeUndefined();
});
