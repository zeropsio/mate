// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { assert, expect, it } from "vite-plus/test";

import { returningToConversation as reading } from "../../design/context.fixtures";
import conversation from "../../design/conversation.flow";
import { stateElement } from "../../design/mount";
import { resumeCompactionHint, type ResumeCompactionInput } from "./ContextWindowMeter.logic";

// witness: apps/web/src/components/chat/ContextWindowMeter.tsx | if (open) hint?.onOpened(); → if (!open) hint?.onOpened();
it("CS-CONTEXT-SEEN: Context offers Summarise, with a dot on the pie, only for a Claude conversation at 3/4 of its compaction point or more after its cache expired; opening Context clears the pie's dot only for this conversation and snapshot and keeps Summarise and the hint's dot on every opening", async () => {
  const unseen = new Set<string>();
  const hint = resumeCompactionHint(reading, unseen);
  assert.isNotNull(hint);
  expect(hint.showDot).toBe(true);
  const seen = hint.opened(unseen);
  expect(resumeCompactionHint(reading, seen)?.showDot).toBe(false);

  const other = resumeCompactionHint({ ...reading, threadId: "checkout" }, seen);
  assert.isNotNull(other);
  expect(other.showDot).toBe(true);
  const both = other.opened(seen);
  expect(resumeCompactionHint(reading, both)?.showDot).toBe(false);
  const later = {
    ...reading,
    usage: { ...reading.usage, updatedAt: "2026-11-20T09:15:00.000Z" },
    now: "2026-11-20T10:25:00.000Z",
  };
  expect(resumeCompactionHint(later, both)?.showDot).toBe(true);

  // False means the hint stays without its dot. Undefined means there is no hint.
  const cases: ReadonlyArray<[Partial<ResumeCompactionInput>, boolean | undefined]> = [
    [{ sending: true }, undefined],
    [{ phase: "running" }, undefined],
    [{ pendingUserInputs: 1 }, undefined],
    [{ detailLoading: true }, undefined],
    [{ readAlong: true }, undefined],
    [{ provider: "codex" }, undefined],
    [{ provider: null }, undefined],
    [{ threadId: undefined }, undefined],
    [{ usage: null }, undefined],
    [{ usage: { ...reading.usage, usedTokens: 275_249 } }, undefined],
    [{ usage: { ...reading.usage, usedTokens: 275_250 } }, true],
    [{ usage: { ...reading.usage, autoCompactThreshold: null } }, undefined],
    [{ now: "2026-11-20T10:23:59.999Z" }, undefined],
    [{ now: "unknown" }, undefined],
  ];
  for (const [changes, showDot] of cases) {
    expect(
      resumeCompactionHint({ ...reading, ...changes }, unseen)?.showDot,
      JSON.stringify(changes),
    ).toBe(showDot);
  }

  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(conversation, "context-hint")));
    const trigger = container.querySelector<HTMLButtonElement>(
      '[data-chat-composer-collapsed-controls] button[aria-haspopup="dialog"]',
    );
    assert.isNotNull(trigger);
    const openContext = async () => {
      await act(() => trigger.click());
      expect(trigger.querySelector('[data-slot="dot"]')).toBeNull();
      const dialog = document.querySelector('[role="dialog"]');
      expect(dialog?.textContent).toContain(reading.mateName);
      expect(dialog?.textContent).toContain("Mate compacts from275k");
      expect(dialog?.textContent).toContain("Claude compacts at367k");
      expect(dialog?.textContent).toContain("Change when it compacts");
      // The pie's dot stands again beside the hint it pointed to.
      expect(dialog?.querySelector('[data-slot="dot"]')).not.toBeNull();
      // The suggestion brings the compact action ahead of usage.
      expect(dialog?.querySelector('button, [role="meter"]')).toBeInstanceOf(HTMLButtonElement);
    };
    expect(trigger.querySelector('[data-slot="dot"]')).not.toBeNull();
    await openContext();
    await act(() => trigger.click());
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await openContext();
  } finally {
    await act(() => root.unmount());
    container.remove();
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});
