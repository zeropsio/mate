import { EnvironmentId, MessageId, ThreadId, type ScopedThreadRef } from "@t3tools/contracts";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { expect, it } from "vite-plus/test";
import { settleRecoveredSends } from "../components/chat/savedSendRecovery";
import {
  COMPOSER_DRAFT_STORAGE_KEY,
  persistableImageAttachments,
  saveComposerDrafts,
  useComposerDraftStore,
  type ChangeSendBack,
  type ComposerImageAttachment,
} from "../composerDraftStore";
import {
  releaseAttachmentUploads,
  startAttachmentUpload,
  useAttachmentUploadStore,
} from "../lib/attachmentUploadQueue";
import {
  INLINE_FILE_PLACEHOLDER,
  INLINE_PICTURE_PLACEHOLDER,
  stripInlinePicturePlaceholders,
} from "../lib/composerPictures";
import { useQueuedMessageStore } from "../queuedMessageStore";
import { accountStorageKeyOf, closeAccountLifetime, openAccountLifetime } from "./accountLifetime";
import { dropNewTask, newTaskDraftId, writeNewTaskTitle } from "./newTaskDraft";

const owner = "composer-draft-storage";
const version = useComposerDraftStore.persist.getOptions().version ?? 0;
const thread = (id: string) => scopeThreadRef(EnvironmentId.make("mate"), ThreadId.make(id));
const draftKey = (ref: ScopedThreadRef) =>
  accountStorageKeyOf(
    owner,
    `${COMPOSER_DRAFT_STORAGE_KEY}:draftsByThreadKey:${scopedThreadKey(ref)}`,
  );

async function withStoredDrafts(
  storedVersion: number,
  drafts: ReadonlyArray<readonly [ScopedThreadRef, string]>,
  check: (
    stored: (ref: ScopedThreadRef) => string | null,
    otherTab: (ref: ScopedThreadRef, raw: string | null) => void,
  ) => Promise<void>,
  beside: ReadonlyArray<readonly [string, string]> = [],
) {
  const values = new Map<string, string>([
    [accountStorageKeyOf(owner, COMPOSER_DRAFT_STORAGE_KEY), String(storedVersion)],
    ...drafts.map(([ref, raw]) => [draftKey(ref), raw] as const),
    ...beside.map(([key, raw]) => [accountStorageKeyOf(owner, key), raw] as const),
  ]);
  const localStorage = {
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem(key: string, value: string) {
      values.set(key, value);
    },
    removeItem(key: string) {
      values.delete(key);
    },
  };
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const page = Object.assign(new EventTarget(), { localStorage, CustomEvent });
  Object.defineProperty(globalThis, "window", { configurable: true, value: page });
  try {
    openAccountLifetime(owner);
    await check(
      (ref) => localStorage.getItem(draftKey(ref)),
      (ref, raw) => {
        if (raw === null) localStorage.removeItem(draftKey(ref));
        else localStorage.setItem(draftKey(ref), raw);
        page.dispatchEvent(Object.assign(new Event("storage"), { key: draftKey(ref) }));
      },
    );
  } finally {
    await closeAccountLifetime();
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
}

const cartTask = {
  mode: "manual",
  title: "Fix the cart",
  choice: { forMate: "p-wren", urgent: true },
  card: "card-1",
} as const;

// witness: apps/web/src/composerDraftStore.ts |     ...(persistedDraft.task === undefined ? {} : { task: persistedDraft.task }), →
it("CDS-TASKKEPT: A conversation's task, its mode, title, taker and card, stays with its draft through a reload and moves with its words, another conversation keeping its own; breaks: a half-written task loses its title on a reload or comes back as an ordinary message, or stands in the next conversation opened", async () => {
  const first = thread("task-first");
  const second = thread("task-second");
  const third = thread("task-third");
  const raw = JSON.stringify({ prompt: "", attachments: [], task: cartTask });
  await withStoredDrafts(version, [[first, raw]], async (stored) => {
    const drafts = () => useComposerDraftStore.getState();
    expect(drafts().getComposerDraft(first)?.task).toEqual(cartTask);
    expect(drafts().getComposerDraft(second)?.task).toBeUndefined();

    drafts().setPrompt(first, "Every line has a total.");
    drafts().setComposerTask(second, { ...cartTask, mode: "auto", title: "", card: "card-2" });
    drafts().moveComposerPromptAndImages(first, third);
    expect(drafts().getComposerDraft(first)).toBeNull();
    expect(drafts().getComposerDraft(third)?.task).toEqual({
      ...cartTask,
      choice: { forMate: null, urgent: true },
    });
    drafts().setComposerTask(second, null);
    await closeAccountLifetime();
    expect(stored(second)).toBeNull();
    expect(JSON.parse(stored(third) ?? "")).toMatchObject({
      prompt: "Every line has a total.",
      task: { title: "Fix the cart", card: "card-1" },
    });
  });
});

// witness: apps/web/src/composerDraftStore.ts | const task = Equal.equals(mine.task, base?.task) ? incoming.task : mine.task; → const task = incoming.task;
it("CDS-TASKTWOTABS: A task written here stands while another tab types into the same draft, and one written there comes here; breaks: a letter typed in a second tab takes the title away", async () => {
  const chat = thread("task-tabs");
  const raw = (prompt: string, task?: object) =>
    JSON.stringify({ prompt, attachments: [], ...(task === undefined ? {} : { task }) });
  await withStoredDrafts(version, [[chat, raw("a")]], async (_stored, otherTab) => {
    const draft = () => useComposerDraftStore.getState().getComposerDraft(chat);
    otherTab(chat, raw("ab", cartTask));
    expect(draft()).toMatchObject({ prompt: "ab", task: cartTask });
    const mine = { ...cartTask, title: "Fix the bill" };
    useComposerDraftStore.getState().setComposerTask(chat, mine);
    otherTab(chat, raw("abc", cartTask));
    expect(draft()).toMatchObject({ prompt: "abc", task: mine });
  });
});

// witness: apps/web/src/zerops/newTaskDraft.ts | (held ?? { ...NO_TASK, card: randomUUID() }) → { ...NO_TASK, card: randomUUID() }
it("CDS-NEWTASKSTAYS: A New task half written is stored under its Board, under one card until it is dropped; breaks: a notification pressed over the open dialog throws away the title, the brief and the pictures", async () => {
  const board = newTaskDraftId("a-shop");
  const drafts = () => useComposerDraftStore.getState();
  await withStoredDrafts(version, [], async () => {
    writeNewTaskTitle(board, "Fix the ");
    const card = drafts().getComposerDraft(board)?.task?.card ?? "";
    expect(card).not.toBe("");
    writeNewTaskTitle(board, "Fix the cart");
    drafts().setPrompt(board, "Every line has a total.");
    saveComposerDrafts();
    const key = accountStorageKeyOf(
      owner,
      `${COMPOSER_DRAFT_STORAGE_KEY}:draftsByThreadKey:${board}`,
    );
    expect(JSON.parse(window.localStorage.getItem(key) ?? "null")).toMatchObject({
      prompt: "Every line has a total.",
      task: { title: "Fix the cart", card },
    });
    dropNewTask(board);
    expect(drafts().getComposerDraft(board)).toBeNull();
    saveComposerDrafts();
    expect(window.localStorage.getItem(key)).toBeNull();
  });
});

// witness: apps/web/src/zerops/newTaskDraft.ts | crewId === undefined ? "" : `:${crewId}` → ""
it("CDS-NEWTASKCREW: A New task half written for a crew is a draft apart from the Board's own; breaks: a task meant for the whole Board opens in the crew's dialog and goes to the crew", async () => {
  await withStoredDrafts(version, [], async () => {
    writeNewTaskTitle(newTaskDraftId("a-shop"), "Fix the cart");
    const crew = newTaskDraftId("a-shop", "c-docs");
    expect(useComposerDraftStore.getState().getComposerDraft(crew)).toBeNull();
  });
});

// witness: apps/web/src/zerops/draftStorage.ts | if (value === undefined) continue; → if (value === undefined) break;
it("CDS1: A corrupt composer draft leaves its readable neighbours available and keeps its bytes when one is edited", async () => {
  const first = thread("first");
  const corrupt = thread("corrupt");
  const last = thread("last");
  const corruptText = '{"prompt":';
  const lastText = '{"prompt":"Last draft","attachments":[]}';

  await withStoredDrafts(
    version,
    [
      [first, '{"prompt":"First draft","attachments":[]}'],
      [corrupt, corruptText],
      [last, lastText],
    ],
    async (stored) => {
      const state = useComposerDraftStore.getState();
      expect(Object.keys(state.draftsByThreadKey)).toHaveLength(2);
      expect(state.getComposerDraft(first)?.prompt).toBe("First draft");
      expect(state.getComposerDraft(last)?.prompt).toBe("Last draft");

      state.setPrompt(first, "First draft edited");
      await closeAccountLifetime();

      expect(stored(first)).toBe('{"prompt":"First draft edited","attachments":[]}');
      expect(stored(corrupt)).toBe(corruptText);
      expect(stored(last)).toBe(lastText);
    },
  );
});

// witness: apps/web/src/composerDraftStore.ts | partializeComposerDraftStoreState(hydratedState), → {},
it("CDS2: Composer drafts changed or omitted by normalization keep their stored bytes after a version mismatch or an edit in another conversation", async () => {
  const foreign = thread("foreign");
  const omitted = thread("omitted");
  const other = thread("other");
  const foreignText = '{ "prompt": "Visible draft", "futureField": {"revision": 3} }';
  const omittedText = '{ "futurePrompt": "Draft understood by a different build" }';
  const drafts = [
    [foreign, foreignText],
    [omitted, omittedText],
  ] as const;

  await withStoredDrafts(version + 1, drafts, async (stored) => {
    expect(useComposerDraftStore.getState().getComposerDraft(foreign)?.prompt).toBe(
      "Visible draft",
    );
    expect(useComposerDraftStore.getState().getComposerDraft(omitted)).toBeNull();
    await closeAccountLifetime();

    expect(stored(foreign)).toBe(foreignText);
    expect(stored(omitted)).toBe(omittedText);
  });

  await withStoredDrafts(version, drafts, async (stored) => {
    useComposerDraftStore.getState().setPrompt(other, "Another conversation");
    await closeAccountLifetime();

    expect(stored(other)).toBe('{"prompt":"Another conversation","attachments":[]}');
    expect(stored(foreign)).toBe(foreignText);
    expect(stored(omitted)).toBe(omittedText);
  });
});

// witness: apps/web/src/composerDraftStore.ts | "t3code:composer-drafts:v2"; → "t3code:composer-drafts:v1";
it("CDS15: A composer draft stored under the current key hydrates while an older build's drafts beside it stay unread and keep their bytes after a composer write", async () => {
  const kept = thread("kept");
  const olderCopy = JSON.stringify({
    state: {
      draftsByThreadKey: {
        [scopedThreadKey(kept)]: { prompt: "Older build's draft", attachments: [] },
      },
      draftThreadsByThreadKey: {},
      logicalProjectDraftThreadKeyByLogicalProjectKey: {},
    },
    version: 7,
  });
  const older = [
    ["t3code:composer-drafts:v1", olderCopy],
    ["t3code:composer-drafts:v1:latest", "tab-1"],
    ["t3code:composer-drafts:v1:tab:tab-1", olderCopy],
  ] as const;

  await withStoredDrafts(
    version,
    [[kept, '{"prompt":"Current draft","attachments":[]}']],
    async (stored) => {
      expect(useComposerDraftStore.getState().getComposerDraft(kept)?.prompt).toBe("Current draft");

      useComposerDraftStore.getState().setPrompt(kept, "Current draft edited");
      await closeAccountLifetime();

      expect(stored(kept)).toBe('{"prompt":"Current draft edited","attachments":[]}');
      for (const [key, raw] of older) {
        expect(window.localStorage.getItem(accountStorageKeyOf(owner, key))).toBe(raw);
      }
    },
    older,
  );
});

// witness: apps/web/src/composerDraftStore.ts | window.addEventListener("storage", followDraftOfOtherTab); → void followDraftOfOtherTab;
it("CDS-OTHERTAB: A draft sent or rewritten in another tab is not stored again, or shown, as this tab last had it", async () => {
  const sent = thread("sent");
  const rewritten = thread("rewritten");
  await withStoredDrafts(
    version,
    [
      [sent, '{"prompt":"Fix the worker","attachments":[]}'],
      [rewritten, '{"prompt":"First words","attachments":[]}'],
    ],
    async (stored, otherTab) => {
      const state = useComposerDraftStore.getState();
      otherTab(sent, null);
      expect(state.getComposerDraft(sent)).toBeNull();
      otherTab(rewritten, '{"prompt":"Second words","attachments":[]}');
      expect(state.getComposerDraft(rewritten)?.prompt).toBe("Second words");

      state.setRuntimeMode(sent, "full-access");
      state.setRuntimeMode(rewritten, "full-access");
      await closeAccountLifetime();

      expect(JSON.parse(stored(sent) ?? "null")).toMatchObject({ prompt: "" });
      expect(JSON.parse(stored(rewritten) ?? "null")).toMatchObject({ prompt: "Second words" });
    },
  );
});

// witness: apps/web/src/composerDraftStore.ts | files.prompt !== (base?.prompt ?? "") → files.prompt !== (base?.prompt ?? "") && !base
it("CDS-UNSAVEDWORDS: Another tab can change untouched fields but cannot erase words typed here before the draft is saved", async () => {
  const before = '{"prompt":"First","attachments":[]}';
  const changed = '{"prompt":"Other","attachments":[],"runtimeMode":"auto"}';
  for (const [name, remote, words, mode, expected] of [
    ["clear", null, "First edit", null, { prompt: "First edit" }],
    [
      "mode there",
      '{"prompt":"First","attachments":[],"runtimeMode":"auto"}',
      "First edit",
      null,
      { prompt: "First edit", runtimeMode: "auto" },
    ],
    ["rewrite", changed, "First edit", null, { prompt: "First edit", runtimeMode: "auto" }],
    ["mode only", changed, "First", "full-access", { prompt: "Other", runtimeMode: "full-access" }],
    ["erase here", changed, "", null, { prompt: "", runtimeMode: "auto" }],
  ] as const) {
    const chat = thread(name);
    await withStoredDrafts(version, [[chat, before]], async (stored, otherTab) => {
      const drafts = useComposerDraftStore.getState();
      drafts.setPrompt(chat, words);
      if (mode) drafts.setRuntimeMode(chat, mode);
      otherTab(chat, remote);
      expect(drafts.getComposerDraft(chat), name).toMatchObject(expected);
      await closeAccountLifetime();
      expect(JSON.parse(stored(chat) ?? "null"), name).toMatchObject(expected);
    });
  }
});

// witness: apps/web/src/composerDraftStore.ts | const edited = files.prompt !== → const edited = pictures.prompt !==
it("CDS-PENDINGFILE: A file still uploading here survives a rewrite in another tab without overwriting its words", async () => {
  for (const [words, prompt] of [
    ["First", `First${INLINE_FILE_PLACEHOLDER}`],
    ["Other", `${INLINE_FILE_PLACEHOLDER}Other`],
  ] as const) {
    const chat = thread(words);
    await withStoredDrafts(version, [], async (stored, otherTab) => {
      const drafts = useComposerDraftStore.getState();
      const file = new File(["a"], "note.txt", { type: "text/plain" });
      drafts.insertFile(
        chat,
        `First${INLINE_FILE_PLACEHOLDER}`,
        {
          type: "file",
          id: "note",
          name: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          file,
          uploaded: null,
        },
        0,
      );
      saveComposerDrafts();
      expect(JSON.parse(stored(chat) ?? "null")).toMatchObject({ fileIds: ["note"], files: [] });
      otherTab(chat, JSON.stringify({ prompt: words, attachments: [], runtimeMode: "auto" }));
      expect(drafts.getComposerDraft(chat)).toMatchObject({ prompt, files: [{ file }] });
      await closeAccountLifetime();
      expect(JSON.parse(stored(chat) ?? "null")).toMatchObject({ prompt, fileIds: ["note"] });
    });
  }
});

// witness: apps/web/src/composerDraftStore.ts | const theirs = withReturnedInPlace(mine, written); → const theirs = written;
it("CDS-OTHERTAB-RETURNED: A picture and a file that came back here and are not stored yet keep their places when another tab adds words; breaks: the other tab's keystroke moves the picture to the front and leaves its name behind", async () => {
  const chat = thread("returned");
  await withStoredDrafts(version, [], async (stored, otherTab) => {
    const drafts = useComposerDraftStore.getState();
    const picture = new File(["a"], "t.png", { type: "image/png" });
    const note = new File(["a"], "t.txt", { type: "text/plain" });
    const of = (file: File) => ({
      id: file.name,
      name: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      file,
    });
    const [P, F] = [INLINE_PICTURE_PLACEHOLDER, INLINE_FILE_PLACEHOLDER];
    drafts.insertImage(
      chat,
      `Look\n${P}`,
      { type: "image", ...of(picture), previewUrl: "blob:t", standsFor: "[Picture 1]" },
      0,
    );
    drafts.insertFile(
      chat,
      `Look\n${P}\n${F}`,
      { type: "file", ...of(note), uploaded: null, standsFor: "[File 1]" },
      0,
    );
    saveComposerDrafts();
    const labels = "Look\n[Picture 1]\n[File 1]";
    expect(JSON.parse(stored(chat) ?? "null")).toMatchObject({ prompt: labels });
    otherTab(chat, JSON.stringify({ prompt: `Now ${labels}`, attachments: [] }));
    expect(drafts.getComposerDraft(chat)).toMatchObject({
      prompt: `Now Look\n${P}\n${F}`,
      images: [{ id: "t.png" }],
      files: [{ id: "t.txt" }],
    });
  });
});

// witness: apps/web/src/composerDraftStore.ts | if (joined !== mine) return → if (joined === undefined) return
it("CDS-OTHERTAB-TAKEN: Words that came back in another tab join what is being typed here, with their picture and once; breaks: the next letter typed here erases the message its Mate gave away", async () => {
  const P = INLINE_PICTURE_PLACEHOLDER;
  const picture = {
    id: "p1",
    name: "p1.png",
    mimeType: "image/png",
    sizeBytes: 1,
    dataUrl: "data:image/png;base64,YQ==",
  };
  const back = { pictureIds: ["p1"], attachments: [picture], wordsBack: ["m1"] };
  const joined = (words: string) => ({ prompt: words, images: [{ id: "p1" }], wordsBack: ["m1"] });
  for (const [name, typed, theirs, expected] of [
    ["typed", "First edit", `First\n\nLook\n${P}`, `First edit\n\nLook\n${P}`],
    ["emptied", "", `First\n\nLook\n${P}`, `Look\n${P}`],
    ["both typed", "First edit", `Other\n\nLook\n${P}`, `First edit\n\nOther\n\nLook\n${P}`],
    ["only there", "First", `First\n\nLook\n${P}`, `First\n\nLook\n${P}`],
  ] as const) {
    const chat = thread(name);
    await withStoredDrafts(
      version,
      [[chat, '{"prompt":"First","attachments":[]}']],
      async (stored, otherTab) => {
        const drafts = useComposerDraftStore.getState();
        drafts.setPrompt(chat, typed);
        for (const mode of ["auto", "full-access"])
          otherTab(chat, JSON.stringify({ prompt: theirs, ...back, runtimeMode: mode }));
        expect(drafts.getComposerDraft(chat), name).toMatchObject(joined(expected));
        await closeAccountLifetime();
        expect(JSON.parse(stored(chat) ?? "null"), name).toMatchObject({
          prompt: expected,
          attachments: [{ id: "p1" }],
          wordsBack: ["m1"],
        });
      },
    );
  }
});

// witness: apps/web/src/composerDraftStore.ts | mergedPlaceIds(source.images, merged.images) → mergedPlaceIds(merged.images, merged.images)
it("CDS-CAPTIONS: Removing the first picture or file in another tab keeps the second under its caption when this tab adds words", async () => {
  for (const [kind, marker] of [
    ["picture", INLINE_PICTURE_PLACEHOLDER],
    ["file", INLINE_FILE_PLACEHOLDER],
  ] as const) {
    const chat = thread(kind);
    const draft = (prompt: string, ids: string[]) => {
      const items = ids.map((id) =>
        kind === "picture"
          ? {
              id,
              name: `${id}.png`,
              mimeType: "image/png",
              sizeBytes: 1,
              dataUrl: "data:image/png;base64,YQ==",
            }
          : {
              id,
              name: `${id}.txt`,
              mimeType: "text/plain",
              sizeBytes: 1,
              environmentId: chat.environmentId,
              attachmentId: id,
              uploadedAt: 1,
            },
      );
      return JSON.stringify({
        prompt,
        attachments: kind === "picture" ? items : [],
        files: kind === "file" ? items : [],
        [`${kind}Ids`]: ids,
      });
    };
    const before = `Remove this\n${marker}\nKeep this\n${marker}`;
    const after = `Remove this\n\nKeep this\n${marker}`;
    const initial = draft(before, ["a", "b"]);
    await withStoredDrafts(version, [[chat, initial]], async (stored, otherTab) => {
      const drafts = useComposerDraftStore.getState();
      drafts.setPrompt(chat, `${before}\nPlease.`);
      otherTab(chat, draft(after, ["b"]));
      const prompt = `${after}\nPlease.`;
      expect(drafts.getComposerDraft(chat)?.prompt, kind).toBe(prompt);
      await closeAccountLifetime();
      expect(JSON.parse(stored(chat) ?? "null"), kind).toMatchObject({
        prompt,
        [`${kind}Ids`]: ["b"],
      });
    });
  }
});

// witness: apps/web/src/lib/attachmentUploadQueue.ts | if (from !== undefined && from !== item.file) releaseUpload(item.key); →
it("CDS-OTHERTAB-PICTURE: A picture edited in another tab uploads again here as it stands now, while one the other tab left alone keeps its upload and its original; breaks: Send here gives the agent the picture without what was drawn on it", async () => {
  const chat = thread("pictures");
  const here = chat.environmentId;
  const picture = {
    ...{ sourceWidth: 20, sourceHeight: 10, crop: { x: 0, y: 0, w: 20, h: 10 }, marks: [] },
    ...{ width: 20, height: 10, asPasted: true },
  };
  const kept = (id: string, bytes: string) => ({
    ...{ id, name: `${id}.png`, mimeType: "image/png", sizeBytes: 4, picture },
    dataUrl: `data:image/png;base64,${btoa(bytes)}`,
  });
  const draft = (prompt: string, bytes: string) =>
    JSON.stringify({
      prompt: `${INLINE_PICTURE_PLACEHOLDER.repeat(2)}${prompt}`,
      attachments: [kept("drawn", bytes), kept("alone", "same")],
      pictureIds: ["drawn", "alone"],
    });
  await withStoredDrafts(version, [[chat, draft("", "old!")]], async (_stored, otherTab) => {
    const state = useComposerDraftStore.getState();
    const images = () => state.getComposerDraft(chat)?.images ?? [];
    const upload = () => {
      for (const image of images()) startAttachmentUpload({ environmentId: here, image });
    };
    const alone = images()[1]!;
    const source = new File(["pasted"], "alone.png", { type: "image/png" });
    state.updateImage(chat, {
      ...alone,
      picture: { ...alone.picture!, source, keepOriginal: true },
    });
    upload();
    const up = (attachmentId: string) =>
      ({ status: "ready", environmentId: here, attachmentId }) as const;
    const uploads = { drawn: up("a-1"), alone: up("a-2"), "alone~original": up("a-3") };
    useAttachmentUploadStore.setState({ uploadsByImageId: uploads });

    otherTab(chat, draft("Look here", "new!"));
    upload();

    const now = useAttachmentUploadStore.getState().uploadsByImageId;
    expect(await images()[0]?.file.text()).toBe("new!");
    expect(now["drawn"]?.status).toBe("uploading");
    expect(now["alone"]).toBe(uploads.alone);
    expect(now["alone~original"]).toBe(uploads["alone~original"]);
    expect(images()[1]?.picture?.keepOriginal).toBe(true);
    releaseAttachmentUploads(images());
  });
});

// witness: apps/web/src/composerDraftStore.ts | withSends(merged, pendingSends) → withSends(merged, pendingSends.filter(({ phase }) => phase !== "elsewhere"))
it("CDS-SENDINGTAB: A message another tab is sending stays stored while this tab saves its own drafts", async () => {
  const sent = thread("sent");
  await withStoredDrafts(
    version,
    [[sent, '{"prompt":"Fix the worker","attachments":[]}']],
    async (stored, otherTab) => {
      const onItsWay =
        '{"prompt":"","attachments":[],"pendingSends":[{"messageId":"m1","precedingMessageId":null,"prompt":"Fix the worker","attachments":[]}]}';
      otherTab(sent, onItsWay);
      useComposerDraftStore.getState().setPrompt(thread("beside"), "Another conversation");
      await closeAccountLifetime();

      expect(stored(sent)).toBe(onItsWay);
    },
  );
});

// witness: apps/web/src/composerDraftStore.ts | const pendingSends = [...saved, ...unsaved]; → const pendingSends = [...unsaved];
it("CDS-TWOTABS-TABLE: What each of two tabs on one chat shows and leaves stored of a message on its way, by what the other tab did; breaks: typing in the second tab erases the message the first one is sending, so a reload before the Mate answers loses its words", async () => {
  const send = (messageId: string, words: string) => ({
    messageId,
    precedingMessageId: null,
    prompt: words,
    attachments: [],
  });
  const raw = (words: string, sends: ReadonlyArray<unknown> = []) =>
    JSON.stringify({
      prompt: words,
      attachments: [],
      ...(sends.length > 0 ? { pendingSends: sends } : {}),
    });
  const theirs = send("theirs", "Fix the worker");
  const drafts = () => useComposerDraftStore.getState();
  const sendHere = (chat: ScopedThreadRef) => {
    drafts().setPrompt(chat, "Ship it");
    const content = drafts().getComposerDraft(chat);
    if (content === null) throw new Error("The composer holds nothing");
    drafts().clearComposerContent(chat, { messageId: MessageId.make("mine"), content }, content);
  };
  // Storage kept its words and refused the picture.
  const pictureHere = (chat: ScopedThreadRef) => {
    const file = new File(["1"], "large.png", { type: "image/png" });
    const about = { id: "large", name: file.name, mimeType: file.type, sizeBytes: 1 };
    drafts().addImage(chat, { type: "image", ...about, previewUrl: "data:,1", file });
  };
  type Tabs = (chat: ScopedThreadRef, otherTab: (raw: string | null) => void) => void;
  const cases: Readonly<Record<string, Tabs>> = {
    "theirs on its way, typed here": (chat, otherTab) => {
      otherTab(raw("", [theirs]));
      drafts().setPrompt(chat, "Then the tests");
    },
    "a picture not saved here, theirs on its way, typed there": (chat, otherTab) => {
      pictureHere(chat);
      otherTab(raw("Then the tests", [theirs]));
    },
    "a picture not saved here beside mine on its way, written over and typed there": (
      chat,
      otherTab,
    ) => {
      sendHere(chat);
      pictureHere(chat);
      otherTab(raw("Then the tests"));
    },
    "theirs arrived": (_chat, otherTab) => {
      otherTab(raw("", [theirs]));
      otherTab(null);
    },
    "theirs refused, its words back in the composer": (_chat, otherTab) => {
      otherTab(raw("", [theirs]));
      otherTab(raw("Fix the worker"));
    },
    "mine on its way, typed there": (chat, otherTab) => {
      sendHere(chat);
      otherTab(raw("Then the tests", [send("mine", "Ship it")]));
    },
    "mine on its way, written over by a tab that did not know it": (chat, otherTab) => {
      sendHere(chat);
      otherTab(raw("Then the tests"));
    },
    "mine and theirs on their way": (chat, otherTab) => {
      sendHere(chat);
      otherTab(raw("", [send("mine", "Ship it"), theirs]));
      drafts().setPrompt(chat, "Then the tests");
    },
  };
  const row = (words: string, sends: ReadonlyArray<string>) => [words, ...sends].join(" | ");
  const table: Record<string, { here: string; stored: string }> = {};
  for (const [name, play] of Object.entries(cases)) {
    const chat = thread(name);
    await withStoredDrafts(version, [], async (stored, otherTab) => {
      play(chat, (value) => otherTab(chat, value));
      const draft = drafts().getComposerDraft(chat);
      const here = row(
        [
          stripInlinePicturePlaceholders(draft?.prompt ?? ""),
          ...(draft?.images ?? []).map(({ name: picture }) => picture),
        ].join(" + "),
        (draft?.pendingSends ?? []).map(({ messageId, phase }) => `${messageId} ${phase}`),
      );
      await closeAccountLifetime();
      const left = JSON.parse(stored(chat) ?? '{"prompt":""}');
      table[name] = {
        here,
        stored: row(
          stripInlinePicturePlaceholders(left.prompt),
          (left.pendingSends ?? []).map(
            (saved: { messageId: string; prompt: string }) => `${saved.messageId}: ${saved.prompt}`,
          ),
        ),
      };
    });
  }
  expect(table).toEqual({
    "theirs on its way, typed here": {
      here: "Then the tests | theirs elsewhere",
      stored: "Then the tests | theirs: Fix the worker",
    },
    "a picture not saved here, theirs on its way, typed there": {
      here: "Then the tests + large.png | theirs elsewhere",
      stored: "Then the tests | theirs: Fix the worker",
    },
    "a picture not saved here beside mine on its way, written over and typed there": {
      here: "Then the tests + large.png | mine sending",
      stored: "Then the tests | mine: Ship it",
    },
    "theirs arrived": { here: "", stored: "" },
    "theirs refused, its words back in the composer": {
      here: "Fix the worker",
      stored: "Fix the worker",
    },
    "mine on its way, typed there": {
      here: "Then the tests | mine sending",
      stored: "Then the tests | mine: Ship it",
    },
    "mine on its way, written over by a tab that did not know it": {
      here: "Then the tests | mine sending",
      stored: "Then the tests | mine: Ship it",
    },
    "mine and theirs on their way": {
      here: "Then the tests | mine sending | theirs elsewhere",
      stored: "Then the tests | mine: Ship it | theirs: Fix the worker",
    },
  });
});

const about = { kind: "change", appId: "app-1", number: 7 } as const;
const sendsBack: ChangeSendBack = {
  kind: "send-back-draft",
  orgId: "org-1",
  link: { appId: "app-1", number: 7 },
  basis: "1.basis",
};

const aimKey = (ref: ScopedThreadRef) =>
  `${COMPOSER_DRAFT_STORAGE_KEY}:aimsByThreadKey:${scopedThreadKey(ref)}`;
const storedAimOf = (ref: ScopedThreadRef) =>
  JSON.parse(window.localStorage.getItem(accountStorageKeyOf(owner, aimKey(ref))) ?? "null");

// witness: apps/web/src/composerDraftStore.ts | const aimsByThreadKey = { ...normalizedPersisted.aimsByThreadKey }; → const aimsByThreadKey = {};
it("CDS-AIMKEPT: The Draft a message being written is aimed at is there after a reload, and gone from storage once cleared; breaks: the words come back about nothing, and the Mate mends another change", async () => {
  const chat = thread("aim-kept");
  let raw = "";
  await withStoredDrafts(version, [], async () => {
    useComposerDraftStore.getState().setPrompt(chat, "Smaller, please");
    useComposerDraftStore.getState().aimComposer(chat, about, sendsBack);
    saveComposerDrafts();
    raw = JSON.stringify(storedAimOf(chat));
  });
  await withStoredDrafts(
    version,
    [],
    async () => {
      const drafts = useComposerDraftStore.getState();
      expect(drafts.getComposerAim(chat)).toEqual(about);
      expect(drafts.getComposerAimBack(chat)).toEqual(sendsBack);
      expect(drafts.getComposerAim(thread("aim-other"))).toBeUndefined();
      drafts.clearComposerAim(chat);
      saveComposerDrafts();
      expect(storedAimOf(chat)).toBeNull();
    },
    [[aimKey(chat), raw]],
  );
});

// witness: apps/web/src/composerDraftStore.ts |       !isOut(state, about), →       true,
it("CDS-AIMOUT: An aim that left with a message is not stored as the next one's too; breaks: after a reload in the middle of a send the next words go to the change again", async () => {
  const chat = thread("aim-out");
  const content = {
    ...{ prompt: "Smaller", images: [], files: [], persistedAttachments: [] },
    ...{ nonPersistedImageIds: [], terminalContexts: [], reviewComments: [] },
  };
  await withStoredDrafts(version, [], async (stored) => {
    const drafts = useComposerDraftStore.getState();
    drafts.aimComposer(chat, about);
    const aim = drafts.getComposerAim(chat)!;
    drafts.clearComposerContent(chat, {
      messageId: MessageId.make("out"),
      content,
      about: aim,
    });
    drafts.setPrompt(chat, "And then");
    expect(drafts.getComposerAim(chat)).toBe(aim);
    saveComposerDrafts();
    expect(storedAimOf(chat)).toBeNull();
    expect(JSON.parse(stored(chat) ?? "null").pendingSends).toMatchObject([{ about }]);
  });
});

// witness: apps/web/src/composerDraftStore.ts | if (!Equal.equals(mine, known) || Equal.equals(mine, theirs)) return; → if (Equal.equals(mine, theirs)) return;
it("CDS-AIMTWOTABS: A tab follows the aim another one sets or clears, and keeps the one set here since; breaks: cleared there, it comes back with the next word typed here", async () => {
  const chat = thread("aim-tabs");
  const other = { ...about, number: 8 };
  await withStoredDrafts(version, [], async () => {
    const drafts = useComposerDraftStore.getState();
    const otherTab = (aim: object | null) => {
      const key = accountStorageKeyOf(owner, aimKey(chat));
      if (aim === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, JSON.stringify(aim));
      window.dispatchEvent(Object.assign(new Event("storage"), { key }));
    };
    otherTab({ about });
    expect(drafts.getComposerAim(chat)).toEqual(about);
    otherTab(null);
    expect(drafts.getComposerAim(chat)).toBeUndefined();
    drafts.aimComposer(chat, other);
    otherTab({ about });
    expect(drafts.getComposerAim(chat)).toEqual(other);
  });
});

/** Where a message aimed at a Draft stands after its page was reloaded and its Mate answered. */
async function reloadedAimed(state: string, typedSince: string, end: "taken" | "refused") {
  let row: unknown;
  const conversation = thread(`aim-reload-${state}`);
  const kept: Array<string | null> = [];
  await withStoredDrafts(version, [], async (stored) => {
    const drafts = useComposerDraftStore.getState();
    const content = {
      ...{ prompt: "Fix the worker", images: [], files: [], persistedAttachments: [] },
      ...{ nonPersistedImageIds: [], terminalContexts: [], reviewComments: [] },
    };
    const messageId = MessageId.make(`sent-${state}`);
    drafts.clearComposerContent(conversation, { messageId, content, about, sendsBack });
    if (typedSince.length > 0) drafts.setPrompt(conversation, typedSince);
    await closeAccountLifetime();
    kept.push(stored(conversation));
  });
  const [raw] = kept;
  if (raw == null) throw new Error("The message is not saved");
  await withStoredDrafts(version, [[conversation, raw]], async () => {
    const told: ChangeSendBack[] = [];
    const [send] =
      useComposerDraftStore.getState().getComposerDraft(conversation)?.pendingSends ?? [];
    if (send === undefined) throw new Error("The saved message did not come back");
    settleRecoveredSends(conversation, [{ send, end }], (change) => void told.push(change));
    const now = useComposerDraftStore.getState();
    const queue = useQueuedMessageStore.getState().drain(scopedThreadKey(conversation));
    row = {
      told,
      aim: now.getComposerAim(conversation) ?? null,
      aimSendsBack: now.getComposerAimBack(conversation) ?? null,
      waits: queue.map((message) => [message.about, message.sendsBack]),
    };
  });
  return row;
}
const nothing = { told: [], aim: null, aimSendsBack: null, waits: [] };

// witness: apps/web/src/components/chat/savedSendRecovery.ts |     landAim(threadRef, { ...send, savedSend: send.messageId }, sendBack); →
it("CDS-AIMRELOAD: A message aimed at a Draft whose page was reloaded before its answer sends the Draft back once its Mate has it; breaks: Ask to change reaches the Mate and HQ is never told", async () => {
  expect(await reloadedAimed("taken", "", "taken")).toEqual({ ...nothing, told: [sendsBack] });
  expect(await reloadedAimed("edited", "New draft", "taken")).toEqual({
    ...nothing,
    told: [sendsBack],
  });
});

// witness: apps/web/src/composerDraftStore.ts | draftCandidate.pendingSends.map(withoutOldSendBack).filter( → draftCandidate.pendingSends.filter(
it("CDS-OLDBACK: A message saved with a Send back from before offers had a basis keeps its words and asks HQ nothing; breaks: the person's unsent words are gone after the reload", async () => {
  const conversation = thread("old-send-back");
  const { basis: _, ...target } = sendsBack;
  const old = { ...target, expectedHeads: { web: "a".repeat(40) }, expectedText: "text-1" };
  const message = { messageId: "old", prompt: "Fix the worker", attachments: [], about };
  const raw = JSON.stringify({
    ...{ prompt: "", attachments: [] },
    pendingSends: [{ ...message, sendsBack: old }],
  });
  await withStoredDrafts(version, [[conversation, raw]], async () => {
    const draft = useComposerDraftStore.getState().getComposerDraft(conversation);
    expect(draft?.pendingSends).toMatchObject([{ content: { prompt: "Fix the worker" }, about }]);
    expect(draft?.pendingSends?.[0]?.sendsBack).toBeUndefined();
  });
});

// witness: apps/web/src/components/chat/savedSendRecovery.ts | drafts.settleComposerSend(threadRef, savedSend, "sending-back"); → drafts.settleComposerSend(threadRef, savedSend, "accepted");
it("CDS-SENDBACKRELOAD: A second reload resumes the send-back of a taken message until the change owner answers", async () => {
  const conversation = thread("send-back-reload");
  const message = {
    messageId: "sent",
    prompt: "Fix the worker",
    attachments: [],
    about,
    sendsBack,
  };
  let raw = JSON.stringify({ prompt: "Newer words", attachments: [], pendingSends: [message] });
  for (const answered of [false, true]) {
    await withStoredDrafts(version, [[conversation, raw]], async (stored) => {
      const draft = () => useComposerDraftStore.getState().getComposerDraft(conversation);
      const send = draft()?.pendingSends?.[0];
      expect(send?.phase).toBe("recovering");
      const told: ChangeSendBack[] = [];
      const sendBack = (change: ChangeSendBack, done?: () => void) => {
        told.push(change);
        if (answered) done?.();
      };
      settleRecoveredSends(conversation, [{ send: send!, end: "taken" }], sendBack);
      expect(told).toEqual([sendsBack]);
      expect(draft()?.prompt).toBe("Newer words");
      expect(useQueuedMessageStore.getState().drain(scopedThreadKey(conversation))).toEqual([]);
      expect(draft()?.pendingSends?.map(({ phase }) => phase) ?? []).toEqual(
        answered ? [] : ["sending-back"],
      );
      await closeAccountLifetime();
      raw = stored(conversation)!;
      expect(JSON.parse(raw).pendingSends ?? []).toEqual(answered ? [] : [message]);
    });
  }
});

// witness: apps/web/src/components/chat/savedSendRecovery.ts |     aimAgain(threadRef, only.send); →
it("CDS-AIMBACK: A message aimed at a Draft that the Mate did not take after a reload is back in the composer aimed at it still; breaks: the words that come back are about nothing", async () => {
  expect(await reloadedAimed("back", "", "refused")).toEqual({
    ...nothing,
    aim: about,
    aimSendsBack: sendsBack,
  });
});

// witness: apps/web/src/composerDraftStore.ts |               ...(send.sendsBack === undefined ? {} : { sendsBack: send.sendsBack }), →               ...{},
it("CDS-AIMWAITS: Beside newer words, a message aimed at a Draft that the Mate did not take after a reload waits on its own aimed at it still; breaks: sent again it reaches the Mate and HQ is never told", async () => {
  expect(await reloadedAimed("waits", "Newer words", "refused")).toEqual({
    ...nothing,
    waits: [[about, sendsBack]],
  });
});

const shot = (id: string, asPasted: boolean) => ({
  ...{ type: "image" as const, id, name: `${id}.png`, mimeType: "image/png", sizeBytes: 4 },
  previewUrl: "",
  file: new File(["copy"], `${id}.png`, { type: "image/png" }),
  picture: {
    ...{ sourceWidth: 20, sourceHeight: 10, crop: { x: 0, y: 0, w: 10, h: 10 }, marks: [] },
    ...{ width: 10, height: 10, asPasted, keepOriginal: true, preparing: false },
    source: new File(["pasted"], `${id}.png`, { type: "image/png" }),
  },
});

/** An IndexedDB of one store, which a worker lacks: each request answers once its caller listens. */
function fakeIndexedDb(rows: Map<string, unknown>) {
  const answers = (result: unknown, event: string) => {
    const target = Object.assign(new EventTarget(), { result });
    queueMicrotask(() => target.dispatchEvent(new Event(event)));
    return target;
  };
  const store = {
    put: (value: unknown, key: string) => void rows.set(key, value),
    get: (key: string) => ({ result: rows.get(key) }),
    openCursor: () => answers(null, "success"),
  };
  const transaction = () => Object.assign(answers(null, "complete"), { objectStore: () => store });
  return { open: () => answers({ transaction }, "success") };
}

/** The pictures drafts hold after a reload, and what this browser kept of their pasted files. */
async function reloadedPictures(pictures: ReadonlyArray<ReturnType<typeof shot>>) {
  const chat = thread("original");
  const rows = new Map<string, unknown>();
  const before = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    value: fakeIndexedDb(rows),
  });
  try {
    let raw = "";
    await withStoredDrafts(version, [], async (stored) => {
      const drafts = useComposerDraftStore.getState();
      drafts.addImages(chat, [...pictures]);
      const images = drafts.getComposerDraft(chat)!.images;
      drafts.syncPersistedAttachments(
        chat,
        await persistableImageAttachments(
          images,
          [],
          async (held) => `data:image/png;base64,${btoa(await held.text())}`,
        ),
      );
      await closeAccountLifetime();
      raw = stored(chat) ?? "";
    });
    let images: ReadonlyArray<ComposerImageAttachment> = [];
    await withStoredDrafts(version, [[chat, raw]], async () => {
      for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
      images = useComposerDraftStore.getState().getComposerDraft(chat)?.images ?? [];
    });
    return { images, kept: [...rows.keys()] };
  } finally {
    if (before) Object.defineProperty(globalThis, "indexedDB", before);
    else Reflect.deleteProperty(globalThis, "indexedDB");
  }
}

// witness: apps/web/src/composerDraftStore.ts |   void bringOriginalsBack(drafts.map(([threadKey]) => threadKey)); →
it("CDS-ORIGINALKEPT: A cropped picture read from storage has its pasted file again and still goes with it; breaks: after a reload the crop can no longer be widened, and the original its writer asked to keep is not sent", async () => {
  const { images, kept } = await reloadedPictures([shot("cropped", false)]);
  expect(kept).toEqual([`${owner}\u0000cropped`]);
  expect(await images[0]?.picture?.source?.text()).toBe("pasted");
  expect(await images[0]?.file.text()).toBe("copy");
  expect(images[0]?.picture?.keepOriginal).toBe(true);
});

// witness: apps/web/src/composerDraftStore.ts | source: attachment.picture.asPasted ? file : null, → source: null,
it("CDS-ORIGINALOWN: A picture never cropped is its own original after a reload, kept no second time; breaks: it can no longer be cropped, or stands in this browser twice", async () => {
  const { images, kept } = await reloadedPictures([shot("whole", true)]);
  expect(kept).toEqual([]);
  expect(images[0]?.picture?.source).toBe(images[0]?.file);
  expect(images[0]?.picture?.keepOriginal).toBe(true);
});
