import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EngineWordsBack } from "@t3tools/client-runtime/data/projections/mate";
import { CommandId, EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { useComposerDraftStore } from "./composerDraftStore";
import {
  heldReading,
  landWordsBack,
  sentIn,
  useWordsBackReadStore,
  wordsBackReading,
} from "./composerWordsBack";
import { INLINE_FILE_PLACEHOLDER } from "./lib/composerFiles";
import { INLINE_PICTURE_PLACEHOLDER } from "./lib/composerPictures";
import { createMemoryStorage } from "./lib/storage";
import { queuedSendAttemptIds, useQueuedMessageStore } from "./queuedMessageStore";
import {
  accountStorageKeyOf,
  closeAccountLifetime,
  openAccountLifetime,
} from "./zerops/accountLifetime";
import {
  giveBackRefused,
  holdRefused,
  isRefused,
  letGoOfTakenRefusals,
  takeRefused,
} from "./refusedSends";
import { callBoxOf } from "./zerops/voice/call/callBox";

const environmentId = EnvironmentId.make("env-ada");
const about = { kind: "change" as const, appId: "app-1", number: 7 };
const P = INLINE_PICTURE_PLACEHOLDER;
const F = INLINE_FILE_PLACEHOLDER;
const refusal = (messageId: string, extra: Partial<EngineWordsBack> = {}): EngineWordsBack => ({
  messageId,
  text: `Fix ${messageId}`,
  withdrawn: false,
  attachments: [],
  ...extra,
});
const attached = [
  { type: "image", id: "t-pic", name: "pic.png", mimeType: "image/png", sizeBytes: 9 },
  { type: "file", id: "t-notes", name: "notes.txt", mimeType: "text/plain", sizeBytes: 5 },
] as unknown as EngineWordsBack["attachments"];

let threads = 0;
/** A conversation whose messages `sent` went from this browser. */
function conversation(...sent: ReadonlyArray<string>) {
  threads += 1;
  const thread = scopeThreadRef(environmentId, ThreadId.make(`refused-${String(threads)}`));
  const marks = `${environmentId}:${thread.threadId}`;
  for (const id of sent) sentIn(marks).add(id);
  return {
    thread,
    marks,
    held: () => useQueuedMessageStore.getState().queuesByThreadKey[scopedThreadKey(thread)] ?? [],
    draft: () => useComposerDraftStore.getState().getComposerDraft(thread),
    aim: () => useComposerDraftStore.getState().getComposerAim(thread),
    reads: () =>
      useWordsBackReadStore
        .getState()
        .reads.filter(({ held }) => held?.threadKey === scopedThreadKey(thread)),
  };
}

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
let localStorage: ReturnType<typeof createMemoryStorage>;
beforeEach(() => {
  localStorage = createMemoryStorage();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), { localStorage, CustomEvent }),
  });
  openAccountLifetime("ada");
});
afterEach(async () => {
  await closeAccountLifetime();
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

// witness: apps/web/src/queuedMessageStore.ts | (entry) => entry.refused !== undefined && entry.createdAt <= message.createdAt, → (entry) => entry.refused === undefined,
it("RP-REFUSED-HELD: Messages refused while other words are typed stand held in their order, marked not sent, each once, with the Draft it went about; one taken back or sent elsewhere is not held; breaks: a refused message is nowhere until the composer is emptied", () => {
  const page = conversation("m1", "m2", "m3");
  const back = [
    refusal("m1", { about }),
    refusal("m2", { forBoard: true }),
    refusal("m3", { withdrawn: true }),
    refusal("elsewhere"),
  ];
  expect(holdRefused(page.thread, back).map(({ messageId }) => messageId)).toEqual(["m1", "m2"]);
  expect(holdRefused(page.thread, back)).toEqual([]);
  // One refused later, in an update of its own, stands after them.
  sentIn(page.marks).add("m4");
  holdRefused(page.thread, [...back, refusal("m4")]);

  expect(
    page.held().map((entry) => [entry.prompt, entry.about, entry.heldReason, isRefused(entry)]),
  ).toEqual([
    ["Fix m1", about, "Not sent", true],
    ["/board Fix m2", undefined, "Not sent", true],
    ["Fix m4", undefined, "Not sent", true],
  ]);
  expect(page.held().every(({ holdUntilUserAction }) => holdUntilUserAction === true)).toBe(true);
});

// witness: apps/web/src/composerWordsBack.ts | const prompt = waiting?.prompt ?? → const prompt =
it("RP-REFUSED-ATTACH: A held refused message reads its picture and file back into itself, its send waits for them and the composer's does not; one read after it was let go lands nowhere; breaks: Retry sends the words without their picture, or the picture lands in the newer draft", async () => {
  const page = conversation("m1");
  useComposerDraftStore.getState().setPrompt(page.thread, "Newer words");
  holdRefused(page.thread, [
    refusal("m1", { text: "See\n[Picture 1]\nand\n[File 1]", attachments: attached }),
  ]);
  const [picture, file] = page.reads();
  const reads = () => useWordsBackReadStore.getState().reads;
  expect([heldReading(reads(), "m1"), wordsBackReading(reads(), page.thread)]).toEqual([
    true,
    false,
  ]);

  await landWordsBack(picture!, new File(["png"], "pic.png", { type: "image/png" }), null);
  await landWordsBack(file!, new File(["notes"], "notes.txt"), null);
  expect(heldReading(reads(), "m1")).toBe(false);
  const [entry] = page.held();
  expect(entry?.prompt).toBe(`See\n${P}\nand\n${F}`);
  expect(entry?.images.map(({ name }) => name)).toEqual(["pic.png"]);
  expect(entry?.files?.map(({ name }) => name)).toEqual(["notes.txt"]);
  expect([page.draft()?.prompt, page.draft()?.images]).toEqual(["Newer words", []]);

  useQueuedMessageStore.getState().remove(scopedThreadKey(page.thread), "m1");
  await landWordsBack(picture!, new File(["png"], "pic.png", { type: "image/png" }), null);
  expect([page.held(), page.draft()?.prompt]).toEqual([[], "Newer words"]);
});

// witness: apps/web/src/refusedSends.ts | savedSend: id, → savedSend: undefined,
it("RP-REFUSED-ONEID: Retry of a refused message goes under the one id every tab gives it; breaks: two tabs that hold it each send it and the Mate gets it twice", () => {
  const page = conversation("m1");
  holdRefused(page.thread, [refusal("m1")]);
  const goesAs = () =>
    queuedSendAttemptIds({
      given: undefined,
      message: page.held()[0]!,
      mint: () => ({
        commandId: CommandId.make("command"),
        messageId: MessageId.make(`minted-${String(Math.random())}`),
      }),
    }).messageId;
  expect(goesAs()).toBe(goesAs());
  expect(goesAs()).not.toBe("m1");
});

// witness: apps/web/src/refusedSends.ts | aimBack(target, ours.at(-1)?.refused.about); → void aimBack;
it("RP-REFUSED-BACK: Cancel puts a refused message after the composer's words with its attachments read anew and its Draft, and it does not come up again; a composer aimed elsewhere keeps its aim; breaks: the words come back without the Draft they were about", () => {
  const page = conversation("m1", "m2");
  useComposerDraftStore.getState().setPrompt(page.thread, "Newer words");
  const first = refusal("m1", {
    about,
    text: "See\n[Picture 1]",
    attachments: attached.slice(0, 1),
  });
  holdRefused(page.thread, [first]);
  expect(giveBackRefused(page.thread, page.thread, page.held().filter(isRefused))).toBe(
    "Newer words\n\nSee\n[Picture 1]",
  );
  expect(wordsBackReading(useWordsBackReadStore.getState().reads, page.thread)).toBe(true);
  expect(page.aim()).toEqual(about);
  expect(sentIn(page.marks).delete("m1")).toBe(false);
  expect(localStorage.getItem(accountStorageKeyOf("ada", "mate:sent-here:v1"))).not.toContain("m1");

  const second = refusal("m2", { about: { ...about, number: 8 } });
  useQueuedMessageStore.getState().remove(scopedThreadKey(page.thread), "m1");
  holdRefused(page.thread, [second]);
  giveBackRefused(page.thread, page.thread, page.held().filter(isRefused));
  expect(page.aim()).toEqual(about);
});

// witness: apps/web/src/composerWordsBack.ts | standing.set(id, kept !== false); → void standing;
it("RP-REFUSED-RELOAD: A held refused message comes back after a reload, however many messages went since; breaks: a reload while it stands loses it", async () => {
  const page = conversation("m1");
  holdRefused(page.thread, [refusal("m1")]);
  for (let sent = 0; sent < 50; sent += 1) sentIn(page.marks).add(`later-${String(sent)}`);
  await closeAccountLifetime();
  expect(page.held()).toEqual([]);
  openAccountLifetime("ada");
  expect(holdRefused(page.thread, [refusal("m1")]).length).toBe(1);
});

// witness: apps/web/src/composerWordsBack.ts | left.length >= ids.length → left.length < ids.length
it("RP-REFUSED-TAKEN: What another tab sent again or put back is let go here, and one the browser only had no more room for stays; breaks: both tabs offer Retry of a message already sent again", () => {
  const page = conversation("m1", "m2");
  holdRefused(page.thread, [refusal("m1"), refusal("m2")]);
  const stop = letGoOfTakenRefusals();
  const wrote = (before: ReadonlyArray<string>, after: ReadonlyArray<string>) => {
    const event = Object.assign(new Event("storage"), {
      key: accountStorageKeyOf("ada", "mate:sent-here:v1"),
      oldValue: JSON.stringify({ [page.marks]: before }),
      newValue: JSON.stringify({ [page.marks]: after }),
    });
    window.dispatchEvent(event);
  };
  wrote(["m1", "m2"], ["m2", "m3"]);
  expect(page.held().map(({ id }) => id)).toEqual(["m1", "m2"]);
  wrote(["m1", "m2"], ["m2"]);
  expect(page.held().map(({ id }) => id)).toEqual(["m2"]);
  wrote(["m2"], []);
  expect(page.held()).toEqual([]);
  stop();
});

// witness: apps/web/src/composerWordsBack.ts | return kept === false || ids === undefined; → return true;
it("RP-REFUSED-ONETAB: A refused message another tab sent again or put back is neither sent nor put back here, though its Retry here was under way; breaks: one tab sends it as the other's composer gets its words", () => {
  const page = conversation("m1", "m2");
  useComposerDraftStore.getState().setPrompt(page.thread, "Newer words");
  holdRefused(page.thread, [refusal("m1"), refusal("m2")]);
  const [first, second] = page.held().filter(isRefused);
  const key = accountStorageKeyOf("ada", "mate:sent-here:v1");
  localStorage.setItem(key, (localStorage.getItem(key) ?? "").replace('"m1"', '"m3"'));
  expect(takeRefused(page.thread, first!.refused)).toBe(false);
  expect(giveBackRefused(page.thread, page.thread, [first!])).toBe("Newer words");
  expect(takeRefused(page.thread, second!.refused)).toBe(true);
});

// witness: apps/web/src/queuedMessageStore.ts | return queue.filter(({ refused }) => refused === undefined); → return queue;
it("RP-REFUSED-STOP: Stop gives back what waited and leaves a refused message where it stands; breaks: stopping another run writes the refused words into the newer draft", () => {
  const page = conversation("m1");
  const key = scopedThreadKey(page.thread);
  holdRefused(page.thread, [refusal("m1")]);
  const { refused: _refused, id: _id, ...plain } = page.held()[0]!;
  useQueuedMessageStore.getState().enqueue(key, { ...plain, prompt: "Waiting" });
  const drained = useQueuedMessageStore.getState().drain(key);
  expect(drained.map(({ prompt }) => prompt)).toEqual(["Waiting"]);
  expect(page.held().map(({ id, heldReason }) => [id, heldReason])).toEqual([["m1", "Not sent"]]);
});

// witness: apps/web/src/refusedSends.ts | ...(item.fromCall === true ? { fromCall: true as const } : {}), →
it("RP-REFUSED-CALL: A call's message its Mate refused goes from its bubble when the person asks the call for it again; breaks: a second copy waits behind it and the Mate gets both", () => {
  const page = conversation("m1");
  holdRefused(page.thread, [refusal("m1", { fromCall: true })]);
  const box = callBoxOf(page.thread, page.thread.environmentId, page.thread.threadId, {
    stop: async () => true,
    answer: async () => true,
    taken: () => false,
  });
  box.sendPast("fix m1", "call-b");
  expect(page.held().map(({ id, sendIds }) => [id, sendIds?.messageId])).toEqual([
    ["m1", "call-b"],
  ]);
});
