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

// witness: apps/web/src/composerPlaceholder.ts |   if (input.whoLivesHere === "mate" && input.first === true) { →   if (input.whoLivesHere === "mate") {
it("RP-FIRSTWORDS: Only the box of a person's first Mate, before anyone writes to it, offers a GitHub link; breaks: every conversation loses the words that ask what to change", () => {
  const said = (
    more: Pick<
      Parameters<typeof resolveComposerPlaceholders>[0],
      "aimed" | "first" | "phone" | "task"
    > = {},
  ) =>
    resolveComposerPlaceholders({ whoLivesHere: "mate", zeropsAvailable: true, ...more }).connected;
  expect([
    said({ first: true }),
    said({ first: true, phone: true }),
    said({ first: false, phone: true }),
    said({ first: true, task: { mate: "Lark" } }),
    said({ first: true, aimed: { mate: "Lark" } }),
  ]).toEqual([
    "Describe what you want to build, or paste a GitHub link",
    "Describe it, or paste a GitHub link",
    "Describe what you want to build or change…",
    "Tell Lark something about this task…",
    "What should Lark change?",
  ]);
});
