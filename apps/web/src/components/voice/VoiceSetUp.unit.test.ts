// @vitest-environment happy-dom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { VoiceCard, type VoiceCardProps } from "./VoiceSetUp";

const nothing = () => undefined;

// witness: apps/web/src/components/voice/VoiceSetUp.tsx | event.stopPropagation(); → void event;
it("VSU-OWNFORM: Saving a key in the card tries the key alone and never sends the message drafted in the box it stands in; breaks: a refused key sends a half-written message", async () => {
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const tried: string[] = [];
  let sent = 0;
  const card: VoiceCardProps = {
    mateName: "Nova",
    standing: {
      organization: "Acme",
      admins: ["Jana"],
      admin: true,
      alone: true,
      shared: null,
      own: null,
    },
    ask: null,
    language: "cs",
    draft: { typed: "sk-made-up" },
    onLanguage: nothing,
    onSave: async (key) => {
      tried.push(key);
      return { text: "OpenAI refused this key." };
    },
    onCall: nothing,
    onAsk: nothing,
    onTakeBack: nothing,
    onUseShared: nothing,
    onSettings: nothing,
  };
  const host = document.body.appendChild(document.createElement("div"));
  const view = createRoot(host);
  await act(() =>
    view.render(
      createElement(
        "form",
        {
          onSubmit: () => {
            sent += 1;
          },
        },
        createElement(VoiceCard, card),
      ),
    ),
  );
  const form = host.querySelector<HTMLFormElement>("[data-voice-card=key]");
  await act(async () => form?.requestSubmit());
  expect(tried).toEqual(["sk-made-up"]);
  expect(sent).toBe(0);
  expect(host.textContent).toContain("OpenAI refused this key.");
  await act(() => view.unmount());
  document.body.replaceChildren();
});
