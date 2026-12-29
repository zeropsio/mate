import { EnvironmentId, ThreadId } from "@t3tools/contracts";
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
} from "./composerWordsKept";
import { INLINE_PICTURE_PLACEHOLDER } from "./lib/composerPictures";
import { closeAccountLifetime, openAccountLifetime } from "./zerops/accountLifetime";

const environmentId = EnvironmentId.make("mate");

/** A browser of one conversation whose storage can refuse the drafts, and a page that reloads. */
const inBrowser = async (
  run: (page: {
    readonly target: ReturnType<typeof scopeThreadRef>;
    readonly taken: ReadonlyArray<string>;
    readonly refuse: (drafts: boolean) => void;
    readonly reload: () => Promise<void>;
    readonly put: (back: EngineWordsBack) => void;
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
  const take = (back: EngineWordsBack) => void taken.push(back.messageId);
  try {
    openAccountLifetime("words-kept");
    await run({
      target,
      taken,
      refuse: (drafts) => void (refused = drafts),
      reload: async () => {
        await closeAccountLifetime();
        openAccountLifetime("words-kept");
      },
      put: (back) => {
        putWordsBack({ target, environmentId, messages: [back] });
        keepWordsUntilStored([
          {
            target,
            conversationKey: "mate:kept",
            messageId: back.messageId,
            take: () => take(back),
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
