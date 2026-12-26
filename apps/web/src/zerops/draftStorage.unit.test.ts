import { EnvironmentId, ThreadId, type ScopedThreadRef } from "@t3tools/contracts";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { expect, it } from "vite-plus/test";
import { COMPOSER_DRAFT_STORAGE_KEY, useComposerDraftStore } from "../composerDraftStore";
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

// witness: apps/web/src/composerDraftStore.ts | ...(send.about === undefined ? {} : { about: send.about }), →
it("CDS-SENDINGAIM: A message on its way is stored with the Draft it goes about and read back with it; breaks: refused after a reload, it goes again about no Draft", async () => {
  const sent = thread("sent-about");
  const about = { kind: "change", appId: "app-1", number: 7 };
  const onItsWay = JSON.stringify({
    prompt: "",
    attachments: [],
    pendingSends: [{ messageId: "m1", about, prompt: "Fix the worker", attachments: [] }],
  });
  await withStoredDrafts(version, [[sent, onItsWay]], async (stored) => {
    const state = useComposerDraftStore.getState();
    expect(state.getComposerDraft(sent)?.pendingSends?.map((send) => send.about)).toEqual([about]);
    state.setPrompt(sent, "Newer words");
    await closeAccountLifetime();
    expect(JSON.parse(stored(sent) ?? "null").pendingSends[0].about).toEqual(about);
  });
});
