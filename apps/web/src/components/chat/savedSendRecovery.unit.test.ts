import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { CommandId, EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { useComposerDraftStore, type ChangeSendBack } from "../../composerDraftStore";
import { sentIn } from "../../composerWordsBack";
import { INLINE_PICTURE_PLACEHOLDER } from "../../lib/composerPictures";
import { sendOutcomeOf } from "../../hooks/useComposerSendRequests";
import { queuedSendAttemptIds, useQueuedMessageStore } from "../../queuedMessageStore";
import { landAim, letGoOfSent, settleFailedSend, settleRecoveredSends } from "./savedSendRecovery";

const words = (prompt: string) => ({
  prompt,
  images: [],
  nonPersistedImageIds: [],
  persistedAttachments: [],
  files: [],
  terminalContexts: [],
  reviewComments: [],
});

const untold = () => {
  throw new Error("HQ was told of a message about nothing");
};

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
  settleRecoveredSends(page.thread, [{ send: page.sends[0]!, end: "taken" }], untold);

  expect(page.composer()).toBe("Newer words");
  expect(page.saved()).toEqual([]);
  expect(page.waiting()).toEqual([]);
  // Refused by its Mate later, it still comes back here.
  expect(sentIn("env-ada:taken").delete("Fix the worker")).toBe(true);
});

// witness: apps/web/src/components/chat/savedSendRecovery.ts | CREW_SEND_UNSURE : sendEndWords(end), → CREW_SEND_UNSURE : undefined,
it("CS-LOST-BACK: Words that never arrived, or changed on their way, come back after a reload saying so: beside a newer draft each on its own, alone into the composer; an older Mate's plain no says nothing; breaks: a message lost on its way stands there as if its person had never pressed Send", () => {
  const ends = ["never-arrived", "other-words", "refused"] as const;
  const page = reloaded("e10-beside", "Newer words", ["One", "Two", "Three"]);
  const said = settleRecoveredSends(
    page.thread,
    ends.map((end, index) => ({ send: page.sends[index]!, end })),
    untold,
  );
  expect(said).toBeUndefined();
  expect(page.waiting().map(({ prompt, heldReason }) => [prompt, heldReason])).toEqual([
    ["One", "It never arrived. Send it again."],
    ["Two", "This message changed on its way. Send it again."],
    ["Three", undefined],
  ]);
  const alone = ends.map((end) => {
    const one = reloaded(`e10-${end}`, "", ["Fix the worker"]);
    const why = settleRecoveredSends(one.thread, [{ send: one.sends[0]!, end }], untold);
    return [one.composer(), why];
  });
  expect(alone).toEqual([
    ["Fix the worker", "It never arrived. Send it again."],
    ["Fix the worker", "This message changed on its way. Send it again."],
    ["Fix the worker", undefined],
  ]);
});

// witness: apps/web/src/composerDraftStore.ts | const { messageKey: _, ...words } = send; → const words = send;
it("CS-LOST-KEYS: A saved message keeps the words it last left with under its id, and none under another id; breaks: a Mate is asked about words that never went under that id, and says they changed", () => {
  const page = reloaded("e10-keys", "", ["first"]);
  const drafts = useComposerDraftStore.getState();
  const keys = () =>
    useComposerDraftStore
      .getState()
      .getComposerDraft(page.thread)
      ?.pendingSends?.map(({ messageId, messageKey }) => [messageId, messageKey]);
  const id = MessageId.make("first");
  for (const key of ["a", "b"]) drafts.keyComposerSend(page.thread, id, key);
  drafts.keyComposerSend(page.thread, MessageId.make("unknown"), "c");
  expect(keys()).toEqual([["first", "b"]]);
  drafts.renameComposerSend(page.thread, id, MessageId.make("first#again"));
  expect(keys()).toEqual([["first#again", undefined]]);
});

// witness: apps/web/src/components/chat/savedSendRecovery.ts | for (const { send, end } of back.toReversed()) { → for (const { send, end } of back) {
it("CS-RELOAD-APART: Messages their Mate did not take before the reload stand each on its own in their order, beside a newer draft, stay saved, and go again under ids of their own; breaks: they were joined into the newer draft", () => {
  const page = reloaded("apart", "Newer words", ["Fix the worker", "And the footer"]);
  settleRecoveredSends(
    page.thread,
    [
      { send: page.sends[0]!, end: "refused" },
      { send: page.sends[1]!, end: "refused" },
    ],
    untold,
  );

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
  settleRecoveredSends(page.thread, [{ send: page.sends[0]!, end: "refused" }], untold);

  expect(page.composer()).toBe("Fix the worker");
  expect(page.saved()).toEqual([]);
  expect(page.waiting()).toEqual([]);
});

// witness: apps/web/src/composerDraftStore.ts | return { ...words, messageId: to }; → return send;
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
    untold,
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

  letGoOfSent(page.thread, page.waiting(), [{ id: "first-id" }], untold);
  expect(page.saved()).toEqual(["first-id", "beside"]);
  letGoOfSent(page.thread, page.waiting(), [{ id }], untold);
  expect(page.waiting().map(({ prompt }) => prompt)).toEqual(["beside"]);
  expect(page.saved()).toEqual(["beside"]);
});

// witness: apps/web/src/components/chat/savedSendRecovery.ts | .holdAtFront(scopedThreadKey(conversation), message, reason, unanswered); → .queuesByThreadKey;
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

// witness: apps/web/src/composerDraftStore.ts | sameImageAsSent(image, now.images[index]) → image.id === now.images[index]?.id
it("CS-EDITED-WHILE-UPLOADING: A picture marked, cropped or noted after Send was pressed stays in the composer as the message goes; breaks: what the person drew during the upload was cleared with the message sent", () => {
  const crop = { x: 0, y: 0, w: 20, h: 10 };
  const spot = { id: "spot", kind: "pin", x: 4, y: 4, note: "" } as const;
  const picture = {
    ...{ source: null, sourceWidth: 20, sourceHeight: 10, crop, marks: [spot], width: 20 },
    ...{ height: 10, keepOriginal: false, asPasted: true, preparing: false },
  };
  const file = new File(["bytes"], "shot.png", { type: "image/png" });
  const about = { id: "shot", name: "shot.png", mimeType: "image/png", sizeBytes: 5 };
  const shot = { type: "image" as const, ...about, previewUrl: "data:,1", file, picture };
  const stays = [
    shot,
    { ...shot, picture: { ...picture, marks: [spot, { ...spot, id: "second", x: 9 }] } },
    { ...shot, picture: { ...picture, crop: { ...crop, w: 8 } } },
    { ...shot, picture: { ...picture, marks: [{ ...spot, note: "This one" }] } },
  ].map((now, index) => {
    const { thread } = conversation(`edited-${index}`);
    const drafts = useComposerDraftStore.getState();
    drafts.insertImage(thread, INLINE_PICTURE_PLACEHOLDER, shot, 0);
    const atSend = drafts.getComposerDraft(thread) ?? undefined;
    drafts.updateImage(thread, now);
    drafts.clearComposerContent(
      thread,
      { messageId: MessageId.make("sent-1"), content: words("Look") },
      atSend,
    );
    return drafts.getComposerDraft(thread)?.images.length;
  });
  expect(stays).toEqual([0, 1, 1, 1]);
});

const about = { kind: "change", appId: "app-1", number: 7 } as const;
const sendsBack: ChangeSendBack = {
  kind: "send-back-draft",
  orgId: "org-1",
  link: { appId: "app-1", number: 7 },
  expectedHeads: { web: "a".repeat(40) },
  expectedText: "text-1",
};

/** What HQ is told, in order. */
function hq() {
  const told: ChangeSendBack[] = [];
  return { told, sendBack: (change: ChangeSendBack) => void told.push(change) };
}

/** A composer aimed at a Draft whose message waits in its conversation. */
function aimedAndWaiting(name: string) {
  const { thread } = conversation(name);
  const drafts = useComposerDraftStore.getState();
  drafts.aimComposer(thread, about, sendsBack);
  const savedSend = MessageId.make("sent-1");
  const ids = { commandId: CommandId.make("command"), messageId: savedSend };
  const message = {
    ...words("Fix the worker"),
    ...{ id: savedSend, savedSend, about, sendsBack, submissionIntent: "foreground" as const },
    createdAt: "2026-12-29T10:00:00.000Z",
  };
  useQueuedMessageStore.getState().holdAtFront(scopedThreadKey(thread), message, "No answer.", ids);
  const [waits] = useQueuedMessageStore.getState().queuesByThreadKey[scopedThreadKey(thread)] ?? [];
  if (waits === undefined) throw new Error("the message does not wait");
  return { thread, drafts, waits, aim: () => drafts.getComposerAim(thread) };
}

// witness: apps/web/src/components/chat/savedSendRecovery.ts | if (landedAims.has(about)) return; →
it("CS-AIMLANDS: A waiting message aimed at a Draft sends it back once as it goes out, and leaves its composer aimed at nothing, or at what the person aimed it at since; breaks: Ask to change reaches the Mate and not HQ, and the next message is about that Draft too", () => {
  const plain = aimedAndWaiting("aim-plain");
  const plainHq = hq();
  // An aim of its own object: what was sent back is told apart by it.
  const own = { ...plain.waits, about: { ...about } };
  plain.drafts.aimComposer(plain.thread, own.about, sendsBack);
  landAim(plain.thread, own, plainHq.sendBack);
  expect(plain.aim()).toBeUndefined();
  landAim(plain.thread, own, plainHq.sendBack);
  expect(plainHq.told).toEqual([sendsBack]);

  const anew = aimedAndWaiting("aim-anew");
  const anewHq = hq();
  const other = { kind: "change", appId: "app-1", number: 8 } as const;
  anew.drafts.aimComposer(anew.thread, other);
  landAim(anew.thread, { ...anew.waits, about: { ...about } }, anewHq.sendBack);
  expect(anew.aim()).toBe(other);
  expect(anewHq.told).toEqual([sendsBack]);
});

// witness: apps/web/src/components/chat/savedSendRecovery.ts |     landAim(threadRef, message, sendBack); →
it("CS-AIMLANDS-TAKEN: A waiting message aimed at a Draft that its Mate had taken all along ends its aim as one that went again does; breaks: only its answer was lost, and HQ never hears of the change asked for", () => {
  const page = aimedAndWaiting("aim-taken");
  const { told, sendBack } = hq();
  const waits = { ...page.waits, about: { ...about } };
  page.drafts.aimComposer(page.thread, waits.about, sendsBack);
  letGoOfSent(page.thread, [waits], [{ id: "sent-1" }], sendBack);
  expect(page.aim()).toBeUndefined();
  expect(told).toEqual([sendsBack]);
});

// witness: apps/web/src/components/chat/savedSendRecovery.ts | if (goesAs === undefined || !drawn.some(({ id }) => id === goesAs)) continue; → if (message.holdUntilUserAction !== true || !drawn.some(({ id }) => id === goesAs)) continue;
it("CS-AGAIN-TAKEN: A message about to go again by itself that its Mate had taken all along does not go: the next one is first, whoever asked hears it was sent, and it still comes back if the Mate refuses it; breaks: the second send changes nothing on the Mate, and the message after it waits for good", async () => {
  const page = conversation("again-taken");
  const queue = useQueuedMessageStore.getState();
  const message = (prompt: string) => ({
    ...words(prompt),
    id: prompt,
    submissionIntent: "foreground" as const,
    createdAt: "2026-12-30T10:00:00.000Z",
  });
  const messageId = MessageId.make("again-taken-1");
  const asked = sendOutcomeOf(messageId);
  queue.requeueAtFront(scopedThreadKey(page.thread), message("And the footer"));
  queue.requeueAtFront(scopedThreadKey(page.thread), {
    ...message("Fix the worker"),
    sendIds: { commandId: CommandId.make("again-taken"), messageId },
  });

  letGoOfSent(page.thread, page.waiting(), [], untold);
  expect(page.waiting()).toHaveLength(2);
  letGoOfSent(page.thread, page.waiting(), [{ id: messageId }], untold);
  expect(page.waiting().map(({ prompt }) => prompt)).toEqual(["And the footer"]);
  expect(await asked).toEqual({ kind: "sent" });
  expect(sentIn(scopedThreadKey(page.thread)).delete(messageId)).toBe(true);
});

const ids = (id: string) => ({
  commandId: CommandId.make(`${id}-command`),
  messageId: MessageId.make(id),
});

// witness: apps/web/src/components/chat/savedSendRecovery.ts | if (unanswered === undefined && !composerDraftHasUserContent(drafts.getComposerDraft(draft))) { → if (!composerDraftHasUserContent(drafts.getComposerDraft(draft))) {
it("CS-CREW-UNSURE: A crewmate's message whose answer is lost waits in the conversation under the id it went by, and goes again under it; a refused one comes back into the composer; breaks: sent again from the composer it is a new message, and the crewmate has it twice", () => {
  const page = reloaded("crew-unsure", "", ["Fix the worker"]);
  const message = {
    ...words("Fix the worker"),
    id: "Fix the worker",
    savedSend: page.sends[0]!.messageId,
    submissionIntent: "foreground" as const,
    createdAt: "2026-12-30T10:00:00.000Z",
  };
  const failed = { draft: page.thread, conversation: page.thread, message, reason: "Look first." };
  expect(settleFailedSend({ ...failed, unanswered: ids("Fix the worker") })).toBe("queue");
  expect(page.composer()).toBe("");
  const [waits] = page.waiting();
  expect(waits?.heldReason).toBe("Look first.");
  const again = queuedSendAttemptIds({
    given: undefined,
    message: waits!,
    mint: () => ids("another"),
  });
  expect(again.messageId).toBe("Fix the worker");

  const refused = reloaded("crew-refused", "", ["Fix the worker"]);
  expect(settleFailedSend({ ...failed, draft: refused.thread, conversation: refused.thread })).toBe(
    "composer",
  );
  expect(refused.composer()).toBe("Fix the worker");
});

// witness: apps/web/src/components/chat/savedSendRecovery.ts | only.end !== "unsure" && →
it("CS-CREW-RELOAD: A crewmate's message sent just before a reload waits in the conversation under its own id, saying it may have arrived; breaks: it says it never arrived, and sent again it is a second message", () => {
  const page = reloaded("crew-reload", "", ["Fix the worker"]);
  expect(
    settleRecoveredSends(page.thread, [{ send: page.sends[0]!, end: "unsure" }], untold),
  ).toBeUndefined();
  expect(page.composer()).toBe("");
  const [waits] = page.waiting();
  expect([waits?.sendIds?.messageId, waits?.heldReason]).toEqual([
    "Fix the worker",
    "It may have arrived: look in the conversation before you send it again.",
  ]);
});
