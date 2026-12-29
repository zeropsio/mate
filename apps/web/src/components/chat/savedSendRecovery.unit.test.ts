import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { CommandId, EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { useComposerDraftStore } from "../../composerDraftStore";
import { sentIn } from "../../composerWordsBack";
import { queuedSendAttemptIds, useQueuedMessageStore } from "../../queuedMessageStore";
import { letGoOfSent, settleFailedSend, settleRecoveredSends } from "./savedSendRecovery";

const words = (prompt: string) => ({
  prompt,
  images: [],
  nonPersistedImageIds: [],
  persistedAttachments: [],
  files: [],
  terminalContexts: [],
  reviewComments: [],
});

/** One conversation of the stores, read as its page reads it. */
function conversation(name: string) {
  const thread = scopeThreadRef(EnvironmentId.make("env-ada"), ThreadId.make(name));
  const now = () => useComposerDraftStore.getState().getComposerDraft(thread);
  return {
    thread,
    composer: () => now()?.prompt ?? "",
    saved: () => (now()?.pendingSends ?? []).map(({ messageId }) => messageId),
    waiting: () =>
      useQueuedMessageStore.getState().queuesByThreadKey[scopedThreadKey(thread)] ?? [],
  };
}

/** A conversation whose reload found these messages saved, beside what its composer holds. */
function reloaded(name: string, draft: string, saved: ReadonlyArray<string>) {
  const page = conversation(name);
  const drafts = useComposerDraftStore.getState();
  if (draft.length > 0) drafts.setPrompt(page.thread, draft);
  for (const text of saved)
    drafts.saveComposerSend(page.thread, { messageId: MessageId.make(text), content: words(text) });
  const sends = useComposerDraftStore.getState().getComposerDraft(page.thread)?.pendingSends ?? [];
  return { ...page, sends };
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

// witness: apps/web/src/components/chat/savedSendRecovery.ts | useQueuedMessageStore.getState().holdAtFront(scopedThreadKey(conversation), message, reason); → void [conversation, reason];
it("CS-FAILED-TABLE: Where the words of a message that did not go stand, by what its composer holds, and after a reload; breaks: a refused message whose person had begun the next one was gone, or stood as sent with no way to send it again", () => {
  const rows = (["", "Newer words"] as const).flatMap((typedSince) =>
    (["Ada's model is not signed in.", "It was interrupted before it went out."] as const).map(
      (reason) => {
        const page = conversation(`failed-${typedSince}-${reason}`);
        const drafts = useComposerDraftStore.getState();
        drafts.setPrompt(page.thread, "Fix the worker");
        const messageId = MessageId.make("sent-1");
        drafts.clearComposerContent(page.thread, { messageId, content: words("Fix the worker") });
        if (typedSince.length > 0) drafts.setPrompt(page.thread, typedSince);
        settleFailedSend({
          draft: page.thread,
          conversation: page.thread,
          message: {
            id: messageId,
            savedSend: messageId,
            prompt: "Fix the worker",
            images: [],
            terminalContexts: [],
            reviewComments: [],
            submissionIntent: "foreground",
            createdAt: "2026-12-29T10:00:00.000Z",
          },
          reason,
        });
        return {
          typedSince,
          reason,
          composer: page.composer(),
          waiting: page
            .waiting()
            .map(({ prompt, heldReason, holdUntilUserAction }) =>
              holdUntilUserAction === true ? `${prompt} | ${heldReason}` : prompt,
            ),
          savedForReload: page.saved(),
        };
      },
    ),
  );
  expect(rows).toEqual([
    {
      typedSince: "",
      reason: "Ada's model is not signed in.",
      composer: "Fix the worker",
      waiting: [],
      savedForReload: [],
    },
    {
      typedSince: "",
      reason: "It was interrupted before it went out.",
      composer: "Fix the worker",
      waiting: [],
      savedForReload: [],
    },
    {
      typedSince: "Newer words",
      reason: "Ada's model is not signed in.",
      composer: "Newer words",
      waiting: ["Fix the worker | Ada's model is not signed in."],
      savedForReload: ["sent-1"],
    },
    {
      typedSince: "Newer words",
      reason: "It was interrupted before it went out.",
      composer: "Newer words",
      waiting: ["Fix the worker | It was interrupted before it went out."],
      savedForReload: ["sent-1"],
    },
  ]);
});

// witness: apps/web/src/composerDraftStore.ts | : contentAddedSince(sent, current)), → : EMPTY_CONTENT),
it("CS-TYPED-WHILE-UPLOADING: What a person adds to the composer while a message's attachments still upload stays there as the message goes; breaks: the words typed during the upload were cleared with the message sent", () => {
  const sent = "Fix the worker";
  const after = ["Fix the worker", "Fix the worker\n\nAnd the footer", "Fix the footer"].map(
    (now, index) => {
      const page = conversation(`typed-${index}`);
      const drafts = useComposerDraftStore.getState();
      drafts.setPrompt(page.thread, sent);
      const atSend = drafts.getComposerDraft(page.thread) ?? undefined;
      drafts.setPrompt(page.thread, now);
      drafts.clearComposerContent(
        page.thread,
        { messageId: MessageId.make("sent-1"), content: words(sent) },
        atSend,
      );
      return page.composer();
    },
  );
  expect(after).toEqual(["", "And the footer", "Fix the footer"]);
});
