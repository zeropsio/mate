import { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EngineWordsBack } from "@t3tools/client-runtime/data/projections/mate";
import { expect, it } from "vite-plus/test";

import { saveComposerDrafts, useComposerDraftStore } from "./composerDraftStore";
import {
  landWordsBack,
  messageMarks,
  putWordsBack,
  sentIn,
  useWordsBackReadStore,
} from "./composerWordsBack";
import {
  keepWordsUntilStored,
  letWordsGo,
  resumeWordsInBox,
  settleWordsInBox,
  followWordsInBox,
  type WordsTaken,
} from "./composerWordsKept";
import { savedSendOf } from "./components/chat/conversationSend.logic";
import { INLINE_PICTURE_PLACEHOLDER } from "./lib/composerPictures";
import { closeAccountLifetime, openAccountLifetime } from "./zerops/accountLifetime";

const environmentId = EnvironmentId.make("mate");

/** A browser of one conversation whose storage can refuse the drafts, and a page that reloads. */
const inBrowser = async (
  run: (page: {
    readonly target: ReturnType<typeof scopeThreadRef>;
    readonly taken: ReadonlyArray<string>;
    readonly answers: Array<Promise<WordsTaken>>;
    readonly refuse: (drafts: boolean) => void;
    readonly reload: () => Promise<void>;
    readonly put: (back: EngineWordsBack, sendAgain?: boolean) => void;
    readonly resume: (...back: ReadonlyArray<EngineWordsBack>) => void;
  }) => Promise<void>,
) => {
  const window = Object.getOwnPropertyDescriptor(globalThis, "window");
  const values = new Map<string, string>();
  let refused = false;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), {
      CustomEvent,
      localStorage: {
        get length() {
          return values.size;
        },
        key: (index: number) => [...values.keys()][index] ?? null,
        getItem: (name: string) => values.get(name) ?? null,
        removeItem: (name: string) => void values.delete(name),
        setItem: (name: string, value: string) => {
          if (refused && name.includes("composer-drafts")) throw new Error("full");
          values.set(name, value);
        },
      },
    }),
  });
  const target = scopeThreadRef(environmentId, ThreadId.make("words-kept"));
  const taken: string[] = [];
  const answers: Array<Promise<WordsTaken>> = [];
  const take = (back: EngineWordsBack) => {
    taken.push(back.messageId);
    return answers.shift();
  };
  try {
    openAccountLifetime("words-kept");
    await run({
      target,
      taken,
      answers,
      refuse: (drafts) => void (refused = drafts),
      reload: async () => {
        await closeAccountLifetime();
        openAccountLifetime("words-kept");
      },
      put: (back, sendAgain = false) => {
        const prompt = putWordsBack({ target, environmentId, messages: [back] });
        keepWordsUntilStored([
          {
            target,
            conversationKey: "mate:kept",
            back,
            take: () => take(back),
            ...(sendAgain ? { sendAgain: { threadRef: target, prompt } } : {}),
          },
        ]);
      },
      resume: (...back) =>
        resumeWordsInBox({
          target,
          environmentId,
          conversationKey: "mate:kept",
          back,
          take,
        }),
    });
  } finally {
    await closeAccountLifetime();
    if (window) Object.defineProperty(globalThis, "window", window);
    else Reflect.deleteProperty(globalThis, "window");
  }
};

const message = (text: string, ...pictures: ReadonlyArray<string>): EngineWordsBack => ({
  messageId: "m1",
  text,
  withdrawn: false,
  attachments: pictures.map((id) => ({
    type: "image",
    id,
    name: `${id}.png`,
    mimeType: "image/png",
    sizeBytes: 3,
  })) as unknown as EngineWordsBack["attachments"],
});

// witness: apps/web/src/composerWordsKept.ts |   if (wordsBackReading(useWordsBackReadStore.getState().reads, target)) return false; →
it("RP-WORDS-STORED: Words that came back are said taken only once the browser keeps them and their picture; a page closed while the picture is read reads it again into its place; breaks: a reload mid-read leaves a picture's name without the picture, and the Mate was told it is held here", () =>
  inBrowser(async ({ target, taken, refuse, reload, put, resume }) => {
    const back = message("Look\n[Picture 1]", "t-a");
    const draft = () => useComposerDraftStore.getState().getComposerDraft(target);
    put(back);
    settleWordsInBox();
    saveComposerDrafts();
    expect(taken).toEqual([]);
    await reload();
    expect(draft()?.prompt).toBe("Look\n[Picture 1]");
    expect(useWordsBackReadStore.getState().reads).toEqual([]);
    resume(back);
    resume(back);
    const [read, ...others] = useWordsBackReadStore.getState().reads;
    if (read === undefined) throw new Error("the picture is not read again");
    expect(others).toEqual([]);
    await landWordsBack(read, new File(["png"], "t-a.png", { type: "image/png" }), null);
    expect(draft()?.prompt).toBe(`Look\n${INLINE_PICTURE_PLACEHOLDER}`);
    // Only this page has the picture.
    settleWordsInBox();
    expect(taken).toEqual([]);
    const image = draft()?.images[0];
    if (image === undefined) throw new Error("the picture did not land");
    const keep = async () => {
      useComposerDraftStore.getState().syncPersistedAttachments(target, [
        {
          id: image.id,
          name: image.name,
          mimeType: image.mimeType,
          sizeBytes: image.sizeBytes,
          dataUrl: "data:image/png;base64,cG5n",
        },
      ]);
      await Promise.resolve();
      settleWordsInBox();
    };
    refuse(true);
    await keep();
    expect(taken).toEqual([]);
    refuse(false);
    await keep();
    settleWordsInBox();
    expect(taken).toEqual(["m1"]);
  }));

// witness: apps/web/src/composerWordsKept.ts |   if (!saved) return; →
it("RP-WORDS-UNSTORED: Words a full storage would not keep are not said taken, and come back after a reload; ones a Try again says are never said taken; breaks: the browser's storage is full, the page reloads, and the message is nowhere", () =>
  inBrowser(async ({ target, taken, refuse, reload, put, resume }) => {
    const back = message("Fix the footer");
    refuse(true);
    put(back);
    settleWordsInBox();
    expect(taken).toEqual([]);
    await reload();
    expect(useComposerDraftStore.getState().getComposerDraft(target)?.prompt ?? "").toBe("");
    resume(back);
    expect(sentIn("mate:kept").delete("m1")).toBe(true);
    refuse(false);
    put(back);
    letWordsGo("mate:kept", [back]);
    settleWordsInBox();
    expect(taken).toEqual([]);
  }));

// witness: apps/web/src/composerWordsKept.ts |   if (/^\[(Picture|File) \d+\]$/m.test(draft.prompt)) return false; →
it("RP-WORDS-UNREAD: Words whose picture could not be read are not said taken while its name still stands for it, and are once the person takes the name out; breaks: the Mate lets go of a picture this browser never got", () =>
  inBrowser(async ({ target, taken, put }) => {
    put(message("Look\n[Picture 1]", "t-a"));
    const [read] = useWordsBackReadStore.getState().reads;
    if (read === undefined) throw new Error("the picture is not read");
    await landWordsBack(read, null, null);
    settleWordsInBox();
    expect(taken).toEqual([]);
    useComposerDraftStore.getState().setPrompt(target, "Look");
    settleWordsInBox();
    expect(taken).toEqual(["m1"]);
  }));

// witness: apps/web/src/composerWordsKept.ts |   const inBox = inBoxIn(conversationKey); → const inBox = { delete: (id: string) => inBoxIn(conversationKey).delete(id) };
it("RP-WORDS-TWOTABS: Words one tab is still putting into its draft are left to it by a tab that had the conversation open before; breaks: both tabs read the picture, and it stands in the draft twice", () =>
  inBrowser(async ({ taken, resume }) => {
    const back = message("Look\n[Picture 1]", "t-a");
    resume();
    const otherTab = messageMarks("mate:words-in-box:v1");
    otherTab("mate:kept").add("m1");
    resume(back);
    expect(useWordsBackReadStore.getState().reads).toEqual([]);
    expect(sentIn("mate:kept").delete("m1")).toBe(false);
    expect(taken).toEqual([]);
  }));

const boxOf = (target: ReturnType<typeof scopeThreadRef>) =>
  useComposerDraftStore.getState().getComposerDraft(target)?.prompt ?? "";
const answered = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// witness: apps/web/src/composerWordsKept.ts | } else if (said === "refused") giveUp(one); → } else if (said === "refused") return;
it("E4.2: A composer has the words that came back only as the Mate gives them to it: ones the person took out again are not asked for though the box says the same, ones sent on at once are, and ones another device took first leave the box as they came and stay where the person wrote on; breaks: the Mate lets go of words no draft has, or the same words go from two devices", () =>
  inBrowser(async ({ target, taken, answers, put }) => {
    const drafts = useComposerDraftStore.getState();
    const back = (messageId: string, text: string) => ({ ...message(text), messageId });
    // Emptied, then typed again by hand: the words alone prove nothing.
    put(back("m1", "Fix the footer"));
    drafts.setPrompt(target, "");
    drafts.setPrompt(target, "Fix the footer");
    settleWordsInBox();
    expect(taken).toEqual([]);
    // Sent before storage was asked: the saved send has them.
    drafts.setPrompt(target, "");
    put(back("m2", "Also the header"));
    drafts.clearComposerContent(
      target,
      savedSendOf(
        {
          promptTyped: "Also the header",
          images: [],
          files: [],
          terminalContexts: [],
          reviewComments: [],
        },
        MessageId.make("s1"),
        [],
      ),
    );
    settleWordsInBox();
    expect(taken).toEqual(["m2"]);
    // Another device was first.
    const lose = async (write: (held: string) => string) => {
      drafts.setPrompt(target, "My own words");
      put(back("m3", "Check the menu"));
      drafts.setPrompt(target, write(boxOf(target)));
      answers.push(Promise.resolve("refused"));
      settleWordsInBox();
      await answered();
      return boxOf(target);
    };
    expect(await lose((held) => held)).toBe("My own words");
    expect(await lose((held) => `${held} on phones`)).toBe(
      "My own words\n\nCheck the menu on phones",
    );
  }));

// witness: apps/web/src/composerWordsKept.ts |     unanswered = [...unanswered, one]; →     giveUp(one);
it("E4.2-UNANSWERED: Words whose take got no answer stay in the box and are asked for again as the conversation is read, or are this box's once the Mate says they were taken; breaks: the connection drops as they are taken and the box empties with nobody holding them", () =>
  inBrowser(async ({ target, taken, answers, put }) => {
    const back = { ...message("Fix the footer"), messageId: "m1" };
    put(back);
    answers.push(Promise.resolve("unanswered"));
    settleWordsInBox();
    await answered();
    expect(boxOf(target)).toBe("Fix the footer");
    followWordsInBox("mate:kept", [back]);
    answers.push(Promise.resolve("unanswered"));
    settleWordsInBox();
    await answered();
    expect(taken).toEqual(["m1", "m1"]);
    followWordsInBox("mate:kept", [{ ...back, taken: true }]);
    settleWordsInBox();
    expect(taken).toEqual(["m1", "m1"]);
    expect(boxOf(target)).toBe("Fix the footer");
  }));

// witness: apps/web/src/composerWordsKept.ts |   if (unheard.has(one)) return; →
it("E4.2-UNHEARD: Words whose first take got no answer stay in the box when the next one is refused, or when the Mate says they are taken before it goes; breaks: the Mate wrote them down as this box's, the answer was lost, and the box empties over nobody else having them", async () => {
  for (const next of ["refused", "taken"] as const)
    await inBrowser(async ({ target, answers, put }) => {
      const back = { ...message("Fix the footer"), messageId: "m1" };
      put(back);
      answers.push(Promise.resolve("unanswered"));
      settleWordsInBox();
      await answered();
      followWordsInBox("mate:kept", [back]);
      if (next === "taken") followWordsInBox("mate:kept", [{ ...back, taken: true }]);
      else {
        answers.push(Promise.resolve("refused"));
        settleWordsInBox();
        await answered();
      }
      expect(boxOf(target)).toBe("Fix the footer");
    });
});

// witness: apps/web/src/composerWordsKept.ts |     if (!unheard.has(one)) sendTaken(one); →     sendTaken(one);
it("E4.5: Send again on words their Mate still offers sends them once the Mate gave them to this box, and only then: words another device has are not sent, a take with no answer leaves them in the box for the person to send, and words sent or changed by hand before the answer go once; breaks: the offer stays after its words were sent and they go twice", async () => {
  const back = { ...message("Fix the footer"), messageId: "m1" };
  const again = (
    run: (page: {
      readonly box: () => string;
      readonly asked: () => string | null;
      readonly say: (answer: WordsTaken, meanwhile?: () => void) => Promise<void>;
      readonly type: (words: string) => void;
    }) => Promise<void>,
  ) =>
    inBrowser(async ({ target, answers, put }) => {
      const drafts = useComposerDraftStore.getState();
      put(back, true);
      const asked = () => drafts.takeSendRequest(target)?.prompt ?? null;
      // Nothing goes before the Mate answered.
      expect(asked()).toBeNull();
      await run({
        box: () => boxOf(target),
        asked,
        say: async (answer, meanwhile) => {
          answers.push(Promise.resolve(answer));
          settleWordsInBox();
          meanwhile?.();
          await answered();
        },
        type: (words) => drafts.setPrompt(target, words),
      });
    });
  await again(async ({ say, asked }) => {
    await say("taken");
    expect(asked()).toBe("Fix the footer");
    settleWordsInBox();
    expect(asked()).toBeNull();
  });
  await again(async ({ say, asked, box }) => {
    await say("refused");
    expect(asked()).toBeNull();
    expect(box()).toBe("");
  });
  await again(async ({ say, asked, box }) => {
    await say("unanswered");
    expect(asked()).toBeNull();
    followWordsInBox("mate:kept", [back]);
    await say("taken");
    expect(asked()).toBeNull();
    expect(box()).toBe("Fix the footer");
  });
  for (const mine of ["", "Fix the footer on phones"])
    await again(async ({ say, asked, type, box }) => {
      await say("taken", () => type(mine));
      expect(asked()).toBeNull();
      expect(box()).toBe(mine);
    });
});
