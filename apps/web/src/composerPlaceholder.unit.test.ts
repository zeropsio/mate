import { expect, it } from "vite-plus/test";

import { resolveComposerPlaceholders } from "./composerPlaceholder";

// witness: apps/web/src/composerPlaceholder.ts |   if (input.whoLivesHere === "mate" && input.aimed !== undefined) { →   if (false && input.aimed !== undefined) {
it("RP-AIMEDWORDS: A composer aimed at a Draft asks what its Mate should change, a task's conversation too, before and after its link is made; breaks: Reply on a change's card leaves the composer asking what to build, so the reader writes a new task into the change", () => {
  const said = (
    more: Pick<Parameters<typeof resolveComposerPlaceholders>[0], "aimed" | "task"> = {},
  ) => {
    const { connected, idle } = resolveComposerPlaceholders({
      whoLivesHere: "mate",
      zeropsAvailable: true,
      ...more,
    });
    return { connected, idle };
  };
  const change = { connected: "What should Lark change?", idle: "What should Lark change?" };
  expect([
    said({ aimed: { mate: "Lark" } }),
    said({ aimed: { mate: "Lark" }, task: { mate: "Lark" } }),
    said().idle === change.idle,
  ]).toEqual([change, change, false]);
});
