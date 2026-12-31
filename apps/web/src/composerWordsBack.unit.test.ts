import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EngineWordsBack } from "@t3tools/client-runtime/data/projections/mate";
import { afterEach, expect, it } from "vite-plus/test";

import {
  landWordsBack,
  putWordsBack,
  sentIn,
  takeBlockOut,
  takenBackIn,
  takeWordsOut,
  useWordsBackReadStore,
  draftWordsBack,
  withBoardBack,
  wordsBackReading,
  type WordsBackRead,
} from "./composerWordsBack";
import { saveComposerDrafts, useComposerDraftStore } from "./composerDraftStore";
import {
  keepWordsUntilStored,
  letWordsGo,
  resumeWordsInBox,
  settleWordsInBox,
} from "./composerWordsKept";
import { wordsBackHere } from "./components/ChatView.logic";
import { INLINE_FILE_PLACEHOLDER } from "./lib/composerFiles";
import { INLINE_PICTURE_PLACEHOLDER, materializePicturePrompt } from "./lib/composerPictures";
import {
  accountStorageKeyOf,
  closeAccountLifetime,
  openAccountLifetime,
} from "./zerops/accountLifetime";

const environmentId = EnvironmentId.make("mate");
let threads = 0;
/** A conversation of its own per test: the draft store is shared by the file. */
const conversation = () => scopeThreadRef(environmentId, ThreadId.make(`words-back-${++threads}`));
const P = INLINE_PICTURE_PLACEHOLDER;
const F = INLINE_FILE_PLACEHOLDER;

const image = (id: string, name = `${id}.png`, extra: object = {}) => ({
  type: "image",
  id,
  name,
  mimeType: "image/png",
  sizeBytes: 9,
  ...extra,
});
const stored = (...attachments: ReadonlyArray<object>) =>
  attachments as unknown as EngineWordsBack["attachments"];
const pngOf = (name: string) => new File([new Uint8Array([1, 2, 3])], name, { type: "image/png" });

const draftOf = (target: ReturnType<typeof conversation>) =>
  useComposerDraftStore.getState().getComposerDraft(target);
const readsOf = (target: ReturnType<typeof conversation>) =>
  useWordsBackReadStore.getState().reads.filter((read) => wordsBackReading([read], target));
const readOf = (target: ReturnType<typeof conversation>, n: number, kind = "picture") => {
  const read = readsOf(target).find((entry) => entry.n === n && entry.kind === kind);
  if (read === undefined) throw new Error(`no read of ${kind} ${n}`);
  return read as WordsBackRead;
};

const realBitmap = Reflect.get(globalThis, "createImageBitmap");
afterEach(() => {
  Reflect.set(globalThis, "createImageBitmap", realBitmap);
});

// witness: apps/web/src/composerWordsBack.ts |   lines[at] = placeholder; →   lines.splice(at, 1);
it("RP-WORDS-ATTACH: A message a Stop took back comes back into its conversation's draft with each picture and file as its label, and each one read again takes its label's place; one that could not be read keeps its label; breaks: \"Replace [Picture 1] with [Picture 2]\" comes back with both pictures piled at the caret", async () => {
  const message = {
    text: "Replace\n[Picture 1]\nwith\n[Picture 2]\nsee\n[File 1]",
    attachments: stored(
      { type: "file", id: "t-notes", name: "notes.txt", mimeType: "text/plain", sizeBytes: 5 },
      image("t-old", "old.png", { asset: { id: "occ-old" } }),
      { type: "file", id: "t-old-original", name: "old.png", mimeType: "image/png", sizeBytes: 20 },
      image("t-new", "new.png"),
    ),
  };
  const back = draftWordsBack([message], { pictures: 0, files: 0 });
  expect(back.words).toBe("Replace\n[Picture 1]\nwith\n[Picture 2]\nsee\n[File 1]");
  expect(
    back.attachments.map((entry) => [entry.kind, entry.n, entry.resource.attachmentId]),
  ).toEqual([
    ["picture", 1, "t-old"],
    ["picture", 2, "t-new"],
    ["file", 1, "t-notes"],
  ]);
  expect(back.attachments[0]?.resource.occurrenceId).toBe("occ-old");
  expect(back.attachments[0]?.original?.resource.attachmentId).toBe("t-old-original");

  const target = conversation();
  putWordsBack({ target, environmentId, messages: [message] });
  // The first picture could not be read: its label stays, the second takes its own place.
  await landWordsBack(readOf(target, 1), null, null);
  await landWordsBack(readOf(target, 2), pngOf("new.png"), null);
  await landWordsBack(readOf(target, 1, "file"), new File(["notes"], "notes.txt"), null);
  expect(draftOf(target)?.prompt).toBe(`Replace\n[Picture 1]\nwith\n${P}\nsee\n${F}`);
  expect(draftOf(target)?.images.map((entry) => entry.name)).toEqual(["new.png"]);
  expect(draftOf(target)?.files.map((entry) => entry.name)).toEqual(["notes.txt"]);
  expect(readsOf(target)).toEqual([]);
  // Sent again, the picture's place is its label once more, and the unread label a word.
  expect(materializePicturePrompt(`Replace\nwith\n${P}`, [{}], [])).toBe(
    "Replace\nwith\n[Picture 1]",
  );
});

// witness: apps/web/src/composerWordsBack.ts | .slice(pictures.length) → .slice(known.length)
it("RP-WORDS-LOOSE: Pictures without labels return in order before the message, even when another picture has a label", () => {
  for (const [text, words, ids] of [
    ["", "[Picture 3]", ["a"]],
    ["Look", "[Picture 3]\n[Picture 4]\nLook", ["a", "b"]],
    ["Look\n[Picture 1]", "[Picture 3]\n[Picture 4]\nLook\n[Picture 5]", ["b", "c", "a"]],
  ] as const) {
    const attachments = stored(...["a", "b", "c"].slice(0, ids.length).map((id) => image(id)));
    const back = draftWordsBack([{ text, attachments }], { pictures: 2, files: 0 });
    expect(back.words).toBe(words);
    expect(back.attachments.map(({ resource }) => resource.attachmentId)).toEqual(ids);
  }
});

// witness: apps/web/src/composerWordsBack.ts |       source: original, →       source: copy,
it("RP-WORDS-ORIGINAL: A picture whose original was kept comes back with that original as its source, still kept; breaks: a restored picture silently becomes its fitted copy and sends without its original", async () => {
  Reflect.set(globalThis, "createImageBitmap", async (blob: Blob) => ({
    width: blob.size > 3 ? 4000 : 1000,
    height: blob.size > 3 ? 3000 : 750,
    close() {},
  }));
  const target = conversation();
  putWordsBack({
    target,
    environmentId,
    messages: [
      {
        text: "[Picture 1]",
        attachments: stored(image("t-pic"), {
          type: "file",
          id: "t-pic-original",
          name: "t-pic.png",
          mimeType: "image/png",
          sizeBytes: 20,
        }),
      },
    ],
  });
  const original = new File([new Uint8Array(8)], "t-pic.png", { type: "image/png" });
  await landWordsBack(readOf(target, 1), pngOf("t-pic.png"), original);
  const picture = draftOf(target)?.images[0]?.picture;
  expect(picture?.source).toBe(original);
  expect(picture?.keepOriginal).toBe(true);
  expect([picture?.sourceWidth, picture?.width]).toEqual([4000, 1000]);
});

// witness: apps/web/src/composerWordsBack.ts |   if (prompt !== held) { →   if (prompt !== held && false) {
it("RP-WORDS-AWAY: Words taken back are their conversation's draft's the moment the engine says so, and a picture read after the person left that conversation still takes its label's place there; the conversation shown again takes nothing back twice; breaks: leaving mid-read loses the words, or brings back an empty composer", async () => {
  const target = conversation();
  const key = `${target.environmentId}:${target.threadId}`;
  // The Stop was pressed in a view that has since gone: what it took back outlives it.
  takenBackIn(key).add("m1");
  const back = [
    {
      messageId: "m1",
      text: "Look\n[Picture 1]",
      withdrawn: true,
      attachments: stored(image("t-a")),
    },
  ];
  const here = wordsBackHere({
    composerHolds: false,
    composerAimed: false,
    back,
    takenBackHere: takenBackIn(key),
    sentHere: new Set(),
  });
  expect(here?.items.length).toBe(1);
  putWordsBack({ target, environmentId, messages: here?.items ?? [] });
  expect(draftOf(target)?.prompt).toBe("Look\n[Picture 1]");
  // No view of it is mounted when the picture arrives.
  await landWordsBack(readOf(target, 1), pngOf("t-a.png"), null);
  expect(draftOf(target)?.prompt).toBe(`Look\n${P}`);
  expect(draftOf(target)?.images.length).toBe(1);
  // Shown again, the same answer of the engine takes nothing back a second time.
  expect(
    wordsBackHere({
      composerHolds: true,
      composerAimed: false,
      back,
      takenBackHere: takenBackIn(key),
      sentHere: new Set(),
    }),
  ).toBeNull();
});

// witness: apps/web/src/composerWordsBack.ts |   return reads.some((read) => read.targetKey === key); →   return false;
it("RP-WORDS-REQUEST: A send asked for while a taken-back picture is read waits for it, and once the picture lands the words it asked for are no longer the draft's, so it is taken over and the draft keeps its aim; breaks: a requested send goes mid-read under the taken-back message's aim", async () => {
  const target = conversation();
  const about = { kind: "change" as const, appId: "app-1", number: 7 };
  putWordsBack({
    target,
    environmentId,
    messages: [{ text: "Fix it\n[Picture 1]", attachments: stored(image("t-b")) }],
    aim: about,
  });
  const drafts = useComposerDraftStore.getState();
  expect(drafts.getComposerAim(target)).toEqual(about);
  // A surface asks to send what the composer holds and words of its own.
  const requested = `${draftOf(target)?.prompt}\n\nAnd ship it`;
  drafts.requestSend(target, requested);
  expect(wordsBackReading(useWordsBackReadStore.getState().reads, target)).toBe(true);
  await landWordsBack(readOf(target, 1), pngOf("t-b.png"), null);
  expect(wordsBackReading(useWordsBackReadStore.getState().reads, target)).toBe(false);
  // The check `useComposerSendRequests` makes before it sends: taken over.
  expect(draftOf(target)?.prompt.trim()).not.toBe(requested.trim());
  expect(useComposerDraftStore.getState().getComposerAim(target)).toEqual(about);
  useComposerDraftStore.getState().takeSendRequest(target);
});

// witness: apps/web/src/composerWordsBack.ts |     pictures: highest("picture"), →     pictures: 0,
it("RP-WORDS-TWICE: A second Stop while the first one's pictures are still read puts its words after the first's, its picture numbered after theirs, and each picture lands in its own place, oldest first; breaks: the second Stop's [Picture 1] takes the first one's picture", async () => {
  const target = conversation();
  putWordsBack({
    target,
    environmentId,
    messages: [{ text: "First\n[Picture 1]", attachments: stored(image("t-1")) }],
  });
  putWordsBack({
    target,
    environmentId,
    messages: [{ text: "Second\n[Picture 1]", attachments: stored(image("t-2")) }],
  });
  expect(draftOf(target)?.prompt).toBe("First\n[Picture 1]\n\nSecond\n[Picture 2]");
  // The second's picture arrives first: it takes only its own label's place.
  await landWordsBack(readOf(target, 2), pngOf("second.png"), null);
  expect(draftOf(target)?.prompt).toBe(`First\n[Picture 1]\n\nSecond\n${P}`);
  await landWordsBack(readOf(target, 1), pngOf("first.png"), null);
  expect(draftOf(target)?.prompt).toBe(`First\n${P}\n\nSecond\n${P}`);
  expect(draftOf(target)?.images.map((entry) => entry.name)).toEqual(["first.png", "second.png"]);
});

// witness: apps/web/src/composerWordsBack.ts |   const alone = held.trim().length === 0 && messages.length === 1 && messages[0]?.forBoard === true; →   const alone = messages.some((message) => message.forBoard === true);
it("RP-WORDS-BOARD: A Board message coming back alone into an empty draft comes back `/board` first, a picture first keeping its label on its own line; with words held in the draft, or with another message coming back with it, it comes back as its words alone; breaks: `/board` lands mid-draft as literal words, makes another message a Board request too, or hides a picture's label", () => {
  const board = { text: "redesign login", attachments: [], forBoard: true as const };
  const plain = { text: "fix the failing build", attachments: [] };
  expect(withBoardBack("", [board], "redesign login")).toBe("/board redesign login");
  expect(withBoardBack("", [board], "[Picture 1]\nlike this")).toBe(
    "/board\n[Picture 1]\nlike this",
  );
  expect(withBoardBack("held words", [board], "redesign login")).toBe("redesign login");
  expect(withBoardBack("", [board, plain], "redesign login\n\nfix the failing build")).toBe(
    "redesign login\n\nfix the failing build",
  );
  expect(withBoardBack("", [plain], "fix the failing build")).toBe("fix the failing build");
});

// witness: apps/web/src/composerDraftStore.ts | if (!prompt.includes(typed)) { → if (false) {
it("RP-WORDS-KEPT: A send asked for from elsewhere joins words the person had typed in that composer and is left for them to send, and goes by itself only where none wait or it carries them; breaks: the jump box's first message to a Mate replaces the draft typed in its conversation", () => {
  const target = conversation();
  const drafts = useComposerDraftStore.getState();
  drafts.setPrompt(target, "Half a thought");
  expect(drafts.requestSend(target, "Fix the footer")).toBe(false);
  expect(draftOf(target)?.prompt).toBe("Half a thought\n\nFix the footer");
  expect(drafts.takeSendRequest(target)).toBeNull();
  expect(drafts.requestSend(target, "Half a thought\n\nFix the footer")).toBe(true);
  expect(drafts.takeSendRequest(target)).not.toBeNull();
});

const inBrowser = async (run: (localStorage: Pick<Storage, "setItem">) => Promise<void> | void) => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const values = new Map<string, string>();
  const localStorage = {
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (name: string) => values.get(name) ?? null,
    removeItem: (name: string) => void values.delete(name),
    setItem: (name: string, value: string) => void values.set(name, value),
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), { localStorage, CustomEvent }),
  });
  try {
    await run(localStorage);
  } finally {
    await closeAccountLifetime();
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
};

// witness: apps/web/src/composerWordsBack.ts |     const marks = held.get(conversationKey) ?? new Map(read().map((id) => [id, true])); →     const marks = held.get(conversationKey) ?? new Map<string, boolean>();
it("RP-WORDS-RELOAD: The messages sent from here are still known after a reload, by id alone, each taken once, by one tab where two hold it; breaks: a message the Mate refuses after a reload is nowhere", () =>
  inBrowser(async (localStorage) => {
    openAccountLifetime("words-back");
    sentIn("mate:c1").add("m1");
    sentIn("mate:c1").add("m2");
    await closeAccountLifetime();
    openAccountLifetime("words-back");
    expect(sentIn("mate:c1").delete("m1")).toBe(true);
    expect(sentIn("mate:c1").delete("m1")).toBe(false);
    expect(sentIn("mate:c2").delete("m2")).toBe(false);
    // Another tab of the account took it.
    localStorage.setItem(accountStorageKeyOf("words-back", "mate:sent-here:v2"), "{}");
    expect(sentIn("mate:c1").delete("m2")).toBe(false);
  }));

// witness: apps/web/src/composerWordsBack.ts | if (marks.has(dropped)) marks.set(dropped, false); → if (marks.has(dropped)) void 0;
it("RP-WORDS-MANY: A message sent from here stays this tab's after more of them than the browser keeps; breaks: the first of 41 waiting messages the Mate refuses is nowhere", () =>
  inBrowser(() => {
    openAccountLifetime("words-back");
    const sent = sentIn("mate:many");
    for (let n = 1; n <= 41; n += 1) sent.add(`m${String(n)}`);
    expect([sent.delete("m1"), sent.delete("m1"), sent.delete("m41")]).toEqual([true, false, true]);
  }));

// witness: apps/web/src/composerWordsBack.ts | input.messages.length > 1 → input.messages.length > 2
it("RP-WORDS-BATCH: Retrying one of two refusals leaves the other message and its attachments in the composer and preserves an edited draft", async () => {
  const messages = ["first", "second"].map((id) => ({
    messageId: id,
    text: `Check\n\n${id}\n[Picture 1]\n[File 1]`,
    attachments: stored(image(id, `${id}.png`, { sizeBytes: 3 }), {
      type: "file",
      id: `${id}-file`,
      name: `${id}.txt`,
      mimeType: "text/plain",
      sizeBytes: 1,
    }),
  }));
  for (const [retry, keep] of [
    [0, 1],
    [1, 0],
  ] as const) {
    const target = conversation();
    putWordsBack({ target, environmentId, messages });
    for (const [index, message] of messages.entries())
      await landWordsBack(readOf(target, index + 1), pngOf(`${message.messageId}.png`), null);
    const other = messages[keep]!;
    const pending = readOf(target, keep + 1, "file");
    expect(takeWordsOut(target, [messages[retry]!])).toBe(true);
    expect(draftOf(target)?.prompt).toBe(`Check\n\n${other.messageId}\n${P}\n[File 1]`);
    expect(draftOf(target)?.images.map(({ name }) => name)).toEqual([`${other.messageId}.png`]);
    expect(readsOf(target).map(({ name }) => name)).toEqual([`${other.messageId}.txt`]);
    await landWordsBack(pending, new File(["x"], `${other.messageId}.txt`), null);
    expect(draftOf(target)?.prompt).toBe(`Check\n\n${other.messageId}\n${P}\n${F}`);
    expect(takeWordsOut(target, [other])).toBe(true);
  }
  const same = conversation();
  const pair = messages.map((message) => ({ ...message, text: "Look\n[Picture 1]" }));
  putWordsBack({ target: same, environmentId, messages: pair });
  expect(takeWordsOut(same, [{ ...pair[0]! }])).toBe(true);
  expect(readsOf(same).map(({ name }) => name)).toEqual(["second.png", "second.txt"]);
  const edited = conversation();
  const prompt = putWordsBack({ target: edited, environmentId, messages }) + "\n\nMore";
  useComposerDraftStore.getState().setPrompt(edited, prompt);
  expect(takeWordsOut(edited, [messages[0]!])).toBe(false);
  expect(draftOf(edited)?.prompt).toBe(prompt);
  expect(readsOf(edited)).toHaveLength(4);
});

// witness: apps/web/src/composerWordsBack.ts | batch.length > 1 → batch.length > 2
it("RP-WORDS-REOPEN: After a reload, retrying either saved refusal removes only its words and leaves edits alone", () =>
  inBrowser(async () => {
    const messages = ["first", "second"].map((messageId) => ({
      messageId,
      text: `Check\n\n${messageId}`,
      withdrawn: false,
      attachments: [],
    }));
    for (const [retry, edited, expected] of [
      [0, false, "Check\n\nsecond"],
      [1, false, "Check\n\nfirst"],
      [0, true, "Check\n\nfirst\n\nCheck\n\nsecond!"],
    ] as const) {
      openAccountLifetime("words-back");
      const target = conversation();
      const conversationKey = `${target.environmentId}:${target.threadId}`;
      const take = () => undefined;
      const prompt = putWordsBack({ target, environmentId, messages });
      if (edited) useComposerDraftStore.getState().setPrompt(target, prompt + "!");
      keepWordsUntilStored(messages.map((back) => ({ target, conversationKey, back, take })));
      settleWordsInBox();
      await closeAccountLifetime();
      openAccountLifetime("words-back");
      const back = messages.map((message) => ({ ...message, taken: true as const }));
      resumeWordsInBox({ target, environmentId, conversationKey, back, take });
      expect(takeWordsOut(target, [back[retry]!])).toBe(!edited);
      expect(draftOf(target)?.prompt).toBe(expected);
    }
  }));

// witness: apps/web/src/composerWordsBack.ts | const label = renumbered[index] ?? mark; → const label = mark.startsWith("[File ") ? renumbered[index] ?? mark : mark;
it("RP-WORDS-RENUMBER: After a partial retry and reload, each pending picture and file returns to its own message", () =>
  inBrowser(async () => {
    openAccountLifetime("words-back");
    const target = conversation();
    const conversationKey = `${target.environmentId}:${target.threadId}`;
    const take = () => undefined;
    const messages = ["first", "second", "third"].map((messageId) => ({
      messageId,
      withdrawn: false,
      text: `${messageId}\n[Picture 1]\n[File 1]`,
      attachments: stored(image(messageId), {
        type: "file",
        id: `${messageId}-file`,
        name: `${messageId}.txt`,
        mimeType: "text/plain",
        sizeBytes: 1,
      }),
    }));
    putWordsBack({ target, environmentId, messages });
    keepWordsUntilStored(messages.map((back) => ({ target, conversationKey, back, take })));
    const first = [messages[0]!];
    letWordsGo(conversationKey, first);
    expect(takeWordsOut(target, first)).toBe(true);
    saveComposerDrafts();
    await closeAccountLifetime();
    openAccountLifetime("words-back");
    resumeWordsInBox({ target, environmentId, conversationKey, back: messages, take });
    expect(readsOf(target).map(({ name }) => name)).toEqual([
      "second.png",
      "second.txt",
      "third.png",
      "third.txt",
    ]);
    for (const read of readsOf(target).reverse())
      await landWordsBack(read, new File(["x"], read.name), null);
    expect(draftOf(target)?.prompt).toBe(`second\n${P}\n${F}\n\nthird\n${P}\n${F}`);
    expect(draftOf(target)?.images.map(({ name }) => name)).toEqual(["second.png", "third.png"]);
    expect(draftOf(target)?.files.map(({ name }) => name)).toEqual(["second.txt", "third.txt"]);
  }));

// witness: apps/web/src/composerWordsBack.ts | attachmentsMarked(draft.prompt) !== attachmentsMarked(words) || → false ||
it("RP-WORDS-TAKENUP: Words that went back to a composer leave it, their pictures and aim with them, once a Try again says them; a draft the person changed since, or aimed at another Draft, stays whole; breaks: the message Try again sent still stands in the composer and is sent twice", async () => {
  const about = { kind: "change" as const, appId: "app-1", number: 11 };
  const message = {
    text: "Fix\n[Picture 1]",
    attachments: stored(image("t-one", "one.png", { sizeBytes: 3 })),
    about,
  };
  const back = async () => {
    const target = conversation();
    putWordsBack({ target, environmentId, messages: [message], aim: about });
    await landWordsBack(readOf(target, 1), pngOf("one.png"), null);
    return target;
  };
  const drafts = useComposerDraftStore.getState();
  const taken = await back();
  expect(takeWordsOut(taken, [message])).toBe(true);
  expect(draftOf(taken)?.prompt ?? "").toBe("");
  expect(draftOf(taken)?.images ?? []).toEqual([]);
  expect(drafts.getComposerAim(taken)).toBeUndefined();
  // Its picture still being read: the label stands for it, and nothing lands afterwards.
  const reading = conversation();
  putWordsBack({ target: reading, environmentId, messages: [message] });
  expect(takeWordsOut(reading, [message])).toBe(true);
  expect(readsOf(reading)).toEqual([]);
  // Opened by the composer to be shown, nothing in it touched: it is still what came back.
  const picture = {
    source: pngOf("one.png"),
    sourceWidth: 40,
    sourceHeight: 20,
    crop: { x: 0, y: 0, w: 40, h: 20 },
    marks: [],
    keepOriginal: false,
    width: 40,
    height: 20,
    asPasted: true,
    preparing: false,
  };
  const given = async (change: object) => {
    const target = await back();
    drafts.updateImage(target, { ...draftOf(target)!.images[0]!, ...change });
    const kept = draftOf(target)!.images[0];
    const out = takeWordsOut(target, [message]);
    expect(draftOf(target)?.images ?? []).toEqual(out ? [] : [kept]);
    return out;
  };
  const mark = { kind: "pin", id: "p", x: 1, y: 1, note: "" };
  const other = new File([new Uint8Array(4)], "one.png", { type: "image/png" });
  expect([
    await given({ picture }),
    await given({ picture: { ...picture, marks: [mark] } }),
    await given({ picture: { ...picture, crop: { x: 5, y: 0, w: 20, h: 20 } } }),
    await given({ picture: { ...picture, keepOriginal: true } }),
    await given({ file: other, sizeBytes: 4 }),
  ]).toEqual([true, false, false, false, false]);
  const changed = await back();
  drafts.setPrompt(changed, `${draftOf(changed)?.prompt}\nand the header`);
  expect(takeWordsOut(changed, [message])).toBe(false);
  expect(draftOf(changed)?.images).toHaveLength(1);
  const elsewhere = await back();
  drafts.aimComposer(elsewhere, { ...about, number: 12 });
  expect(takeWordsOut(elsewhere, [message])).toBe(false);
});

// witness: apps/web/src/composerWordsBack.ts | return drafts.getComposerDraft(target)?.prompt ?? ""; → return "";
it("RP-WORDS-ONEOFTWO: Of two returned messages in one box, the one another device took leaves and the other stays, said and marked as this box's; breaks: the box empties on the screen while its draft still holds the other message", () =>
  inBrowser(async () => {
    openAccountLifetime("words-back");
    const target = conversation();
    const messages = ["first", "second"].map((messageId) => ({
      messageId,
      text: messageId,
      withdrawn: false,
      attachments: [],
    }));
    putWordsBack({ target, environmentId, messages });
    expect(takeBlockOut(target, messages[0]!)).toBe("second");
    expect(draftOf(target)?.prompt).toBe("second");
    expect(draftOf(target)?.wordsBack).toEqual(["second"]);
    expect(takeBlockOut(target, messages[1]!)).toBe("");
    expect(draftOf(target)?.prompt ?? "").toBe("");
  }));
