import {
  CommandId,
  EnvironmentId,
  MessageId,
  ThreadId,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { expect, it } from "vite-plus/test";
import { COMPOSER_DRAFT_STORAGE_KEY, useComposerDraftStore } from "../composerDraftStore";
import { DraftId } from "../composerDraftId";
import { moveFirstWords } from "./firstWords";
import { heldPressKept } from "./heldPressRecord";
import { accountStorageKeyOf, closeAccountLifetime, openAccountLifetime } from "./accountLifetime";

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
  const page = Object.assign(new EventTarget(), { localStorage });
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

// witness: apps/web/src/zerops/draftStorage.ts | if (entry === undefined) known.delete(stored); → if (entry === undefined) known.set(stored, "");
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

// witness: apps/web/src/zerops/heldPressRecord.ts | nowMs - stored.at <= HELD_PRESS_KEPT_MS → nowMs - stored.at >= 0
it("CDS-PRESS-KEPT: A Send pressed on a sleeping Mate outlives a reload with its own ids for ten minutes and with everything it was pressed with; breaks: it is forgotten with the closed page, goes hours later by surprise, or goes without its picture", async () => {
  const press = (at: number) => ({
    intent: "foreground",
    settingsKey: null,
    at,
    commandId: "command-1",
    messageId: "message-1",
    model: null,
  });
  const draft = (at: number, more = {}) =>
    JSON.stringify({ prompt: "Good morning", attachments: [], heldPress: press(at), ...more });
  // Later than any clock reads, so its ten minutes never pass; 0 is long ago.
  const lately = Number.MAX_SAFE_INTEGER;
  expect(heldPressKept(press(0), true, 9 * 60_000)).toBeDefined();
  expect(heldPressKept(press(0), true, 11 * 60_000)).toBeUndefined();
  const fresh = thread("fresh");
  const late = thread("late");
  const bare = thread("bare");
  await withStoredDrafts(
    version,
    [
      [fresh, draft(lately)],
      [late, draft(0)],
      [bare, draft(lately, { pictureIds: ["lost"] })],
    ],
    async () => {
      const state = useComposerDraftStore.getState();
      expect(state.getComposerDraft(fresh)?.heldPress).toMatchObject({
        commandId: "command-1",
        messageId: "message-1",
      });
      for (const ref of [late, bare]) {
        expect(state.getComposerDraft(ref)?.prompt).toContain("Good morning");
        expect(state.getComposerDraft(ref)?.heldPress).toBeUndefined();
      }
      state.clearComposerContent(fresh);
      expect(state.getComposerDraft(fresh)?.heldPress).toBeUndefined();
    },
  );
});

// witness: apps/web/src/zerops/firstWords.ts | drafts.setHeldPress(draftId, null); → void draftId;
it("CDS-FIRST-ELSEWHERE: First words written while the Mate slept join the conversation begun elsewhere meanwhile, after what is typed there, and are not sent; breaks: they vanish with their draft, or land in a conversation the person has not seen", async () => {
  await withStoredDrafts(version, [], async () => {
    const drafts = useComposerDraftStore.getState();
    const begun = thread("begun");
    const first = DraftId.make("first-words");
    drafts.setPrompt(begun, "Typed there");
    drafts.setPrompt(first, "Good morning");
    drafts.setHeldPress(first, {
      intent: "foreground",
      settingsKey: null,
      at: 0,
      commandId: CommandId.make("command-1"),
      messageId: MessageId.make("message-1"),
      model: null,
    });
    moveFirstWords(first, begun);
    const after = useComposerDraftStore.getState();
    expect(after.getComposerDraft(begun)?.prompt).toBe("Typed there\n\nGood morning");
    expect(after.getComposerDraft(begun)?.heldPress).toBeUndefined();
    expect(after.getComposerDraft(first)?.heldPress).toBeUndefined();
  });
});
