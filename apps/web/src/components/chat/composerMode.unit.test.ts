// @vitest-environment happy-dom
import { act, createElement, createRef } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { DraftId } from "../../composerDraftStore";
import { INLINE_PICTURE_PLACEHOLDER } from "../../lib/composerPictures";
import { taskPutOfDraft } from "../../zerops/boardBrief";
import { NewBoardTaskView } from "../zerops/projectAutomation/NewBoardTask";
import { ComposerDraftTools, ComposerModeView } from "./ComposerModeView";
import { composerMode, composerTaskApplicationId, type ComposerMode } from "./composerMode.logic";
import { submitComposerDraft } from "./composerSubmission";

// witness: apps/web/src/components/chat/composerMode.logic.ts | return put === true ? appId : null; → return appId;
it("CW5: The composer offers Chat and Task after the paperclip below the fields only with a Board put offer. Chat sends a message and Task puts its title and brief.", async () => {
  const prompt = "How do we group postcard replies?";
  const title = "Group postcard replies";
  const brief = "Group replies by city.";
  const cases = [
    {
      app: "postcards",
      put: true,
      choice: "chat",
      fields: ["Message"],
      controls: ["Attach files", "Composer mode", "submit"],
      sent: { message: prompt },
    },
    {
      app: "postcards",
      put: true,
      choice: "task",
      fields: ["Title", "Brief"],
      controls: ["Attach pictures", "Composer mode", "submit"],
      sent: { title, brief },
    },
    {
      app: "postcards",
      put: false,
      choice: "task",
      fields: ["Message"],
      controls: ["Attach files", "submit"],
      sent: { message: prompt },
    },
    {
      app: "postcards",
      put: undefined,
      choice: "task",
      fields: ["Message"],
      controls: ["Attach files", "submit"],
      sent: { message: prompt },
    },
    {
      app: null,
      put: undefined,
      choice: "task",
      fields: ["Message"],
      controls: ["Attach files", "submit"],
      sent: { message: prompt },
    },
  ] as const satisfies ReadonlyArray<{
    app: string | null;
    put: boolean | undefined;
    choice: ComposerMode;
    fields: ReadonlyArray<string>;
    controls: ReadonlyArray<string>;
    sent: { message: string } | { title: string; brief: string };
  }>;
  const actEnvironment = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const nothing = () => {};
  try {
    for (const { app, put, choice, fields, controls, sent } of cases) {
      const actions: unknown[] = [];
      const mode = composerMode(composerTaskApplicationId(app, put), choice);
      await act(() =>
        root.render(
          createElement(
            ComposerModeView,
            {
              mode,
              onMode: nothing,
              task:
                mode.kind === "task"
                  ? createElement(NewBoardTaskView, {
                      autoFocus: false,
                      title,
                      brief,
                      pictures: DraftId.make("composer-mode-test"),
                      put: { kind: "idle" },
                      onTitle: nothing,
                      onBrief: nothing,
                      onPut: (words) => {
                        actions.push(words);
                      },
                    })
                  : null,
            },
            createElement(
              "form",
              {
                onSubmit: (event: { preventDefault(): void }) => {
                  event.preventDefault();
                  submitComposerDraft({
                    prompt,
                    submissionTarget: "provider-turn",
                    event,
                    onSend: () => {
                      actions.push({ message: prompt });
                    },
                  });
                },
              },
              createElement("textarea", { "aria-label": "Message", defaultValue: prompt }),
              createElement(
                "div",
                null,
                createElement(ComposerDraftTools, {
                  disabled: false,
                  onFiles: nothing,
                  pickerRef: createRef<HTMLInputElement>(),
                }),
                createElement("button", { type: "submit" }, "Send"),
              ),
            ),
          ),
        ),
      );
      const inputs = host.querySelectorAll("textarea[aria-label], [contenteditable][aria-label]");
      expect(Array.from(inputs, (input) => input.getAttribute("aria-label"))).toEqual(fields);
      const tools = host.querySelectorAll(
        'button:not([aria-pressed]), [aria-label="Composer mode"]',
      );
      expect(
        Array.from(tools, (tool) =>
          tool.getAttribute("type") === "submit" ? "submit" : tool.getAttribute("aria-label"),
        ),
      ).toEqual(controls);
      expect(inputs.item(inputs.length - 1).compareDocumentPosition(tools.item(0))).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      const toggle = host.querySelector('[aria-label="Composer mode"]');
      if (toggle !== null) expect(toggle.parentElement).toBe(tools.item(0).parentElement);
      await act(() => host.querySelector<HTMLButtonElement>('button[type="submit"]')?.click());
      expect(actions).toEqual([sent]);
    }
  } finally {
    await act(() => root.unmount());
    host.remove();
    if (actEnvironment === undefined)
      Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
    else Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
  }
});

// witness: apps/web/src/zerops/boardBrief.ts | const words = { title: title.trim(), brief: briefOfDraft(brief, pictures) }; → const words = { title: title.trim(), brief: briefOfDraft(brief, []) };
it("CW6: Task Send puts the trimmed title and brief on the application queue and keeps the brief's picture references in order.", () => {
  const brief = `  Group by city.\n${INLINE_PICTURE_PLACEHOLDER}\nCompare with this report.\n${INLINE_PICTURE_PLACEHOLDER}\n  `;
  expect(taskPutOfDraft("  Group postcards  ", brief, [{}, {}]).request).toEqual({
    title: "Group postcards",
    brief: "Group by city.\n[Picture 1]\nCompare with this report.\n[Picture 2]",
  });
  expect(taskPutOfDraft(" ", brief, []).request).toBeNull();
  expect(taskPutOfDraft("Group postcards", " ", []).request).toBeNull();
});
