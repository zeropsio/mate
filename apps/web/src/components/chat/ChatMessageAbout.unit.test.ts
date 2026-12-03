import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId, type MessageAbout } from "@t3tools/contracts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it } from "vite-plus/test";

import { partializeComposerDraftStoreState, useComposerDraftStore } from "~/composerDraftStore";
import { askInComposer } from "~/zerops/askMateComposer";
import { MessageAboutChip } from "./ChatMessageAbout";

const thread = scopeThreadRef(EnvironmentId.make("env"), ThreadId.make("thread"));
const about: MessageAbout = { kind: "change", repo: "appdev", number: 3, head: "abc123" };
const store = useComposerDraftStore;

afterEach(() => {
  store.setState(store.getInitialState(), true);
});

function reloadDraft() {
  const persisted: unknown = JSON.parse(
    JSON.stringify(partializeComposerDraftStoreState(store.getState())),
  );
  store.setState(store.persist.getOptions().merge!(persisted, store.getInitialState()), true);
}

// witness: apps/web/src/composerDraftStore.ts | ...(draft.about === undefined ? {} : { about: draft.about }), → ...(draft.about === undefined || draft.prompt.length === 0 ? {} : { about: draft.about }),
it("CW2: A draft holds a work reference even with empty words, keeps it through a first-line edit and reload, and leaves the words when the reference is removed.", () => {
  store.getState().setAbout(thread, about);
  reloadDraft();
  expect(store.getState().getComposerDraft(thread)).toMatchObject({ about, prompt: "" });

  store.getState().setPrompt(thread, "First suggestion\nKeep this");
  store.getState().setPrompt(thread, "Changed first line\nKeep this");
  reloadDraft();
  expect(store.getState().getComposerDraft(thread)).toMatchObject({
    about,
    prompt: "Changed first line\nKeep this",
  });

  store.getState().setAbout(thread, undefined);
  reloadDraft();
  expect(store.getState().getComposerDraft(thread)?.about).toBeUndefined();
  expect(store.getState().getComposerDraft(thread)?.prompt).toBe("Changed first line\nKeep this");
});

// witness: apps/web/src/zerops/askMateComposer.ts | if (ask !== "") { → if (ask !== "" && about === undefined) {
it("CW3: An unsent Ask about a change leaves its reference and focus request, adds any suggested request after the person's words and creates no send request.", () => {
  askInComposer(thread, "", false, undefined, about);
  expect(store.getState().getComposerDraft(thread)).toMatchObject({ about, prompt: "" });
  expect(store.getState().takeFocusRequest(thread)).toBe(true);

  store.getState().setPrompt(thread, "The person's request");
  const otherChange = { ...about, number: 9 };
  askInComposer(thread, "A page's suggested words", false, undefined, otherChange);
  expect(store.getState().getComposerDraft(thread)).toMatchObject({
    about: otherChange,
    prompt: "The person's request\n\nA page's suggested words",
  });
  expect(store.getState().takeFocusRequest(thread)).toBe(true);
  expect(store.getState().takeFocusRequest(thread)).toBe(false);
  expect(store.getState().takeSendRequest(thread)).toBeNull();
});

// witness: apps/web/src/components/chat/ChatMessageAbout.tsx | {onRemove === undefined ? null : ( → {onRemove !== undefined ? null : (
it("CW4: A work reference offers removal while it is a draft and has no removal action in a sent message.", () => {
  const props = { title: "Work title", number: 3 };
  const draft = renderToStaticMarkup(
    createElement(MessageAboutChip, { ...props, onRemove: () => {} }),
  );
  const sent = renderToStaticMarkup(createElement(MessageAboutChip, props));
  expect(draft).toContain('<button type="button"');
  expect(sent).not.toContain("<button");
});
